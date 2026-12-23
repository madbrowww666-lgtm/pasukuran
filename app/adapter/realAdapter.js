'use strict';
/*
 * RealClothsyAdapter — integrasi ASLI Clothsy AI try-on API.
 *
 * Diaktifkan otomatis bila CLOTHSY_API_KEY ada di environment (lihat
 * clothsyAdapter.js). Kunci HANYA dibaca dari env, HANYA dipakai server-side,
 * tidak pernah dikirim ke browser / ditulis ke berkas / dicetak ke log.
 *
 * Alur API (docs resmi https://clothsyai.fabricvton.com/docs/api/):
 *   1. POST /images        upload foto orang (multipart, GRATIS) -> { id }
 *   2. POST /tryons        mulai try-on (Idempotency-Key wajib, consent:true)
 *                          -> 202 { id, status:'pending', pollUrl }
 *   3. GET  /tryons/{id}   poll tiap 2–3 dtk -> success { resultUrl } |
 *                          failed { message } (kredit di-refund otomatis)
 * Base: https://api.clothsyai.fabricvton.com/api/v1, auth Bearer.
 * 1 kredit per try-on SELESAI. Error JSON { error, code } — cabang di `code`.
 *
 * Dua cara pakai:
 *  - startTryOn(req) + getTryOn(id): klien yang polling. Ini jalur deploy
 *    (Netlify Functions punya timeout pendek; polling di klien aman).
 *  - tryOn(req): start + poll sampai selesai di server (server lokal / tes).
 *
 * ANGGARAN KREDIT (aturan keras Mad, 8 Des 2026 — PLAN.md + KREDIT_LOG.md):
 * maks 15–20 dari 100 kredit untuk uji + demo; 80+ cadangan juri. Setiap
 * try-on selesai dicatat lewat hook onCreditUsed (lihat creditLog.js).
 * Adapter ini TIDAK PERNAH jatuh diam-diam ke mock: tanpa kunci factory
 * memilih mock; dengan kunci, kegagalan API dilaporkan jujur sebagai error.
 */
const crypto = require('crypto');

const DEFAULT_BASE_URL = 'https://api.clothsyai.fabricvton.com/api/v1';
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const FRAME_BY_SIZE = { XS: '#8a6d3b', S: '#2e7d6b', M: '#0f766e', L: '#b45309', XL: '#9d2c2c' };
const RETRYABLE_STATUS = new Set([429, 500, 502, 503]);

/* Pesan jujur berbahasa Indonesia per kode error API (docs: Errors & limits).
 * Pesan asli API tetap disimpan di err.apiError untuk debugging server. */
const ERROR_MESSAGES = {
  INVALID_API_KEY: 'Kunci API Clothsy ditolak server (tidak valid/dicabut). Periksa CLOTHSY_API_KEY di environment server.',
  INSUFFICIENT_CREDITS: 'Kredit try-on Clothsy habis. Try-on asli tidak bisa dijalankan sampai kredit ditambah.',
  CONSENT_REQUIRED: 'Persetujuan foto belum diberikan, try-on tidak dijalankan.',
  PERSON_PHOTO_REJECTED: 'Foto ditolak: harus menunjukkan tepat satu orang dewasa dengan jelas. Coba foto lain.',
  IMAGE_REJECTED: 'Gambar tidak bisa dipakai untuk try-on. Coba foto lain.',
  GARMENT_REJECTED: 'Produk ini tidak tersedia untuk try-on virtual.',
  UNSUPPORTED_IMAGE: 'Format gambar harus JPEG atau PNG.',
  IMAGE_TOO_LARGE: 'Gambar lebih besar dari 4 MB. Perkecil foto lalu coba lagi.',
  INVALID_IMAGE_URL: 'URL gambar tidak valid (harus HTTPS publik).',
  IMAGE_DOWNLOAD_FAILED: 'Server Clothsy gagal mengunduh gambar dari URL-nya.',
  INVALID_IMAGE_ID: 'Id gambar tidak dikenal/kedaluwarsa. Unggah ulang foto lalu coba lagi.',
  RATE_LIMITED: 'Terlalu banyak permintaan ke Clothsy. Tunggu sebentar lalu coba lagi.',
  START_FAILED: 'Try-on gagal dimulai di server Clothsy (tidak ada kredit terpakai). Coba lagi.',
  UNAVAILABLE: 'Layanan try-on Clothsy sedang tidak tersedia. Coba lagi sebentar lagi.',
  INTERNAL_ERROR: 'Server Clothsy mengalami gangguan. Coba lagi sebentar lagi.',
  NOT_FOUND: 'Try-on tidak ditemukan di akun ini.',
  MISSING_IDEMPOTENCY_KEY: 'Permintaan try-on tidak lengkap (Idempotency-Key). Ini bug di server kami.'
};

