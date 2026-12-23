/* Unit checks for RealClothsyAdapter + creditLog + factory.
 * Run: node app/test/realAdapter.test.js
 * SEMUA jaringan di-mock — tidak ada panggilan API live, 0 kredit terpakai. */
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { RealClothsyAdapter } = require('../adapter/realAdapter');
const { createClothsyAdapter } = require('../adapter/clothsyAdapter');
const { createCreditLogger, readRunningTotal } = require('../adapter/creditLog');
const { buildStartRequest, decodePhotoDataUrl } = require('../adapter/tryonRequest');

let passed = 0, failed = 0;
async function check(name, fn) {
  try { await fn(); passed++; console.log('  ok - ' + name); }
  catch (e) { failed++; console.log('  FAIL - ' + name + ': ' + e.message); }
}

function fakeResponse(status, data, headers) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (n) => (headers && headers[n.toLowerCase()]) || null },
    json: async () => data
  };
}

/* fetch palsu dari antrean respons; mencatat semua panggilan. */
function fakeFetch(queue) {
  const calls = [];
  const impl = async (url, opts) => {
    calls.push({ url, opts });
    if (!queue.length) throw new Error('fakeFetch: antrean habis untuk ' + url);
    const next = queue.shift();
    if (next instanceof Error) throw next;
    return next;
  };
  impl.calls = calls;
  return impl;
}

const noSleep = async () => {};
function makeAdapter(queue, extra) {
  const fetchImpl = fakeFetch(queue);
  const credits = [];
  const adapter = new RealClothsyAdapter('test-key-bukan-asli', Object.assign({
    fetchImpl, sleepImpl: noSleep,
    onCreditUsed: (e) => credits.push(e)
  }, extra || {}));
  return { adapter, fetchImpl, credits };
}

const PHOTO = { bytes: Buffer.from([0xff, 0xd8, 0xff, 0x00]), contentType: 'image/jpeg' };
const REQ = {
  personRef: 'upload', garmentId: 'oxford-shirt', garmentTitle: 'Oxford Shirt',
  garmentImageUrl: 'https://example.com/shirt.jpg', size: 'M', consent: true,
  personPhoto: PHOTO
};

