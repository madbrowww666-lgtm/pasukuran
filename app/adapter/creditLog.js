'use strict';
/*
 * creditLog — hook pencatatan pemakaian kredit Clothsy.
 *
 * Aturan keras (Mad, 8 Des 2026 — PLAN.md + KREDIT_LOG.md): total 100 kredit;
 * maks 15–20 untuk uji + demo kita; 80+ cadangan juri. Setiap try-on asli
 * yang SELESAI (1 kredit; yang gagal di-refund otomatis oleh Clothsy) wajib
 * tercatat.
 *
 * Dua mode:
 *  - Berkas: bila env CLOTHSY_CREDIT_LOG_PATH menunjuk ke KREDIT_LOG.md,
 *    satu baris tabel ditambahkan (format sama dengan tabel di berkas itu),
 *    total berjalan dihitung dari baris terakhir yang bisa dibaca.
 *  - Konsol (default, mis. Netlify Functions yang filesystem-nya ephemeral):
 *    satu baris terstruktur `CLOTHSY_CREDIT_USED {...}` ke log server,
 *    untuk direkonsiliasi manual ke KREDIT_LOG.md.
 *
 * Hook ini TIDAK PERNAH melempar error ke jalur try-on: kegagalan mencatat
 * dilaporkan ke console.error, hasil try-on tetap dikembalikan ke pengguna.
 */
const fs = require('fs');

const TOTAL_CREDITS = 100;

function formatWib(date) {
  // Asia/Jakarta = UTC+7, tanpa DST.
  const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const p = n => String(n).padStart(2, '0');
  return wib.getUTCFullYear() + '-' + p(wib.getUTCMonth() + 1) + '-' + p(wib.getUTCDate()) +
    ' ' + p(wib.getUTCHours()) + ':' + p(wib.getUTCMinutes()) + ' WIB';
}

/* Baca total berjalan terakhir dari tabel KREDIT_LOG.md (kolom ke-4 baris
 * data terakhir yang angkanya terbaca). Mengembalikan null bila tidak ada. */
function readRunningTotal(markdown) {
  let total = null;
  for (const line of String(markdown).split('\n')) {
    const cells = line.split('|').map(s => s.trim());
    // | Tanggal | Keperluan | Kredit | Total berjalan | Sisa total |
    if (cells.length >= 6 && /^\d+$/.test(cells[3]) && /^\d+$/.test(cells[4])) {
      total = parseInt(cells[4], 10);
    }
  }
  return total;
}

function buildRow(entry, runningTotal) {
  const credits = entry.creditsUsed == null ? 1 : entry.creditsUsed;
  const total = runningTotal == null ? '?' : runningTotal + credits;
  const sisa = runningTotal == null ? '?' : TOTAL_CREDITS - total;
  const keperluan = entry.purpose ||
    ('try-on asli ' + (entry.garmentId || '-') + ' ukuran ' + (entry.size || '-') +
     (entry.tryonId ? ' (id ' + entry.tryonId + ')' : ''));
  return '| ' + formatWib(entry.at || new Date()) + ' | ' + keperluan + ' | ' + credits +
    ' | ' + total + ' | ' + sisa + ' |';
}

/**
 * Buat fungsi pencatat kredit.
 * @param {{env?:Object, logPath?:string, logger?:Function, fsImpl?:Object}} opts
 * @returns {(entry:Object)=>{recorded:string, row?:string}}
 */
function createCreditLogger(opts) {
  const o = opts || {};
  const env = o.env || process.env;
  const logPath = o.logPath || env.CLOTHSY_CREDIT_LOG_PATH || null;
  const logger = o.logger || ((line) => console.log(line));
  const fsImpl = o.fsImpl || fs;

  return function recordCredit(entry) {
    try {
      if (logPath) {
        let existing = '';
        try { existing = fsImpl.readFileSync(logPath, 'utf8'); } catch (e) { /* berkas baru */ }
        const row = buildRow(entry, readRunningTotal(existing));
        const prefix = existing && !existing.endsWith('\n') ? '\n' : '';
        fsImpl.appendFileSync(logPath, prefix + row + '\n');
        return { recorded: 'file', row };
      }
      const line = 'CLOTHSY_CREDIT_USED ' + JSON.stringify({
        at: (entry.at || new Date()).toISOString(),
        tryonId: entry.tryonId || null,
        garmentId: entry.garmentId || null,
        size: entry.size || null,
        creditsUsed: entry.creditsUsed == null ? 1 : entry.creditsUsed,
        purpose: entry.purpose || null
      });
      logger(line);
      return { recorded: 'console', row: line };
    } catch (err) {
      console.error('creditLog: gagal mencatat pemakaian kredit:', err.message);
      return { recorded: 'failed' };
    }
  };
}

module.exports = { createCreditLogger, readRunningTotal, buildRow, formatWib, TOTAL_CREDITS };
