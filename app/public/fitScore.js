/*
 * PasUkuran — Fit Confidence Score (DETERMINISTIC)
 * ------------------------------------------------
 * Pure function of (body measurements, garment size measurements).
 * No LLM, no randomness, no Date/Math.random: same inputs -> same score, always.
 *
 * Formula (also documented in PLAN.md):
 *   For each zone z:  ease_z = garment_z - body_z   (cm)
 *   Each zone has an ideal ease band [lo, hi]:
 *     chest    8..12 cm   weight 0.35
 *     waist    6..10 cm   weight 0.25
 *     shoulder 1.. 3 cm   weight 0.25
 *     length   0.. 4 cm   weight 0.15
 *   Zone score = 100 if ease inside band, else 100 - 6 * (cm outside the band), floor 0.
 *   Final score = round( sum(zoneScore * weight) )  -> integer 0..100.
 *
 * Loaded by the browser (window.FitScore) and by Node unit checks (module.exports).
 */
(function (root) {
  'use strict';

  var ZONES = [
    { key: 'chest',    label: 'Dada',     idealLo: 8, idealHi: 12, weight: 0.35 },
    { key: 'waist',    label: 'Pinggang', idealLo: 6, idealHi: 10, weight: 0.25 },
    { key: 'shoulder', label: 'Bahu',     idealLo: 1, idealHi: 3,  weight: 0.25 },
    { key: 'length',   label: 'Panjang',  idealLo: 0, idealHi: 4,  weight: 0.15 }
  ];
  var PENALTY_PER_CM = 6;

  function zoneScore(ease, lo, hi) {
    if (ease >= lo && ease <= hi) return 100;
    var dist = ease < lo ? lo - ease : ease - hi;
    return Math.max(0, 100 - PENALTY_PER_CM * dist);
  }

  function fmt(n) { return (Math.round(n * 10) / 10).toString().replace('.', ','); }

  function zoneReason(zone, ease) {
    var band = zone.idealLo + '\u2013' + zone.idealHi + ' cm';
    if (ease >= zone.idealLo && ease <= zone.idealHi) {
      return zone.label + ': kelonggaran +' + fmt(ease) + ' cm \u2014 di dalam pita ideal ' + band + '. Pas.';
    }
    if (ease < zone.idealLo) {
      return zone.label + ': kelonggaran +' + fmt(ease) + ' cm \u2014 di bawah ideal ' + band + '. Cenderung sempit/menempel.';
    }
    return zone.label + ': kelonggaran +' + fmt(ease) + ' cm \u2014 di atas ideal ' + band + '. Cenderung longgar.';
  }

  function verdictFor(score) {
    if (score >= 85) return 'Sangat pas \u2014 beli ukuran ini.';
    if (score >= 70) return 'Pas \u2014 aman dibeli.';
    if (score >= 55) return 'Cukup \u2014 periksa zona terlemah sebelum membeli.';
    return 'Berisiko tidak pas \u2014 pertimbangkan ukuran lain.';
  }

  /**
   * @param {Object} body    {chest, waist, shoulder, length} in cm
   * @param {Object} garment {chest, waist, shoulder, length} in cm (one size of one product)
   * @returns {{score:number, verdict:string, zones:Array}}
   */
  function scoreFit(body, garment) {
    var zones = ZONES.map(function (z) {
      var ease = garment[z.key] - body[z.key];
      return {
        key: z.key,
        label: z.label,
        easeCm: Math.round(ease * 10) / 10,
        score: zoneScore(ease, z.idealLo, z.idealHi),
        reason: zoneReason(z, ease)
      };
    });
    var total = zones.reduce(function (acc, zz, i) { return acc + zz.score * ZONES[i].weight; }, 0);
    var score = Math.round(total);
    return { score: score, verdict: verdictFor(score), zones: zones };
  }

  var FitScore = { ZONES: ZONES, zoneScore: zoneScore, scoreFit: scoreFit, verdictFor: verdictFor };
  if (typeof module !== 'undefined' && module.exports) module.exports = FitScore;
  root.FitScore = FitScore;
})(typeof window !== 'undefined' ? window : globalThis);
