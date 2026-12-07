'use strict';
/*
 * MockClothsyAdapter — deterministic local stand-in for the Clothsy try-on API.
 *
 * Spends ZERO API credits. Instead of a real render it returns a RENDER SPEC:
 * the client composites the garment over the person photo on a canvas, with a
 * per-size scale treatment and a size-labelled frame. The spec is a pure
 * function of the inputs (the "latency" is a stable hash of the inputs, not a
 * random number), so the whole demo is reproducible.
 */
const SCALE_BY_SIZE = { XS: 0.94, S: 0.97, M: 1.0, L: 1.04, XL: 1.08 };
const FRAME_BY_SIZE = { XS: '#8a6d3b', S: '#2e7d6b', M: '#0f766e', L: '#b45309', XL: '#9d2c2c' };

function stableHash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h;
}

class MockClothsyAdapter {
  constructor() { this.mode = 'mock'; }

  /**
   * @param {{personRef:string, garmentId:string, garmentImage:string, size:string}} req
   * @returns {Promise<{mode:string, creditsUsed:number, latencyMs:number, renderSpec:Object}>}
   */
  async tryOn(req) {
    const size = String(req.size || 'M').toUpperCase();
    const scale = SCALE_BY_SIZE[size] || 1.0;
    // Deterministic pseudo-latency in the 900..1600 ms band (hash of inputs, never random).
    const latencyMs = 900 + (stableHash(req.garmentId + '|' + size + '|' + req.personRef) % 700);
    return {
      mode: 'mock',
      creditsUsed: 0,
      latencyMs,
      renderSpec: {
        personRef: req.personRef,          // 'sample' or 'upload' (client resolves the actual image)
        garmentImage: req.garmentImage,    // URL of the garment asset
        size,
        scale,                             // garment overlay width multiplier for this size
        frameColor: FRAME_BY_SIZE[size] || '#0f766e',
        label: 'Ukuran ' + size + ' \u00b7 MOCK'
      }
    };
  }
}

module.exports = { MockClothsyAdapter, SCALE_BY_SIZE };
