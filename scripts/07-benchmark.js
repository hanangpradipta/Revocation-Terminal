/**
 * 07-benchmark.js — Benchmark FASE 7 (H1, RQ3): E0 lingkungan, E4 pembuktian, E6 pohon dan layanan, E8 gas.
 *
 * Jalankan di LAPTOP UJI peneliti (angka resmi Bab IV hanya dari sana):  npm run bench
 * Variabel lingkungan (semua opsional):
 *   BENCH_RUNS (30)  BENCH_WARMUP (3)  BENCH_DEPTHS ("8,16,24,32")  BENCH_OUT ("results/fase7")
 *   BENCH_DAYA BENCH_MODE BENCH_APLIKASI BENCH_SUHU_AWAL BENCH_FREKUENSI_AWAL  → dicatat apa adanya di env.json (E0)
 *   BENCH_SKIP_E6=1 / BENCH_SKIP_E8=1 untuk melewati bagian tertentu.
 * Uji menyeluruh E7 dijalankan terpisah: npm run bench:e7
 *
 * Seri pembuktian dijalankan di PROSES ANAK terpisah (scripts/lib/bench-worker.js) agar RAM puncak per seri bersih.
 */

const fs = require("fs"); // menulis hasil
const path = require("path"); // menyusun alamat
const { execFileSync } = require("child_process"); // menjalankan worker
const hre = require("hardhat"); // jaringan lokal untuk E6 dan E8
const { BrowserProvider } = require("ethers"); // provider tanpa cache
const { ROOT } = require("../src/common/paths"); // folder utama proyek
const { catatLingkungan } = require("../src/bench/lingkungan"); // E0
const { ukurPohon, ukurLayanan } = require("../src/bench/pohonIssuer"); // E6
const { ukurGas } = require("../src/bench/gas"); // E8

const RUNS = Number(process.env.BENCH_RUNS || 30); // jumlah pengukuran
const WARMUP = Number(process.env.BENCH_WARMUP || 3); // jumlah pemanasan
const DEPTHS = (process.env.BENCH_DEPTHS || "8,16,24,32").split(",").map(Number); // kedalaman seri A
const OUT = path.resolve(ROOT, process.env.BENCH_OUT || "results/fase7"); // folder keluaran

/** Menjalankan satu seri di proses anak dan mengembalikan hasil JSON-nya. */
function seri(opsi) { // satu seri
  console.log(`  seri d=${opsi.depth} skema=${opsi.schemaId} dicabut=${opsi.revoked} (${opsi.runs} run + ${opsi.warmup} pemanasan)`); // penanda
  const out = execFileSync(process.execPath, [path.join(ROOT, "scripts", "lib", "bench-worker.js"), JSON.stringify(opsi)], { encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "inherit"] }); // worker
  return JSON.parse(out.trim().split("\n").pop()); // baris JSON terakhir
} // akhir seri

/** Ringkasan satu baris untuk tabel terminal. */
const ringkas = (s) => `constraint ${s.constraints}  witness ${s.witness.median.toFixed(0)} ms  bukti ${s.prove.median.toFixed(0)} ms (CV ${(s.prove.cv * 100).toFixed(1)}%)  total ${s.total.median.toFixed(0)} ms  verifikasi ${s.verify.median.toFixed(1)} ms  RAM puncak ${s.ramPuncakMB.toFixed(0)} MB`; // teks tabel