function adapterError(code, message, extra) {
  const err = new Error(message);
  err.code = code;
  if (extra) Object.assign(err, extra);
  return err;
}

const sleepDefault = ms => new Promise(resolve => setTimeout(resolve, ms));

class RealClothsyAdapter {
  /**
   * @param {string} apiKey kunci dari env CLOTHSY_API_KEY (tidak pernah dicetak)
   * @param {Object} [opts] injeksi untuk tes: fetchImpl, sleepImpl, nowImpl,
   *   baseUrl, requestTimeoutMs, pollIntervalMs, pollTimeoutMs, maxRetries,
   *   onCreditUsed(entry)
   */
  constructor(apiKey, opts) {
    const o = opts || {};
    this.mode = 'real';
    this.apiKey = apiKey;
    this.baseUrl = (o.baseUrl || process.env.CLOTHSY_API_BASE || DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.fetchImpl = o.fetchImpl || ((...args) => fetch(...args));
    this.sleepImpl = o.sleepImpl || sleepDefault;
    this.nowImpl = o.nowImpl || (() => Date.now());
    this.requestTimeoutMs = o.requestTimeoutMs == null ? 30000 : o.requestTimeoutMs;
    this.pollIntervalMs = o.pollIntervalMs == null ? 2500 : o.pollIntervalMs;
    this.pollTimeoutMs = o.pollTimeoutMs == null ? 180000 : o.pollTimeoutMs;
    this.maxRetries = o.maxRetries == null ? 2 : o.maxRetries;
    this.onCreditUsed = o.onCreditUsed || null;
    this._startedAt = new Map();   // tryonId -> { at, garmentId, size }
    this._creditLogged = new Set(); // tryonId yang sudah dicatat (anti dobel)
  }

  /* ---------- HTTP inti: timeout + retry aman ---------- */

  async _request(method, path, { jsonBody, formBody, idempotencyKey, timeoutMs } = {}) {
    const url = this.baseUrl + path;
    let lastErr = null;
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      if (attempt > 0) {
        const backoff = lastErr && lastErr.retryAfterMs != null
          ? Math.min(lastErr.retryAfterMs, 10000)
          : Math.min(1000 * Math.pow(2, attempt - 1), 4000);
        await this.sleepImpl(backoff);
      }
      const headers = { Authorization: 'Bearer ' + this.apiKey };
      if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
      let body;
      if (jsonBody !== undefined) {
        headers['Content-Type'] = 'application/json';
        body = JSON.stringify(jsonBody);
      } else if (formBody !== undefined) {
        body = formBody; // FormData: Content-Type + boundary diatur fetch
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs || this.requestTimeoutMs);
      let resp;
      try {
        resp = await this.fetchImpl(url, { method, headers, body, signal: controller.signal });
      } catch (netErr) {
        clearTimeout(timer);
        const timedOut = netErr && (netErr.name === 'AbortError' || netErr.code === 'ABORT_ERR');
        lastErr = adapterError(
          timedOut ? 'CLOTHSY_TIMEOUT' : 'CLOTHSY_NETWORK',
          timedOut
            ? 'Permintaan ke Clothsy kehabisan waktu. ' +
              (idempotencyKey ? 'Mengulang dengan Idempotency-Key yang sama aman (tidak dobel kredit).' : 'Coba lagi.')
            : 'Gagal menghubungi server Clothsy (jaringan). Coba lagi sebentar lagi.',
          { httpStatus: 504, retryable: true }
        );
        continue;
      }
      clearTimeout(timer);

      let data = null;
      try { data = await resp.json(); } catch (e) { /* badan non-JSON */ }

      if (resp.ok) return { status: resp.status, data };

      const code = (data && data.code) || 'CLOTHSY_HTTP_' + resp.status;
      const retryAfter = resp.headers && typeof resp.headers.get === 'function'
        ? parseInt(resp.headers.get('retry-after'), 10) : NaN;
      lastErr = adapterError(code, ERROR_MESSAGES[code] ||
        ('Clothsy menolak permintaan (HTTP ' + resp.status + (data && data.error ? ': ' + data.error : '') + ').'), {
        httpStatus: resp.status === 402 ? 402 : (resp.status >= 400 && resp.status < 500 ? 422 : 502),
        apiStatus: resp.status,
        apiError: data && data.error ? data.error : null,
        retryable: RETRYABLE_STATUS.has(resp.status),
        retryAfterMs: Number.isFinite(retryAfter) ? retryAfter * 1000 : null
      });
      // 401/402/403/4xx lain: jangan diulang tanpa mengubah permintaan (docs).
      if (!lastErr.retryable) throw lastErr;
    }
    throw lastErr;
  }

