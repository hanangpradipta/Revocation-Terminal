/**
 * fase2-peragaan.js — Peragaan FASE 2 di terminal: trusted setup Groth16, bukti sungguhan, kontrak Verifier.
 *
 * Seperti peragaan fase 1, setiap langkah MENAMPILKAN BUKTI TEKNISNYA, bukan hanya "diterima/ditolak":
 *   - berkas kunci dicocokkan dengan catatan setup dan dengan satu sama lain (hash, konstanta kontrak),
 *   - bukti dibuat tahap demi tahap (witness → groth16.prove) dan isinya ditampilkan,
 *   - verifikasi diuraikan: vk_x = IC0 + Σ pub_i·IC_i, lalu pemeriksaan pairing,
 *   - perhitungan yang sama diulang di JavaScript (scripts/lib/replika-groth16.js), langsung di precompile EVM
 *     (0x06, 0x07, 0x08), oleh kontrak Verifier, dan oleh snarkjs; kelima jalur harus sepakat,
 *   - bila bukti tidak dapat dibuat, pesan galat asli sirkuit dipetakan ke baris kode .circom.
 * Tidak ada kalimat keterangan tetap; yang tercetak adalah hasil perhitungan.
 *
 * CATATAN (aturan 5): waktu, ukuran, dan gas di sini HANYA gambaran. Data resmi Bab IV diukur di fase 7
 * (laptop uji) dan fase 3. Nilai s dan h tidak pernah dicetak.
 *
 * Cara menjalankan:  npm run fase2   (memakai `hardhat run` agar EVM lokal tersedia)
 *                    RINGKAS=1 memendekkan bilangan panjang, PENUH=1 tidak memendekkan sel tabel
 */

const { tungguEnter } = require("./lib/jeda"); // jeda Enter per langkah
const fs = require("fs"); // membaca berkas
const path = require("path"); // menyusun alamat berkas
const crypto = require("crypto"); // hash SHA-256
const { spawnSync } = require("child_process"); // menjalankan snarkjs CLI di proses terpisah
const hre = require("hardhat"); // lingkungan Hardhat: jaringan lokal dan hasil kompilasi kontrak
const { ethers } = require("ethers"); // ethers.js: mendeploy dan memanggil kontrak
const snarkjs = require("snarkjs"); // groth16.prove, groth16.verify, zKey.verifyFromR1cs
const common = require("../src/common"); // semua fungsi fondasi + zk fase 1 dan 2
const R = require("./lib/replika-sirkuit"); // replika sirkuit fase 1 (hash daun, evaluasi aturan, pelacak galat)
const G = require("./lib/replika-groth16"); // replika verifikasi Groth16 dan pemanggil precompile EVM
const fx = require("../test/helpers/fixtures"); // pembantu: kredensial, sesi, input sah, input serangan

/* ---------- pencetak ---------- */

/** Menyingkat bilangan panjang: 10 digit awal … 6 digit akhir. */
const singkat = (x) => { // fungsi pembantu: memendekkan bilangan panjang
  const s = String(x); // ubah ke teks
  return s.length > 20 ? `${s.slice(0, 10)}…${s.slice(-6)}` : s; // bilangan pendek dicetak utuh
};
const ANGKA = (x) => (process.env.RINGKAS ? singkat(x) : String(x)); // bilangan penting: penuh kecuali RINGKAS=1
const SEL = (x) => (process.env.PENUH ? String(x) : singkat(x)); // sel tabel: ringkas kecuali PENUH=1
const judul = async (teks) => { // judul langkah, lalu menunggu Enter sebelum langkah dijalankan
  console.log(`\n── ${teks} ${"─".repeat(Math.max(0, 74 - teks.length))}`); // mencetak judul langkah beserta garis pemisah
  await tungguEnter(); // jeda: langkah baru berjalan setelah Enter (tanpa jeda bila LANGSUNG=1 atau bukan terminal)
}; // akhir judul
const baris = (nama, isi) => console.log(`   ${nama.padEnd(40)} ${isi}`); // satu pasang nama–isi
const sub = (teks) => console.log(`   - ${teks}`); // sub-judul di dalam langkah
const tf = (b) => (b ? "true" : "false"); // tanda benar/salah
const ms = (t0) => `${Math.round(performance.now() - t0)} ms`; // selisih waktu sejak t0, dalam milidetik
const sha256 = (file) => common.sha256Berkas(path.join(common.ROOT, file)); // hash berkas (alamat relatif); berkas teks dinormalkan ke LF agar tahan CRLF Windows
const sepakat = (...v) => v.every((x) => x === v[0]); // apakah semua jalur memberi jawaban yang sama?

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
async function deployVerifier(provider, depth) { // memasang kontrak Verifier di EVM lokal
  const artifact = await hre.artifacts.readArtifact(common.circuitPaths(depth).verifierContractName); // ABI + bytecode
  const signer = await provider.getSigner(0); // akun pertama (berisi ETH uji)
  const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, signer); // pabrik kontrak
  const contract = await factory.deploy(); // pasang kontrak
  await contract.waitForDeployment(); // tunggu sampai terpasang
  return { contract, address: await contract.getAddress(), kodeByte: (artifact.deployedBytecode.length - 2) / 2 }; // kontrak, alamat, ukuran kode (byte)
}

