'use strict';
/*
 * PasUkuran — zero-dependency Node server.
 * Run:  node app/server.js        (PORT env optional, default 4173)
 *
 * Serves the SPA from public/ and exposes:
 *   GET  /api/health        -> { ok, mode }   (mode = 'mock' | 'real')
 *   POST /api/tryon         -> adapter.startTryOn() (mock: success seketika;
 *                              real: pending + tryonId, klien yang polling)
 *        body: { personRef:'sample'|'upload', garmentId, size, consent:true,
 *                personPhotoDataUrl?, personImageId? }
 *   GET  /api/tryon?id=..   -> adapter.getTryOn() (status try-on asli)
 *
 * The Clothsy API key lives ONLY here, via env CLOTHSY_API_KEY — never in
 * browser code (see adapter/clothsyAdapter.js). Without the key the app runs
 * in mock mode and spends zero credits. Credit usage is recorded via
 * adapter/creditLog.js (set CLOTHSY_CREDIT_LOG_PATH to append KREDIT_LOG.md).
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { createClothsyAdapter } = require('./adapter/clothsyAdapter');
const { handleTryonPost, handleTryonGet, errorStatus } = require('./adapter/tryonRequest');

const PUBLIC_DIR = path.join(__dirname, 'public');
const PORT = process.env.PORT || 4173;
const adapter = createClothsyAdapter(process.env);
// Foto orang (JPEG/PNG <=4 MB) dikirim sebagai data URL base64 (~5,5 MB).
const MAX_BODY_BYTES = 8 * 1024 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg'
};

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (url.pathname === '/api/health') {
    return sendJson(res, 200, { ok: true, mode: adapter.mode, app: 'PasUkuran' });
  }

  if (url.pathname === '/api/tryon' && req.method === 'GET') {
    handleTryonGet(adapter, Object.fromEntries(url.searchParams))
      .then(result => sendJson(res, 200, result))
      .catch(err => sendJson(res, errorStatus(err), { error: err.message, code: err.code || null }));
    return;
  }

  if (url.pathname === '/api/tryon' && req.method === 'POST') {
    let raw = '';
    let tooBig = false;
    req.on('data', c => {
      raw += c;
      if (raw.length > MAX_BODY_BYTES) { tooBig = true; req.destroy(); }
    });
    req.on('end', async () => {
      if (tooBig) return;
      try {
        const body = JSON.parse(raw || '{}');
        const result = await handleTryonPost(adapter, body, process.env);
        return sendJson(res, 200, result);
      } catch (err) {
        return sendJson(res, errorStatus(err), { error: err.message, code: err.code || null });
      }
    });
    return;
  }

  // Static files (with path traversal guard).
  let rel = url.pathname === '/' ? '/index.html' : url.pathname;
  const filePath = path.join(PUBLIC_DIR, path.normalize(rel));
  if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(filePath, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    res.end(buf);
  });
});

server.listen(PORT, () => {
  console.log('PasUkuran running at http://localhost:' + PORT + ' (adapter mode: ' + adapter.mode + ')');
});
