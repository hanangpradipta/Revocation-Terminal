/**
 * fixtures.js — Pembantu tes: membuat kredensial dan sesi sintetis.
 *
 * Fungsi-fungsi ini meniru langkah BPS-1 (penerbitan) dan BPS-3 (permintaan verifier)
 * secara ringkas, supaya setiap tes tidak perlu menulis ulang langkahnya.
 * Data yang dihasilkan fiktif (Bab III 3.4: tidak memakai data kredensial nyata).
 *
 * FASE 1 menambah makeValidInput, revokeRandom, dan makeRevokedCredential.
 * FASE 2 menambah makeIsOld0AttackInput (input serangan isOld0 untuk uji tingkat bukti).
 */

const { // fungsi fondasi yang dibutuhkan pembantu
  generateSecret, // s
  hashSecret, // h = Poseidon(s)
  generateCredId, // credId acak
  computeCommitment, // C
  generateNonce, // nonce sesi
  computeContext, // ctx
  addressToField, // alamat → bilangan
  buildCircuitInput, // menyusun input sirkuit (fase 1)
  poseidonHash, // hash Poseidon (dipakai menyusun input serangan isOld0, fase 2)
  FIELD_P, // orde lapangan BN254 (dipakai menghitung invers modular, fase 2)
} = require("../../src/common"); // diambil dari src/common

/** Alamat contoh issuer dan verifier (format alamat Ethereum sah, bukan akun nyata). */
const ISSUER_1 = "0x1000000000000000000000000000000000000001"; // perguruan tinggi
const ISSUER_2 = "0x2000000000000000000000000000000000000002"; // lembaga pelatihan
const VERIFIER_A = "0x00000000000000000000000000000000000000aa"; // verifier A
const VERIFIER_B = "0x00000000000000000000000000000000000000bb"; // verifier B (uji F5 di fase berikutnya)

/**
 * Membuat satu kredensial sintetis (ringkasan BPS-1 langkah 1-4).
 * @param {string} issuerAddress alamat issuer
 * @param {bigint} schemaId 1 = ijazah, 2 = sertifikat pelatihan
 * @returns {Promise<{s, h, credId, issuerId, schemaId, C}>}
 */
async function makeCredential(issuerAddress = ISSUER_1, schemaId = 1n) { // membuat satu kredensial sintetis
  const s = generateSecret(); // holder: rahasia s
  const h = await hashSecret(s); // holder: h = Poseidon(s)
  const credId = generateCredId(); // issuer: credId acak
  const issuerId = addressToField(issuerAddress); // alamat issuer sebagai bilangan
  const C = await computeCommitment({ credId, issuerId, schemaId, h }); // issuer: C
  return { s, h, credId, issuerId, schemaId, C }; // kembalikan semua nilai penyusun C
}

/**
 * Membuat sesi verifikasi: nonce baru + ctx untuk verifier tertentu
 * (ringkasan BPS-3 langkah 1 dan 3).
 * @param {string} verifierAddress alamat verifier
 */
async function makeSession(verifierAddress = VERIFIER_A) { // membuat satu sesi verifikasi
  const nonce = generateNonce(); // verifier: nonce baru
  const verifierId = addressToField(verifierAddress); // alamat verifier sebagai bilangan
  const ctx = await computeContext(nonce, verifierId); // ctx = Poseidon(nonce, verifierId)
  return { nonce, verifierId, ctx }; // kembalikan nonce, verifierId, dan ctx
}

/**
 * Menyusun input sirkuit yang SAH untuk kredensial cred terhadap pohon tree.
 * @param {RevocationTree} tree pohon pencabutan issuer
 * @param {object} cred hasil makeCredential
 * @param {bigint} ctx nilai konteks sesi
 */
async function makeValidInput(tree, cred, ctx) { // membuat input sirkuit yang sah
  const path = await tree.getNonInclusionWitness(cred.C); // lintasan non-inklusi
  return buildCircuitInput({ ...cred, root: path.root, ctx, path }); // gabungkan semua nilai menjadi input sirkuit
}

/**
 * Mencabut n kredensial acak untuk mengisi pohon. Pada pohon dangkal (d = 8)
 * tumbukan posisi daun cukup sering terjadi (Persamaan 3.2); kredensial yang
 * bertumbukan dilewati dan diganti kredensial acak lain.
 * @param {RevocationTree} tree
 * @param {number} n jumlah pencabutan yang diinginkan
 */
