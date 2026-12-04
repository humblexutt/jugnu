#!/usr/bin/env node
/**
 * JUGNU automation engine — fetch.mjs  (v2)
 * ---------------------------------------------------------------
 * Zero-budget content pipeline. Runs on GitHub Actions cron (or
 * Vercel Cron) and writes a static JSON cache that the JUGNU page
 * reads on load. No paid API, no server, no database.
 *
 *   node scripts/fetch.mjs
 *   JUGNU_OUT=../data node scripts/fetch.mjs
 *
 * Output (default ../data, i.e. the folder next to index.html):
 *   news.json      English news (Pakistan / Business / World) + og:image
 *   urdu.json      Urdu news (BBC Urdu, Express Urdu, ARY Urdu)
 *   rates.json     currency, gold, silver, crypto, fuel, PSX  (hamariweb + APIs)
 *   cricket.json   live / upcoming / recent fixtures
 *   pulse.json     prayer times + weather for all 12 cities
 *   jobs.json      remote job listings
 *   recipes.json   trending Urdu recipes (hamariweb)
 *   poetry.json    Urdu poetry of the day + popular (hamariweb)
 *   names.json     trending baby names (hamariweb)
 *   meta.json      run timestamp + per-source status
 *
 * RULE: agar koi source fail ho jaye to purana JSON waisa hi rehta hai.
 * Page kabhi khaali nahi dikhta.
 */

import { writeFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(__dirname, '..', process.env.JUGNU_OUT || '../data');

const UA = 'Mozilla/5.0 (compatible; JUGNU/2.0; +https://github.com/jugnu)';
const TIMEOUT = 25000;

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */
async function get(url, as = 'text') {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT);
  try {
    const r = await fetch(url, {
      signal: ctl.signal,
      headers: { 'user-agent': UA, accept: '*/*', 'accept-language': 'en,ur;q=0.8' },
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return as === 'json' ? await r.json() : await r.text();
  } finally {
    clearTimeout(t);
  }
}

const strip = (h = '') =>
  String(h)
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#8217;|&rsquo;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();

const firstImg = (h = '') => {
  const m = String(h).match(/<img[^>]+src=["']([^"']+)["']/i);
  return m ? m[1] : '';
};

const n = (s) => {
  if (s == null) return null;
  const v = parseFloat(String(s).replace(/[,\s]/g, ''));
  return isNaN(v) ? null : v;
};

/** RSS -> items, via the free rss2json bridge (handles CORS + parsing). */
async function rss(url, count = 12) {
  const j = await get(
    `https://api.rss2json.com/v1/api.json?count=${count}&rss_url=${encodeURIComponent(url)}`,
    'json'
  );
  return (j.items || []).map((it) => ({
    title: strip(it.title),
    link: it.link,
    date: it.pubDate,
    img: it.thumbnail || (it.enclosure && it.enclosure.link) || firstImg(it.content) || firstImg(it.description) || '',
    desc: strip(it.description || it.content || '').slice(0, 240),
  }));
}

/** og:image fallback for feeds that ship no image at all. */
async function ogImage(url) {
  try {
    const j = await get(`https://api.microlink.io/?url=${encodeURIComponent(url)}`, 'json');
    return (j && j.data && j.data.image && j.data.image.url) || '';
  } catch {
    return '';
  }
}

/** Attach an og:image to items that have none (bounded, polite). */
async function fillImages(items, limit = 8) {
  const need = items.filter((i) => !i.img).slice(0, limit);
  await Promise.all(
    need.map(async (i) => {
      i.img = await ogImage(i.link);
    })
  );
  return items;
}

const byDateDesc = (a, b) => new Date(b.date) - new Date(a.date);

/**
 * hamariweb public page -> markdown text, via the free r.jina.ai reader.
 * hamariweb sits behind Cloudflare, so a plain fetch gets a challenge page;
 * the reader service renders it for us. Still free, still no key.
 */
async function hw(path) {
  const txt = await get(`https://r.jina.ai/https://hamariweb.com/${path}`);
  if (/^Title: 404|^Title: 410|Just a moment/i.test(txt)) throw new Error('hamariweb page unavailable');
  return txt;
}

/* ------------------------------------------------------------------ */
/* sources                                                             */
/* ------------------------------------------------------------------ */
const FEEDS_EN = [
  { src: 'Dawn', url: 'https://www.dawn.com/feeds/home', cat: 'pakistan' },
  { src: 'Geo News', url: 'https://www.geo.tv/rss/1/1', cat: 'pakistan' },
  { src: 'The Express Tribune', url: 'https://tribune.com.pk/feed/home', cat: 'pakistan' },
  { src: 'Dawn Business', url: 'https://www.dawn.com/feeds/business', cat: 'business' },
  { src: 'Tribune Business', url: 'https://tribune.com.pk/feed/business', cat: 'business' },
  { src: 'BBC World', url: 'https://feeds.bbci.co.uk/news/world/rss.xml', cat: 'world' },
  { src: 'Al Jazeera', url: 'https://www.aljazeera.com/xml/rss/all.xml', cat: 'world' },
];

const FEEDS_UR = [
  { src: 'BBC Urdu', url: 'https://www.bbc.com/urdu/index.xml', cat: 'taza' },
  { src: 'Express Urdu', url: 'https://www.express.pk/feed/', cat: 'taza' },
  { src: 'ARY News Urdu', url: 'https://www.arynews.tv/feed/', cat: 'taza' },
];

const CITIES = [
  { n: 'Karachi', lat: 24.8607, lng: 67.0011 },
  { n: 'Lahore', lat: 31.5204, lng: 74.3587 },
  { n: 'Islamabad', lat: 33.6844, lng: 73.0479 },
  { n: 'Rawalpindi', lat: 33.5651, lng: 73.0169 },
  { n: 'Faisalabad', lat: 31.418, lng: 73.079 },
  { n: 'Multan', lat: 30.1575, lng: 71.5249 },
  { n: 'Peshawar', lat: 34.0151, lng: 71.5249 },
  { n: 'Quetta', lat: 30.1798, lng: 66.975 },
  { n: 'Hyderabad', lat: 25.396, lng: 68.3578 },
  { n: 'Sialkot', lat: 32.4945, lng: 74.5229 },
  { n: 'Gilgit', lat: 35.9208, lng: 74.3144 },
  { n: 'Muzaffarabad', lat: 34.37, lng: 73.4711 },
];

const CRYPTO_IDS = 'bitcoin,ethereum,solana,binancecoin,ripple,dogecoin';

/* ------------------------------------------------------------------ */
/* collectors                                                          */
/* ------------------------------------------------------------------ */
async function collectNews() {
  const out = [];
  for (const f of FEEDS_EN) {
    try {
      const items = await rss(f.url, 10);
      items.forEach((i) => out.push({ ...i, src: f.src, cat: f.cat }));
    } catch (e) {
      console.warn(`[news] ${f.src} failed: ${e.message}`);
    }
  }
  out.sort(byDateDesc);
  return fillImages(out, 10);
}

async function collectUrdu() {
  const out = [];
  for (const f of FEEDS_UR) {
    try {
      const items = await rss(f.url, 12);
      items.forEach((i) => out.push({ ...i, src: f.src, cat: f.cat }));
    } catch (e) {
      console.warn(`[urdu] ${f.src} failed: ${e.message}`);
    }
  }
  out.sort(byDateDesc);
  return fillImages(out, 6);
}

/* ---- hamariweb: gold ------------------------------------------------ */
async function hwGold() {
  const t = await hw('finance/gold_rate/');
  const grab = (label) => {
    const re = new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\n+\\s*Rs\\.?\\s*([\\d,]+)', 'i');
    const m = t.match(re);
    return m ? n(m[1]) : null;
  };
  const upd = (t.match(/Updated on ([^\n]+)/i) || [])[1] || '';
  const out = {
    tola24: grab('24K - 1 Tola'),
    gram10_24: grab('24K - 10 Gram'),
    tola22: grab('22K - 1 Tola'),
    tola21: grab('21K - 1 Tola'),
    updated: upd.trim(),
    src: 'hamariweb.com',
  };
  if (!out.tola24) throw new Error('gold parse failed');
  return out;
}

/* ---- hamariweb: silver ---------------------------------------------- */
async function hwSilver() {
  const t = await hw('finance/silver_rate/');
  const grab = (label) => {
    const m = t.match(new RegExp(label + '\\s*Rs\\.?\\s*([\\d,.]+)', 'i'));
    return m ? n(m[1]) : null;
  };
  const out = {
    tola: grab('1 Tola Silver'),
    gram10: grab('10 Grams Silver'),
    gram1: grab('1 Gram Silver'),
    updated: ((t.match(/Updated ([^\n]+)/i) || [])[1] || '').trim(),
    src: 'hamariweb.com',
  };
  if (!out.tola) throw new Error('silver parse failed');
  return out;
}

/* ---- hamariweb: USD/PKR + fuel -------------------------------------- */
async function hwForex() {
  const t = await hw('finance/forex/');
  const m = t.match(/\*\*1\*\*\s*US Dollar\s*=\s*\*\*([\d.]+)\*\*/i) || t.match(/Rs\.\s*([\d.]+)/);
  const usd = m ? n(m[1]) : null;
  if (!usd) throw new Error('forex parse failed');
  return { usd, updated: ((t.match(/As on ([^\n]+)/i) || [])[1] || '').trim(), src: 'hamariweb.com' };
}

async function hwFuel() {
  const t = await hw('finance/petrol-prices-in-pakistan/');
  const row = (label) => {
    const m = t.match(new RegExp('\\|\\s*' + label + '\\s*\\|\\s*([\\d.]+)\\s*\\|\\s*([\\d.]+)', 'i'));
    return m ? { now: n(m[1]), old: n(m[2]) } : null;
  };
  const petrol = row('Petrol \\(Super\\)');
  const ho = row('High-octane Petrol');
  const hsd = row('High Speed Diesel');
  const lsd = row('Light Speed Diesel');
  const ker = row('Kerosene Oil');
  if (!petrol) throw new Error('fuel parse failed');
  return {
    petrol: petrol.now,
    petrolOld: petrol.old,
    highOctane: ho ? ho.now : null,
    diesel: hsd ? hsd.now : null,
    dieselOld: hsd ? hsd.old : null,
    lightDiesel: lsd ? lsd.now : null,
    kerosene: ker ? ker.now : null,
    updated: ((t.match(/## Petrol Price in Pakistan Today \(([^)]+)\)/i) || [])[1] || '').trim(),
    src: 'hamariweb.com',
  };
}

/* ---- hamariweb: crypto in PKR --------------------------------------- */
async function hwCrypto() {
  const t = await hw('finance/crypto-currency/');
  const re = /\|\s*\[([^\]]+)\]\([^)]*\)\s*\|\s*([A-Z0-9_]+)\s*\|\s*([\d,.]+)\s*\|/g;
  const out = {};
  let m;
  while ((m = re.exec(t)) !== null) {
    const sym = m[2];
    if (out[sym]) continue;
    out[sym] = { name: m[1].trim(), pkr: n(m[3]) };
  }
  if (!Object.keys(out).length) throw new Error('crypto parse failed');
  return { coins: out, src: 'hamariweb.com' };
}

/* ---- hamariweb: recipes --------------------------------------------- */
async function hwRecipes() {
  const t = await hw('recipes/');
  const re = /\[!\[Image \d+: ([^\]]*)\]\((https:\/\/hamariweb\.com\/recipes\/images\/[^)]+)\)\]\((https:\/\/hamariweb\.com\/recipes\/[^)]+)\)/g;
  const out = [];
  const seen = new Set();
  let m;
  while ((m = re.exec(t)) !== null) {
    const url = m[3];
    if (seen.has(url)) continue;
    seen.add(url);
    out.push({ t: m[1].trim(), img: m[2], url });
    if (out.length >= 12) break;
  }
  if (!out.length) throw new Error('recipes parse failed');
  return out;
}

