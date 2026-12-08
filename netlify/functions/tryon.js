'use strict';
/*
 * Netlify Function: POST /api/tryon (via redirect in netlify.toml).
 *
 * Same contract as the local Node server (app/server.js): validate garment
 * + size against the catalog, then run the request through the ONE adapter
 * seam (app/adapter/) — mock while no CLOTHSY_API_KEY is set, real once
 * the key arrives as a Netlify site env var. The key never reaches the
 * browser and is never committed.
 *
 * Response: the adapter result { mode, creditsUsed, latencyMs, renderSpec }.
 * Real-adapter stub error -> 501; anything else -> 500.
 */
const { createClothsyAdapter } = require('../../app/adapter/clothsyAdapter');
const DATA = require('../../app/public/data.js');

const adapter = createClothsyAdapter(process.env);

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'method tidak diizinkan' }) };
  }
  try {
    const body = JSON.parse(event.body || '{}');
    const garment = DATA.GARMENTS.find((g) => g.id === body.garmentId);
    if (!garment) {
      return { statusCode: 400, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'garmentId tidak dikenal' }) };
    }
    if (!garment.sizes[body.size]) {
      return { statusCode: 400, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'ukuran tidak tersedia untuk produk ini' }) };
    }
    const result = await adapter.tryOn({
      personRef: body.personRef === 'upload' ? 'upload' : 'sample',
      garmentId: garment.id,
      garmentImage: garment.image,
      size: body.size
    });
    return { statusCode: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(result) };
  } catch (err) {
    const status = err.code === 'CLOTHSY_NOT_IMPLEMENTED' ? 501 : 500;
    return { statusCode: status, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: err.message }) };
  }
};
