# JUGNU — Auto-Update Engine

**Sab kuch chamakta hai. Ek hi page, khud-ba-khud.**

Yeh folder JUGNU ka zero-budget automation engine hai. **Koi server nahi, koi
database nahi, koi paid API nahi** — sirf free RSS feeds, hamariweb ke public
pages aur free public APIs. Roz subah **6:00 AM (Pakistan time)** khud chalta hai.

---

## Yeh kya karta hai

| Collector | Source (sab free) | Output |
|---|---|---|
| `news` | Dawn, Geo, Tribune, BBC World, Al Jazeera (RSS) | `data/news.json` |
| `urdu` | BBC Urdu, Express Urdu, ARY Urdu (RSS) | `data/urdu.json` |
| `rates` → gold | **hamariweb.com** gold rate page (24K/22K/21K, tola + 10g) | `data/rates.json` |
| `rates` → silver | **hamariweb.com** silver rate page | `data/rates.json` |
| `rates` → fuel | **hamariweb.com** petrol/diesel/kerosene page | `data/rates.json` |
| `rates` → forex | **hamariweb.com** USD/PKR + open.er-api.com (baaki currencies) | `data/rates.json` |
| `rates` → crypto | **hamariweb.com** PKR rates + CoinGecko (USD + 24h change) | `data/rates.json` |
| `rates` → PSX | psx.com.pk public indices page | `data/rates.json` |
| `cricket` | TheSportsDB (free test key `123`) | `data/cricket.json` |
| `pulse` | Aladhan (namaz + Hijri) + Open-Meteo (mausam) — 12 shehr | `data/pulse.json` |
| `jobs` | Jobicy public jobs API | `data/jobs.json` |
| `recipes` | **hamariweb.com** Urdu recipes | `data/recipes.json` |
| `poetry` | **hamariweb.com** Urdu poetry | `data/poetry.json` |
| `names` | **hamariweb.com** Muslim boys + girls names | `data/names.json` |

Har news item jiski apni image nahi hoti, usko uska **og:image** khud lag jata hai
(free Microlink API se).

### "Purana data rakho" rule
Agar koi source fail ho jaye (site down, API limit, network), engine **us file ko
chhedta hi nahi** — purana JSON waisa hi rehta hai. `meta.json` mein likha hota
hai kaunsa source fail hua aur purana data rakha gaya. **Page kabhi khaali nahi
dikhta.**

---

## Local par chalana

```bash
cd engine
node scripts/fetch.mjs
```

Bas. Koi `npm install` nahi — Node 20+ mein `fetch` built-in hai.
Output `data/` folder mein jata hai (page ke saath, `index.html` ke bagal mein).

---

## ⭐ GitHub par live karna — step by step (Roman Urdu)

**Ek dafa ka kaam, phir hamesha khud chalega.**

### 1. GitHub account
[github.com](https://github.com) par free account banayein (agar nahi hai).

### 2. Naya repository banayein
- Top-right **+** → **New repository**
- Naam: `jugnu` (ya jo pasand ho)
- **Public** rakhein (GitHub Actions public repo par bilkul free hai)
- **Create repository** dabayein

### 3. Files upload karein
Sab se aasan tareeqa — GitHub ki website se:
- Repository khol kar **Add file → Upload files**
- Apne computer se yeh cheezein upload karein:
  - `index.html`
  - `images/` folder (agar hai)
  - `data/` folder (engine ka output — pehli dafa local run kar ke bana lein)
  - `engine/` folder ka **poora** content — lekin dhyaan rakhein ke
    `engine/.github/workflows/refresh.yml` bhi jaye
- **Commit changes** dabayein

> **Zaroori:** `.github` folder ka naam dot se shuru hota hai. Windows/Mac par
> yeh chhupa hua ho sakta hai. Agar upload mein na aaye to GitHub par
> **Add file → Create new file** se path likhein:
> `.github/workflows/refresh.yml` aur uska content paste kar dein.

### 4. Actions on karein
- Repository → **Settings** → **Actions** → **General**
- **Allow all actions and reusable workflows** select karein → **Save**

### 5. Ek dafa haath se test karein
- Repository → **Actions** tab
- Left side **JUGNU daily refresh (6:00 AM PKT)** par click
- Right side **Run workflow** → **Run workflow**
- 1–2 minute mein green tick aa jaye ga, aur `data/` folder mein taaza JSON
  commit ho jaye ga

### 6. Site free par live karein
Do aasan raste:

**A) GitHub Pages (sab se aasan, bilkul free)**
- Settings → **Pages**
- Source: **Deploy from a branch** → Branch: `main` → folder: `/ (root)` → **Save**
- 1–2 minute baad aapka link: `https://<aapka-naam>.github.io/jugnu/`

