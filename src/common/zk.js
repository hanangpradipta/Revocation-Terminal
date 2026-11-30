/**
 * zk.js — Pembungkus snarkjs untuk menyusun input sirkuit dan menghitung witness.
 *
 * Rujukan: Bab III 3.3.3 (sirkuit), Algoritma 3.1.
 *
 * FASE 1 berisi dua fungsi: buildCircuitInput dan calculateWitness.
 * FASE 2 menambah pembuatan bukti Groth16 (generateProof), pembacaan verification key
 * (loadVerificationKey), verifikasi off-chain (verifyProofOffChain), dan pengubah format
 * bukti untuk kontrak Solidity (toSolidityProof).
 *
 * Public input sirkuit (urutan PENTING, harus sama dengan kontrak di fase 3):
 *     [0] C      commitment kredensial
 *     [1] root   root pohon pencabutan yang dipakai
 *     [2] ctx    Poseidon(nonce, verifierId)
 *
 * Istilah:
 *   witness = seluruh nilai sinyal sirkuit (publik + privat) yang memenuhi semua constraint
 */

const fs = require("fs"); // membaca berkas verification key (JSON)
const snarkjs = require("snarkjs"); // pustaka zk-SNARK: hitung witness (fase 1), buat dan verifikasi bukti (fase 2)
const { circuitPaths } = require("./paths"); // lokasi berkas wasm per kedalaman

/**
 * Menyusun objek input untuk sirkuit NonRevocation(d).
 * Semua nilai diubah menjadi string desimal karena itulah format yang
 * diharapkan pembangkit witness Circom.
 *
 * @param {object} p
 * @param {bigint} p.C, p.root, p.ctx                  public input
 * @param {bigint} p.credId, p.issuerId, p.schemaId, p.s  witness privat (atribut + rahasia)
 * @param {object} p.path   hasil RevocationTree.getNonInclusionWitness(C)
 * @returns {object} input siap pakai untuk snarkjs
 */
function buildCircuitInput({ C, root, ctx, credId, issuerId, schemaId, s, path }) { // menyusun input sirkuit
  return { // objek input: bagian publik lalu privat
    // --- public input ---
    C: C.toString(), // commitment kredensial (juga tertulis di VC)
    root: root.toString(), // root pohon pencabutan yang dipakai bukti
    ctx: ctx.toString(), // pengikat sesi
    // --- witness privat ---
    credId: credId.toString(), // nomor kredensial
    issuerId: issuerId.toString(), // alamat issuer sebagai bilangan
    schemaId: schemaId.toString(), // jenis kredensial
    s: s.toString(), // RAHASIA holder (hanya dipakai di komputer holder)
    siblings: path.siblings.map((x) => x.toString()), // simpul saudara sepanjang lintasan Merkle (d buah)
    oldKey: path.oldKey.toString(), // key daun lain di ujung lintasan (bila ada)
    oldValue: path.oldValue.toString(), // value daun lain tersebut
    isOld0: path.isOld0.toString(), // 1 = ujung lintasan kosong; 0 = ujung lintasan daun lain
  };
}

/**
 * Menjalankan pembangkit witness (WASM) saja, tanpa membuat bukti.
 * Bila ada constraint yang dilanggar (misalnya s salah atau C sudah dicabut),
 * fungsi ini MELEMPAR galat. Dipakai tes untuk membuktikan bahwa witness
 * yang tidak sah memang ditolak sirkuit (F4, F7).
 *
 * @param {number} depth kedalaman pohon
 * @param {object} input hasil buildCircuitInput
 * @param {string} [wasmPath] path WASM lain (dipakai tes untuk varian sirkuit uji)
 * @returns {Promise<Uint8Array>} witness dalam format wtns
 */
async function calculateWitness(depth, input, wasmPath) { // menghitung witness (galat bila constraint dilanggar)
  const wtns = { type: "mem" }; // simpan witness di memori (bukan berkas)
  await snarkjs.wtns.calculate(input, wasmPath || circuitPaths(depth).wasm, wtns); // jalankan program WASM sirkuit; galat bila constraint tidak terpenuhi
  return wtns.data; // witness biner
}

