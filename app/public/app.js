'use strict';
const $ = id => document.getElementById(id);
const G = window.PASUKURAN.GARMENTS;
let garment = G[0], photoDataUrl = null, mode = 'unknown';

/* tabs */
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
  document.querySelectorAll('.tabs button').forEach(x => x.setAttribute('aria-selected', x === b));
  ['duel','anchor','passport','war','guard'].forEach(t => $('tab-' + t).hidden = t !== b.dataset.tab);
});
$('contrastBtn').onclick = e => { document.body.classList.toggle('contrast'); e.target.setAttribute('aria-pressed', document.body.classList.contains('contrast')); };
$('bigBtn').onclick = e => { document.body.classList.toggle('big'); e.target.setAttribute('aria-pressed', document.body.classList.contains('big')); };

/* catalog */
function renderCatalog() {
  $('catalog').innerHTML = G.map(g =>
    `<button class="garment ${g === garment ? 'sel' : ''}" data-id="${g.id}" aria-pressed="${g === garment}">
      <img src="${g.image}" alt="${g.name} product photo (AI-generated demo)">
      <span class="g"><b>${g.name}</b> · $${g.price}<br><span class="tag">${g.tag}</span><br>
      <small>${g.fabric}. Sizes ${Object.keys(g.sizes).join(' / ')}</small></span></button>`).join('');
  document.querySelectorAll('.garment').forEach(el => el.onclick = () => {
    garment = G.find(g => g.id === el.dataset.id); renderCatalog(); fillSizes(); updateTax(); scoreboard();
  });
  $('fabricNote').textContent = 'Fabric physics: ' + garment.fabric + '. Stretch forgives tightness; shrinkage is applied before scoring — laundry day is part of fit.';
}
function fillSizes() {
  const sizes = Object.keys(garment.sizes);
  $('sizeA').innerHTML = sizes.map(s => `<option ${s === 'M' ? 'selected' : ''}>${s}</option>`).join('');
  $('sizeB').innerHTML = sizes.map(s => `<option ${s === 'L' ? 'selected' : ''}>${s}</option>`).join('');
}
function body() { return { chest: +$('m-chest').value, waist: +$('m-waist').value, shoulder: +$('m-shoulder').value, length: +$('m-length').value }; }
function pref() { return document.querySelector('input[name=pref]:checked').value; }
function opts() { return { pref: pref(), stretchPct: garment.stretchPct, shrinkPct: garment.shrinkPct }; }
function score(size) { return FIT.scoreFit(body(), garment.sizes[size], opts()); }

function fighterHTML(size, sc, isWin, render) {
  const zones = FIT.ZONES.map(z => { const v = sc.zones[z]; return `
    <div class="zone"><b>${z}</b> — ease ${v.ease} cm (ideal ${v.band[0]}–${v.band[1]}) · ${v.score}/100
    <div class="bar"><i style="width:${v.score}%"></i></div>${v.verdict}</div>`; }).join('');
  return `<div class="fighter ${isWin ? 'win' : ''}" id="fighter-${size}">
    <div class="size">${size} ${isWin ? '🏆' : ''}</div>
    <div class="render-slot">${render || `<img src="${garment.image}" alt="${garment.name} size ${size}">`}</div>
    <div class="ring">${sc.score}<small>/100</small></div>
    <b>${sc.label}</b><br><small>Estimated return risk if bought blind: ~${sc.returnRiskPct}% (score-derived, not measured)</small>
    ${zones}</div>`;
}
function scoreboard(renders) {
  const a = $('sizeA').value, b = $('sizeB').value, sa = score(a), sb = score(b);
  const v = FIT.duelVerdict(a, sa, b, sb, opts());
  $('scoreboard').innerHTML = `<div class="arena">${fighterHTML(a, sa, v.winner === a, renders && renders[a])}
    <div class="midvs">VS</div>${fighterHTML(b, sb, v.winner === b, renders && renders[b])}</div>`;
  $('verdict').innerHTML = `<div class="verdictbox"><h3>Verdict: buy ${v.winner}. Return nothing.</h3>
    <p>${v.why}</p><p>Score ${a} ${sa.score} vs ${b} ${sb.score} — deterministic: same body, same garment, same verdict, every time.
    The try-on shows how it looks; the centimetres decide.</p>
    <button class="mini" id="speakBtn">🔊 Hear the verdict</button></div>`;
  $('speakBtn').onclick = () => {
    const u = new SpeechSynthesisUtterance(`PasUkuran verdict. Buy size ${v.winner}. ${v.why} Size ${a} scored ${sa.score} out of 100. Size ${b} scored ${sb.score}.`);
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  };
  return v;
}

/* inputs */
$('preset').onchange = e => { const p = window.PASUKURAN.BODY_PRESETS[e.target.value]; if (!p) return;
  ['chest','waist','shoulder','length'].forEach(z => $('m-' + z).value = p[z]); scoreboard(); };