/* ---- hamariweb: poetry ---------------------------------------------- */
async function hwPoetry() {
  const t = await hw('poetry/');
  const re = /\[!\[Image \d+: ([^\]]*)\]\((https:\/\/hamariweb\.com\/poetry\/images\/Poetry\/[^)]+)\)\]\((https:\/\/hamariweb\.com\/poetry\/[^)]+)\)/g;
  const out = [];
  const seen = new Set();
  let m;
  while ((m = re.exec(t)) !== null) {
    if (seen.has(m[3])) continue;
    seen.add(m[3]);
    out.push({ t: m[1].trim(), img: m[2], url: m[3] });
    if (out.length >= 10) break;
  }
  if (!out.length) throw new Error('poetry parse failed');
  return out;
}

/* ---- hamariweb: baby names ------------------------------------------ */
async function hwNames() {
  const parse = (t) => {
    const re = /\|\s*\[([^\]]+)\]\((https:\/\/hamariweb\.com\/names\/[^)]+)\)\s*\|\s*([^|]+?)\s*\|/g;
    const out = [];
    let m;
    while ((m = re.exec(t)) !== null) {
      out.push({ n: m[1].trim(), m: m[3].trim(), url: m[2] });
      if (out.length >= 24) break;
    }
    return out;
  };
  const [boys, girls] = await Promise.all([
    hw('names/muslim/boy/').then(parse).catch(() => []),
    hw('names/muslim/girl/').then(parse).catch(() => []),
  ]);
  if (!boys.length && !girls.length) throw new Error('names parse failed');
  return { boys, girls, src: 'hamariweb.com' };
}

