/**
 * fase6-peragaan.js — Peragaan FASE 6 di terminal: data sintetis, uji fungsional F1–F10 (H3), dan uji privasi P1–P5 (H2).
 *
 * Gaya sama dengan fase 1–5: setiap langkah menampilkan BUKTI TEKNIS yang dihitung saat itu
 * (hash berkas, hasil dua jalur verifikasi, pesan penolakan asli dari verifier atau holder, bukti serangan),
 * bukan kalimat keterangan tetap. Setiap skenario diawali "AKSI penyerang/penguji → sasaran: isi" dan menunggu Enter.
 *
 * CATATAN (aturan 5): peragaan ini TIDAK menulis ke results/. Angka resmi untuk Bab IV hanya dari `npm run test:fase6`.
 * s dan h tidak pernah dicetak.
 *
 * Cara menjalankan:  npm run fase6            interaktif (Enter per aksi)
 *                    LANGSUNG=1 npm run fase6    tanpa jeda (juga otomatis bila bukan terminal)
 *                    (PowerShell: $env:LANGSUNG=1; npm run fase6)
 */

const path = require("path"); // menyusun alamat berkas
const { execFileSync } = require("child_process"); // menjalankan ulang pembangkit data
const hre = require("hardhat"); // lingkungan Hardhat: jaringan lokal
const { ethers } = require("ethers"); // ethers.js: provider
const common = require("../src/common"); // fondasi + zk + did + vc
const { ROOT, RevocationTree, generateSecret, hashSecret, generateCredId, computeCommitment, addressToField } = common; // fungsi yang dipakai
const { getGenesisKey } = require("../src/common/revocationTree"); // key daun genesis
const { sha256Berkas } = require("../src/common/berkas"); // hash berkas teks yang tahan CRLF
const { loadDataset } = require("../src/app/dataset"); // pembaca data sintetis
const { createScenarioEnv, runFunctional, runPrivacy, FUNCTIONAL, PRIVACY } = require("../src/scenarios"); // lingkungan + skenario F1–F10 dan P1–P5
const { MODES } = require("../src/scenarios/functional"); // dua jalur verifikasi: eth_call dan offchain
const { SAMPLE_SUBJECTS } = require("../src/app/system"); // atribut contoh

/* ---------- pencetak ---------- */

const singkat = (x) => { const s = String(x); return s.length > 20 ? `${s.slice(0, 10)}…${s.slice(-6)}` : s; }; // memendekkan bilangan panjang
const judul = (t) => console.log(`\n── ${t} ${"─".repeat(Math.max(0, 74 - t.length))}`); // judul langkah
const baris = (nama, isi) => console.log(`   ${nama.padEnd(34)} ${isi}`); // satu pasang nama–isi
const tf = (b) => (b ? "true" : "false"); // tanda benar/salah
const langsung = Boolean(process.env.LANGSUNG) || !process.stdin.isTTY; // tanpa jeda bila diminta atau bukan terminal; Hardhat menolak opsi --langsung
const rl = langsung ? null : require("readline").createInterface({ input: process.stdin, output: process.stdout }); // pembaca Enter
/** Jeda sebelum satu aksi: menampilkan siapa → siapa dan apa isinya, lalu menunggu Enter. */
const aksi = async (dari, ke, isi) => { // satu aksi = satu percobaan
  console.log(`\n   AKSI  ${dari} → ${ke}: ${isi}`); // apa yang akan terjadi
  if (rl) await new Promise((r) => rl.question("     [Enter] jalankan aksi ini… ", () => r())); // tunggu peneliti
};

/* Pesan "ERROR: ..." dari mesin witness snarkjs muncul mentah saat sirkuit menolak input (F7, P1); alasan penolakan yang sebenarnya sudah dicetak oleh peragaan ini. */
for (const nama of ["log", "error"]) { // dua saluran keluaran konsol
  const asli = console[nama].bind(console); // fungsi cetak asli
  console[nama] = (...a) => { if (typeof a[0] === "string" && /^\s*ERROR:/.test(a[0])) return; asli(...a); }; // buang hanya pesan yang diawali ERROR:
} // akhir penyaring

