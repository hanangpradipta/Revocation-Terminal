/**
 * bench-worker.js — Menjalankan SATU seri benchmark di proses Node terpisah agar RAM puncaknya terukur bersih.
 *
 * Alasan: puncak RAM (maxRSS) bersifat kumulatif dalam satu proses. Bila semua seri dijalankan dalam satu proses,
 * seri awal "mengotori" angka seri berikutnya. Setara dengan /usr/bin/time -v pada Excel E4-03 (Maximum resident set size).
 *
 * Pemakaian (dipanggil otomatis oleh scripts/07-benchmark.js):
 *   node scripts/lib/bench-worker.js '{"depth":32,"runs":30,"warmup":3,"revoked":100,"schemaId":1}'
 * Keluaran: satu baris JSON di stdout (kemajuan ditulis ke stderr).
 */

const { ukurSeri } = require("../../src/bench/pembuktian"); // pengukur seri

const opsi = JSON.parse(process.argv[2] || "{}"); // opsi seri dari argumen
ukurSeri({ ...opsi, progres: (t) => process.stderr.write(`\r  ${t}   `) }) // jalankan dengan pelapor kemajuan ke stderr
  .then((hasil) => { // selesai
    process.stderr.write("\n"); // baris baru setelah kemajuan
    const puncakKB = process.resourceUsage().maxRSS; // RAM puncak proses ini (KB di Linux)
    process.stdout.write(JSON.stringify({ ...hasil, ramPuncakMB: puncakKB / 1024 }) + "\n"); // satu baris JSON
    process.exit(0); // hentikan worker thread snarkjs
  }) // akhir then
  .catch((e) => { console.error(e); process.exit(1); }); // galat: kode keluar 1
