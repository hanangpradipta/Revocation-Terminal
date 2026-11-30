/**
 * fase2-peragaan.js — Peragaan FASE 2 di terminal: trusted setup Groth16, bukti sungguhan,
 * dan kontrak Verifier.
 *
 * Menjalankan, langkah demi langkah:
 *   1. hasil trusted setup (kunci, kontrak, hash) untuk empat kedalaman,
 *   2. holder membuat bukti Groth16 sungguhan (d = 32),
 *   3. verifier memeriksa bukti secara off-chain,
 *   4. kontrak Verifier memeriksa bukti di EVM lokal (on-chain),
 *   5. mengubah C, root, atau ctx: bukti ditolak,
 *   6. bukti d = 8 diperiksa dengan kunci d = 32: ditolak,
 *   7. rahasia s salah: bukti tidak dapat dibuat (uji F7),
 *   8. TAMBAHAN di luar Bab III: serangan isOld0 pada bukti sungguhan (keputusan 1c).
 *
 * CATATAN (aturan 5): waktu dan ukuran yang tercetak di sini HANYA gambaran. Data resmi untuk
 * Bab IV diukur di fase 7 (benchmark di laptop uji) dan disimpan di results/.
 * Nilai s dan h tidak pernah dicetak.
 *
 * Cara menjalankan:  npm run fase2   (memakai `hardhat run` agar EVM lokal tersedia)
 */

const fs = require("fs"); // membaca berkas
const path = require("path"); // menyusun alamat berkas
const crypto = require("crypto"); // hash SHA-256
const hre = require("hardhat"); // lingkungan Hardhat: jaringan lokal dan hasil kompilasi kontrak
const { ethers } = require("ethers"); // ethers.js: mendeploy dan memanggil kontrak
const common = require("../src/common"); // semua fungsi fondasi + zk fase 1 dan 2
const { // pembantu yang juga dipakai tes
  makeCredential, // membuat kredensial
  makeSession, // membuat sesi (nonce + ctx)
  makeValidInput, // input sirkuit yang sah
  revokeRandom, // mengisi pohon dengan pencabutan acak
  makeRevokedCredential, // kredensial yang sudah dicabut
  makeIsOld0AttackInput, // input serangan isOld0
} = require("../test/helpers/fixtures"); // diambil dari test/helpers/fixtures.js

/** Menyingkat bilangan panjang: 10 digit awal … 6 digit akhir. */
const singkat = (x) => { // fungsi pembantu: memendekkan bilangan panjang
  const s = String(x); // ubah ke teks
  return s.length > 20 ? `${s.slice(0, 10)}…${s.slice(-6)}` : s; // bilangan pendek dicetak utuh
};
const judul = (teks) => console.log(`\n── ${teks} ${"─".repeat(Math.max(0, 70 - teks.length))}`); // judul langkah
const nilai = (nama, isi) => console.log(`   ${nama.padEnd(42)} ${isi}`); // satu pasang nama–isi
const sha256 = (file) => crypto.createHash("sha256").update(fs.readFileSync(path.join(common.ROOT, file))).digest("hex"); // hash berkas (alamat relatif)
const ms = (t0) => `${Math.round(performance.now() - t0)} ms`; // selisih waktu sejak t0, dalam milidetik

/** Menjalankan fungsi sambil menyenyapkan keluaran konsol (sirkuit mencetak "ERROR" saat menolak input). */
async function senyap(fn) { // menjalankan fungsi tanpa keluaran konsol
  const log = console.log, err = console.error; // simpan konsol asli
  console.log = () => {}; // matikan sementara
  console.error = () => {}; // matikan sementara
  try { // jalankan fungsi yang diberikan
    return await fn(); // jalankan
  } finally { // selalu pulihkan konsol, berhasil maupun gagal
    console.log = log; // pulihkan konsol
    console.error = err; // pulihkan konsol
  }
}

/** Memasang kontrak Verifier hasil kompilasi Hardhat di jaringan lokal. */
async function deployVerifier(depth) { // memasang kontrak Verifier di EVM lokal
  const artifact = await hre.artifacts.readArtifact(common.circuitPaths(depth).verifierContractName); // ABI + bytecode
  const provider = new ethers.BrowserProvider(hre.network.provider); // menyambungkan ethers ke jaringan lokal Hardhat
  const signer = await provider.getSigner(0); // akun pertama (berisi ETH uji)
  const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, signer); // pabrik kontrak
  const contract = await factory.deploy(); // pasang kontrak
  await contract.waitForDeployment(); // tunggu sampai terpasang
  return { contract, bytecodeBytes: (artifact.deployedBytecode.length - 2) / 2 }; // kontrak dan ukuran kodenya (byte)
}

