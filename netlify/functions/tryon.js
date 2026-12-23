'use strict';
/*
 * Netlify Function: /api/tryon (via redirect in netlify.toml).
 *
 * Same contract as the local Node server (app/server.js), via the shared
 * helper app/adapter/tryonRequest.js:
 *   POST -> adapter.startTryOn()  (mock: success seketika; real: pending)
 *   GET ?id=.. -> adapter.getTryOn() (klien polling status try-on asli)
 *
 * Polling di klien disengaja: try-on asli bisa ~30 detik, melebihi timeout
 * fungsi serverless bila ditunggu dalam satu request.
 *
 * CLOTHSY_API_KEY lives ONLY as a Netlify site env var — never in browser
 * code, never committed. Without it the function runs the mock adapter and
 * spends zero credits. Finished real try-ons (1 credit each) are recorded
 * by adapter/creditLog.js as structured CLOTHSY_CREDIT_USED log lines
 * (function filesystem is ephemeral) for manual reconciliation into
 * KREDIT_LOG.md. Also set PASUKURAN_PUBLIC_ORIGIN to the deployed origin so
 * garment/sample photo URLs resolve for the real API.
 */
const { createClothsyAdapter } = require('../../app/adapter/clothsyAdapter');
const { handleTryonPost, handleTryonGet, errorStatus } = require('../../app/adapter/tryonRequest');

const adapter = createClothsyAdapter(process.env);

function json(statusCode, obj) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(obj)
  };
}

exports.handler = async (event) => {
  try {
    if (event.httpMethod === 'POST') {
      const body = JSON.parse(event.body || '{}');
      return json(200, await handleTryonPost(adapter, body, process.env));
    }
    if (event.httpMethod === 'GET') {
      return json(200, await handleTryonGet(adapter, event.queryStringParameters || {}));
    }
    return json(405, { error: 'method tidak diizinkan' });
  } catch (err) {
    return json(errorStatus(err), { error: err.message, code: err.code || null });
  }
};