  /* ---------- Upload foto (gratis, tanpa kredit) ---------- */

  async uploadPersonPhoto(photo) {
    if (!photo || !photo.bytes) {
      throw adapterError('CLOTHSY_PERSON_IMAGE_MISSING',
        'Foto orang tidak ada. Unggah foto diri atau pakai model contoh.', { httpStatus: 400 });
    }
    const contentType = String(photo.contentType || '').toLowerCase();
    if (contentType !== 'image/jpeg' && contentType !== 'image/png') {
      throw adapterError('UNSUPPORTED_IMAGE', ERROR_MESSAGES.UNSUPPORTED_IMAGE, { httpStatus: 422 });
    }
    const bytes = Buffer.isBuffer(photo.bytes) ? photo.bytes : Buffer.from(photo.bytes);
    if (bytes.length > MAX_IMAGE_BYTES) {
      throw adapterError('IMAGE_TOO_LARGE', ERROR_MESSAGES.IMAGE_TOO_LARGE, { httpStatus: 422 });
    }
    const form = new FormData();
    form.append('file', new Blob([bytes], { type: contentType }),
      contentType === 'image/png' ? 'person.png' : 'person.jpg');
    const { data } = await this._request('POST', '/images', { formBody: form });
    if (!data || !data.id) {
      throw adapterError('CLOTHSY_BAD_RESPONSE', 'Server Clothsy tidak mengembalikan id gambar.', { httpStatus: 502 });
    }
    return data.id;
  }

  /* ---------- Mulai try-on ---------- */

  /**
   * @param {{personRef:string, garmentId:string, garmentTitle?:string,
   *   garmentImageUrl?:string, size:string, consent:boolean,
   *   personPhoto?:{bytes:Buffer, contentType:string},
   *   personImageId?:string, personImageUrl?:string}} req
   * @returns {Promise<{mode:string, status:string, tryonId:string,
   *   personImageId:(string|null), creditsUsed:number}>}
   */
  async startTryOn(req) {
    if (!req || req.consent !== true) {
      throw adapterError('CONSENT_REQUIRED', ERROR_MESSAGES.CONSENT_REQUIRED, { httpStatus: 403 });
    }
    if (!req.garmentImageUrl || !/^https:\/\//i.test(req.garmentImageUrl)) {
      throw adapterError('CLOTHSY_GARMENT_IMAGE_MISSING',
        'Foto produk (JPEG/PNG publik HTTPS) belum tersedia untuk mode asli. ' +
        'Isi photoUrl produk di katalog atau set PASUKURAN_PUBLIC_ORIGIN + photoPath.',
        { httpStatus: 503 });
    }

    let personImageId = req.personImageId || null;
    if (!personImageId && req.personPhoto) {
      personImageId = await this.uploadPersonPhoto(req.personPhoto);
    }
    if (!personImageId && !req.personImageUrl) {
      throw adapterError('CLOTHSY_PERSON_IMAGE_MISSING',
        'Foto orang tidak tersedia untuk mode asli. Unggah foto diri, atau set ' +
        'PASUKURAN_SAMPLE_PERSON_URL untuk model contoh.', { httpStatus: 503 });
    }

    const body = { garmentImageUrl: req.garmentImageUrl, consent: true };
    if (personImageId) body.personImageId = personImageId;
    else body.personImageUrl = req.personImageUrl;
    if (req.garmentTitle) body.title = String(req.garmentTitle).slice(0, 120);

    // Idempotency-Key baru per try-on; retry memakai kunci yang SAMA sehingga
    // tidak pernah dobel kredit (docs: Retrying safely).
    const idempotencyKey = crypto.randomUUID();
    const { data } = await this._request('POST', '/tryons', { jsonBody: body, idempotencyKey });
    if (!data || !data.id) {
      throw adapterError('CLOTHSY_BAD_RESPONSE', 'Server Clothsy tidak mengembalikan id try-on.', { httpStatus: 502 });
    }
    this._startedAt.set(data.id, { at: this.nowImpl(), garmentId: req.garmentId, size: req.size });
    return {
      mode: 'real',
      status: data.status || 'pending',
      tryonId: data.id,
      personImageId,
      creditsUsed: 0 // kredit baru terpakai saat try-on selesai
    };
  }