async function main() { // fungsi utama peragaan
  const ringkasan = []; // [nama, lolos]
  const catat = (nama, ok) => ringkasan.push([nama, ok]); // satu baris ringkasan
  const provider = () => new ethers.BrowserProvider(hre.network.provider, undefined, { cacheTimeout: -1 }); // provider baru tanpa cache

  /* ===== 1. Data sintetis ===== */
  judul("1. Data sintetis: seed tetap, hash berkas, bentuk data"); // judul
  const manifest = require("fs").readFileSync(path.join(ROOT, "data", "synthetic", "manifest.json"), "utf8"); // hash yang tercatat
  const tercatat = JSON.parse(manifest).files; // nama berkas → hash
  await aksi("Penguji", "Pembangkit data", "menjalankan ulang scripts/06-generate-data.js (seed 20261112), lalu membandingkan hash dengan manifest"); // jeda
  execFileSync(process.execPath, [path.join(ROOT, "scripts", "06-generate-data.js")], { stdio: "ignore" }); // bangkitkan ulang
  let identik = true; // apakah semua hash sama
  for (const [f, h] of Object.entries(tercatat)) { // setiap berkas
    const baru = sha256Berkas(path.join(ROOT, "data", "synthetic", f)); // hash hasil bangkit ulang
    baris(f, `${baru.slice(0, 16)}…  = manifest? ${tf(baru === h)}`); // perbandingan
    identik = identik && baru === h; // akumulasi
  }
  const ijazah = loadDataset("ijazah").records; // 1.000 ijazah
  const sertifikat = loadDataset("sertifikat").records; // 200 sertifikat
  const sk = loadDataset("revocations").scenarios; // 6 skenario pencabutan
  baris("jumlah ijazah / sertifikat", `${ijazah.length} / ${sertifikat.length}`); // Tabel 3.5
  baris("skenario pencabutan (tingkat × pola)", sk.map((s) => `${s.rate}/${s.pattern}=${s.revocations.length}`).join("  ")); // 6 skenario
  const bk = sk.find((s) => s.rate === "10%" && s.pattern === "berkelompok"); // 100 pencabutan berkelompok
  const dalam = bk.revocations.filter((r) => (r.day >= 18 && r.day <= 31) || (r.day >= 199 && r.day <= 212)).length; // jatuh di dua minggu akhir semester
  baris("berkelompok: di akhir semester", `${dalam} dari ${bk.revocations.length}  (target ±70%; dihitung dari hari 18–31 dan 199–212, yaitu 14 hari sampai hari ke-31 dan ke-212)`); // pola
  const idx = (r, p) => sk.find((s) => s.rate === r && s.pattern === p).revocations.map((x) => x.index); // indeks yang dicabut
  baris("himpunan bersarang 10 ⊂ 50 ⊂ 100", tf(JSON.stringify(idx("5%", "merata").slice(0, 10)) === JSON.stringify(idx("1%", "merata")) && JSON.stringify(idx("10%", "merata").slice(0, 50)) === JSON.stringify(idx("5%", "merata")))); // bersarang
  baris("contoh rekaman ijazah (fiktif)", JSON.stringify(ijazah[0])); // satu contoh
  catat("data sintetis identik dengan manifest (seed tetap)", identik); // ringkasan

  /* ===== 2. Tumbukan daun ===== */
  judul("2. Posisi daun pada d = 32: adakah tumbukan?"); // judul
  await aksi("Penguji", "Pohon pencabutan", "membuat 1.000 commitment acak, mencabut 100, lalu meminta lintasan non-inklusi untuk 900 sisanya"); // jeda
  const issuerId = addressToField("0x1000000000000000000000000000000000000001"); // issuer fiktif
  const cs = []; // 1.000 commitment
  for (let i = 0; i < 1000; i++) cs.push(await computeCommitment({ credId: generateCredId(), issuerId, schemaId: 1n, h: await hashSecret(generateSecret()) })); // C acak
  const pohon = await RevocationTree.create(32); // pohon kedalaman 32
  const cab = new Set(idx("10%", "merata")); // 100 indeks yang dicabut
  let tumbukan = 0; // galat penyisipan
  for (const i of cab) { try { await pohon.revoke(cs[i]); } catch { tumbukan++; } } // sisipkan daun
  let tanpaLintasan = 0; // kredensial aktif tanpa lintasan
  for (let i = 0; i < cs.length; i++) { if (cab.has(i)) continue; try { await pohon.getNonInclusionWitness(cs[i]); } catch { tanpaLintasan++; } } // lintasan 900 kredensial
  baris("penyisipan gagal / tanpa lintasan", `${tumbukan} / ${tanpaLintasan}`); // hasil terhitung
  baris("peluang tumbukan teoretis", `${(100 ** 2)} / ${2 ** 33} = ${((100 ** 2) / 2 ** 33).toExponential(2)}   (ulang tahun: 100² / 2³³)`); // perhitungan
  catat("tidak ada tumbukan posisi daun (d = 32)", tumbukan === 0 && tanpaLintasan === 0); // ringkasan

  /* ===== 3. Lingkungan lengkap ===== */
  judul("3. Lingkungan uji: 1.000 ijazah (100 dicabut) dan 200 sertifikat"); // judul
  await aksi("Penguji", "Sistem", "menerbitkan seluruh data sintetis lewat issuer, mencabut 100, publikasi root (beberapa detik)"); // jeda
  const t0 = Date.now(); // stopwatch
  const env = await createScenarioEnv({ provider: provider(), size: "full" }); // lingkungan F1–F10
  const reg = env.sys.contracts.registry; // kontrak Registry
  const st = (i, s) => [...i.records.values()].filter((r) => r.status === s).length; // jumlah rekaman per status
  baris("waktu menyiapkan lingkungan", `${((Date.now() - t0) / 1000).toFixed(1)} detik   (gambaran)`); // lama
  baris("issuer 1: aktif / dicabut", `${st(env.uni, "aktif")} / ${st(env.uni, "dicabut")}`); // ijazah
  baris("issuer 2: aktif / dicabut", `${st(env.lpk, "aktif")} / ${st(env.lpk, "dicabut")}`); // sertifikat
  baris("epoch di Registry (issuer 1)", `${await reg.epoch(env.uni.address)}   root sah: ${tf(await reg.isValidRoot(env.uni.address, env.uni.tree.root))}`); // dibaca dari kontrak
  baris("root issuer 1", singkat(env.uni.tree.root)); // root pohon
  baris("isi blockchain tentang pencabutan", "hanya root (100 pencabutan terlihat sebagai perubahan root)"); // P3
  baris("blok sejauh ini", String(await env.sys.provider.getBlockNumber())); // jumlah blok

  /* ===== 4. F1–F10 ===== */
  judul("4. Uji fungsional F1–F10: dua jalur verifikasi (eth_call dan off-chain)"); // judul
  const hasilF = []; // hasil F1–F10
  for (const kode of Object.keys(FUNCTIONAL)) { // setiap skenario
    await aksi("Penguji", "Sistem", `${kode}: ${FUNCTIONAL[kode].title} (harapan: ${FUNCTIONAL[kode].expected})`); // jeda
    const r = await runFunctional(kode, env); // jalankan
    hasilF.push(r); // simpan
    baris(`${kode} ${r.passed ? "sesuai" : "TIDAK SESUAI"}`, `eth_call: ${r.results.eth_call} · off-chain: ${r.results.offchain} · harapan: ${r.expected}`); // hasil dua jalur
    for (const [k, v] of Object.entries(r.detail)) baris("     alasan " + k, v); // pesan asli penolakan
  }
  const h3 = ["F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9"].every((k) => hasilF.find((r) => r.code === k).passed); // H3 = F1–F9
  baris("Fungsional (F1–F9 semuanya sesuai)", h3 ? "DITERIMA" : "DITOLAK"); // keputusan
  baris("F10 (kedaluwarsa)", hasilF.find((r) => r.code === "F10").passed ? "sesuai" : "TIDAK SESUAI"); // F10
  for (const r of hasilF) catat(`${r.code} ${r.title.slice(0, 54)}`, r.passed); // ringkasan
  await env.sys.stop(); // matikan server issuer

  /* ===== 5. P1–P5 ===== */
  judul("5. Uji privasi P1–P5: percobaan serangan"); // judul
  const envP = await createScenarioEnv({ provider: provider(), size: "full" }); // lingkungan baru (P5 mematikan layanan issuer)
  const hasilP = []; // hasil P1–P5
  for (const kode of Object.keys(PRIVACY)) { // urutan P1..P5 (P5 terakhir)
    await aksi(PRIVACY[kode].attacker, "Sistem", `${kode}: ${PRIVACY[kode].attempt}`); // jeda
    const r = await runPrivacy(kode, envP); // jalankan serangan
    hasilP.push(r); // simpan
    baris(`${kode} ${r.passed ? "sesuai" : "TIDAK SESUAI"}`, `${r.result}  (lolos bila: ${PRIVACY[kode].passWhen})`); // hasil
    console.log(`      bukti: ${r.evidence}`); // bukti terukur
  }
  baris("skor modul (P yang lolos)", `${hasilP.filter((r) => r.passed).length} dari ${hasilP.length}`); // H2
  for (const r of hasilP) catat(`${r.code} ${PRIVACY[r.code].passWhen.slice(0, 54)}`, r.passed); // ringkasan
  await envP.sys.stop().catch(() => {}); // server sudah mati karena P5

  /* ===== 6. Tambahan 6a ===== */
  judul("6. Apa yang dipelajari holder sah dari lintasannya sendiri?"); // judul
  const envA = await createScenarioEnv({ provider: provider(), size: "full" }); // lingkungan baru
  await aksi("Holder sah", "Issuer (HTTP)", "satu holder menerbitkan 30 kredensial, mengambil lintasan masing-masing, lalu mengklasifikasi oldKey"); // jeda
  const genesis = (await getGenesisKey()).toString(); // key genesis
  const dicabutC = new Set([...envA.uni.records.values()].filter((r) => r.status === "dicabut").map((r) => r.C)); // C dicabut
  const daftar = [envA.creds.ijazahAndi]; // kredensial awal
  for (let i = 0; i < 29; i++) daftar.push(await envA.sys.issueTo(envA.andi, envA.uni, { ...SAMPLE_SUBJECTS.ijazah(envA.andi.name), nomorIndukMahasiswa: `99${i}`, nomorIjazah: `FIK/2026/9${String(i).padStart(5, "0")}` })); // 29 tambahan
  await envA.andi.syncPaths(); // lintasan semua
  const k = { kosong: 0, genesis: 0, dicabut: 0, lain: 0 }; // klasifikasi
  const lihat = new Set(); // C dicabut yang terlihat
  for (const c of daftar) { // setiap lintasan
    if (c.path.isOld0 === "1") k.kosong++; else if (c.path.oldKey === genesis) k.genesis++; else if (dicabutC.has(c.path.oldKey)) { k.dicabut++; lihat.add(c.path.oldKey); } else k.lain++; // jenis ujung
  }
  baris("lintasan diperiksa", String(daftar.length)); // jumlah
  baris("ujung: kosong/genesis/C dicabut/lain", `${k.kosong} / ${k.genesis} / ${k.dicabut} / ${k.lain}`); // klasifikasi
  baris("C milik kredensial dicabut terlihat", `${lihat.size} dari ${dicabutC.size}  (nilai C saja, tanpa atribut atau identitas)`); // temuan
  baris("terlihat oleh verifier?", "tidak: oldKey/oldValue adalah input privat sirkuit dan tidak ada di presentasi"); // batas kebocoran
  await envA.sys.stop(); // matikan server

  /* ===== Ringkasan ===== */
  console.log(`\n── Ringkasan ${"─".repeat(64)}`); // pemisah
  for (const [n, ok] of ringkasan) console.log(`   ${ok ? "[ok]" : "[gagal]"} ${n}`); // setiap pemeriksaan
  const semua = ringkasan.every(([, ok]) => ok); // semuanya lolos
  console.log(`\n   ${ringkasan.filter(([, ok]) => ok).length} dari ${ringkasan.length} sesuai harapan. `); // jumlah
  process.exit(semua ? 0 : 1); // keluar eksplisit: koneksi keep-alive fetch dapat menahan proses
}

main().catch((e) => { console.error(e); process.exit(1); }); // galat tak terduga
