'use strict';
/*
 * ClothsyAdapter factory — the single seam between PasUkuran and Clothsy.
 *
 * Interface (both implementations):
 *   startTryOn(req) -> Promise<{ mode, status, tryonId, personImageId,
 *                                creditsUsed, latencyMs?, renderSpec? }>
 *   getTryOn(id, ctx) -> Promise<{ mode, status, creditsUsed, latencyMs?,
 *                                  renderSpec?, message? }>
 *   tryOn(req) -> Promise<{ mode, creditsUsed, latencyMs, renderSpec }>
 *   req = { personRef, garmentId, garmentTitle, garmentImage,
 *           garmentImageUrl, size, consent, personPhoto?, personImageId?,
 *           personImageUrl? }
 *
 * Selection rule: CLOTHSY_API_KEY present in env -> RealClothsyAdapter
 * (key read ONLY from env, server-side only), otherwise MockClothsyAdapter.
 * No silent fallback: with a key set, real API failures surface as errors.
 * Swapping mock -> real touches ONLY this folder + env; no UI/scoring changes.
 *
 * Credit accounting: every finished real try-on (1 credit) is recorded via
 * creditLog (file when CLOTHSY_CREDIT_LOG_PATH is set, structured console
 * line otherwise). See PLAN.md credit budget + KREDIT_LOG.md.
 */
const { MockClothsyAdapter } = require('./mockAdapter');
const { RealClothsyAdapter } = require('./realAdapter');
const { createCreditLogger } = require('./creditLog');

function createClothsyAdapter(env, opts) {
  const e = env || process.env;
  const key = e.CLOTHSY_API_KEY;
  if (key && key.trim()) {
    const o = Object.assign({}, opts);
    if (!o.onCreditUsed) o.onCreditUsed = createCreditLogger({ env: e });
    return new RealClothsyAdapter(key.trim(), o);
  }
  return new MockClothsyAdapter();
}

module.exports = { createClothsyAdapter };
