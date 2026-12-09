/**
 * fase7-peragaan.js — Peragaan FASE 7 di terminal: cara benchmark bekerja, pada UKURAN KECIL.
 *
 * Setiap langkah menampilkan angka yang dihitung saat itu (waktu tiap run, perhitungan ulang statistik, gas per transaksi,
 * matriks TP/TN/FP/FN). Setiap pengukuran diawali "▶ AKSI dari → ke" dan menunggu Enter.
 *
 * CATATAN (aturan 5): peragaan ini TIDAK menulis ke results/ dan angkanya BUKAN data Bab IV (jumlah run kecil, mesin cloud/lain).
 * Angka resmi: `npm run bench` dan `npm run bench:e7` di laptop uji peneliti.
 *
 * Cara menjalankan:  npm run fase7            interaktif (Enter per aksi)
 *                    LANGSUNG=1 npm run fase7    tanpa jeda (juga otomatis bila bukan terminal)
 */

const hre = require("hardhat"); // lingkungan Hardhat: jaringan lokal
const { BrowserProvider } = require("ethers"); // provider tanpa cache
const { stats } = require("../src/bench/stats"); // statistik Persamaan 3.4
const { catatLingkungan } = require("../src/bench/lingkungan"); // E0
const { ukurSeri } = require("../src/bench/pembuktian"); // E4
const { ukurPohon, ukurLayanan } = require("../src/bench/pohonIssuer"); // E6
const { ukurGas } = require("../src/bench/gas"); // E8
const { jalankanSkenario } = require("../src/bench/e2e"); // E7

const judul = (t) => console.log(`\n── ${t} ${"─".repeat(Math.max(0, 74 - t.length))}`); // judul langkah
const baris = (nama, isi) => console.log(`   ${nama.padEnd(34)} ${isi}`); // satu pasang nama–isi
const ms = (x) => `${x.toFixed(1)} ms`; // format milidetik
const langsung = Boolean(process.env.LANGSUNG) || !process.stdin.isTTY; // tanpa jeda bila diminta atau bukan terminal
const rl = langsung ? null : require("readline").createInterface({ input: process.stdin, output: process.stdout }); // pembaca Enter
/** Jeda sebelum satu aksi: siapa → siapa dan apa isinya, lalu menunggu Enter. */
const aksi = async (dari, ke, isi) => { // satu aksi = satu pengukuran
  console.log(`\n   ▶ AKSI  ${dari} → ${ke}: ${isi}`); // apa yang akan terjadi
  if (rl) await new Promise((r) => rl.question("     [Enter] jalankan aksi ini… ", () => r())); // tunggu peneliti
};