['m-chest','m-waist','m-shoulder','m-length','sizeA','sizeB'].forEach(id => $(id).oninput = () => scoreboard());
document.querySelectorAll('input[name=pref]').forEach(r => r.onchange = () => scoreboard());
$('consent').onchange = e => $('duelBtn').disabled = !e.target.checked;
$('photo').onchange = e => {
  const f = e.target.files[0]; if (!f) { photoDataUrl = null; return; }
  const img = new Image();
  img.onload = () => { const c = document.createElement('canvas'); const s = Math.min(1, 1400 / Math.max(img.width, img.height));
    c.width = img.width * s; c.height = img.height * s; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    photoDataUrl = c.toDataURL('image/jpeg', 0.88); $('duelStatus').textContent = 'Photo ready (re-encoded locally, max 1400px).'; };
  img.src = URL.createObjectURL(f);
};

/* try-on duel via Clothsy adapter */
async function tryOn(size) {
  const t0 = performance.now();
  const res = await fetch('/api/tryon', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ personRef: photoDataUrl ? 'upload' : 'sample', garmentId: garment.id, size,
      consent: true, personPhotoDataUrl: photoDataUrl || undefined }) });
  let data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Try-on failed');
  while (data.status === 'pending') {
    $('duelStatus').textContent = `Size ${size}: Clothsy is rendering… (${Math.round((performance.now() - t0) / 1000)}s)`;
    await new Promise(r => setTimeout(r, 2500));
    const r2 = await fetch(`/api/tryon?id=${encodeURIComponent(data.tryonId)}&garmentId=${garment.id}&size=${size}`);
    data = await r2.json(); if (!r2.ok) throw new Error(data.error || 'Polling failed');
  }
  if (data.status === 'failed') throw new Error(data.message || 'Clothsy could not render this photo. No credit is charged for a failed try-on.');
  return data;
}
function renderHTML(size, data) {
  const spec = data.renderSpec || {};
  const secs = data.latencyMs != null ? (data.latencyMs / 1000).toFixed(1) + 's' : '—';
  if (spec.imageUrl) return `<img src="${spec.imageUrl}" alt="AI try-on result, size ${size}">
    <p class="note">AI-GENERATED preview · size ${size} · mode ${data.mode} · latency ${secs} · credits used ${data.creditsUsed}</p>`;
  return `<canvas id="mock-${size}" width="520" height="640" aria-label="Mock composite size ${size}"></canvas>
    <p class="note">MOCK composite (not AI) · size ${size} · simulated latency ${secs} · credits used 0</p>`;
}
function drawMock(size, data) {
  const c = $('mock-' + size); if (!c) return; const x = c.getContext('2d');
  const person = new Image(), gar = new Image(); let done = 0;
  const draw = () => { if (++done < 2) return;
    x.fillStyle = '#e8e8e8'; x.fillRect(0, 0, 520, 640);
    x.drawImage(person, 110, 10, 300, 620);
    const w = 300 * (data.renderSpec.scale || 1);
    x.globalAlpha = 0.92; x.drawImage(gar, 260 - w / 2, 90, w, w * 1.15); x.globalAlpha = 1;
    x.fillStyle = '#101010'; x.fillRect(0, 590, 520, 50); x.fillStyle = '#c8f31d';
    x.font = 'bold 26px Verdana'; x.fillText('SIZE ' + size + ' · MOCK', 18, 625); };
  person.onload = draw; gar.onload = draw;
  person.src = photoDataUrl || '/assets/person.jpg'; gar.src = garment.image;
}
$('duelBtn').onclick = async () => {
  $('duelBtn').disabled = true;
  const a = $('sizeA').value, b = $('sizeB').value;
  try {
    $('duelStatus').textContent = 'Duel started — exactly 2 try-ons, no silent extras…';
    const ra = await tryOn(a); const rb = await tryOn(b);
    scoreboard({ [a]: renderHTML(a, ra), [b]: renderHTML(b, rb) });
    drawMock(a, ra); drawMock(b, rb);
    $('duelStatus').textContent = `Duel complete. Mode: ${ra.mode}. Credits used: ${(ra.creditsUsed || 0) + (rb.creditsUsed || 0)}.`;
  } catch (err) {
    $('duelStatus').textContent = '⚠ ' + err.message + ' (No fake result shown — guardrail working as designed.)';
  } finally { $('duelBtn').disabled = !$('consent').checked; }
};

/* bracket tax */
function updateTax() {
  const t = FIT.bracketTax(+$('tax-price').value, +$('tax-fee').value, +$('tax-days').value, +$('tax-times').value);
  $('taxLine').textContent = t.line;
}
['tax-price','tax-fee','tax-days','tax-times'].forEach(id => $(id).oninput = updateTax);

