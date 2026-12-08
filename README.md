# PasUkuran

**The size-decision layer for fashion commerce** — built for
[HackTheFashion Global'26](https://hackthefashion-global-26.devpost.com/) (Track: Try-On Commerce).

Most fashion returns happen for one reason: the shopper picked the wrong size.
PasUkuran answers the one question that matters at that moment —
**"which size should I buy?"** — by combining a Clothsy AI virtual try-on with a
deterministic, explainable fit measurement.

## What it does

1. **Dual-Size Try-On Comparison** — the shopper picks a garment, provides their
   own photo (explicit consent required), and chooses **two sizes** (e.g. M vs L).
   Both try-on results render **side by side**, each labelled with its size, the
   render mode (MOCK / API), and the render latency.
2. **Fit Confidence Score (0–100)** — a pure, deterministic score computed from
   the garment's size chart versus the shopper's body measurements, per zone
   (chest, waist, shoulder, length). No LLM, no randomness: the same inputs
   always produce the same score, with a human-readable reason for every zone.
   - Per zone: `ease = garment − body` (cm). Ideal ease bands: chest 8–12,
     waist 6–10, shoulder 1–3, length 0–4.
   - Zone score: 100 inside the band; −6 points per cm outside it (floor 0).
   - Final score: weighted mean — chest 0.35 · waist 0.25 · shoulder 0.25 · length 0.15.
3. **Retailer Return-Risk Panel** — a separate tab with per-product/size return
   risk (clearly labelled demo data) and a **returns-savings calculator**
   (orders, return rate, size-related share, intervention effectiveness,
   cost per return → projected monthly/yearly savings).

The full loop in one page: catalog → size recommendation → dual try-on → decision.

## Run it

Zero dependencies — Node.js only:

```bash
node app/server.js        # http://localhost:4173  (set PORT to change)
```

- `GET /api/health` — adapter mode + app status.
- `POST /api/tryon` — the single try-on seam; all try-on calls go through the
  server-side adapter, never from the browser.
- Unit checks for the score: `node app/test/fitScore.test.js`
- Demo shortcuts: open with `#demo` (consent pre-checked, M-vs-L comparison
  auto-run), `#retailer`, or `#cara` in the URL.

## Deploy (Netlify)

Deploy prep is in place (`netlify.toml` + `netlify/functions/`):

- Static SPA published from `app/public`.
- `/api/health` and `/api/tryon` are served by serverless functions that reuse
  the exact same adapter seam (`app/adapter/`) as the local server — the SPA
  calls the same paths either way.
- When the Clothsy key arrives, set it as a Netlify site environment variable
  `CLOTHSY_API_KEY` (optional `CLOTHSY_API_BASE`); the functions flip to real
  mode with no code change. The key never appears in browser code or the repo.

Verified locally 8 Dec 2026: function handlers return byte-identical try-on
results to the local server (M → latency 988 ms, L → 1349 ms, mock mode,
0 credits); error paths 400 (unknown garment/size) and 405 (non-POST) correct.

## Try-on adapter & API key status

All Clothsy calls are isolated behind one server-side seam (`app/adapter/`):

- `clothsyAdapter.js` — factory/interface (the only integration point).
- `mockAdapter.js` — deterministic local stand-in (canvas composite with a
  size-labelled frame). **The app currently runs in mock mode** while we wait
  for our Clothsy API key to be issued.
- `realAdapter.js` — activates automatically when `CLOTHSY_API_KEY` is present
  in the **server** environment. Switching mock → real touches only this folder;
  the API key never reaches browser code and is never committed to this repo.

## Privacy & consent

- Try-on runs **only** on a photo the shopper uploads themselves, and the UI
  requires an explicit consent checkbox before any comparison can run.
- No photos of minors. Uploaded photos are used only to produce the try-on
  preview in the shopper's own session.

## Layout

```
app/
  server.js            static SPA + /api/health + /api/tryon
  adapter/             Clothsy adapter seam (mock + real)
  public/              SPA (3 tabs) + fitScore.js + data.js + assets/
  test/                fitScore unit checks
```

Built by Tusk Digital for HackTheFashion Global'26.
