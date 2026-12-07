'use strict';
/*
 * RealClothsyAdapter — STUB for the real Clothsy AI try-on API.
 *
 * Activated automatically when CLOTHSY_API_KEY is present in the environment
 * (see clothsyAdapter.js factory). The API key must NEVER appear in browser
 * code or a public repo: this class only ever runs server-side.
 *
 * When the key arrives (<=24h after the form on the hackathon page), the ONLY
 * change needed is implementing the HTTP call inside tryOn() below against
 * the Clothsy quickstart (https://clothsyai.fabricvton.com/docs/api/).
 * Everything else in the app talks to the adapter interface and stays as-is.
 *
 * CREDIT BUDGET (hard rule, Mad 8 Dec 2026 — see PLAN.md + KREDIT_LOG.md):
 * max 15-20 of the 100 credits for our testing + demo recording; 80+ are
 * reserved for judge testing. Every real call must be logged in KREDIT_LOG.md.
 */
class RealClothsyAdapter {
  constructor(apiKey) {
    this.mode = 'real';
    this.apiKey = apiKey;
    this.baseUrl = process.env.CLOTHSY_API_BASE || 'https://clothsyai.fabricvton.com';
  }

  async tryOn(/* req */) {
    // TODO(clothsy-key): implement the real try-on call here when the key arrives.
    // Expected shape: POST person image + garment image -> rendered image URL,
    // then return { mode:'real', creditsUsed:1, latencyMs:<measured>, renderSpec:{ imageUrl } }.
    const err = new Error(
      'RealClothsyAdapter is a stub: CLOTHSY_API_KEY is set but the real Clothsy call is not implemented yet. ' +
      'Unset CLOTHSY_API_KEY to run in mock mode.'
    );
    err.code = 'CLOTHSY_NOT_IMPLEMENTED';
    throw err;
  }
}

module.exports = { RealClothsyAdapter };