  /* ---------- Polling status ---------- */

  /**
   * @returns {Promise<{mode:string, status:string, tryonId:string,
   *   creditsUsed:number, latencyMs:(number|null), renderSpec?:Object,
   *   message?:string}>} status: pending | success | failed
   */
  async getTryOn(tryonId, context) {
    const { data } = await this._request('GET', '/tryons/' + encodeURIComponent(tryonId), {});
    if (!data || !data.status) {
      throw adapterError('CLOTHSY_BAD_RESPONSE', 'Server Clothsy mengembalikan status try-on yang tidak dikenal.', { httpStatus: 502 });
    }
    const started = this._startedAt.get(tryonId);
    const ctx = context || {};
    const garmentId = ctx.garmentId || (started && started.garmentId) || null;
    const size = String(ctx.size || (started && started.size) || 'M').toUpperCase();
    const latencyMs = started ? Math.max(0, this.nowImpl() - started.at) : null;

    if (data.status === 'pending') {
      return { mode: 'real', status: 'pending', tryonId, creditsUsed: 0, latencyMs };
    }
    if (data.status === 'failed') {
      // Kredit di-refund otomatis oleh Clothsy — tidak dicatat sebagai terpakai.
      return {
        mode: 'real', status: 'failed', tryonId, creditsUsed: 0, latencyMs,
        message: data.message || 'Try-on tidak selesai. Kredit sudah dikembalikan.'
      };
    }
    if (data.status === 'success') {
      if (!data.resultUrl) {
        throw adapterError('CLOTHSY_BAD_RESPONSE', 'Try-on selesai tetapi URL hasil kosong.', { httpStatus: 502 });
      }
      // Catat kredit tepat sekali per try-on selesai.
      if (!this._creditLogged.has(tryonId)) {
        this._creditLogged.add(tryonId);
        if (this.onCreditUsed) {
          this.onCreditUsed({
            tryonId, garmentId, size, creditsUsed: 1, at: new Date(this.nowImpl())
          });
        }
      }
      return {
        mode: 'real',
        status: 'success',
        tryonId,
        creditsUsed: 1,
        latencyMs,
        renderSpec: {
          imageUrl: data.resultUrl,   // berlaku 24 jam (docs)
          size,
          frameColor: FRAME_BY_SIZE[size] || '#0f766e',
          label: 'Ukuran ' + size + ' · AI',
          aiGenerated: true,
          aiDisclosure: 'Hasil dibuat dengan AI (Clothsy) — ilustrasi, bukan foto asli.'
        }
      };
    }
    throw adapterError('CLOTHSY_BAD_RESPONSE',
      'Status try-on tidak dikenal: ' + data.status, { httpStatus: 502 });
  }

  /* ---------- Gabungan: start + poll sampai selesai (server lokal) ---------- */

  async tryOn(req) {
    const started = await this.startTryOn(req);
    const deadline = this.nowImpl() + this.pollTimeoutMs;
    for (;;) {
      const state = await this.getTryOn(started.tryonId, req);
      if (state.status === 'success') {
        return {
          mode: 'real',
          creditsUsed: state.creditsUsed,
          latencyMs: state.latencyMs,
          renderSpec: state.renderSpec
        };
      }
      if (state.status === 'failed') {
        throw adapterError('CLOTHSY_TRYON_FAILED', state.message, { httpStatus: 502, creditsUsed: 0 });
      }
      if (this.nowImpl() >= deadline) {
        throw adapterError('CLOTHSY_POLL_TIMEOUT',
          'Try-on belum selesai setelah ' + Math.round(this.pollTimeoutMs / 1000) +
          ' detik. Kredit hanya terpakai bila try-on akhirnya selesai; coba lagi nanti.',
          { httpStatus: 504, tryonId: started.tryonId });
      }
      await this.sleepImpl(this.pollIntervalMs);
    }
  }
}

module.exports = { RealClothsyAdapter, ERROR_MESSAGES, DEFAULT_BASE_URL };
