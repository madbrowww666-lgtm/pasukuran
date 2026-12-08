'use strict';
/*
 * Netlify Function: GET /api/health (via redirect in netlify.toml).
 * Same payload as the local Node server: { ok, mode, app }.
 */
const { createClothsyAdapter } = require('../../app/adapter/clothsyAdapter');

const adapter = createClothsyAdapter(process.env);

exports.handler = async () => ({
  statusCode: 200,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ ok: true, mode: adapter.mode, app: 'PasUkuran' })
});
