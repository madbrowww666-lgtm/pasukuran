/* Unit checks for the deterministic Fit Confidence Score. Run: node app/test/fitScore.test.js */
'use strict';
const assert = require('assert');
const FitScore = require('../public/fitScore.js');

const body = { chest: 96, waist: 84, shoulder: 45, length: 68 };
const shirtM = { chest: 107, waist: 93, shoulder: 47, length: 73 };
const shirtL = { chest: 112, waist: 99, shoulder: 49, length: 74 };
const shirtXL = { chest: 118, waist: 105, shoulder: 51, length: 76 };

// 1) Hand-computed fixture: shirt M vs body.
//    chest ease 11 in [8,12] -> 100; waist ease 9 in [6,10] -> 100;
//    shoulder ease 2 in [1,3] -> 100; length ease 5, 1 cm above band -> 94.
//    total = 100*.35 + 100*.25 + 100*.25 + 94*.15 = 99.1 -> 99.
const rM = FitScore.scoreFit(body, shirtM);
assert.strictEqual(rM.score, 99, 'shirt M score');
assert.deepStrictEqual(rM.zones.map(z => z.score), [100, 100, 100, 94], 'shirt M zone scores');

// 2) Determinism: same inputs, 50 runs, identical deep result.
for (let i = 0; i < 50; i++) {
  assert.deepStrictEqual(FitScore.scoreFit(body, shirtM), rM, 'determinism run ' + i);
}

// 3) Ordering sanity: M > L > XL for this body.
const rL = FitScore.scoreFit(body, shirtL);
const rXL = FitScore.scoreFit(body, shirtXL);
assert.ok(rM.score > rL.score && rL.score > rXL.score, 'ordering M>L>XL: ' + [rM.score, rL.score, rXL.score]);

// 4) Zone edge cases: exactly on band edges scores 100; far outside floors at 0.
assert.strictEqual(FitScore.zoneScore(8, 8, 12), 100);
assert.strictEqual(FitScore.zoneScore(12, 8, 12), 100);
assert.strictEqual(FitScore.zoneScore(-50, 8, 12), 0);
assert.strictEqual(FitScore.zoneScore(7, 8, 12), 94);

// 5) Every zone produces a human-readable reason mentioning its label.
rL.zones.forEach(z => {
  assert.ok(typeof z.reason === 'string' && z.reason.includes(z.label), 'reason for ' + z.key);
});

console.log('fitScore.test.js: ALL CHECKS PASSED');
console.log('Sample outputs (body: dada 96, pinggang 84, bahu 45, panjang 68):');
[['M', rM], ['L', rL], ['XL', rXL]].forEach(([size, r]) => {
  console.log('  Kemeja Oxford ukuran ' + size + ' -> skor ' + r.score + ' (' + r.verdict + ')');
  r.zones.forEach(z => console.log('    - ' + z.reason + ' [zona ' + z.score + ']'));
});