/** Mengubah satu public signal (tambah 1) lalu mengembalikan salinannya. */
const ubah = (sinyal, idx) => { // salinan public signal dengan satu nilai diubah
  const t = [...sinyal]; // salin
  t[idx] = (BigInt(t[idx]) + 1n).toString(); // tambah 1 pada satu nilai
  return t; // hasil
};

/** Format argumen kontrak: (a, b, c) dari bukti snarkjs. */
const argumenKontrak = (proof, sinyal) => { const sp = common.toSolidityProof(proof); return [sp.a, sp.b, sp.c, sinyal]; }; // a, b, c, pubSignals

/** Mencetak pesan galat asli sirkuit dan jejaknya ke baris kode sumber. */
function cetakGalat(galat) { // memetakan pesan galat ke baris sumber
  baris("  pesan galat sirkuit", galat.split("\n")[0].replace(/\s+/g, " ").trim()); // pesan asli, satu baris
  for (const b of R.lacakGalat(galat)) baris(`  pada ${b.template}`, `${b.berkas}:${b.baris}   ${b.kode.replace(/\s*\/\/.*$/, "")}`); // tiap bingkai dengan teks barisnya
}

/**
 * Menjalankan verifikasi lewat semua jalur untuk satu bukti dan satu set public signal.
 * @returns {Promise<{js: boolean, evm: boolean, kontrak: boolean, snark: boolean, vkxJs: bigint[], vkxEvm: bigint[], langkahEvm: object[]}>}
 */
async function semuaJalur(provider, kontrak, depth, proof, sinyal) { // lima jalur pemeriksaan bukti
  const vkey = common.loadVerificationKey(depth); // verification key kedalaman ini
  const { vkx, titik } = await G.hitungVkx(vkey, sinyal); // vk_x di JavaScript
  const js = await G.pairingJs(vkey, proof, titik); // pairing di JavaScript
  const { langkah, vkx: vkxEvm } = await G.vkxDiEvm(provider, vkey, sinyal); // vk_x di precompile EVM
  const evm = (await G.pairingDiEvm(provider, vkey, proof, vkxEvm)).keluaran === 1n; // pairing di precompile EVM
  const dipanggil = await kontrak.verifyProof(...argumenKontrak(proof, sinyal)); // kontrak Verifier
  const snark = await snarkjs.groth16.verify(vkey, sinyal, proof); // snarkjs
  return { js, evm, kontrak: dipanggil, snark, vkxJs: vkx, vkxEvm, langkahEvm: langkah }; // hasil kelima jalur
}