/* anchor */
$('anchorGarment').innerHTML = G.map(g => `<option value="${g.id}">${g.name}</option>`).join('');
function anchor() {
  const g = G.find(x => x.id === $('anchorGarment').value);
  const sizes = Object.keys(g.sizes);
  if (!$('anchorSize').options.length) $('anchorSize').innerHTML = sizes.map(s => `<option ${s === 'M' ? 'selected' : ''}>${s}</option>`).join('');
  const anch = { chest: +$('a-chest').value, waist: +$('a-waist').value, shoulder: +$('a-shoulder').value, length: +$('a-length').value };
  const r = FIT.anchorCompare(anch, g.sizes[$('anchorSize').value]);
  $('anchorOut').innerHTML = `<div class="ring">${r.match}<small>/100 match</small></div><b>${r.label}</b>` +
    FIT.ZONES.map(z => `<div class="zone"><b>${z}</b>: ${r.zones[z].verdict}</div>`).join('');
}
['a-chest','a-waist','a-shoulder','a-length','anchorGarment','anchorSize'].forEach(id => $(id).oninput = anchor);

/* passport */
function passport() {
  const p = FIT.passport(+$('p-chest').value);
  $('passportOut').innerHTML = [['Letter', p.letter], ['US', p.us], ['EU', p.eu], ['UK', p.uk], ['Asia', p.asia]]
    .map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
  return p;
}
$('p-chest').oninput = passport;
$('passportDl').onclick = () => {
  const p = passport(), c = $('passportCanvas'), x = c.getContext('2d');
  x.fillStyle = '#101010'; x.fillRect(0, 0, 1000, 560); x.fillStyle = '#c8f31d';
  x.font = '900 64px Verdana'; x.fillText('SIZE PASSPORT', 50, 110);
  x.fillStyle = '#fff'; x.font = 'bold 40px Verdana';
  x.fillText(`Chest ${$('p-chest').value} cm → ${p.letter}`, 50, 200);
  x.font = '34px Verdana';
  x.fillText(`US ${p.us} · EU ${p.eu} · UK ${p.uk} · Asia ${p.asia}`, 50, 280);
  x.fillStyle = '#ff4d2e'; x.font = '900 36px Verdana';
  x.fillText('STOP BRACKETING. BUY ONE SIZE, ONCE.', 50, 400);
  x.fillStyle = '#fff'; x.font = '24px Verdana'; x.fillText('pasukuran.netlify.app', 50, 470);
  const a = document.createElement('a'); a.download = 'size-passport.png'; a.href = c.toDataURL(); a.click();
};

/* war room */
function war() {
  const rows = window.PASUKURAN.RETAILER_ROWS;
  const cell = r => r.returnPct >= 30 ? 'hot' : r.returnPct >= 18 ? 'warm' : 'cool';
  $('heatmap').innerHTML = `<table><caption class="note">Demo session data (illustrative, not measured sales)</caption>
    <tr><th>Garment</th><th>S</th><th>M</th><th>L</th><th>XL</th></tr>` +
    G.map(g => `<tr><td>${g.name}</td>` + ['S','M','L','XL'].map(s => {
      const r = rows.find(x => x.garmentId === g.id && x.size === s);
      return `<td class="${cell(r)}">${r.returnPct}% returns<br><small>${r.sessions} sessions · ${r.lowFitPct}% low-confidence</small></td>`; }).join('') + '</tr>').join('') + '</table>';
  const p = FIT.retailerProjection(+$('w-orders').value, +$('w-return').value, +$('w-share').value, +$('w-eff').value, +$('w-cost').value);
  $('warOut').textContent = `Projection from your assumptions (not a measured result): ${p.returns} returns/month, ${p.sizeReturns} size-related, ` +
    `${p.prevented} preventable → $${p.monthlySaving.toLocaleString()}/month · $${p.yearlySaving.toLocaleString()}/year.`;
}
['w-orders','w-return','w-share','w-eff','w-cost'].forEach(id => $(id).oninput = war);
$('csvBtn').onclick = () => {
  const csv = 'garment,size,sessions,low_confidence_pct,return_pct_demo\n' +
    window.PASUKURAN.RETAILER_ROWS.map(r => `${r.garmentId},${r.size},${r.sessions},${r.lowFitPct},${r.returnPct}`).join('\n');
  const a = document.createElement('a'); a.download = 'pasukuran-heatmap-demo.csv';
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.click();
};

/* health */
fetch('/api/health').then(r => r.json()).then(h => {
  mode = h.mode;
  $('modeBadge').textContent = h.mode === 'real' ? '● Clothsy API: REAL mode' : '● Try-on engine: MOCK mode (0 credits)';
  $('healthLine').textContent = `Live engine check: /api/health → mode "${h.mode}". ` +
    (h.mode === 'real' ? 'Duels spend real Clothsy credits (2 per duel, logged).' : 'Mock composites spend zero credits.');
}).catch(() => { $('modeBadge').textContent = '● engine check failed — scores still work offline'; });

renderCatalog(); fillSizes(); scoreboard(); updateTax(); anchor(); passport(); war();
if (location.hash === '#demo') { $('consent').checked = true; $('duelBtn').disabled = false; }