/** Mengubah satu public signal (tambah 1) lalu mengembalikan salinannya. */
const ubah = (sinyal, idx) => { // salinan public signal dengan satu nilai diubah
  const t = [...sinyal]; // salin
  t[idx] = (BigInt(t[idx]) + 1n).toString(); // tambah 1 pada satu nilai
  return t; // hasil
};

async function main() { // fungsi utama: seluruh peragaan
  const hasil = []; // ringkasan akhir: [langkah, hasil nyata, hasil diharapkan]
  const rec = JSON.parse(fs.readFileSync(path.join(common.ROOT, "results", "fase2-setup.json"), "utf8")); // catatan resmi setup

  // ── Langkah 1 ──────────────────────────────────────────────────────────────
  judul("1. Hasil trusted setup   [scripts/04-trusted-setup.js, Bab III 3.3.6]"); // mencetak judul langkah 1
  nilai("powers of tau fase 1", path.basename(rec.ptau.file)); // berkas publik yang dipakai
  nilai("kontribusi fase 2 + beacon", `${rec.contributions} kontribusi + 1 random beacon`); // sesuai Bab III 3.3.6
  nilai("label beacon", rec.beacon.label); // teks sumber beacon (terdokumentasi)
  let semuaUtuh = true; // apakah semua hash cocok dengan catatan?
  for (const r of rec.results) { // satu baris per kedalaman
    const utuh = sha256(r.zkey.file) === r.zkey.sha256 && sha256(r.vkey.file) === r.vkey.sha256 && sha256(r.verifierSol.file) === r.verifierSol.sha256 && sha256(r.r1cs.file) === r.r1cs.sha256; // semua berkas cocok?
    semuaUtuh = semuaUtuh && utuh; // satu saja tidak cocok → tidak utuh
    nilai(`d = ${r.depth}`, `zkey ${(r.zkey.bytes / 1e6).toFixed(2)} MB · vkey ${r.vkey.bytes} B · sha256 ${r.zkey.sha256.slice(0, 12)}… ${utuh ? "✔ cocok" : "✘ BERBEDA"}`); // ukuran dan hash singkat
  }
  hasil.push(["berkas setup utuh (4 kedalaman)", semuaUtuh ? "UTUH" : "RUSAK", "UTUH"]); // catat untuk ringkasan
  console.log("   ✔ proving key (milik holder), verification key, dan kontrak Verifier dibuat dari sirkuit yang sama."); // penjelasan arti langkah 1

  // ── Persiapan umum ─────────────────────────────────────────────────────────
  const tree = await common.RevocationTree.create(32); // pohon d = 32 (konfigurasi utama)
  await revokeRandom(tree, 5); // isi pohon dengan 5 pencabutan acak agar lintasan realistis
  const cred = await makeCredential(); // kredensial AKTIF (s tidak pernah dicetak)
  const session = await makeSession(); // nonce + ctx sesi verifikasi
  const input = await makeValidInput(tree, cred, session.ctx); // input sirkuit yang SAH

  // ── Langkah 2 ──────────────────────────────────────────────────────────────
  judul("2. Holder membuat bukti Groth16 (d = 32)   [BPS-3 langkah 4]"); // mencetak judul langkah 2
  const t2 = performance.now(); // mulai hitung waktu
  const { proof, publicSignals } = await common.generateProof(32, input); // bukti Groth16 sungguhan
  nilai("waktu pembuatan bukti", `${ms(t2)}   (gambaran saja, bukan data Bab IV)`); // waktu terukur di mesin ini
  nilai("protokol / kurva", `${proof.protocol} / ${proof.curve}`); // groth16 / bn128
  nilai("ukuran bukti (JSON)", `${JSON.stringify(proof).length} byte   (3 titik kurva: pi_a, pi_b, pi_c)`); // ukuran representasi JSON
  nilai("public signal [0] = C", singkat(publicSignals[0])); // commitment
  nilai("public signal [1] = root", singkat(publicSignals[1])); // root pohon
  nilai("public signal [2] = ctx", singkat(publicSignals[2])); // konteks sesi
  nilai("rahasia s dan witness privat", "TIDAK ada di bukti dan tidak dicetak"); // privasi terjaga
  const urutanBenar = publicSignals[0] === input.C && publicSignals[1] === input.root && publicSignals[2] === input.ctx; // urutan [C, root, ctx]
  hasil.push(["bukti dibuat, urutan [C, root, ctx]", urutanBenar ? "DIBUAT" : "SALAH", "DIBUAT"]); // catat untuk ringkasan
  console.log("   ✔ bukti hanya memuat tiga angka publik; semua yang rahasia tetap di komputer holder."); // penjelasan arti langkah 2

  // ── Langkah 3 ──────────────────────────────────────────────────────────────
  judul("3. Verifier memeriksa bukti off-chain   [BPS-3 langkah 10]"); // mencetak judul langkah 3
  const t3 = performance.now(); // mulai hitung waktu
  const off = await common.verifyProofOffChain(32, proof, publicSignals); // groth16.verify dengan verification key
  nilai("groth16.verify", `${off}   (${ms(t3)})`); // harus true
  hasil.push(["verifikasi off-chain", off ? "DITERIMA" : "DITOLAK", "DITERIMA"]); // catat untuk ringkasan
  console.log("   ✔ verifier hanya butuh verification key, bukti, dan tiga angka publik."); // penjelasan arti langkah 3

  // ── Langkah 4 ──────────────────────────────────────────────────────────────
  judul("4. Kontrak Verifier memeriksa bukti di EVM lokal   [Verifier_d32.sol]"); // mencetak judul langkah 4
  const { contract: v32, bytecodeBytes } = await deployVerifier(32); // pasang kontrak Verifier d = 32
  nilai("kontrak terpasang", `Groth16Verifier_d32 · kode ${bytecodeBytes} byte`); // ukuran kode kontrak
  const sp = common.toSolidityProof(proof); // format argumen kontrak (a, b, c)
  const on = await v32.verifyProof(sp.a, sp.b, sp.c, publicSignals); // panggilan baca ke kontrak (tanpa transaksi)
  const gas = await v32.verifyProof.estimateGas(sp.a, sp.b, sp.c, publicSignals); // perkiraan gas panggilan
  nilai("verifyProof(a, b, c, [C, root, ctx])", `${on}   (perkiraan gas ${gas}; bukan data Bab IV)`); // harus true
  hasil.push(["verifikasi on-chain", on ? "DITERIMA" : "DITOLAK", "DITERIMA"]); // catat untuk ringkasan
  console.log("   ✔ kontrak yang sama nanti dipanggil Registry (fase 3); pemeriksaan ini tidak membutuhkan transaksi."); // penjelasan arti langkah 4

  // ── Langkah 5 ──────────────────────────────────────────────────────────────
  judul("5. Mengubah C, root, atau ctx   [ketiganya terikat pada bukti]"); // mencetak judul langkah 5
  const nama = ["C", "root", "ctx"]; // nama public signal
  for (let idx = 0; idx < 3; idx++) { // ubah satu per satu
    const t = ubah(publicSignals, idx); // public signal dengan satu nilai diubah
    const o = await common.verifyProofOffChain(32, proof, t); // periksa off-chain
    const c = await v32.verifyProof(sp.a, sp.b, sp.c, t); // periksa on-chain
    nilai(`${nama[idx]} + 1`, `off-chain ${o ? "DITERIMA" : "DITOLAK"} · on-chain ${c ? "DITERIMA" : "DITOLAK"}`); // dua hasil
    hasil.push([`${nama[idx]} diubah (off/on-chain)`, !o && !c ? "DITOLAK" : "DITERIMA", "DITOLAK"]); // catat untuk ringkasan
  }
  console.log("   ✔ bukti untuk satu sesi tidak bisa dipakai untuk C, root, atau ctx yang lain."); // penjelasan arti langkah 5

  // ── Langkah 6 ──────────────────────────────────────────────────────────────
  judul("6. Bukti d = 8 diperiksa dengan kunci d = 32"); // mencetak judul langkah 6
  const tree8 = await common.RevocationTree.create(8); // pohon d = 8
  const input8 = await makeValidInput(tree8, await makeCredential(), (await makeSession()).ctx); // input sah d = 8
  const p8 = await common.generateProof(8, input8); // bukti d = 8
  const ok8 = await common.verifyProofOffChain(8, p8.proof, p8.publicSignals); // dengan kunci d = 8
  const salah = await common.verifyProofOffChain(32, p8.proof, p8.publicSignals); // dengan kunci d = 32
  nilai("kunci d = 8 (benar)", ok8 ? "DITERIMA" : "DITOLAK"); // harus diterima
  nilai("kunci d = 32 (tertukar)", salah ? "DITERIMA" : "DITOLAK"); // harus ditolak
  hasil.push(["bukti d=8 dengan kunci d=32", salah ? "DITERIMA" : "DITOLAK", "DITOLAK"]); // catat untuk ringkasan
  console.log("   ✔ setiap kedalaman punya kunci sendiri; kunci tidak dapat tertukar."); // penjelasan arti langkah 6

  // ── Langkah 7 ──────────────────────────────────────────────────────────────
  judul("7. Rahasia s salah   [uji F7, tingkat bukti]"); // mencetak judul langkah 7
  const salahS = { ...input, s: (cred.s + 1n).toString() }; // s diganti → Constraint 1 gagal
  let bisa = true; // apakah bukti berhasil dibuat?
  try { await senyap(() => common.generateProof(32, salahS)); } catch { bisa = false; } // seharusnya melempar galat
  nilai("bukti dengan s salah dapat dibuat?", String(bisa)); // harus false
  hasil.push(["s salah (F7): bukti", bisa ? "DIBUAT" : "TIDAK ADA", "TIDAK ADA"]); // catat untuk ringkasan
  console.log("   ✔ VC yang dicuri tanpa rahasia s tidak dapat dipakai membuat bukti."); // penjelasan arti langkah 7

  // ── Langkah 8 ──────────────────────────────────────────────────────────────
  judul("8. TAMBAHAN di luar Bab III: serangan isOld0 pada bukti   [keputusan 1c]"); // mencetak judul langkah 8
  const t8 = await common.RevocationTree.create(8); // pohon d = 8
  const dicabut = await makeRevokedCredential(t8); // kredensial yang SUDAH DICABUT
  const serangan = await makeIsOld0AttackInput(t8, dicabut, (await makeSession()).ctx); // input serangan isOld0
  const pa = await common.generateProof(8, serangan); // bukti dari witness serangan (sirkuit utama)
  const offA = await common.verifyProofOffChain(8, pa.proof, pa.publicSignals); // periksa off-chain
  const { contract: v8 } = await deployVerifier(8); // pasang kontrak Verifier d = 8
  const spA = common.toSolidityProof(pa.proof); // format argumen kontrak
  const onA = await v8.verifyProof(spA.a, spA.b, spA.c, pa.publicSignals); // periksa on-chain
  nilai("kredensial dicabut: bukti dapat dibuat?", "true   ⚠ CELAH 1c"); // bukti berhasil dibuat
  nilai("verifikasi off-chain / on-chain", `${offA ? "DITERIMA" : "DITOLAK"} / ${onA ? "DITERIMA" : "DITOLAK"}   ⚠`); // kedua jalur menerima
  hasil.push(["isOld0: bukti kredensial dicabut", offA && onA ? "DITERIMA" : "DITOLAK", "DITERIMA (celah 1c)"]); // catat untuk ringkasan
  console.log("   ⚠ celah 1c juga lolos pada bukti sungguhan. Syarat serangan di sistem utuh (siblings jalur C, root terdaftar) belum dianalisis."); // peringatan
  console.log("   ℹ langkah ini TAMBAHAN di luar Bab III; dicatat sebagai keterbatasan, bukan perubahan desain."); // penjelasan

  // ── Ringkasan ──────────────────────────────────────────────────────────────
  judul("Ringkasan"); // mencetak judul ringkasan
  for (const [nm, nyata, harap] of hasil) console.log(`   ${harap.startsWith(nyata) ? "✅" : "❌"} ${nm.padEnd(38)} ${nyata.padEnd(10)} (diharapkan ${harap})`); // ✅ bila hasil nyata sama dengan awal teks harapan
  console.log("\nSelesai. Fase 3 akan membuat kontrak RevocationRegistry yang memanggil Verifier ini.\n"); // penutup peragaan
  process.exit(hasil.every(([, n, h]) => h.startsWith(n)) ? 0 : 1); // kode keluar 0 bila semua sesuai
}

main().catch((e) => { // galat tak terduga → tampilkan dan keluar dengan kode 1
  console.error(e); // tampilkan galat
  process.exit(1); // keluar dengan kode gagal
});
