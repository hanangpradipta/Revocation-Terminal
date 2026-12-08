/**
 * replika-groth16.js — Replika JavaScript verifikasi Groth16, untuk peragaan fase 2.
 *
 * Tujuan: memperlihatkan DARI MANA jawaban "bukti sah" berasal. snarkjs (groth16.verify) dan kontrak
 * Verifier hanya menjawab true atau false. Berkas ini menghitung ulang langkah-langkahnya:
 *
 *   vk_x = IC0 + C·IC1 + root·IC2 + ctx·IC3          (menggabungkan tiga public signal)
 *   e(−A, B) · e(α, β) · e(vk_x, γ) · e(C, δ) = 1     (pemeriksaan pairing Groth16)
 *
 * Perhitungan yang sama dilakukan dua kali: di JavaScript (pustaka ffjavascript) dan langsung di EVM
 * lewat tiga precompile Ethereum (0x06 ecAdd, 0x07 ecMul, 0x08 pairing), yaitu yang dipakai kontrak
 * Verifier. Hasilnya dicocokkan satu sama lain.
 *
 * ffjavascript adalah pustaka bawaan snarkjs (versi 0.3.1, terkunci oleh snarkjs).
 * Berkas ini hanya dipakai peragaan, bukan sistem.
 */

const fs = require("fs"); // membaca kontrak Verifier .sol
const { buildBn128, utils } = require("ffjavascript"); // aritmetika kurva BN254 dan pairing
const { unstringifyBigInts } = utils; // mengubah string desimal di JSON menjadi BigInt

/** Orde field dasar kurva BN254 (q). Dipakai untuk menegasikan titik: −(x, y) = (x, q − y). */
const Q = 21888242871839275222246405745257275088696311157297823662689037894645226208583n; // konstanta standar BN254

/** Alamat precompile Ethereum yang dipakai kontrak Verifier. */
const PRECOMPILE = { ecAdd: "0x0000000000000000000000000000000000000006", ecMul: "0x0000000000000000000000000000000000000007", pairing: "0x0000000000000000000000000000000000000008" }; // 6, 7, 8

let kurvaCache = null; // kurva yang sudah dibangun (dibuat sekali)

/** Membangun kurva BN254 sekali saja (satu utas agar tidak meninggalkan pekerja latar belakang). */
async function kurva() { // mengambil objek kurva
  if (!kurvaCache) kurvaCache = await buildBn128(true); // build hanya saat pertama kali
  return kurvaCache; // objek kurva
}

/** Bilangan → 64 karakter heksadesimal (32 byte), format masukan precompile. */
const hex32 = (x) => BigInt(x).toString(16).padStart(64, "0"); // rata kanan dengan nol di kiri

/** Titik G1 internal → [x, y] sebagai BigInt (bentuk affine). */
const afinG1 = (c, P) => { const o = c.G1.toObject(c.G1.toAffine(P)); return [BigInt(o[0]), BigInt(o[1])]; }; // dua koordinat

/**
 * Menggabungkan public signal dengan titik IC dari verification key (di JavaScript).
 * @returns {Promise<{suku: bigint[][], vkx: bigint[], titik: any}>} tiap suku sig_i·IC_i, vk_x, dan vk_x internal
 */
async function hitungVkx(vkeyJson, publicSignals) { // vk_x = IC0 + Σ pub_i · IC_i
  const c = await kurva(); // kurva BN254
  const vk = unstringifyBigInts(vkeyJson); // titik sebagai BigInt
  let titik = c.G1.fromObject(vk.IC[0]); // mulai dari IC0
  const suku = []; // tiap suku pub_i · IC_i
  for (let i = 0; i < publicSignals.length; i++) { // untuk tiap public signal
    const t = c.G1.timesScalar(c.G1.fromObject(vk.IC[i + 1]), BigInt(publicSignals[i])); // pub_i · IC_{i+1}
    suku.push(afinG1(c, t)); // simpan koordinatnya
    titik = c.G1.add(titik, t); // jumlahkan ke vk_x
  }
  return { suku, vkx: afinG1(c, titik), titik }; // hasil
}

