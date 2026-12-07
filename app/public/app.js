'use strict';
/* PasUkuran — client logic. All try-on calls go to /api/tryon (server-side
 * ClothsyAdapter). The Fit Confidence Score is computed locally with the same
 * shared module the unit checks use (fitScore.js). */

const state = {
  garmentId: PASUKURAN.GARMENTS[0].id,
  uploadedPhotoUrl: null,
  mode: 'mock'
};

const $ = id => document.getElementById(id);
const garment = () => PASUKURAN.GARMENTS.find(g => g.id === state.garmentId);

/* ---------- tabs ---------- */
document.querySelectorAll('.tab').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + btn.dataset.tab));
  });
});

/* ---------- adapter status ---------- */
fetch('/api/health').then(r => r.json()).then(h => {
  state.mode = h.mode;
  const badge = $('modeBadge');
  badge.textContent = h.mode === 'mock' ? 'Mode: MOCK (tanpa kredit API)' : 'Mode: API CLOTHSY ASLI';
  badge.className = 'badge ' + (h.mode === 'mock' ? 'badge-mock' : 'badge-real');
  $('adapterStatus').innerHTML = 'Adapter aktif: <b>' + h.mode.toUpperCase() + '</b>' +
    (h.mode === 'mock' ? ' — ClothsyAdapter memakai stand-in lokal deterministik; 0 kredit terpakai.' : ' — kunci CLOTHSY_API_KEY terdeteksi di server.');
}).catch(() => { $('modeBadge').textContent = 'Mode: tidak terhubung'; });

/* ---------- garment picker ---------- */
function renderGarments() {
  $('garmentList').innerHTML = '';
  PASUKURAN.GARMENTS.forEach(g => {
    const b = document.createElement('button');
    b.className = 'garment' + (g.id === state.garmentId ? ' sel' : '');
    b.innerHTML = '<img src="' + g.image + '" alt="">' +
      '<span><span class="gname">' + g.name + '</span><br><span class="gprice">' + g.price + '</span></span>';
    b.addEventListener('click', () => { state.garmentId = g.id; renderGarments(); renderSizeSelects(); });
    $('garmentList').appendChild(b);
  });
}

function renderSizeSelects() {
  const sizes = Object.keys(garment().sizes);
  [$('sizeA'), $('sizeB')].forEach(sel => { sel.innerHTML = sizes.map(s => '<option>' + s + '</option>').join(''); });
  $('sizeA').value = sizes.includes('M') ? 'M' : sizes[0];
  $('sizeB').value = sizes.includes('L') ? 'L' : sizes[sizes.length - 1];
}

/* ---------- body measurements ---------- */
function renderPresets() {
  $('bodyPreset').innerHTML = Object.entries(PASUKURAN.BODY_PRESETS)
    .map(([k, v]) => '<option value="' + k + '">' + v.label + '</option>').join('');
  applyPreset('pria');
}
function applyPreset(key) {
  const p = PASUKURAN.BODY_PRESETS[key];
  $('mChest').value = p.chest; $('mWaist').value = p.waist;
  $('mShoulder').value = p.shoulder; $('mLength').value = p.length;
}
$('bodyPreset').addEventListener('change', e => applyPreset(e.target.value));

function readBody() {
  return {
    chest: parseFloat($('mChest').value) || 0,
    waist: parseFloat($('mWaist').value) || 0,
    shoulder: parseFloat($('mShoulder').value) || 0,
    length: parseFloat($('mLength').value) || 0
  };
}

/* ---------- photo + consent ---------- */
$('photoInput').addEventListener('change', e => {
  const f = e.target.files[0];
  state.uploadedPhotoUrl = f ? URL.createObjectURL(f) : null;
});
$('consentBox').addEventListener('change', e => { $('compareBtn').disabled = !e.target.checked; });

/* ---------- rendering (deterministic composite from the adapter spec) ---------- */
function loadImg(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function drawRender(canvas, spec) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const personSrc = spec.personRef === 'upload' && state.uploadedPhotoUrl ? state.uploadedPhotoUrl : '/assets/person.svg';
  const [person, garm] = await Promise.all([loadImg(personSrc), loadImg(spec.garmentImage)]);
  // person photo, cover-fit
  const s = Math.max(W / person.width, H / person.height);
  ctx.drawImage(person, (W - person.width * s) / 2, (H - person.height * s) / 2, person.width * s, person.height * s);
  // garment overlay on the torso, width scaled by size
  const gw = 250 * spec.scale;
  const gh = gw * (garm.height / garm.width);
  ctx.drawImage(garm, (W - gw) / 2, 108, gw, gh);
  // size-labelled frame
  ctx.lineWidth = 10;
  ctx.strokeStyle = spec.frameColor;
  ctx.strokeRect(5, 5, W - 10, H - 10);
  ctx.fillStyle = spec.frameColor;
  ctx.fillRect(14, 14, 196, 34);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 17px sans-serif';
  ctx.fillText(spec.label, 24, 37);
}

/* ---------- score panel ---------- */
function scoreClass(n) { return n >= 70 ? 'good' : (n >= 55 ? 'mid' : 'low'); }
function renderScore(el, size, result, latencyMs, mode, creditsUsed) {
  el.innerHTML =
    '<div class="score-box"><div class="score-head"><b>Ukuran ' + size + '</b>' +
    '<span class="score-num ' + scoreClass(result.score) + '">' + result.score + '</span></div>' +
    '<div class="meter"><div style="width:' + result.score + '%"></div></div>' +
    '<div><b>' + result.verdict + '</b></div>' +
    '<ul class="zone-list">' + result.zones.map(z => '<li>' + z.reason + '</li>').join('') + '</ul>' +
    '<div class="meta-line">Render: ' + mode.toUpperCase() + ' \u00b7 latensi ' + latencyMs + ' ms \u00b7 kredit terpakai: ' + creditsUsed + '</div></div>';
}

