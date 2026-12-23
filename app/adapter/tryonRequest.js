'use strict';
/*
 * tryonRequest — logika bersama endpoint /api/tryon untuk server lokal
 * (app/server.js) dan Netlify Function (netlify/functions/tryon.js),
 * supaya kontraknya tidak pernah menyimpang.
 *
 * POST /api/tryon  body { personRef:'sample'|'upload', garmentId, size,
 *                         consent:true, personPhotoDataUrl?, personImageId? }
 *   -> adapter.startTryOn()  (mock: langsung success; real: pending + id)
 * GET  /api/tryon?id=<tryonId>&garmentId=..&size=..
 *   -> adapter.getTryOn()    (polling status try-on asli)
 *
 * Foto orang dikirim klien sebagai data URL JPEG/PNG (sudah di-re-encode di
 * browser, maks ~1600px) dan diteruskan server ke POST /images Clothsy.
 * Foto produk mode asli butuh URL HTTPS publik JPEG/PNG: garment.photoUrl,
 * atau PASUKURAN_PUBLIC_ORIGIN + garment.photoPath. Foto model contoh mode
 * asli: PASUKURAN_SAMPLE_PERSON_URL, atau origin + /assets/person.jpg.
 */
const DATA = require('../public/data.js');

function httpError(status, message, code) {
  const err = new Error(message);
  err.httpStatus = status;
  if (code) err.code = code;
  return err;
}

function decodePhotoDataUrl(dataUrl) {
  const m = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) {
    throw httpError(400, 'Foto harus JPEG atau PNG (data URL base64).', 'UNSUPPORTED_IMAGE');
  }
  const bytes = Buffer.from(m[2], 'base64');
  if (bytes.length > 4 * 1024 * 1024) {
    throw httpError(413, 'Foto lebih besar dari 4 MB. Perkecil foto lalu coba lagi.', 'IMAGE_TOO_LARGE');
  }
  return { bytes, contentType: m[1] };
}

function resolveGarmentImageUrl(garment, env) {
  if (garment.photoUrl) return garment.photoUrl;
  const origin = (env.PASUKURAN_PUBLIC_ORIGIN || 'https://pasukuran.netlify.app').replace(/\/+$/, '');
  if (origin && garment.photoPath) return origin + garment.photoPath;
  return null;
}

function resolveSamplePersonUrl(env) {
  if (env.PASUKURAN_SAMPLE_PERSON_URL) return env.PASUKURAN_SAMPLE_PERSON_URL;
  const origin = (env.PASUKURAN_PUBLIC_ORIGIN || 'https://pasukuran.netlify.app').replace(/\/+$/, '');
  return origin ? origin + '/assets/person.jpg' : null;
}

/** Validasi body POST -> req adapter. Melempar error ber-httpStatus. */
function buildStartRequest(body, env) {
  const b = body || {};
  const garment = DATA.GARMENTS.find(g => g.id === b.garmentId);
  if (!garment) throw httpError(400, 'garmentId tidak dikenal');
  if (!garment.sizes[b.size]) throw httpError(400, 'ukuran tidak tersedia untuk produk ini');
  if (b.consent !== true) {
    throw httpError(403,
      'Persetujuan foto belum diberikan, try-on tidak dijalankan.', 'CONSENT_REQUIRED');
  }
  const personRef = b.personRef === 'upload' ? 'upload' : 'sample';
  const req = {
    personRef,
    garmentId: garment.id,
    garmentTitle: garment.name,
    garmentImage: garment.image,
    garmentImageUrl: resolveGarmentImageUrl(garment, env),
    size: b.size,
    consent: true
  };
  if (b.personImageId) req.personImageId = String(b.personImageId);
  if (personRef === 'upload' && b.personPhotoDataUrl && !req.personImageId) {
    req.personPhoto = decodePhotoDataUrl(b.personPhotoDataUrl);
  }
  if (personRef === 'sample') {
    req.personImageUrl = resolveSamplePersonUrl(env);
  }
  return req;
}

async function handleTryonPost(adapter, body, env) {
  const req = buildStartRequest(body, env || process.env);
  return adapter.startTryOn(req);
}

async function handleTryonGet(adapter, query) {
  const q = query || {};
  if (!q.id) throw httpError(400, 'parameter id try-on wajib ada');
  return adapter.getTryOn(String(q.id), { garmentId: q.garmentId, size: q.size });
}

function errorStatus(err) {
  if (err && err.httpStatus) return err.httpStatus;
  return 500;
}

module.exports = {
  buildStartRequest, handleTryonPost, handleTryonGet, errorStatus,
  decodePhotoDataUrl, resolveGarmentImageUrl, resolveSamplePersonUrl
};