async function revokeRandom(tree, n) { // mengisi pohon dengan n pencabutan acak
  let done = 0; // jumlah pencabutan yang sudah berhasil
  while (done < n) { // ulangi sampai n pencabutan berhasil
    try { // coba cabut satu kredensial
      if (await tree.revoke((await makeCredential()).C)) done++; // cabut satu kredensial acak
    } catch (e) { // tumbukan boleh diulang
      if (!e.message.startsWith("Tumbukan")) throw e; // galat lain tetap dilaporkan
    }
  }
}

/**
 * Membuat kredensial lalu langsung mencabutnya, mengulang bila terjadi tumbukan.
 * @param {RevocationTree} tree
 * @returns {Promise<object>} kredensial yang sudah dicabut
 */
async function makeRevokedCredential(tree) { // membuat kredensial yang sudah dicabut
  for (;;) { // ulangi terus sampai berhasil
    const cred = await makeCredential(); // kredensial baru
    try { // coba cabut
      await tree.revoke(cred.C); // cabut
      return cred; // berhasil: kembalikan kredensial yang sudah dicabut
    } catch (e) { // tumbukan boleh diulang
      if (!e.message.startsWith("Tumbukan")) throw e; // hanya tumbukan yang boleh diulang
    }
  }
}

/** Invers modular x^(-1) di lapangan BN254 (teorema Fermat kecil: x^(p-2)). */
function inverse(x) { // dipakai menyusun input serangan isOld0
  let result = 1n; // hasil perhitungan
  let base = ((x % FIELD_P) + FIELD_P) % FIELD_P; // pastikan 0 <= base < p
  let e = FIELD_P - 2n; // eksponen p - 2
  while (e > 0n) { // perpangkatan cepat (square-and-multiply)
    if (e & 1n) result = (result * base) % FIELD_P; // kalikan bila bit terendah 1
    base = (base * base) % FIELD_P; // kuadratkan dasar
    e >>= 1n; // geser eksponen satu bit
  }
  return result; // hasil invers
}

/**
 * Menyusun input SERANGAN isOld0 untuk kredensial yang SUDAH DICABUT (keputusan 1c).
 * Penyerang memakai lintasan inklusi asli, mengarang daun palsu (oldKey = C + 1), lalu
 * memilih isOld0 = t sehingga (1 - t) * Hash1(daun palsu) = Hash1(C, 1) (daun asli).
 * Pada sirkuit utama (tanpa constraint isOld0 biner) semua constraint tetap terpenuhi.
 * Isi fungsi ini sama dengan buildAttackInput di test/fase1-circuit.test.js.
 * @param {RevocationTree} tree pohon tempat cred sudah dicabut
 * @param {object} cred hasil makeRevokedCredential
 * @param {bigint} ctx nilai konteks sesi
 */
async function makeIsOld0AttackInput(tree, cred, ctx) { // menyusun input serangan isOld0
  const inc = await tree.getInclusionPath(cred.C); // lintasan inklusi nyata
  const fakeOldKey = cred.C + 1n; // key lain mana pun, asal bukan C
  const fakeOldValue = 1n; // value daun palsu
  const realLeaf = await poseidonHash([cred.C, 1n, 1n]); // Hash1(C, 1) = Poseidon(C, 1, 1): daun asli
  const fakeLeaf = await poseidonHash([fakeOldKey, fakeOldValue, 1n]); // daun palsu
  const t = (((1n - realLeaf * inverse(fakeLeaf)) % FIELD_P) + FIELD_P) % FIELD_P; // isOld0 "ajaib" (bukan 0 atau 1)
  return buildCircuitInput({ // susun input serangan
    ...cred, // salin semua nilai kredensial yang dicabut
    root: inc.root, // root dari lintasan inklusi
    ctx, // konteks sesi
    path: { siblings: inc.siblings, oldKey: fakeOldKey, oldValue: fakeOldValue, isOld0: t }, // lintasan inklusi dengan isOld0 pilihan penyerang
  });
}

module.exports = { // fungsi & konstanta yang dipakai file tes
  makeIsOld0AttackInput, // penyusun input serangan isOld0 (fase 2)
  revokeRandom, // pengisi pohon
  makeRevokedCredential, // pembuat kredensial dicabut
  makeValidInput, // pembuat input sah
  ISSUER_1, // alamat issuer 1
  ISSUER_2, // alamat issuer 2
  VERIFIER_A, // alamat verifier A
  VERIFIER_B, // alamat verifier B
  makeCredential, // pembuat kredensial
  makeSession, // pembuat sesi
};
