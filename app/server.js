'use strict';
/*
 * PasUkuran — zero-dependency Node server.
 * Run:  node app/server.js        (PORT env optional, default 4173)
 *
 * Serves the SPA from public/ and exposes:
 *   GET  /api/health  -> { ok, mode }            (mode = 'mock' | 'real')
 *   POST /api/tryon   -> ClothsyAdapter.tryOn()  (the ONLY try-on seam)
 *        body: { personRef: 'sample'|'upload', garmentId, size }
 *
 * The Clothsy API key (when it arrives) lives ONLY here, via env
 * CLOTHSY_API_KEY — never in browser code (see adapter/clothsyAdapter.js).
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { createClothsyAdapter } = require('./adapter/clothsyAdapter');
const DATA = require('./public/data.js');

const PUBLIC_DIR = path.join(__dirname, 'public');
const PORT = process.env.PORT || 4173;
const adapter = createClothsyAdapter(process.env);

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

  if (url.pathname === '/api/tryon' && req.method === 'POST') {
    let raw = '';
    req.on('data', c => { raw += c; if (raw.length > 1e5) req.destroy(); });
    req.on('end', async () => {
      try {
        const body = JSON.parse(raw || '{}');
        const garment = DATA.GARMENTS.find(g => g.id === body.garmentId);
        if (!garment) return sendJson(res, 400, { error: 'garmentId tidak dikenal' });
        if (!garment.sizes[body.size]) return sendJson(res, 400, { error: 'ukuran tidak tersedia untuk produk ini' });
        const result = await adapter.tryOn({
          personRef: body.personRef === 'upload' ? 'upload' : 'sample',
          garmentId: garment.id,
          garmentImage: garment.image,
          size: body.size
        });
        return sendJson(res, 200, result);
      } catch (err) {
        return sendJson(res, err.code === 'CLOTHSY_NOT_IMPLEMENTED' ? 501 : 500, { error: err.message });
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