async function main() { // fungsi utama
  const provider = new BrowserProvider(hre.network.provider, undefined, { cacheTimeout: -1 }); // jaringan lokal

  judul("1. Lingkungan ukur (E0)   [Tabel 3.11]"); // judul
  await aksi("Penguji", "Mesin ini", "membaca CPU, RAM, versi perangkat lunak, commit; kolom manual ditandai bila kosong"); // jeda
  const env = await catatLingkungan({ hashPtau: false }); // catat tanpa hash ptau
  baris("CPU", `${env.perangkatKeras.cpu} (${env.perangkatKeras.inti} inti)`); // CPU
  baris("Node / snarkjs", `${env.perangkatLunak.node} / ${env.perangkatLunak.snarkjs}`); // versi
  baris("commit", env.reproduksibilitas.commit); // commit
  baris("kondisi manual: daya", env.kondisiUkur.daya); // kolom manual
  baris("pengatur waktu", JSON.stringify(env.pengaturWaktu)); // hrtime

  judul("2. Statistik dihitung ulang dengan tangan   [Persamaan 3.4]"); // judul
  const contoh = [10, 12, 11, 13, 40]; // lima waktu contoh dengan satu pencilan
  await aksi("Penguji", "stats()", `memproses ${JSON.stringify(contoh)}`); // jeda
  const s = stats(contoh); // hitung
  const urut = [...contoh].sort((a, b) => a - b); // urutkan
  baris("terurut", JSON.stringify(urut)); // data terurut
  baris("median", `${s.median}  (nilai tengah urutan ke-3 = ${urut[2]})`); // median
  baris("Q1, Q3, IQR", `${s.q1}, ${s.q3}, ${s.iqr}`); // kuartil
  baris("pagar Tukey", `[${s.q1 - 1.5 * s.iqr}, ${s.q3 + 1.5 * s.iqr}] → pencilan: ${s.outliers} (nilai 40)`); // pagar
  baris("CV = sd / rata-rata", `${s.sd.toFixed(3)} / ${s.mean} = ${(s.cv * 100).toFixed(1)}%`); // koefisien variasi

  judul("3. Satu seri pembuktian d=8 (5 run + 1 pemanasan)   [E4, Tabel 3.9]"); // judul
  await aksi("Penguji", "Prover Groth16", "membuat 5 bukti sungguhan (witness, bukti, verifikasi off-chain) untuk d=8"); // jeda
  const a8 = await ukurSeri({ depth: 8, revoked: 10, runs: 5, warmup: 1 }); // satu seri
  baris("constraint", a8.constraints); // jumlah constraint
  a8.mentah.forEach((r, i) => baris(`run ${i + 1}`, `witness ${ms(r.witnessMs)} | bukti ${ms(r.proveMs)} | verifikasi ${ms(r.verifyMs)}`)); // waktu per run
  baris("median bukti, CV", `${ms(a8.prove.median)}, ${(a8.prove.cv * 100).toFixed(1)}%`); // statistik
  baris("ukuran calldata bukti", `${a8.ukuran.buktiCalldata} byte (8 × 32); public input ${a8.ukuran.publicInputCalldata} byte`); // ukuran

  judul("4. Pertumbuhan terhadap kedalaman: selisih constraint per level   [Persamaan 3.5]"); // judul
  await aksi("Penguji", "Prover Groth16", "satu run per kedalaman 8, 16, 24, 32 untuk membandingkan constraint dan waktu"); // jeda
  const A = []; // hasil per kedalaman
  for (const d of [8, 16, 24, 32]) A.push(await ukurSeri({ depth: d, revoked: 10, runs: 1, warmup: 0 })); // satu run
  A.forEach((x) => baris(`d=${x.depth}`, `constraint ${x.constraints} | bukti ${ms(x.prove.median)}`)); // tampilkan
  for (let k = 1; k < A.length; k++) baris(`Δ ${A[k - 1].depth}→${A[k].depth}`, `(${A[k].constraints} − ${A[k - 1].constraints}) / ${A[k].depth - A[k - 1].depth} = ${(A[k].constraints - A[k - 1].constraints) / (A[k].depth - A[k - 1].depth)} per level`); // selisih per level

  judul("5. Sisi issuer: pohon dan layanan lintasan   [E6]"); // judul
  await aksi("Penguji", "Issuer", "membangun pohon 1.000 ijazah dengan 10% pencabutan merata (d=16), lalu membangun ulang dan membandingkan root"); // jeda
  const p = await ukurPohon({ rate: "10%", pattern: "merata", depth: 16 }); // ukur pohon
  baris("pencabutan disisipkan", `${p.pencabutan} dalam ${ms(p.sisipan.totalMs)} (${p.sisipan.perItemMs.toFixed(2)} ms per item)`); // sisip
  baris("bangun ulang", `${ms(p.bangunUlangMs)} → root sama? ${p.rootSama}`); // bangun ulang
  baris("lintasan median", `${p.lintasan.ms.median.toFixed(3)} ms; muatan ${p.ukuranLintasanByte} byte`); // lintasan
  await aksi("Holder", "Layanan lintasan issuer", "20 permintaan POST /path (5 kredensial dicabut)"); // jeda
  const l = await ukurLayanan({ provider, jumlah: 20, dicabut: 5 }); // layanan
  baris("status", JSON.stringify(l.status)); // status
  baris("latensi p50 / p95", `${ms(l.ms.median)} / ${ms(l.ms.p95)}`); // latensi

  judul("6. Gas on-chain: konstan terhadap jumlah pencabutan   [E8, RQ3]"); // judul
  await aksi("Issuer", "RevocationRegistry", "updateRoot setelah n = 1, 10, 50 pencabutan; pembanding: satu entri status per pencabutan"); // jeda
  const g = await ukurGas({ provider, kedalaman: [32], epoch: 4, ns: [1, 10, 50], panggilan: 3 }); // ukur gas
  baris("updateRoot pertama (eksekusi)", g.updateRoot.issuer1.pertama.eksekusi); // pertama
  for (const [n, x] of Object.entries(g.konstanTerhadapN)) baris(`modul, n=${n}`, `gas total ${x.total} | eksekusi ${x.eksekusi}`); // modul
  for (const [n, x] of Object.entries(g.pembanding.perEpoch)) baris(`status eksplisit, n=${n}`, `gas total ${x.total} | eksekusi ${x.eksekusi}`); // pembanding
  baris("determinisme 3 pengulangan", g.determinisme.identik); // determinisme

  judul("7. Uji menyeluruh skala kecil: 6 kredensial, 2 dicabut   [E7]"); // judul
  await aksi("Holder", "Verifier", "setiap kredensial dicoba: bukti sungguhan, verifikasi off-chain dan check() eth_call"); // jeda
  const e = await jalankanSkenario({ provider, n: 6, persen: 0.34, depth: 8 }); // skenario kecil
  baris("TP / TN / FP / FN", `${e.TP} / ${e.TN} / ${e.FP} / ${e.FN}`); // matriks
  baris("dua jalur tidak sepakat", e.tidakSepakat); // kesepakatan
  baris("ukuran bukti (JSON) berbeda", JSON.stringify(e.ukuranBuktiBerbeda)); // ukuran

  console.log("\nSelesai. Angka di atas BUKAN data Bab IV; angka resmi: npm run bench dan npm run bench:e7 di laptop uji."); // penutup
  if (rl) rl.close(); // tutup pembaca
  process.exit(0); // hentikan koneksi keep-alive
} // akhir main

main().catch((e) => { console.error(e); process.exit(1); }); // galat: kode keluar 1
