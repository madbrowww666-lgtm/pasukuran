'use strict';
/*
 * ClothsyAdapter factory — the single seam between PasUkuran and Clothsy.
 *
 * Interface (both implementations):
 *   tryOn({ personRef, garmentId, garmentImage, size })
 *     -> Promise<{ mode, creditsUsed, latencyMs, renderSpec }>
 *
 * Selection rule: CLOTHSY_API_KEY present in env -> RealClothsyAdapter,
 * otherwise MockClothsyAdapter. Swapping mock -> real touches ONLY this
 * folder; no UI or scoring code changes.
 */
const { MockClothsyAdapter } = require('./mockAdapter');
const { RealClothsyAdapter } = require('./realAdapter');

function createClothsyAdapter(env) {
  const key = (env || process.env).CLOTHSY_API_KEY;
  if (key && key.trim()) return new RealClothsyAdapter(key.trim());
  return new MockClothsyAdapter();
}

module.exports = { createClothsyAdapter };