**B) Vercel (behtar speed, free)**
- [vercel.com](https://vercel.com) par GitHub se sign in karein
- **Add New → Project** → apni `jugnu` repo import karein
- Framework: **Other**, Root: `./` → **Deploy**
- Link milega: `https://jugnu-xxxx.vercel.app`

> **Note:** Vercel par cron bhi set hai (`vercel.json`), lekin Vercel ka
> filesystem read-only hai — woh `data/*.json` ko permanently update nahi kar
> sakta. **Asli daily update GitHub Actions hi karta hai**, jo JSON ko repo mein
> commit karta hai. Isi liye GitHub Actions ko on rakhna zaroori hai.

---

## 6:00 AM ka waqt badalna

GitHub Actions **UTC** mein chalta hai. Pakistan = **UTC+5** (koi daylight
saving nahi). Is liye:

| Pakistan time | UTC | cron line |
|---|---|---|
| 06:00 AM | 01:00 | `0 1 * * *` |
| 05:00 AM | 00:00 | `0 0 * * *` |
| 07:30 AM | 02:30 | `30 2 * * *` |
| 09:00 AM | 04:00 | `0 4 * * *` |
| 12:00 PM | 07:00 | `0 7 * * *` |
| 12:00 AM (raat) | 19:00 (pichhla din) | `0 19 * * *` |

**Kahan badalna hai:** file `.github/workflows/refresh.yml`, line:

```yaml
on:
  schedule:
    - cron: '0 1 * * *'      # <-- sirf yeh line badlein
```

GitHub par seedha edit karne ke liye: repo → file khol kar pencil ✏️ icon →
line badlein → **Commit changes**.

> **Yaad rakhein:** GitHub ka cron kabhi kabhi 5–15 minute late chalta hai
> (unka scheduler busy hota hai). Yeh normal hai — data phir bhi roz aa jata hai.

---

## Page naya data kaise dikhata hai

1. Page khulte hi `data/*.json` (engine ka snapshot) load hota hai — **turant**
   kuch nazar aata hai, koi khaali screen nahi.
2. Uske foran baad live APIs chalti hain aur jo taaza mile woh snapshot ko
   refine kar deta hai.
3. Header mein **`⟳ 3h pehle`** jaisa pill batata hai data kab update hua
   (hover karein to poori date/time). 30 ghante se purana ho to woh amber ho
   jata hai.
4. Page khula rehne par har **60 second** refresh hota hai.

---

## Sach baatein (honest notes)

- **hamariweb Cloudflare ke peeche hai.** Seedha `fetch` challenge page deta
  hai, is liye engine free `r.jina.ai` reader se page render karwata hai. Yeh
  free hai, lekin agar woh service down ho to us din hamariweb wale numbers
  purane reh jate hain (baaki sab chalta rehta hai).
- **PSX** ka koi free JSON API nahi. Public indices page parse hota hai; fail
  hone par purana snapshot rehta hai.
- **LPG** ka rate hamariweb ke petrol page par nahi hota — woh snapshot hai aur
  page par "snapshot" likha hai.
- **Mobile aur car prices** curated snapshots hain (hamariweb ka mobile price
  page ab `410 Gone` deta hai), page par labelled hain.
- Yeh engine sirf public feeds padhta hai aur JSON likhta hai. Koi email nahi
  bhejta, koi paisa nahi leta, koi user data store nahi karta.