async function main() { // fungsi utama
  fs.mkdirSync(OUT, { recursive: true }); // siapkan folder
  const simpan = (nama, isi) => fs.writeFileSync(path.join(OUT, nama), JSON.stringify(isi, null, 2) + "\n"); // tulis JSON

  console.log("== E0 lingkungan =="); // judul
  const env = await catatLingkungan({}); // catat
  simpan("env.json", env); // simpan
  console.log(`  ${env.perangkatKeras.cpu || "CPU ?"} | Node ${env.perangkatLunak.node} | commit ${env.reproduksibilitas.commit}`); // ringkasan
  const belum = Object.entries(env.kondisiUkur).filter(([, v]) => v === "BELUM DIISI").map(([k]) => k); // kondisi manual belum diisi
  if (belum.length) console.log(`  PERHATIAN: kondisi ukur belum diisi (${belum.join(", ")}); isi variabel BENCH_* sebelum run resmi.`); // peringatan

  console.log("== E4 seri A: kedalaman =="); // judul
  const A = DEPTHS.map((d) => seri({ depth: d, runs: RUNS, warmup: WARMUP, revoked: 100, schemaId: 1 })); // seri A
  A.forEach((s) => console.log("  " + ringkas(s))); // tampilkan
  console.log("== E4 seri B: jenis kredensial (d=32) =="); // judul
  const B = { ijazah: A.find((s) => s.depth === 32) || seri({ depth: 32, runs: RUNS, warmup: WARMUP, revoked: 100, schemaId: 1 }), sertifikat: seri({ depth: 32, runs: RUNS, warmup: WARMUP, revoked: 100, schemaId: 2 }) }; // ijazah memakai seri A d=32
  console.log("== E4 seri C: isi pohon (d=32) =="); // judul
  const C = {}; // hasil seri C
  for (const r of [10, 50, 100]) C[r] = r === 100 ? B.ijazah : seri({ depth: 32, runs: RUNS, warmup: WARMUP, revoked: r, schemaId: 1 }); // 100 memakai seri A
  simpan("e4-pembuktian.json", { runs: RUNS, warmup: WARMUP, A, B, C }); // simpan

  // Keputusan H1 dua versi (konflik ambang ditandai untuk dicocokkan peneliti dengan Tabel 3.10; ambang TIDAK dipilih dari hasil).
  const a32 = A.find((s) => s.depth === 32); // seri d=32
  const delta = []; // selisih constraint per level
  for (let k = 1; k < A.length; k++) delta.push((A[k].constraints - A[k - 1].constraints) / (A[k].depth - A[k - 1].depth)); // per level
  const h1 = { // ringkasan H1
    versiBabIII: a32 ? { medianBuktiMs: a32.prove.median, ambangMs: 1000, lolos: a32.prove.median <= 1000, deltaConstraintPerLevel: delta, deltaKonstan: delta.every((x) => x === delta[0]) } : null, // median bukti + Δ konstan
    versiExcelA1: a32 ? { medianTotalMs: a32.total.median, ambangMs: 1000, lolos: a32.total.median <= 1000 } : null, // median witness + bukti
    catatan: "Dua rumusan ambang berbeda; peneliti mencocokkan dengan Tabel 3.10. Ambang tidak dipilih setelah melihat hasil.", // penjelasan
  }; // akhir h1
  simpan("h1.json", h1); // simpan
  console.log("== H1 =="); // judul
  if (a32) console.log(`  Bab III : median bukti d=32 = ${a32.prove.median.toFixed(0)} ms (≤1000? ${h1.versiBabIII.lolos}); Δ constraint/level = ${delta.join(", ")} (konstan? ${h1.versiBabIII.deltaKonstan})\n  Excel A1: median total d=32 = ${a32.total.median.toFixed(0)} ms (≤1000? ${h1.versiExcelA1.lolos})`); // dua versi

  const provider = new BrowserProvider(hre.network.provider, undefined, { cacheTimeout: -1 }); // jaringan lokal

  if (!process.env.BENCH_SKIP_E6) { // E6
    console.log("== E6 pohon dan layanan =="); // judul
    const pohon = []; // hasil per skenario
    for (const [rate, pattern] of [["1%", "merata"], ["5%", "merata"], ["10%", "merata"], ["1%", "berkelompok"], ["5%", "berkelompok"], ["10%", "berkelompok"]]) { // enam skenario
      const r = await ukurPohon({ rate, pattern }); // ukur
      pohon.push({ rate, pattern, ...r }); // simpan
      console.log(`  ${rate} ${pattern}: sisip ${r.sisipan.totalMs.toFixed(0)} ms, bangun ulang ${r.bangunUlangMs.toFixed(0)} ms, lintasan median ${r.lintasan.ms.median.toFixed(2)} ms`); // ringkasan
    } // akhir skenario
    const layanan = await ukurLayanan({ provider }); // latensi HTTP
    console.log(`  layanan /path: p50 ${layanan.ms.median.toFixed(1)} ms, p95 ${layanan.ms.p95.toFixed(1)} ms`); // ringkasan
    simpan("e6-pohon.json", { pohon, layanan }); // simpan
  } // akhir E6

  if (!process.env.BENCH_SKIP_E8) { // E8
    console.log("== E8 gas =="); // judul
    const bukti = {}; // bukti sah per kedalaman dari seri A
    for (const s of A) bukti[s.depth] = s.contoh; // contoh bukti
    const gas = await ukurGas({ provider, bukti }); // ukur gas
    simpan("e8-gas.json", gas); // simpan
    const u = gas.updateRoot.issuer1; // issuer 1
    console.log(`  updateRoot pertama ${u.pertama.eksekusi} / tunak ${u.tunak[0].eksekusi} gas eksekusi; konstan terhadap n: ${Object.entries(gas.konstanTerhadapN).map(([n, g]) => `${n}→${g.eksekusi}`).join(", ")}; determinisme ${gas.determinisme.identik}`); // ringkasan
  } // akhir E8

  console.log(`\nHasil ditulis ke ${path.relative(ROOT, OUT)}/. Angka resmi Bab IV hanya dari laptop uji peneliti.`); // penutup
  process.exit(0); // hentikan koneksi keep-alive
} // akhir main

main().catch((e) => { console.error(e); process.exit(1); }); // galat: kode keluar 1
