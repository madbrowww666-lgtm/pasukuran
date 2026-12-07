# PasUkuran — app

Dual-Size Try-On Comparison + Fit Confidence Score + Retailer Return-Risk Panel.
HackTheFashion Global'26 (Devpost), Track: Try-On Commerce. Concept locked by Mad, 8 Dec 2026 (see ../PLAN.md).

## Run (one command, zero dependencies — Node only)

```
node app/server.js          # http://localhost:4173  (PORT env to change)
```

## Modes

- **Mock (default):** no `CLOTHSY_API_KEY` in env → `MockClothsyAdapter`.
  Deterministic local stand-in (canvas composite, size-labelled frame), 0 credits spent.
- **Real:** set `CLOTHSY_API_KEY` in the server environment → `RealClothsyAdapter`
  (stub until the key arrives; the real HTTP call is implemented inside
  `adapter/realAdapter.js` only — nothing else changes).

## Layout

- `server.js` — static SPA + `GET /api/health` + `POST /api/tryon` (the only try-on seam).
- `adapter/` — `clothsyAdapter.js` (factory/interface), `mockAdapter.js`, `realAdapter.js`.
- `public/` — SPA: `index.html`, `styles.css`, `app.js`, plus shared modules
  `fitScore.js` (deterministic Fit Confidence Score) and `data.js` (catalog + retailer demo data),
  and `assets/` (sample person + garment SVGs).
- `test/fitScore.test.js` — unit checks: `node app/test/fitScore.test.js`.

## Demo affordances (URL hashes)

- `#demo` — shopper tab with consent pre-checked and the M-vs-L comparison auto-run (for QC + demo recording).
- `#retailer` / `#cara` — open directly on those tabs.

## Credit budget (hard rule)

100 Clothsy credits total; max 15–20 for our testing + demo recording; 80+ reserved
for judges. Every spend is logged in `../KREDIT_LOG.md`. Mock mode spends nothing.