/** Memeriksa apakah titik A, B, C bukti berada pada kurva BN254 (dan B pada subgrup yang benar). */
async function titikBukti(proof) { // validitas ketiga titik bukti
  const c = await kurva(); // kurva BN254
  const p = unstringifyBigInts(proof); // titik sebagai BigInt
  return { A: c.G1.isValid(c.G1.fromObject(p.pi_a)), B: c.G2.isValid(c.G2.fromObject(p.pi_b)), C: c.G1.isValid(c.G1.fromObject(p.pi_c)) }; // tiga hasil
}

/** Pemeriksaan pairing Groth16 di JavaScript: e(−A,B)·e(α,β)·e(vk_x,γ)·e(C,δ) = 1. */
async function pairingJs(vkeyJson, proof, titikVkx) { // true bila hasil kali pairing sama dengan 1
  const c = await kurva(); // kurva BN254
  const vk = unstringifyBigInts(vkeyJson); // verification key sebagai BigInt
  const p = unstringifyBigInts(proof); // bukti sebagai BigInt
  return c.pairingEq( // pairingEq memeriksa apakah hasil kali pairing sama dengan 1
    c.G1.neg(c.G1.fromObject(p.pi_a)), c.G2.fromObject(p.pi_b), // e(−A, B)
    c.G1.fromObject(vk.vk_alpha_1), c.G2.fromObject(vk.vk_beta_2), // e(α, β)
    titikVkx, c.G2.fromObject(vk.vk_gamma_2), // e(vk_x, γ)
    c.G1.fromObject(p.pi_c), c.G2.fromObject(vk.vk_delta_2) // e(C, δ)
  );
}

/** Memanggil precompile EVM lewat eth_call dan mengembalikan keluarannya (string heksadesimal tanpa 0x). */
async function panggil(provider, alamat, hex) { // satu panggilan baca ke precompile
  const out = await provider.call({ to: alamat, data: "0x" + hex }); // eth_call tanpa transaksi
  return out.slice(2); // buang awalan 0x
}

/**
 * Mengulang perhitungan vk_x di EVM: tiga kali ecMul (0x07) dan tiga kali ecAdd (0x06),
 * persis urutan di dalam kontrak Verifier.
 * @returns {Promise<{langkah: object[], vkx: bigint[]}>}
 */
async function vkxDiEvm(provider, vkeyJson, publicSignals) { // vk_x lewat precompile
  const vk = unstringifyBigInts(vkeyJson); // verification key sebagai BigInt
  let acc = [vk.IC[0][0], vk.IC[0][1]]; // mulai dari IC0
  const langkah = []; // catatan tiap panggilan
  for (let i = 0; i < publicSignals.length; i++) { // untuk tiap public signal
    const ic = vk.IC[i + 1]; // titik IC_{i+1}
    const m = await panggil(provider, PRECOMPILE.ecMul, hex32(ic[0]) + hex32(ic[1]) + hex32(publicSignals[i])); // ecMul: pub_i · IC_{i+1}
    const mul = [BigInt("0x" + m.slice(0, 64)), BigInt("0x" + m.slice(64, 128))]; // hasil perkalian
    const a = await panggil(provider, PRECOMPILE.ecAdd, hex32(acc[0]) + hex32(acc[1]) + hex32(mul[0]) + hex32(mul[1])); // ecAdd: acc + hasil
    acc = [BigInt("0x" + a.slice(0, 64)), BigInt("0x" + a.slice(64, 128))]; // jumlah baru
    langkah.push({ i, mul, acc }); // catat
  }
  return { langkah, vkx: acc }; // vk_x hasil EVM
}

/** Mengubah titik G1 ke 64 byte heksadesimal (x, y). */
const g1 = (P) => hex32(P[0]) + hex32(P[1]); // dua koordinat
/** Mengubah titik G2 ke 128 byte heksadesimal; EVM memakai urutan bagian imajiner dulu (x1, x0, y1, y0). */
const g2 = (P) => hex32(P[0][1]) + hex32(P[0][0]) + hex32(P[1][1]) + hex32(P[1][0]); // urutan koordinat G2 untuk EVM

