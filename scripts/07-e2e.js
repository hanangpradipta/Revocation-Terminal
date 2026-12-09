/**
 * 07-e2e.js — Uji menyeluruh E7: n kredensial × 3 skenario tingkat pencabutan, bukti SUNGGUHAN untuk setiap kredensial.
 *
 * Panjang (±jam di laptop): npm run bench:e7        Variabel: E7_N (1200)  E7_DEPTH (32)  BENCH_OUT ("results/fase7")
 * Contoh uji cepat: E7_N=30 E7_DEPTH=8 npm run bench:e7
 */

const fs = require("fs"); // menulis hasil
const path = require("path"); // menyusun alamat
const hre = require("hardhat"); // jaringan lokal
const { BrowserProvider } = require("ethers"); // provider tanpa cache
const { ROOT } = require("../src/common/paths"); // folder utama
const { ujiMenyeluruh } = require("../src/bench/e2e"); // E7

async function main() { // fungsi utama
  const n = Number(process.env.E7_N || 1200); // jumlah kredensial
  const depth = Number(process.env.E7_DEPTH || 32); // kedalaman pohon
  const out = path.resolve(ROOT, process.env.BENCH_OUT || "results/fase7"); // folder keluaran
  fs.mkdirSync(out, { recursive: true }); // siapkan folder
  const provider = new BrowserProvider(hre.network.provider, undefined, { cacheTimeout: -1 }); // jaringan lokal
  const hasil = await ujiMenyeluruh({ provider, n, depth, progres: (t) => process.stderr.write(`\r  ${t}        `) }); // jalankan
  process.stderr.write("\n"); // baris baru
  fs.writeFileSync(path.join(out, "e7-menyeluruh.json"), JSON.stringify({ n, depth, hasil }, null, 2) + "\n"); // simpan
  for (const h of hasil) console.log(`${h.nama.padEnd(7)} dicabut ${h.dicabut}: TP ${h.TP} TN ${h.TN} FP ${h.FP} FN ${h.FN}  dua jalur tidak sepakat ${h.tidakSepakat}  median total ${h.waktuTotalMs ? h.waktuTotalMs.median.toFixed(0) : "-"} ms`); // ringkasan
  process.exit(0); // hentikan koneksi keep-alive
} // akhir main

main().catch((e) => { console.error(e); process.exit(1); }); // galat: kode keluar 1