/* ---- rates: merge hamariweb + free APIs ----------------------------- */
async function collectRates(prev) {
  const out = { updated: new Date().toISOString(), sources: {} };

  // currency (free API, full cross-rates for the converter)
  try {
    const fx = await get('https://open.er-api.com/v6/latest/USD', 'json');
    out.currency = { base: 'USD', rates: fx.rates, updated: fx.time_last_update_utc };
    out.sources.currency = 'open.er-api.com';
  } catch (e) {
    console.warn(`[rates] currency failed: ${e.message}`);
    if (prev && prev.currency) out.currency = prev.currency;
  }

  // metals (world spot, fallback for the PKR maths)
  try {
    const [g, s] = await Promise.all([
      get('https://api.gold-api.com/price/XAU', 'json'),
      get('https://api.gold-api.com/price/XAG', 'json'),
    ]);
    out.metals = { goldOz: g.price, silverOz: s.price, updated: g.updatedAt };
    out.sources.metals = 'gold-api.com';
  } catch (e) {
    console.warn(`[rates] metals failed: ${e.message}`);
    if (prev && prev.metals) out.metals = prev.metals;
  }

  // crypto (free API, USD + PKR + 24h change)
  try {
    out.crypto = await get(
      `https://api.coingecko.com/api/v3/simple/price?ids=${CRYPTO_IDS}&vs_currencies=pkr,usd&include_24hr_change=true`,
      'json'
    );
    out.sources.crypto = 'coingecko.com';
  } catch (e) {
    console.warn(`[rates] crypto failed: ${e.message}`);
    if (prev && prev.crypto) out.crypto = prev.crypto;
  }

  // ---- hamariweb: the Pakistan-specific numbers ----
  const hwTasks = [
    ['gold', hwGold],
    ['silver', hwSilver],
    ['forex', hwForex],
    ['fuel', hwFuel],
    ['cryptoPk', hwCrypto],
  ];
  for (const [key, fn] of hwTasks) {
    try {
      out[key] = await fn();
      out.sources[key] = 'hamariweb.com';
    } catch (e) {
      console.warn(`[rates] hamariweb ${key} failed: ${e.message}`);
      if (prev && prev[key]) out[key] = prev[key];
    }
  }

  // PSX has no free JSON API; r.jina.ai renders the public indices page.
  try {
    const txt = await get('https://r.jina.ai/https://dps.psx.com.pk/indices');
    const m = txt.match(
      /KSE100\*\*\]\(javascript:;\)\s*\|\s*([\d,.]+)\s*\|\s*([\d,.]+)\s*\|\s*([\d,.]+)\s*\|\s*(-?[\d,.]+)\s*\|\s*(-?[\d.]+)%/
    );
    const movers = [];
    const re =
      /\|\s*\[\*\*([A-Z0-9]+)\*\*\]\(https:\/\/dps\.psx\.com\.pk\/company\/[A-Z0-9]+\)\s*\|\s*([^|]+?)\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*\|\s*(-?[\d.]+)\s*\|\s*(-?[\d.]+)%/g;
    let mm;
    const seen = new Set();
    while ((mm = re.exec(txt)) !== null && movers.length < 10) {
      if (seen.has(mm[1])) continue;
      seen.add(mm[1]);
      movers.push({ s: mm[1], n: mm[2].trim(), c: +mm[4], p: +mm[6] });
    }
    if (m) {
      out.psx = { kse100: +m[3].replace(/,/g, ''), chg: +m[4].replace(/,/g, ''), pct: +m[5], movers };
      out.sources.psx = 'psx.com.pk';
    } else throw new Error('parse');
  } catch (e) {
    console.warn(`[rates] psx failed: ${e.message}`);
    if (prev && prev.psx) out.psx = prev.psx;
  }

  return out;
}

async function collectCricket() {
  const days = [0, 1, 2].map((off) => {
    const d = new Date();
    d.setDate(d.getDate() + off);
    return d.toISOString().slice(0, 10);
  });

  const all = [];
  for (const ds of days) {
    try {
      const j = await get(`https://www.thesportsdb.com/api/v1/json/123/eventsday.php?d=${ds}&s=Cricket`, 'json');
      (j.events || []).forEach((e) => all.push(e));
    } catch (e) {
      console.warn(`[cricket] ${ds} failed: ${e.message}`);
    }
  }

  const now = Date.now();
  const live = [];
  const up = [];
  const recent = [];

  for (const e of all) {
    const t = new Date(e.strTimestamp || `${e.dateEvent}T${e.strTime}`).getTime();
    const hasScore = (e.intHomeScore != null && e.intHomeScore !== '') || (e.intAwayScore != null && e.intAwayScore !== '');
    const o = {
      lg: e.strLeague || 'Cricket',
      home: e.strHomeTeam || 'TBA',
      away: e.strAwayTeam || 'TBA',
      hb: e.strHomeTeamBadge || '',
      ab: e.strAwayTeamBadge || '',
      hs: e.intHomeScore,
      as: e.intAwayScore,
      t,
      venue: e.strVenue || '',
      status: e.strStatus || '',
      res: e.strResult || '',
    };
    if (hasScore && Math.abs(t - now) < 6 * 3600 * 1000) live.push(o);
    else if (t > now) up.push(o);
    else recent.push(o);
  }

  up.sort((a, b) => a.t - b.t);
  recent.sort((a, b) => b.t - a.t);
  return { live, up, recent, updated: new Date().toISOString() };
}