/* ---------- compare flow ---------- */
$('compareBtn').addEventListener('click', async () => {
  const btn = $('compareBtn');
  btn.disabled = true; btn.textContent = 'Merender dua ukuran…';
  try {
    const g = garment();
    const body = readBody();
    const sizes = [$('sizeA').value, $('sizeB').value];
    const personRef = state.uploadedPhotoUrl ? 'upload' : 'sample';
    const results = [];
    for (const size of sizes) {
      const resp = await fetch('/api/tryon', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ personRef, garmentId: g.id, size })
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'try-on gagal');
      results.push({ size, data, fit: FitScore.scoreFit(body, g.sizes[size]) });
    }
    await drawRender($('canvasA'), results[0].data.renderSpec);
    await drawRender($('canvasB'), results[1].data.renderSpec);
    renderScore($('scoreA'), results[0].size, results[0].fit, results[0].data.latencyMs, results[0].data.mode, results[0].data.creditsUsed);
    renderScore($('scoreB'), results[1].size, results[1].fit, results[1].data.latencyMs, results[1].data.mode, results[1].data.creditsUsed);
    $('emptyState').classList.add('hidden');
    $('compareWrap').classList.remove('hidden');
    const [a, b] = results;
    const rec = $('recommendation');
    rec.classList.remove('hidden');
    if (a.fit.score === b.fit.score) {
      rec.innerHTML = '<b>Rekomendasi:</b> kedua ukuran sama-sama skor ' + a.fit.score + ' — pilih yang lebih kecil untuk potongan lebih rapi.';
    } else {
      const win = a.fit.score > b.fit.score ? a : b;
      const lose = win === a ? b : a;
      rec.innerHTML = '<b>Rekomendasi: beli ukuran ' + win.size + '</b> — Skor Keyakinan Ukuran ' + win.fit.score +
        ' vs ' + lose.fit.score + ' untuk ukuran ' + lose.size + '. ' + win.fit.verdict;
    }
  } catch (err) {
    alert('Gagal: ' + err.message);
  } finally {
    btn.disabled = !$('consentBox').checked;
    btn.textContent = 'Bandingkan Dua Ukuran';
  }
});

/* ---------- retailer tab ---------- */
function riskOf(pct) { return pct >= 25 ? ['Tinggi', 'risk-tinggi'] : (pct >= 15 ? ['Sedang', 'risk-sedang'] : ['Rendah', 'risk-rendah']); }
function renderRiskTable() {
  const tb = document.querySelector('#riskTable tbody');
  tb.innerHTML = PASUKURAN.RETAILER_ROWS.map(r => {
    const g = PASUKURAN.GARMENTS.find(x => x.id === r.garmentId);
    const [label, cls] = riskOf(r.returnPct);
    return '<tr><td>' + g.name + '</td><td>' + r.size + '</td><td>' + r.sessions + '</td><td>' + r.lowFitPct +
      '%</td><td>' + String(r.returnPct).replace('.', ',') + '%</td><td><span class="risk ' + cls + '">' + label + '</span></td></tr>';
  }).join('');
}

function fmtMoney(n) { return '$' + Math.round(n).toLocaleString('en-US'); }
function fmtNum(n) { return Math.round(n).toLocaleString('en-US'); }
function renderCalc() {
  const orders = parseFloat($('cOrders').value) || 0;
  const rate = (parseFloat($('cReturnRate').value) || 0) / 100;
  const share = (parseFloat($('cSizeShare').value) || 0) / 100;
  const eff = (parseFloat($('cEffect').value) || 0) / 100;
  const cost = parseFloat($('cCost').value) || 0;
  const returns = orders * rate;
  const sizeReturns = returns * share;
  const avoided = sizeReturns * eff;
  const saveMonth = avoided * cost;
  $('calcOut').innerHTML =
    '<div class="calc-cell"><div class="num">' + fmtNum(returns) + '</div><div class="lbl">retur per bulan (semua sebab)</div></div>' +
    '<div class="calc-cell"><div class="num">' + fmtNum(sizeReturns) + '</div><div class="lbl">retur karena ukuran salah</div></div>' +
    '<div class="calc-cell"><div class="num">' + fmtNum(avoided) + '</div><div class="lbl">retur yang dicegah skor fit / bulan</div></div>' +
    '<div class="calc-cell"><div class="num">' + fmtMoney(saveMonth) + '</div><div class="lbl">penghematan per bulan</div></div>' +
    '<div class="calc-cell"><div class="num">' + fmtMoney(saveMonth * 12) + '</div><div class="lbl">penghematan per tahun</div></div>';
}
['cOrders', 'cReturnRate', 'cSizeShare', 'cEffect', 'cCost'].forEach(id => $(id).addEventListener('input', renderCalc));

/* ---------- init ---------- */
renderGarments();
renderSizeSelects();
renderPresets();
renderRiskTable();
renderCalc();

/* Demo affordance (also used for the demo-video recording and visual QC):
 *   #demo     -> shopper tab, consent pre-checked, comparison auto-run
 *   #retailer -> retailer tab     #cara -> how-it-works tab */
(function () {
  const h = location.hash.replace('#', '');
  if (h === 'retailer' || h === 'cara') {
    document.querySelector('.tab[data-tab="' + h + '"]').click();
  } else if (h === 'demo') {
    $('consentBox').checked = true;
    $('compareBtn').disabled = false;
    setTimeout(() => $('compareBtn').click(), 350);
  }
})();
