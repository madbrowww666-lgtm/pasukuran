/*
 * PasUkuran — demo catalog + retailer demo data.
 * Measurements in cm. Size charts are per product; body presets are defaults
 * the shopper can edit. Loaded by the browser (window.PASUKURAN) and required
 * by the Node server for garment lookup (module.exports).
 */
(function (root) {
  'use strict';

  var GARMENTS = [
    {
      id: 'oxford-shirt',
      name: 'Kemeja Oxford Pria',
      price: 'Rp 349.000',
      image: '/assets/shirt.svg',
      sizes: {
        S:  { chest: 101, waist: 88,  shoulder: 45.5, length: 69 },
        M:  { chest: 107, waist: 93,  shoulder: 47,   length: 73 },
        L:  { chest: 112, waist: 99,  shoulder: 49,   length: 74 },
        XL: { chest: 118, waist: 105, shoulder: 51,   length: 76 }
      }
    },
    {
      id: 'denim-jacket',
      name: 'Jaket Denim Unisex',
      price: 'Rp 529.000',
      image: '/assets/jacket.svg',
      sizes: {
        S:  { chest: 103, waist: 92,  shoulder: 46, length: 67 },
        M:  { chest: 109, waist: 97,  shoulder: 48, length: 70 },
        L:  { chest: 115, waist: 103, shoulder: 50, length: 73 },
        XL: { chest: 121, waist: 109, shoulder: 52, length: 75 }
      }
    },
    {
      id: 'midi-dress',
      name: 'Gaun Midi Wanita',
      price: 'Rp 459.000',
      image: '/assets/dress.svg',
      sizes: {
        S:  { chest: 92,  waist: 74, shoulder: 39, length: 64 },
        M:  { chest: 96,  waist: 78, shoulder: 40, length: 67 },
        L:  { chest: 102, waist: 84, shoulder: 42, length: 69 },
        XL: { chest: 108, waist: 90, shoulder: 44, length: 71 }
      }
    }
  ];

  var BODY_PRESETS = {
    pria:   { label: 'Pria (contoh)',   chest: 96, waist: 84, shoulder: 45, length: 68 },
    wanita: { label: 'Wanita (contoh)', chest: 88, waist: 70, shoulder: 38, length: 62 }
  };

  /* Retailer demo aggregates (labelled demo data): sessions per product/size,
   * share of sessions whose Fit Confidence Score was < 70, observed return rate %. */
  var RETAILER_ROWS = [
    { garmentId: 'oxford-shirt', size: 'S',  sessions: 412, lowFitPct: 31, returnPct: 27.4 },
    { garmentId: 'oxford-shirt', size: 'M',  sessions: 968, lowFitPct: 9,  returnPct: 11.2 },
    { garmentId: 'oxford-shirt', size: 'L',  sessions: 855, lowFitPct: 22, returnPct: 21.8 },
    { garmentId: 'oxford-shirt', size: 'XL', sessions: 301, lowFitPct: 44, returnPct: 33.1 },
    { garmentId: 'denim-jacket', size: 'S',  sessions: 356, lowFitPct: 12, returnPct: 13.5 },
    { garmentId: 'denim-jacket', size: 'M',  sessions: 702, lowFitPct: 18, returnPct: 17.9 },
    { garmentId: 'denim-jacket', size: 'L',  sessions: 640, lowFitPct: 35, returnPct: 28.6 },
    { garmentId: 'denim-jacket', size: 'XL', sessions: 214, lowFitPct: 52, returnPct: 38.4 },
    { garmentId: 'midi-dress',   size: 'S',  sessions: 489, lowFitPct: 26, returnPct: 24.9 },
    { garmentId: 'midi-dress',   size: 'M',  sessions: 913, lowFitPct: 11, returnPct: 12.6 },
    { garmentId: 'midi-dress',   size: 'L',  sessions: 577, lowFitPct: 29, returnPct: 25.3 },
    { garmentId: 'midi-dress',   size: 'XL', sessions: 198, lowFitPct: 47, returnPct: 35.8 }
  ];

  var DATA = { GARMENTS: GARMENTS, BODY_PRESETS: BODY_PRESETS, RETAILER_ROWS: RETAILER_ROWS };
  if (typeof module !== 'undefined' && module.exports) module.exports = DATA;
  root.PASUKURAN = DATA;
})(typeof window !== 'undefined' ? window : globalThis);