async function collectPulse() {
  const out = { cities: {}, updated: new Date().toISOString() };

  for (const c of CITIES) {
    const d = new Date();
    const ds = `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
    const entry = {};

    try {
      const p = await get(
        `https://api.aladhan.com/v1/timings/${ds}?latitude=${c.lat}&longitude=${c.lng}&method=1`,
        'json'
      );
      entry.prayer = p.data.timings;
      entry.hijri = p.data.date.hijri;
    } catch (e) {
      console.warn(`[pulse] prayer ${c.n} failed: ${e.message}`);
    }

    try {
      const w = await get(
        `https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lng}` +
          `&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m` +
          `&daily=temperature_2m_max,temperature_2m_min&timezone=Asia%2FKarachi`,
        'json'
      );
      entry.weather = w;
    } catch (e) {
      console.warn(`[pulse] weather ${c.n} failed: ${e.message}`);
    }

    out.cities[c.n] = entry;
  }

  return out;
}

async function collectJobs() {
  try {
    const j = await get('https://jobicy.com/api/jobs?count=20', 'json');
    return (j.jobs || []).map((x) => ({
      t: x.jobTitle || '',
      co: x.companyName || '',
      loc: x.jobGeo || 'Remote',
      tags: (x.jobIndustry || []).slice(0, 3),
      type: x.jobType || [],
      date: x.pubDate || '',
      url: x.url || '',
    }));
  } catch (e) {
    console.warn(`[jobs] failed: ${e.message}`);
    return [];
  }
}

/* ------------------------------------------------------------------ */
/* main                                                                */
/* ------------------------------------------------------------------ */
async function readPrev(name) {
  try {
    return JSON.parse(await readFile(resolve(OUT, `${name}.json`), 'utf8'));
  } catch {
    return null;
  }
}

const isEmpty = (d) =>
  d == null ||
  (Array.isArray(d) && d.length === 0) ||
  (typeof d === 'object' && !Array.isArray(d) && Object.keys(d).length === 0);

async function main() {
  await mkdir(OUT, { recursive: true });

  const status = {};
  const write = async (name, data) => {
    await writeFile(resolve(OUT, `${name}.json`), JSON.stringify(data, null, 2), 'utf8');
    const size = JSON.stringify(data).length;
    status[name] = { ok: true, bytes: size };
    console.log(`  ✓ ${name}.json  (${(size / 1024).toFixed(1)} kB)`);
  };

  const tasks = [
    ['news', () => collectNews()],
    ['urdu', () => collectUrdu()],
    ['rates', async () => collectRates(await readPrev('rates'))],
    ['cricket', () => collectCricket()],
    ['pulse', () => collectPulse()],
    ['jobs', () => collectJobs()],
    ['recipes', () => hwRecipes()],
    ['poetry', () => hwPoetry()],
    ['names', () => hwNames()],
  ];

  for (const [name, fn] of tasks) {
    const prev = await readPrev(name);
    try {
      const data = await fn();
      if (isEmpty(data)) throw new Error('empty result');
      await write(name, data);
    } catch (e) {
      // Purana data rakho — page kabhi khaali na dikhe.
      if (prev && !isEmpty(prev)) {
        status[name] = { ok: false, error: e.message, kept: 'previous' };
        console.warn(`  ↺ ${name}: ${e.message} — purana data rakha gaya`);
      } else {
        status[name] = { ok: false, error: e.message, kept: 'none' };
        console.error(`  ✗ ${name}: ${e.message}`);
      }
    }
  }

  const meta = {
    generated: new Date().toISOString(),
    schedule: 'Daily 06:00 Asia/Karachi (01:00 UTC)',
    status,
  };
  await write('meta', meta);
  console.log('\nJUGNU engine: cache written to', OUT);
}

main().catch((e) => {
  console.error('JUGNU engine failed:', e);
  process.exit(1);
});