async function main() { // fungsi utama: seluruh peragaan
  const hasil = []; // ringkasan akhir: {nama, hasil, harap, sepakat}
  const catat = (nama, hs, harap, sp) => hasil.push({ nama, hasil: hs, harap, sepakat: sp }); // satu baris ringkasan
  const rec = JSON.parse(fs.readFileSync(path.join(common.ROOT, "results", "fase2-setup.json"), "utf8")); // catatan resmi setup
  const provider = new ethers.BrowserProvider(hre.network.provider); // menyambungkan ethers ke jaringan lokal Hardhat

  // ── Langkah 1 ──────────────────────────────────────────────────────────────
  await judul("1. Hasil trusted setup: berkas, hash, dan keterkaitannya   [04-trusted-setup.js]"); // mencetak judul langkah 1
  const labelBeacon = rec.beacon.label; // teks sumber beacon
  const beaconUlang = crypto.createHash("sha256").update(labelBeacon).digest("hex"); // hitung ulang SHA-256 teks beacon
  baris("ptau", `${path.basename(rec.ptau.file)} · sha256 ${rec.ptau.sha256.slice(0, 12)}… · ${rec.contributions} kontribusi + beacon`); // berkas powers of tau
  baris("beacon = SHA-256(label)", `dihitung ${beaconUlang.slice(0, 16)}… · tercatat ${rec.beacon.hex.slice(0, 16)}… · ${beaconUlang === rec.beacon.hex ? "cocok dengan catatan" : "BERBEDA"}   label "${labelBeacon}" · 2^${rec.beacon.iterationsExp} iterasi`); // beacon dihitung ulang
  let semuaUtuh = true; // apakah semua pemeriksaan berkas lolos?
  for (const r of rec.results) { // satu blok per kedalaman
    const vkey = JSON.parse(fs.readFileSync(path.join(common.ROOT, r.vkey.file), "utf8")); // verification key
    const zkeyOk = sha256(r.zkey.file) === r.zkey.sha256; // proving key sama dengan catatan?
    const r1csOk = sha256(r.r1cs.file) === r.r1cs.sha256; // R1CS sekarang sama dengan saat setup?
    const vkeyOk = sha256(r.vkey.file) === r.vkey.sha256; // verification key sama dengan catatan?
    const solOk = sha256(r.verifierSol.file) === r.verifierSol.sha256; // kontrak sama dengan catatan?
    const kon = G.cocokkanKontrak(path.join(common.ROOT, r.verifierSol.file), vkey); // konstanta kontrak vs verification key
    const icOk = vkey.IC.length === 1 + vkey.nPublic; // jumlah titik IC = 1 + jumlah public input
    semuaUtuh = semuaUtuh && zkeyOk && r1csOk && vkeyOk && solOk && kon.semuaCocok && icOk; // satu saja gagal → tidak utuh
    sub(`d = ${r.depth}`); // judul blok
    baris("  proving key (.zkey)", `${(r.zkey.bytes / 1e6).toFixed(2)} MB · tercatat ${r.zkey.sha256.slice(0, 12)}… · dihitung ${sha256(r.zkey.file).slice(0, 12)}… ${tf(zkeyOk)}`); // ukuran dan hash
    baris("  R1CS saat setup = R1CS sekarang", `tercatat ${r.r1cs.sha256.slice(0, 12)}… · dihitung ${sha256(r.r1cs.file).slice(0, 12)}… ${tf(r1csOk)}`); // kunci tidak basi
    baris("  verification key", `${vkey.protocol}/${vkey.curve} · nPublic ${vkey.nPublic} · IC ${vkey.IC.length} titik (1 + ${vkey.nPublic}) ${tf(icOk)}`); // isi vkey
    baris("  konstanta kontrak = vkey", `${kon.cocok}/${kon.jumlah} konstanta uint256 sama ${tf(kon.semuaCocok)}   (${r.verifierSol.file})`); // kontrak dibuat dari vkey yang sama
  }
  if (fs.existsSync(common.PTAU_FILE)) { // ptau ada: periksa kunci terhadap R1CS dan ptau secara langsung
    const t0 = performance.now(); // mulai hitung waktu
    const p8 = common.circuitPaths(8); // lokasi berkas d = 8
    const cli = path.join(common.ROOT, "node_modules", "snarkjs", "build", "cli.cjs"); // snarkjs versi baris perintah
    const run = spawnSync(process.execPath, [cli, "zkey", "verify", p8.r1cs, common.PTAU_FILE, p8.zkeyFinal], { encoding: "utf8" }); // perintah yang sama dengan langkah 4 setup
    const log = (run.stdout + run.stderr).replace(/\x1b\[[0-9;]*m/g, ""); // gabungkan keluaran, buang kode warna
    const ok = run.status === 0 && log.includes("ZKey Ok!"); // lolos bila snarkjs mencetak ZKey Ok!
    const hashSirkuit = (log.match(/Circuit hash:\s*((?:[0-9a-f]{8}\s*){16})/) || [])[1]; // sidik jari sirkuit di dalam zkey
    sub("zkey verify langsung (d = 8): snarkjs zkey verify r1cs ptau zkey"); // judul blok
    baris("  sidik jari sirkuit (Circuit hash)", hashSirkuit ? hashSirkuit.trim().split(/\s+/).slice(0, 4).join(" ") + " …" : "(tidak terbaca)"); // empat kata pertama
    for (const m of log.matchAll(/contribution #(\d+) (.+?):\s*((?:[0-9a-f]{8}\s*){16})/g)) baris(`  kontribusi #${m[1]}  ${m[2]}`, m[3].trim().split(/\s+/).slice(0, 4).join(" ") + " …"); // daftar kontribusi di zkey
    baris("  hasil", `${tf(ok)}   (${ms(t0)})`); // ZKey Ok!
    semuaUtuh = semuaUtuh && ok; // ikut menentukan hasil langkah 1
  } else { // ptau tidak diunduh
    baris("zkey verify langsung", "dilewati: ptau tidak ada (npm run ptau:download)"); // petunjuk
  }
  catat("berkas setup utuh dan saling cocok", semuaUtuh ? "UTUH" : "RUSAK", "UTUH", true); // catat untuk ringkasan

  // ── Persiapan umum ─────────────────────────────────────────────────────────
  const tree = await common.RevocationTree.create(32); // pohon d = 32 (konfigurasi utama)
  await fx.revokeRandom(tree, 40); // isi pohon dengan 40 pencabutan acak
  const cred = await fx.makeCredential(); // kredensial AKTIF (s tidak pernah dicetak)
  const session = await fx.makeSession(); // nonce + ctx sesi verifikasi
  const input = await fx.makeValidInput(tree, cred, session.ctx); // input sirkuit yang SAH
  const zkey32 = common.circuitPaths(32).zkeyFinal; // proving key d = 32
  const vkey32 = common.loadVerificationKey(32); // verification key d = 32

  // ── Langkah 2 ──────────────────────────────────────────────────────────────
  await judul("2. Holder membuat bukti Groth16 (d = 32)"); // mencetak judul langkah 2
  sub("Input publik"); // tiga angka yang akan dilihat verifier
  baris("  C", ANGKA(input.C)); // commitment
  baris("  root", ANGKA(input.root)); // root pohon
  baris("  ctx", ANGKA(input.ctx)); // konteks sesi
  sub("Tahap 1: witness (fase 1)"); // tahap pertama
  const t2a = performance.now(); // mulai hitung waktu
  const witness = await common.calculateWitness(32, input); // .wasm menghitung semua sinyal
  const nWitness = (await snarkjs.wtns.exportJson({ type: "mem", data: witness })).length; // jumlah nilai di witness
  baris("  calculateWitness(32, input)", `${nWitness} nilai di witness   (${ms(t2a)})`); // jumlah sinyal dan waktu
  sub(`Tahap 2: groth16.prove(zkey, witness) dengan ${path.relative(common.ROOT, zkey32)}`); // tahap kedua
  const t2b = performance.now(); // mulai hitung waktu
  const { proof, publicSignals } = await snarkjs.groth16.prove(zkey32, { type: "mem", data: witness }); // bukti Groth16
  baris("  waktu groth16.prove", `${ms(t2b)}   (gambaran saja)`); // waktu terukur di mesin ini
  baris("  isi objek bukti", Object.keys(proof).join(", ")); // bagian bukti: tidak ada s, h, atau witness
  baris("  pi_a (titik G1)", `x ${SEL(proof.pi_a[0])}   y ${SEL(proof.pi_a[1])}`); // titik A
  baris("  pi_b (titik G2)", `x ${SEL(proof.pi_b[0][0])} + ${SEL(proof.pi_b[0][1])}i   y ${SEL(proof.pi_b[1][0])} + ${SEL(proof.pi_b[1][1])}i`); // titik B
  baris("  pi_c (titik G1)", `x ${SEL(proof.pi_c[0])}   y ${SEL(proof.pi_c[1])}`); // titik C
  const valid = await G.titikBukti(proof); // titik pada kurva?
  const Q = 21888242871839275222246405745257275088696311157297823662689037894645226208583n; // modulus medan dasar BN254
  for (const [nama, t] of [["A", proof.pi_a], ["C", proof.pi_c]]) { // dua titik G1 diperiksa dengan persamaan kurva y² = x³ + 3
    const x = BigInt(t[0]); const y = BigInt(t[1]); // koordinat titik
    baris(`  ${nama}: y² mod q  /  x³ + 3 mod q`, `${String((y * y) % Q).slice(0, 14)}…  /  ${String((x * x * x + 3n) % Q).slice(0, 14)}…  sama ? ${(y * y) % Q === (x * x * x + 3n) % Q}`); // ruas kiri dan kanan persamaan kurva
  } // akhir pemeriksaan G1
  baris("  titik pada kurva BN254?", `A ${tf(valid.A)} · B ${tf(valid.B)} · C ${tf(valid.C)}   (B di G2 diperiksa pustaka kurva)`); // validitas titik
  baris("  ukuran", `${8 * 32} byte sebagai argumen kontrak (8 bilangan × 32 B); ${JSON.stringify(proof).length} byte sebagai JSON`); // dua cara menghitung ukuran
  const urutan = publicSignals[0] === input.C && publicSignals[1] === input.root && publicSignals[2] === input.ctx; // urutan [C, root, ctx]
  baris("  publicSignals = [C, root, ctx]?", `${tf(urutan)}   (${publicSignals.length} nilai; tidak ada nilai privat)`); // urutan public signal
  catat("bukti dibuat, urutan [C, root, ctx]", urutan && valid.A && valid.B && valid.C ? "DIBUAT" : "SALAH", "DIBUAT", true); // catat untuk ringkasan

  // ── Langkah 3 ──────────────────────────────────────────────────────────────
  await judul("3. Verifikasi off-chain diuraikan"); // mencetak judul langkah 3
  const nama = ["C", "root", "ctx"]; // nama public signal
  const t3 = performance.now(); // mulai hitung waktu
  const v3 = await G.hitungVkx(vkey32, publicSignals); // vk_x di JavaScript
  sub("vk_x = IC0 + C·IC1 + root·IC2 + ctx·IC3"); // rumus penggabungan public signal
  v3.suku.forEach((p, i) => baris(`  ${nama[i]} · IC${i + 1}`, `x ${SEL(p[0])}   y ${SEL(p[1])}`)); // tiap suku
  baris("  vk_x", `x ${SEL(v3.vkx[0])}   y ${SEL(v3.vkx[1])}`); // hasil gabungan
  sub("e(−A, B) · e(α, β) · e(vk_x, γ) · e(C, δ) = 1"); // pemeriksaan pairing
  const pair3 = await G.pairingJs(vkey32, proof, v3.titik); // pairing di JavaScript
  baris("  pairing (replika JavaScript)", `${tf(pair3)}   (${ms(t3)})`); // hasil replika
  const snark3 = await snarkjs.groth16.verify(vkey32, publicSignals, proof); // snarkjs
  baris("  snarkjs groth16.verify", tf(snark3)); // jawaban snarkjs
  baris("  replika vs snarkjs", tf(pair3 === snark3)); // pencocokan
  catat("verifikasi off-chain", snark3 ? "DITERIMA" : "DITOLAK", "DITERIMA", pair3 === snark3); // catat untuk ringkasan

  // ── Langkah 4 ──────────────────────────────────────────────────────────────
  await judul("4. Kontrak Verifier di EVM lokal, diuraikan lewat precompile"); // mencetak judul langkah 4
  const { contract: v32, address, kodeByte } = await deployVerifier(provider, 32); // pasang kontrak Verifier d = 32
  baris("kontrak terpasang", `Groth16Verifier_d32 di ${address} · kode ${kodeByte} byte   (EVM lokal sementara)`); // alamat sementara
  const a4 = argumenKontrak(proof, publicSignals); // argumen (a, b, c, pub)
  baris("verifyProof(a, b, c, [C, root, ctx])", `${tf(await v32.verifyProof(...a4))}   (perkiraan gas ${await v32.verifyProof.estimateGas(...a4)})`); // jawaban kontrak
  sub("Mengulang isi kontrak lewat eth_call langsung ke precompile"); // rekonstruksi
  const e4 = await G.vkxDiEvm(provider, vkey32, publicSignals); // vk_x di EVM
  e4.langkah.forEach((l) => { // tiap pasangan ecMul + ecAdd
    baris(`  0x07 ecMul  ${nama[l.i]} · IC${l.i + 1}`, `x ${SEL(l.mul[0])}`); // hasil perkalian
    baris(`  0x06 ecAdd  jumlah sementara`, `x ${SEL(l.acc[0])}`); // hasil penjumlahan
  });
  baris("  vk_x EVM = vk_x JavaScript?", tf(e4.vkx[0] === v3.vkx[0] && e4.vkx[1] === v3.vkx[1])); // dua jalur sama
  const p4 = await G.pairingDiEvm(provider, vkey32, proof, e4.vkx); // pairing di EVM
  baris("  0x08 pairing", `masukan ${p4.masukanByte} byte (4 pasang × 192 B) → keluaran ${p4.keluaran}   (1 = hasil kali pairing sama dengan 1)`); // hasil precompile
  const k4 = await v32.verifyProof(...a4); // jawaban kontrak
  baris("  kontrak vs precompile vs replika", tf(sepakat(k4, p4.keluaran === 1n, pair3))); // tiga jalur sama
  catat("verifikasi on-chain (EVM lokal)", k4 ? "DITERIMA" : "DITOLAK", "DITERIMA", sepakat(k4, p4.keluaran === 1n, pair3)); // catat untuk ringkasan

  // ── Langkah 5 ──────────────────────────────────────────────────────────────
  await judul("5. Mengubah C, root, atau ctx (+ 1)"); // mencetak judul langkah 5
  for (let idx = 0; idx < 3; idx++) { // ubah satu per satu
    const t = ubah(publicSignals, idx); // public signal dengan satu nilai diubah
    const j = await semuaJalur(provider, v32, 32, proof, t); // lima jalur pemeriksaan
    const berubah = j.vkxJs[0] !== v3.vkx[0] || j.vkxJs[1] !== v3.vkx[1]; // vk_x ikut berubah?
    sub(`${nama[idx]} + 1`); // judul blok
    baris("  vk_x berubah?", `${tf(berubah)}   (x ${SEL(v3.vkx[0])} → ${SEL(j.vkxJs[0])})`); // vk_x lama dan baru
    baris("  vk_x EVM = vk_x JavaScript?", tf(j.vkxEvm[0] === j.vkxJs[0] && j.vkxEvm[1] === j.vkxJs[1])); // dua jalur sama
    baris("  pairing: JavaScript / EVM 0x08", `${j.js} / ${j.evm}   (false = hasil kali pairing bukan 1)`); // dua hasil pairing
    baris("  kontrak / snarkjs", `${j.kontrak} / ${j.snark}`); // dua hasil lain
    catat(`${nama[idx]} diubah`, j.js || j.evm || j.kontrak || j.snark ? "DITERIMA" : "DITOLAK", "DITOLAK", sepakat(j.js, j.evm, j.kontrak, j.snark) && berubah); // catat untuk ringkasan
  }

  // ── Langkah 6 ──────────────────────────────────────────────────────────────
  await judul("6. Bukti d = 8 diperiksa dengan kunci d = 32"); // mencetak judul langkah 6
  const tree8 = await common.RevocationTree.create(8); // pohon d = 8
  await fx.revokeRandom(tree8, 12); // pencabutan lain
  const input8 = await fx.makeValidInput(tree8, await fx.makeCredential(), (await fx.makeSession()).ctx); // input sah d = 8
  const p8 = await common.generateProof(8, input8); // bukti d = 8
  const vkey8 = common.loadVerificationKey(8); // verification key d = 8
  const sama = vkey8.IC.filter((p, i) => p[0] === vkey32.IC[i][0] && p[1] === vkey32.IC[i][1]).length; // berapa titik IC yang sama?
  const samaJson = (x, y) => JSON.stringify(x) === JSON.stringify(y); // dua titik sama?
  baris("vk_alpha_1 sama (d = 8 vs d = 32)?", tf(samaJson(vkey8.vk_alpha_1, vkey32.vk_alpha_1))); // α
  baris("vk_beta_2 sama?", tf(samaJson(vkey8.vk_beta_2, vkey32.vk_beta_2))); // β
  baris("vk_gamma_2 sama?", tf(samaJson(vkey8.vk_gamma_2, vkey32.vk_gamma_2))); // γ
  baris("vk_delta_2 sama?", tf(samaJson(vkey8.vk_delta_2, vkey32.vk_delta_2))); // δ
  baris("titik IC yang sama", `${sama} dari ${vkey8.IC.length}`); // IC kedua kunci
  const jBenar = await semuaJalur(provider, (await deployVerifier(provider, 8)).contract, 8, p8.proof, p8.publicSignals); // bukti d = 8 dengan kunci d = 8
  const jSalah = await semuaJalur(provider, v32, 32, p8.proof, p8.publicSignals); // bukti d = 8 dengan kunci d = 32
  baris("kunci d = 8 (benar): JS/EVM/kontrak/snarkjs", `${jBenar.js} / ${jBenar.evm} / ${jBenar.kontrak} / ${jBenar.snark}`); // empat jalur, kunci benar
  baris("kunci d = 32 (tertukar): JS/EVM/kontrak/snarkjs", `${jSalah.js} / ${jSalah.evm} / ${jSalah.kontrak} / ${jSalah.snark}`); // empat jalur, kunci tertukar
  catat("bukti d=8 dengan kunci d=32", jSalah.js || jSalah.evm || jSalah.kontrak || jSalah.snark ? "DITERIMA" : "DITOLAK", "DITOLAK", sepakat(jSalah.js, jSalah.evm, jSalah.kontrak, jSalah.snark) && sepakat(jBenar.js, jBenar.evm, jBenar.kontrak, jBenar.snark)); // catat untuk ringkasan

  // ── Langkah 7 ──────────────────────────────────────────────────────────────
  await judul("7. Rahasia s salah (s + 1)"); // mencetak judul langkah 7
  baris("yang diubah", "input.s → s + 1 (nilai tidak dicetak)"); // hanya satu nilai diubah
  const salahS = { ...input, s: (cred.s + 1n).toString() }; // s diganti → aturan 1 gagal
  let tahap = "tidak gagal"; // tahap tempat proses berhenti
  let galat = null; // pesan galat asli
  let buktiAda = false; // apakah bukti berhasil dibuat?
  try { // coba buat bukti secara bertahap
    const w = await senyap(() => common.calculateWitness(32, salahS)); // tahap 1
    tahap = "groth16.prove"; // tahap 2
    await senyap(() => snarkjs.groth16.prove(zkey32, { type: "mem", data: w })); // tahap 2
    buktiAda = true; // bukti terbentuk (tidak diharapkan)
  } catch (e) { // galat berarti bukti tidak terbentuk
    galat = String(e.message); // simpan pesan galat asli
    if (tahap === "tidak gagal") tahap = "calculateWitness"; // gagal sebelum tahap 2
  }
  baris("proses berhenti di tahap", tahap); // tahap tempat gagal
  baris("groth16.prove dijalankan?", tf(tahap === "groth16.prove")); // tahap 2 tidak pernah tercapai
  if (galat) cetakGalat(galat); // pesan galat asli dan baris sumber
  catat("s salah (F7): bukti", buktiAda ? "DIBUAT" : "TIDAK ADA", "TIDAK ADA", Boolean(galat) && tahap === "calculateWitness"); // catat untuk ringkasan

  // ── Langkah 8 ──────────────────────────────────────────────────────────────
  await judul("8. serangan isOld0 pada pembuatan bukti sungguhan (d = 8)"); // mencetak judul langkah 8
  const t8 = await common.RevocationTree.create(8); // pohon d = 8
  await fx.revokeRandom(t8, 12); // pencabutan lain
  const cabut = await fx.makeRevokedCredential(t8); // kredensial yang SUDAH DICABUT
  const serangan = await fx.makeIsOld0AttackInput(t8, cabut, (await fx.makeSession()).ctx); // input serangan isOld0
  const asli = await R.hashDaun(cabut.C, 1n); // Hash1(C, 1): daun C yang sesungguhnya
  const palsu = await R.hashDaun(BigInt(serangan.oldKey), BigInt(serangan.oldValue)); // daun palsu penyerang
  const tt = BigInt(serangan.isOld0); // isOld0 pilihan penyerang
  baris("daun asli  Hash1(C, 1)", ANGKA(asli)); // nilai yang harus dicapai
  baris("daun palsu Hash1(oldKey, 1)", ANGKA(palsu)); // nilai yang tersedia bagi penyerang
  baris("t = isOld0 pilihan penyerang", ANGKA(tt)); // bukan 0 atau 1
  baris("t ∈ {0, 1}?  /  (1 − t) × palsu = asli?", `${tf(tt === 0n || tt === 1n)}  /  ${tf(R.mod((1n - tt) * palsu) === asli)}`); // aritmetika serangan
  const ev8 = await R.evaluasi(serangan); // replika aturan fase 1
  baris("replika fase 1: C′ = C, root′ = root, keysOk", `${tf(ev8.aturan1)}, ${tf(ev8.aturan2Root)}, ${ev8.keysOk}`); // tiga aturan lama lolos; aturan isOld0 biner menentukan
  const biner = R.mod(tt * (tt - 1n)); // isOld0 × (isOld0 − 1) mod p: harus 0 pada sirkuit utama
  baris("isOld0 × (isOld0 − 1) mod p = 0?", `${ANGKA(biner)}   ${tf(biner === 0n)}   (constraint circuits/nonRevocation.circom:86)`); // aturan isOld0 biner
  const t8a = performance.now(); // mulai hitung waktu
  let galat8 = null; // pesan galat pembangkit witness
  let buktiAda8 = false; // apakah bukti terbentuk
  try { // coba buat bukti dari witness serangan
    const w8 = await senyap(() => common.calculateWitness(8, serangan)); // witness serangan: melanggar constraint isOld0 biner
    await senyap(() => snarkjs.groth16.prove(common.circuitPaths(8).zkeyFinal, { type: "mem", data: w8 })); // bukti Groth16 (tidak tercapai)
    buktiAda8 = true; // bukti terbentuk (tidak diharapkan)
  } catch (e) { // galat berarti bukti tidak dapat dibuat
    galat8 = String(e.message); // simpan pesan galat asli
  }
  baris("groth16.prove dari witness serangan", `${buktiAda8 ? "bukti dibuat" : "TIDAK ADA bukti"}   (${ms(t8a)})`); // hasil pembuatan bukti
  if (galat8) cetakGalat(galat8); // pesan galat asli dan baris sumber
  baris("kredensial DICABUT dapat dibuktikan belum dicabut?", `${tf(buktiAda8)}   (sirkuit utama menutup celah isOld0 pada tingkat bukti)`); // temuan
  catat("isOld0: bukti kredensial dicabut", buktiAda8 ? "DIBUAT" : "TIDAK ADA", "TIDAK ADA", Boolean(galat8) && ev8.aturan1 && ev8.aturan2Root && biner !== 0n); // catat untuk ringkasan

  // ── Ringkasan ──────────────────────────────────────────────────────────────
  await judul("Ringkasan"); // mencetak judul ringkasan
  const sesuai = (h) => h.harap.startsWith(h.hasil); // hasil sesuai harapan?
  for (const h of hasil) console.log(`   ${sesuai(h) && h.sepakat ? "[ok]" : "[gagal]"} ${h.nama.padEnd(38)} ${h.hasil.padEnd(10)} (diharapkan ${h.harap}; semua jalur ${h.sepakat ? "sepakat" : "TIDAK sepakat"})`); // ✅ bila sesuai harapan dan semua jalur sepakat
  const baik = hasil.filter((h) => sesuai(h) && h.sepakat).length; // skenario yang lolos
  console.log(`\n${baik} dari ${hasil.length} skenario sesuai harapan dan semua jalur pemeriksaan sepakat.\n`); // penutup berdasarkan hitungan
  process.exit(baik === hasil.length ? 0 : 1); // kode keluar 0 bila semua sesuai
}

main().catch((e) => { // galat tak terduga → tampilkan dan keluar dengan kode 1
  console.error(e); // tampilkan galat
  process.exit(1); // keluar dengan kode gagal
});
