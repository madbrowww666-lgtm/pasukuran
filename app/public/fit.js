/* PasUkuran Fit Engine v2 — deterministic, auditable, zero LLM, zero randomness.
   Same inputs -> same score, forever. Shared by browser + Node tests. */
(function (root) {
  'use strict';
  var ZONES = ['chest', 'waist', 'shoulder', 'length'];
  var WEIGHT = { chest: 0.35, waist: 0.25, shoulder: 0.25, length: 0.15 };
  var BAND = { chest: [8, 12], waist: [6, 10], shoulder: [1, 3], length: [0, 4] };
  var PREF_SHIFT = { slim: -2, regular: 0, relaxed: 3 };

  function scoreFit(body, garment, opts) {
    opts = opts || {};
    var pref = PREF_SHIFT[opts.pref] != null ? PREF_SHIFT[opts.pref] : 0;
    var stretch = Math.max(0, Math.min(20, +opts.stretchPct || 0)); // % fabric give
    var shrink = Math.max(0, Math.min(10, +opts.shrinkPct || 0));   // % after wash
    var zones = {}, total = 0;
    ZONES.forEach(function (z) {
      var eff = garment[z] * (1 - shrink / 100);          // garment after washing
      var ease = eff - body[z];
      var shift = (z === 'chest' || z === 'waist') ? pref : pref / 2;
      var lo = BAND[z][0] + shift, hi = BAND[z][1] + shift;
      // stretch forgives tightness only (fabric gives), never bagginess
      if (z === 'chest' || z === 'waist') lo -= stretch * 0.15;
      var dist = ease < lo ? lo - ease : ease > hi ? ease - hi : 0;
      var score = Math.max(0, Math.round(100 - dist * 6));
      zones[z] = {
        ease: Math.round(ease * 10) / 10, band: [Math.round(lo * 10) / 10, Math.round(hi * 10) / 10],
        score: score,
        verdict: dist === 0 ? 'in the ideal ease band'
          : ease < lo ? Math.abs(Math.round((ease - lo) * 10) / 10) + ' cm tighter than ideal — will pull / restrict'
          : Math.round((ease - hi) * 10) / 10 + ' cm looser than ideal — will drape / billow'
      };
      total += score * WEIGHT[z];
    });
    var score = Math.round(total);
    return {
      score: score, zones: zones,
      label: score >= 90 ? 'BUY THIS SIZE' : score >= 75 ? 'Safe buy' : score >= 55 ? 'Risky — between sizes' : 'Do not buy this size',
      returnRiskPct: Math.max(3, Math.min(65, Math.round((100 - score) * 0.72)))
    };
  }

  /* Between-sizes advisor: when two sizes are close, preference + shrink decide. */
  function duelVerdict(aSize, a, bSize, b, opts) {
    opts = opts || {};
    var gap = Math.abs(a.score - b.score);
    var winner = a.score >= b.score ? aSize : bSize;
    var loser = winner === aSize ? bSize : aSize;
    var why;
    if (gap >= 12) why = 'Clear knockout: ' + winner + ' beats ' + loser + ' by ' + gap + ' points. Bracketing both would waste a return.';
    else if (gap >= 5) why = winner + ' wins by ' + gap + ' points. ' + loser + ' is wearable, but the zone evidence favours ' + winner + '.';
    else {
      why = 'Photo finish (' + gap + ' pts). Tie-break: ';
      if ((opts.shrinkPct || 0) >= 2) why += 'fabric shrinks ~' + opts.shrinkPct + '% after washing, so the larger size survives laundry day.';
      else if (opts.pref === 'relaxed') why += 'you chose a relaxed fit, so extra ease is a feature, not a flaw.';
      else if (opts.pref === 'slim') why += 'you chose a slim fit, so the closer cut is the point.';
      else why += 'regular fit + no shrink risk means take the higher score and stop second-guessing.';
      if ((opts.shrinkPct || 0) >= 2 || opts.pref === 'relaxed') winner = [aSize, bSize].sort().pop() === 'XL' || [aSize, bSize].includes('L') ? (aSize === 'XL' || bSize === 'XL' ? 'XL' : 'L') : winner;
    }
    return { winner: winner, loser: loser, gap: gap, why: why };
  }

  /* Anchor mode: compare candidate garment to the shopper's favourite garment.
     People rarely know their chest in cm. They know the shirt that fits. */
  function anchorCompare(anchor, candidate) {
    var zones = {}, worst = 0;
    ZONES.forEach(function (z) {
      var d = Math.round((candidate[z] - anchor[z]) * 10) / 10;
      zones[z] = { diff: d, verdict: Math.abs(d) <= 1 ? 'same as your favourite' : d > 0 ? d + ' cm roomier than your favourite' : Math.abs(d) + ' cm tighter than your favourite' };
      worst = Math.max(worst, Math.abs(d));
    });
    return { zones: zones, match: Math.max(0, Math.round(100 - worst * 9)),
      label: worst <= 1.5 ? 'Near-clone of your favourite — buy with confidence' : worst <= 3 ? 'Close cousin — small feel difference' : 'Different animal — expect a different fit' };
  }

  /* Size passport: generic cross-system conversion from chest cm (documented approximation). */
  var PASSPORT = [
    { max: 88, letter: 'XS', us: '34', eu: '44', uk: '34', asia: 'S (runs small)' },
    { max: 96, letter: 'S', us: '36', eu: '46', uk: '36', asia: 'M' },
    { max: 104, letter: 'M', us: '38–40', eu: '48–50', uk: '38–40', asia: 'L' },
    { max: 112, letter: 'L', us: '42', eu: '52', uk: '42', asia: 'XL' },
    { max: 122, letter: 'XL', us: '44', eu: '54', uk: '44', asia: 'XXL' },
    { max: 999, letter: 'XXL', us: '46+', eu: '56+', uk: '46+', asia: 'XXXL+' }
  ];
  function passport(chestCm) {
    for (var i = 0; i < PASSPORT.length; i++) if (chestCm <= PASSPORT[i].max) return PASSPORT[i];
    return PASSPORT[PASSPORT.length - 1];
  }

  /* Bracket tax: what buying two sizes actually costs the shopper. */
  function bracketTax(price, returnFee, refundDays, timesPerYear) {
    var tied = price; // the extra size's money, held hostage
    return {
      moneyTiedUp: tied, feesPerYear: Math.round(returnFee * timesPerYear),
      daysMoneyGone: refundDays * timesPerYear,
      line: 'Every bracket locks $' + tied + ' for ~' + refundDays + ' days. ' + timesPerYear +
        ' brackets a year = $' + Math.round(returnFee * timesPerYear) + ' in return fees and ' +
        (refundDays * timesPerYear) + ' days with your money in a warehouse.'
    };
  }

  function retailerProjection(orders, returnPct, sizeSharePct, effectivenessPct, costPerReturn) {
    var returns = orders * returnPct / 100;
    var sizeReturns = returns * sizeSharePct / 100;
    var prevented = Math.round(sizeReturns * effectivenessPct / 100);
    return { returns: Math.round(returns), sizeReturns: Math.round(sizeReturns), prevented: prevented,
      monthlySaving: Math.round(prevented * costPerReturn), yearlySaving: Math.round(prevented * costPerReturn * 12) };
  }

  var API = { scoreFit: scoreFit, duelVerdict: duelVerdict, anchorCompare: anchorCompare, passport: passport, bracketTax: bracketTax, retailerProjection: retailerProjection, ZONES: ZONES };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  root.FIT = API;
})(typeof window !== 'undefined' ? window : globalThis);
