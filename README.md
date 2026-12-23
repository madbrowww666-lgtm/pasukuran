# PasUkuran — Stop Bracketing. Buy One Size, Once.

**Live demo:** https://pasukuran.netlify.app · HackTheFashion Global'26 · Try-On Commerce · Clothsy AI

24.4% of online apparel orders come back (Coresight). 53% of retailers name size/fit the #1
return reason. 26% of apparel/footwear purchases contain a bracketed item — buy M and L,
return one (NRF/Happy Returns). PasUkuran attacks bracketing directly.

## The Size Duel
Both candidate sizes try on your photo via the **Clothsy AI try-on API** (exactly 2 calls per
decision), while a **deterministic Fit Confidence Score** cross-examines every centimetre:
ease bands per zone (chest 8–12, waist 6–10, shoulder 1–3, length 0–4 cm), −6 pts/cm outside,
weights .35/.25/.25/.15 — adjusted for fit preference (slim/regular/relaxed), fabric stretch,
and wash shrinkage. Same inputs → same verdict, forever. Every lost point names its zone.

Plus: **Favourite-Shirt Anchor** (garment-vs-garment for people who don't know their cm),
**Bracket Tax** calculator, **Size Passport** (US/EU/UK/Asia + downloadable card),
**Retailer War Room** (return-risk heatmap, what-if projection, CSV export),
**voice verdict + high-contrast + big-text** accessibility, and an explicit **AI Guardrails**
panel (consent, 18+, AI-generated labelling, no silent fallback, credit budget).

## Run it
```bash
node app/server.js          # http://localhost:4173 — mock mode, 0 credits
CLOTHSY_API_KEY=... node app/server.js   # real Clothsy mode (key server-side only)
node app/test/fit.test.js && node app/test/realAdapter.test.js
```
Zero dependencies. Deploy: Netlify static + serverless functions (`netlify.toml`),
reusing the exact same adapter seam (`app/adapter/`): `POST /images` → `POST /tryons`
(Idempotency-Key + consent) → client polling. Credit discipline: max 15–20 of 100 credits
for our testing/demo, 80+ reserved for judges; every finished try-on is credit-logged.
Demo product/model photos are AI-generated and labelled in the UI.