/**
 * Pemeriksaan pairing di EVM (precompile 0x08) dengan empat pasang titik, 4 × 192 = 768 byte,
 * sama dengan yang dikirim kontrak Verifier.
 * @returns {Promise<{masukanByte: number, keluaran: bigint}>} keluaran 1 berarti hasil kali pairing = 1
 */
async function pairingDiEvm(provider, vkeyJson, proof, vkx) { // pairing lewat precompile
  const vk = unstringifyBigInts(vkeyJson); // verification key sebagai BigInt
  const p = unstringifyBigInts(proof); // bukti sebagai BigInt
  const hex = g1([p.pi_a[0], (Q - p.pi_a[1]) % Q]) + g2(p.pi_b) // pasangan 1: (−A, B)
    + g1(vk.vk_alpha_1) + g2(vk.vk_beta_2) // pasangan 2: (α, β)
    + g1(vkx) + g2(vk.vk_gamma_2) // pasangan 3: (vk_x, γ)
    + g1(p.pi_c) + g2(vk.vk_delta_2); // pasangan 4: (C, δ)
  const out = await panggil(provider, PRECOMPILE.pairing, hex); // eth_call ke precompile pairing
  return { masukanByte: hex.length / 2, keluaran: BigInt("0x" + out) }; // 768 byte masuk, 1 atau 0 keluar
}

/**
 * Membandingkan setiap konstanta di kontrak Verifier .sol dengan verification key JSON.
 * Pemetaan: alphax/y = vk_alpha_1; betax1/x2/y1/y2 = vk_beta_2 (bagian imajiner dulu);
 * gamma dan delta serupa; IC{i}x/y = IC[i].
 * @returns {{jumlah: number, cocok: number, semuaCocok: boolean}}
 */
function cocokkanKontrak(solFile, vkeyJson) { // membandingkan kontrak dengan verification key
  const vk = unstringifyBigInts(vkeyJson); // verification key sebagai BigInt
  const sol = fs.readFileSync(solFile, "utf8"); // kode Solidity
  const konst = new Map(); // nama konstanta → nilai
  for (const m of sol.matchAll(/uint256 constant (\w+)\s*=\s*(\d+);/g)) konst.set(m[1], BigInt(m[2])); // baca semua konstanta uint256
  const harap = new Map([ // konstanta yang harus sama dengan verification key
    ["alphax", vk.vk_alpha_1[0]], ["alphay", vk.vk_alpha_1[1]], // α di G1
    ["betax1", vk.vk_beta_2[0][1]], ["betax2", vk.vk_beta_2[0][0]], ["betay1", vk.vk_beta_2[1][1]], ["betay2", vk.vk_beta_2[1][0]], // β di G2
    ["gammax1", vk.vk_gamma_2[0][1]], ["gammax2", vk.vk_gamma_2[0][0]], ["gammay1", vk.vk_gamma_2[1][1]], ["gammay2", vk.vk_gamma_2[1][0]], // γ di G2
    ["deltax1", vk.vk_delta_2[0][1]], ["deltax2", vk.vk_delta_2[0][0]], ["deltay1", vk.vk_delta_2[1][1]], ["deltay2", vk.vk_delta_2[1][0]], // δ di G2
  ]);
  vk.IC.forEach((p, i) => { harap.set(`IC${i}x`, p[0]); harap.set(`IC${i}y`, p[1]); }); // titik IC
  let cocok = 0; // banyak konstanta yang sama
  for (const [nama, nilai] of harap) if (konst.get(nama) === nilai) cocok++; // bandingkan satu per satu
  return { jumlah: harap.size, cocok, semuaCocok: cocok === harap.size }; // ringkasan
}

module.exports = { // fungsi yang dipakai peragaan
  kurva, hitungVkx, titikBukti, pairingJs, vkxDiEvm, pairingDiEvm, cocokkanKontrak, PRECOMPILE,
};
