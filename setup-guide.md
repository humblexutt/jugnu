# JUGNU — Auto-Update Engine Setup Guide
### Roz subah 6:00 AM (Pakistan time) khud update — zero budget

---

## Yeh kya bana hai

| Cheez | Kahan |
|---|---|
| Site | `index.html` (JUGNU v5) |
| Engine | `engine/scripts/fetch.mjs` |
| Daily cron | `engine/.github/workflows/refresh.yml` |
| Data cache | `data/*.json` (10 files) |
| Poori tafseel | `engine/README.md` |

Engine har roz chalta hai aur `data/` folder mein taaza JSON likhta hai. Page
khulte hi woh JSON load karta hai, phir live APIs se refine karta hai. Header
par **`⟳ 3h pehle`** pill batata hai data kab update hua.

---

## Step 1 — GitHub account

[github.com](https://github.com) par free account banayein (agar nahi hai).

## Step 2 — Naya repository

- Top-right **+** → **New repository**
- Naam: `jugnu`
- **Public** rakhein (public repo par Actions bilkul free hai)
- **Create repository**

## Step 3 — Files upload karein

Repository mein **Add file → Upload files** se yeh sab:

```
index.html
images/            (agar hai)
data/              (10 json files)
engine/            (poora folder)
```

> **Zaroori:** `engine/.github/workflows/refresh.yml` bhi jana chahiye.
> `.github` folder chhupa hua hota hai (dot se shuru). Agar upload mein na aaye:
> **Add file → Create new file** → path likhein
> `engine/.github/workflows/refresh.yml` → content paste → commit.

## Step 4 — Actions on karein

**Settings → Actions → General → Allow all actions → Save**

## Step 5 — Ek dafa haath se test

**Actions** tab → left side **JUGNU daily refresh (6:00 AM PKT)** →
**Run workflow** → **Run workflow**

1–2 minute mein green tick. `data/` folder mein taaza JSON commit ho jaye ga.

## Step 6 — Site free par live karein

**A) GitHub Pages (sab se aasan)**
Settings → **Pages** → Source: *Deploy from a branch* → Branch `main`, folder `/ (root)` → **Save**
Link: `https://<aapka-naam>.github.io/jugnu/`

**B) Vercel (behtar speed)**
[vercel.com](https://vercel.com) → GitHub se sign in → **Add New → Project** →
repo import → Framework **Other** → **Deploy**

> Vercel par cron bhi set hai, lekin Vercel ka filesystem read-only hai — woh
> `data/*.json` permanently update nahi kar sakta. **Asli daily update GitHub
> Actions hi karta hai.** Isi liye Actions on rakhna zaroori hai.

---

## 6:00 AM ka waqt badalna

GitHub Actions **UTC** mein chalta hai. Pakistan = **UTC+5** (koi DST nahi).

| Pakistan | UTC | cron |
|---|---|---|
| 06:00 AM | 01:00 | `0 1 * * *` |
| 05:00 AM | 00:00 | `0 0 * * *` |
| 07:30 AM | 02:30 | `30 2 * * *` |
| 09:00 AM | 04:00 | `0 4 * * *` |
| 12:00 PM | 07:00 | `0 7 * * *` |
| 12:00 AM | 19:00 (pichhla din) | `0 19 * * *` |

**Kahan:** `engine/.github/workflows/refresh.yml`, sirf yeh line:

```yaml
on:
  schedule:
    - cron: '0 1 * * *'      # <-- yahan naya waqt
```

GitHub par: file khol kar pencil ✏️ → line badlein → **Commit changes**.

> GitHub ka cron 5–15 minute late chal sakta hai (unka scheduler busy hota hai).
> Yeh normal hai — data phir bhi roz aa jata hai.

---

## Data kahan se aata hai

| Section | Source |
|---|---|
| Gold 24K/22K/21K, Silver | **hamariweb.com** (Pakistan sarafa rate) |
| Petrol, Diesel, High-Octane, Kerosene, Light Diesel | **hamariweb.com** |
| USD/PKR | **hamariweb.com** |
| Crypto PKR | **hamariweb.com** + CoinGecko (USD + 24h) |
| Baaki currencies | open.er-api.com |
| PSX KSE-100 + movers | psx.com.pk |
| Namaz + Hijri | Aladhan |
| Mausam | Open-Meteo |
| Cricket | TheSportsDB |
| News (EN + Urdu) | Dawn, Geo, Tribune, BBC, Al Jazeera, Express, ARY |
| Jobs | Jobicy |
| Recipes, Poetry, Baby Names | **hamariweb.com** |

---

## "Purana data rakho" rule (tested)

Agar koi source fail ho jaye, engine us file ko **chhedta hi nahi**. `meta.json`
mein likha hota hai:

```json
"recipes": { "ok": false, "error": "…", "kept": "previous" }
```

Maine yeh test kiya — hamariweb ko jaan boojh kar band kiya, aur `recipes.json`
ke 12 items, gold rate aur fuel rate sab **jaisa tha waisa hi** raha. Page
khaali nahi hua.

---

## Sach baatein

- **hamariweb Cloudflare ke peeche hai** — seedha fetch challenge page deta hai.
  Engine free `r.jina.ai` reader se page render karwata hai. Woh service down ho
  to us din hamariweb wale numbers purane rehte hain (baaki sab chalta rehta hai).
- **PSX** ka free JSON API nahi — public page parse hota hai.
- **LPG** ka rate hamariweb ke petrol page par nahi — snapshot hai, page par
  "snapshot" likha hai.
- **Mobile/car prices** curated snapshots hain (hamariweb ka mobile price page
  ab `410 Gone` deta hai), page par labelled.
- Engine sirf public feeds padhta hai aur JSON likhta hai — koi email nahi
  bhejta, koi paisa nahi leta, koi user data store nahi karta.