(async () => {
  console.log('realAdapter.test.js');

  await check('alur sukses async: upload -> create 202 -> poll pending -> success, kredit tercatat 1x', async () => {
    const { adapter, fetchImpl, credits } = makeAdapter([
      fakeResponse(201, { id: 'img_test123', expiresAt: '2026-12-12T00:00:00Z' }),
      fakeResponse(202, { id: 'tryon-1', status: 'pending', pollUrl: '/api/v1/tryons/tryon-1' }),
      fakeResponse(200, { id: 'tryon-1', status: 'pending', resultUrl: null }),
      fakeResponse(200, { id: 'tryon-1', status: 'success', resultUrl: 'https://api.example/i/abc' })
    ]);
    const started = await adapter.startTryOn(REQ);
    assert.strictEqual(started.status, 'pending');
    assert.strictEqual(started.personImageId, 'img_test123');
    assert.strictEqual(started.creditsUsed, 0);
    // header auth + idempotency + body benar
    const create = fetchImpl.calls[1];
    assert.strictEqual(create.url, 'https://api.clothsyai.fabricvton.com/api/v1/tryons');
    assert.strictEqual(create.opts.headers.Authorization, 'Bearer test-key-bukan-asli');
    assert.ok(/^[A-Za-z0-9_-]{8,128}$/.test(create.opts.headers['Idempotency-Key']));
    const body = JSON.parse(create.opts.body);
    assert.strictEqual(body.personImageId, 'img_test123');
    assert.strictEqual(body.garmentImageUrl, 'https://example.com/shirt.jpg');
    assert.strictEqual(body.title, 'Oxford Shirt');
    assert.strictEqual(body.consent, true);
    // upload multipart field file
    assert.ok(fetchImpl.calls[0].opts.body instanceof FormData);
    assert.ok(fetchImpl.calls[0].opts.body.get('file'));

    const pending = await adapter.getTryOn('tryon-1', REQ);
    assert.strictEqual(pending.status, 'pending');
    const done = await adapter.getTryOn('tryon-1', REQ);
    assert.strictEqual(done.status, 'success');
    assert.strictEqual(done.creditsUsed, 1);
    assert.strictEqual(done.renderSpec.imageUrl, 'https://api.example/i/abc');
    assert.strictEqual(done.renderSpec.aiGenerated, true);
    assert.ok(done.renderSpec.aiDisclosure.includes('AI'));
    assert.strictEqual(credits.length, 1);
    assert.strictEqual(credits[0].tryonId, 'tryon-1');
    // poll ulang sesudah sukses tidak mencatat kredit dua kali
    fetchImpl.calls.length = 0;
    const again = await adapter.getTryOn('tryon-1', REQ).catch(() => null);
    assert.strictEqual(again, null); // antrean habis -> error, dan kredit tetap 1
    assert.strictEqual(credits.length, 1);
  });

  await check('tryOn() gabungan: create langsung success tanpa upload (personImageUrl)', async () => {
    const { adapter, credits } = makeAdapter([
      fakeResponse(202, { id: 'tryon-2', status: 'pending' }),
      fakeResponse(200, { id: 'tryon-2', status: 'success', resultUrl: 'https://api.example/i/def' })
    ]);
    const r = await adapter.tryOn(Object.assign({}, REQ, {
      personPhoto: undefined, personImageUrl: 'https://example.com/person.jpg'
    }));
    assert.strictEqual(r.mode, 'real');
    assert.strictEqual(r.creditsUsed, 1);
    assert.strictEqual(r.renderSpec.label, 'Ukuran M · AI');
    assert.strictEqual(credits.length, 1);
  });

  await check('status failed: kredit 0, tidak dicatat, pesan diteruskan', async () => {
    const { adapter, credits } = makeAdapter([
      fakeResponse(202, { id: 'tryon-3', status: 'pending' }),
      fakeResponse(200, { id: 'tryon-3', status: 'failed', resultUrl: null, message: 'That try-on did not finish. Your credit has been returned.' })
    ]);
    await assert.rejects(
      adapter.tryOn(Object.assign({}, REQ, { personPhoto: undefined, personImageId: 'img_x' })),
      (e) => e.code === 'CLOTHSY_TRYON_FAILED' && e.creditsUsed === 0);
    assert.strictEqual(credits.length, 0);
  });

  await check('error HTTP dipetakan jujur: 401/402/403/422 tanpa retry', async () => {
    const cases = [
      [401, 'INVALID_API_KEY'], [402, 'INSUFFICIENT_CREDITS'],
      [403, 'CONSENT_REQUIRED'], [422, 'PERSON_PHOTO_REJECTED']
    ];
    for (const [status, code] of cases) {
      const { adapter, fetchImpl } = makeAdapter([
        fakeResponse(status, { error: 'api says no', code })
      ]);
      await assert.rejects(
        adapter.startTryOn(Object.assign({}, REQ, { personPhoto: undefined, personImageId: 'img_x' })),
        (e) => e.code === code && e.apiStatus === status && e.message.length > 10);
      assert.strictEqual(fetchImpl.calls.length, 1, code + ' tidak boleh di-retry');
    }
  });

  await check('500 lalu sukses: retry dengan Idempotency-Key yang sama', async () => {
    const { adapter, fetchImpl } = makeAdapter([
      fakeResponse(500, { error: 'boom', code: 'INTERNAL_ERROR' }),
      fakeResponse(202, { id: 'tryon-4', status: 'pending' })
    ]);
    const started = await adapter.startTryOn(
      Object.assign({}, REQ, { personPhoto: undefined, personImageId: 'img_x' }));
    assert.strictEqual(started.tryonId, 'tryon-4');
    assert.strictEqual(fetchImpl.calls.length, 2);
    assert.strictEqual(
      fetchImpl.calls[0].opts.headers['Idempotency-Key'],
      fetchImpl.calls[1].opts.headers['Idempotency-Key']);
  });

  await check('429 Retry-After lalu sukses', async () => {
    const { adapter, fetchImpl } = makeAdapter([
      fakeResponse(429, { error: 'slow down', code: 'RATE_LIMITED' }, { 'retry-after': '1' }),
      fakeResponse(202, { id: 'tryon-5', status: 'pending' })
    ]);
    const started = await adapter.startTryOn(
      Object.assign({}, REQ, { personPhoto: undefined, personImageId: 'img_x' }));
    assert.strictEqual(started.tryonId, 'tryon-5');
    assert.strictEqual(fetchImpl.calls.length, 2);
  });

  await check('timeout jaringan: error CLOTHSY_TIMEOUT sesudah retry habis', async () => {
    const abortErr = new Error('aborted'); abortErr.name = 'AbortError';
    const { adapter, fetchImpl } = makeAdapter([abortErr, abortErr, abortErr], { maxRetries: 2 });
    await assert.rejects(
      adapter.startTryOn(Object.assign({}, REQ, { personPhoto: undefined, personImageId: 'img_x' })),
      (e) => e.code === 'CLOTHSY_TIMEOUT');
    assert.strictEqual(fetchImpl.calls.length, 3);
  });

  await check('consent bukan true: ditolak sebelum jaringan', async () => {
    const { adapter, fetchImpl } = makeAdapter([]);
    await assert.rejects(adapter.startTryOn(Object.assign({}, REQ, { consent: false })),
      (e) => e.code === 'CONSENT_REQUIRED');
    assert.strictEqual(fetchImpl.calls.length, 0);
  });

  await check('tanpa URL foto produk / tanpa foto orang: error jelas, tanpa jaringan', async () => {
    const { adapter, fetchImpl } = makeAdapter([]);
    await assert.rejects(
      adapter.startTryOn(Object.assign({}, REQ, { garmentImageUrl: null })),
      (e) => e.code === 'CLOTHSY_GARMENT_IMAGE_MISSING');
    await assert.rejects(
      adapter.startTryOn(Object.assign({}, REQ, { personPhoto: undefined })),
      (e) => e.code === 'CLOTHSY_PERSON_IMAGE_MISSING');
    assert.strictEqual(fetchImpl.calls.length, 0);
  });

  await check('upload validasi lokal: tipe salah & >4MB ditolak tanpa jaringan', async () => {
    const { adapter, fetchImpl } = makeAdapter([]);
    await assert.rejects(
      adapter.uploadPersonPhoto({ bytes: Buffer.from('x'), contentType: 'image/gif' }),
      (e) => e.code === 'UNSUPPORTED_IMAGE');
    await assert.rejects(
      adapter.uploadPersonPhoto({ bytes: Buffer.alloc(4 * 1024 * 1024 + 1), contentType: 'image/jpeg' }),
      (e) => e.code === 'IMAGE_TOO_LARGE');
    assert.strictEqual(fetchImpl.calls.length, 0);
  });

  await check('poll timeout: CLOTHSY_POLL_TIMEOUT', async () => {
    let now = 1000000;
    const { adapter } = makeAdapter([
      fakeResponse(202, { id: 'tryon-6', status: 'pending' }),
      fakeResponse(200, { id: 'tryon-6', status: 'pending', resultUrl: null }),
      fakeResponse(200, { id: 'tryon-6', status: 'pending', resultUrl: null })
    ], { pollTimeoutMs: 1000, pollIntervalMs: 10, nowImpl: () => now, sleepImpl: async () => { now += 2000; } });
    await assert.rejects(
      adapter.tryOn(Object.assign({}, REQ, { personPhoto: undefined, personImageId: 'img_x' })),
      (e) => e.code === 'CLOTHSY_POLL_TIMEOUT');
  });

  await check('factory: tanpa kunci -> mock (0 kredit), dengan kunci -> real', async () => {
    const mock = createClothsyAdapter({});
    assert.strictEqual(mock.mode, 'mock');
    const started = await mock.startTryOn({ garmentId: 'oxford-shirt', garmentImage: '/assets/shirt.svg', size: 'M', personRef: 'sample', consent: true });
    assert.strictEqual(started.status, 'success');
    assert.strictEqual(started.creditsUsed, 0);
    const real = createClothsyAdapter({ CLOTHSY_API_KEY: 'test-key-bukan-asli' },
      { fetchImpl: fakeFetch([]), sleepImpl: noSleep });
    assert.strictEqual(real.mode, 'real');
    const blank = createClothsyAdapter({ CLOTHSY_API_KEY: '   ' });
    assert.strictEqual(blank.mode, 'mock');
  });

  await check('creditLog berkas: baris tabel ditambah, total berjalan naik', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pasukuran-'));
    const logPath = path.join(dir, 'KREDIT_LOG.md');
    fs.writeFileSync(logPath,
      '# KREDIT_LOG\n\n| Tanggal | Keperluan | Kredit | Total berjalan (uji+demo) | Sisa total |\n' +
      '|---|---|---|---|---|\n| — | (belum ada pemakaian — mode mock) | 0 | 0 | 100 |\n');
    const record = createCreditLogger({ logPath });
    const r1 = record({ tryonId: 't1', garmentId: 'oxford-shirt', size: 'M', creditsUsed: 1, at: new Date('2026-12-11T00:00:00Z') });
    assert.strictEqual(r1.recorded, 'file');
    let content = fs.readFileSync(logPath, 'utf8');
    assert.ok(content.includes('| 2026-12-11 07:00 WIB | try-on asli oxford-shirt ukuran M (id t1) | 1 | 1 | 99 |'));
    record({ tryonId: 't2', garmentId: 'oxford-shirt', size: 'L', creditsUsed: 1, at: new Date('2026-12-11T01:00:00Z') });
    content = fs.readFileSync(logPath, 'utf8');
    assert.strictEqual(readRunningTotal(content), 2);
    assert.ok(content.includes('| 2 | 98 |'));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  await check('creditLog konsol: baris terstruktur CLOTHSY_CREDIT_USED', async () => {
    const lines = [];
    const record = createCreditLogger({ env: {}, logger: (l) => lines.push(l) });
    const r = record({ tryonId: 't9', garmentId: 'midi-dress', size: 'S', creditsUsed: 1 });
    assert.strictEqual(r.recorded, 'console');
    assert.ok(lines[0].startsWith('CLOTHSY_CREDIT_USED '));
    assert.strictEqual(JSON.parse(lines[0].slice('CLOTHSY_CREDIT_USED '.length)).tryonId, 't9');
  });

  await check('tryonRequest: consent wajib, data URL foto, resolusi URL produk', async () => {
    assert.throws(
      () => buildStartRequest({ garmentId: 'oxford-shirt', size: 'M', personRef: 'sample' }, {}),
      (e) => e.code === 'CONSENT_REQUIRED' && e.httpStatus === 403);
    const req = buildStartRequest(
      { garmentId: 'oxford-shirt', size: 'M', personRef: 'sample', consent: true },
      { PASUKURAN_PUBLIC_ORIGIN: 'https://pasukuran.example' });
    assert.strictEqual(req.garmentImageUrl, 'https://pasukuran.example/assets/shirt.jpg');
    assert.strictEqual(req.personImageUrl, 'https://pasukuran.example/assets/person.jpg');
    assert.strictEqual(req.garmentTitle, 'Oxford Shirt');
    const photo = decodePhotoDataUrl('data:image/jpeg;base64,' + Buffer.from('abc').toString('base64'));
    assert.strictEqual(photo.contentType, 'image/jpeg');
    assert.throws(() => decodePhotoDataUrl('data:image/gif;base64,AAAA'),
      (e) => e.code === 'UNSUPPORTED_IMAGE');
    assert.throws(
      () => buildStartRequest({ garmentId: 'tidak-ada', size: 'M', consent: true }, {}),
      (e) => e.httpStatus === 400);
  });

  console.log('realAdapter.test.js: ' + passed + '/' + (passed + failed) + ' checks passed');
  if (failed) process.exit(1);
  console.log('ALL CHECKS PASSED');
})().catch(e => { console.error(e); process.exit(1); });