/**
 * Membuat bukti Groth16 (pekerjaan holder, BPS-3 langkah 4).
 * Membutuhkan proving key hasil trusted setup (fase 2). Bila input tidak memenuhi
 * constraint (misalnya s salah), fungsi ini MELEMPAR galat dan tidak ada bukti yang dibuat.
 *
 * @param {number} depth kedalaman pohon
 * @param {object} input hasil buildCircuitInput
 * @returns {Promise<{proof: object, publicSignals: string[]}>}
 */
async function generateProof(depth, input) { // membuat bukti Groth16 untuk satu kedalaman
  const p = circuitPaths(depth); // lokasi wasm dan zkey untuk kedalaman ini
  return snarkjs.groth16.fullProve(input, p.wasm, p.zkeyFinal); // hitung witness LALU buat bukti; inilah langkah yang diukur H1 di fase 7
}

/** Cache verification key per kedalaman agar berkas JSON tidak dibaca berulang. */
const vkeyCache = new Map(); // peta: kedalaman → verification key

/**
 * Membaca verification key milik kedalaman tertentu.
 * @param {number} depth kedalaman pohon
 * @returns {object} verification key (JSON)
 */
function loadVerificationKey(depth) { // membaca (dan menyimpan di cache) verification key
  if (!vkeyCache.has(depth)) { // belum pernah dibaca
    vkeyCache.set(depth, JSON.parse(fs.readFileSync(circuitPaths(depth).vkey, "utf8"))); // baca berkas JSON sekali lalu simpan
  }
  return vkeyCache.get(depth); // kembalikan dari cache
}

/**
 * Memverifikasi bukti secara lokal / off-chain (groth16.verify), yaitu bagian
 * jalur off-chain pada BPS-3 langkah 10. Pemeriksaan root terhadap jendela Registry
 * dilakukan terpisah (fase 3 dan 4).
 *
 * @param {number} depth kedalaman pohon
 * @param {object} proof bukti dari generateProof
 * @param {string[]} publicSignals [C, root, ctx]
 * @returns {Promise<boolean>} true bila bukti sah untuk ketiga public input itu
 */
async function verifyProofOffChain(depth, proof, publicSignals) { // verifikasi bukti tanpa blockchain
  return snarkjs.groth16.verify(loadVerificationKey(depth), publicSignals, proof); // true bila bukti sah untuk [C, root, ctx]
}

/**
 * Mengubah bukti snarkjs menjadi format argumen kontrak Solidity (a, b, c).
 * Koordinat b ditukar urutannya; itu aturan precompile pairing Ethereum yang
 * dipakai kontrak Verifier hasil snarkjs.
 *
 * @param {object} proof bukti dari generateProof
 * @returns {{a: string[], b: string[][], c: string[]}}
 */
function toSolidityProof(proof) { // mengubah format bukti untuk kontrak
  return { // tiga bagian bukti Groth16
    a: [proof.pi_a[0], proof.pi_a[1]], // titik A (2 koordinat)
    b: [ // titik B (2 × 2 koordinat)
      [proof.pi_b[0][1], proof.pi_b[0][0]], // baris 1 titik B: urutan DITUKAR
      [proof.pi_b[1][1], proof.pi_b[1][0]], // baris 2 titik B: urutan DITUKAR
    ],
    c: [proof.pi_c[0], proof.pi_c[1]], // titik C (2 koordinat)
  };
}

module.exports = { // fungsi yang boleh dipakai file lain
  buildCircuitInput, // penyusun input
  calculateWitness, // penghitung witness
  generateProof, // pembuat bukti Groth16 (fase 2)
  loadVerificationKey, // pembaca verification key (fase 2)
  verifyProofOffChain, // pemeriksa bukti off-chain (fase 2)
  toSolidityProof, // pengubah format bukti untuk kontrak (fase 2)
};
