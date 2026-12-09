/**
 * vc.js — Verifiable Credential (W3C VC Data Model 2.0) dan tanda tangan ES256K.
 *
 * Rujukan: Bab III 3.2.1.
 *   - Kredensial diamankan dengan VC-JOSE-COSE: JWS compact, header typ = "vc+jwt",
 *     algoritma ES256K (ECDSA secp256k1 + SHA-256).
 *   - Modul pencabutan dipasang lewat properti credentialStatus bertipe
 *     SMTNonRevocationStatus yang memuat alamat Registry, commitment C, dan schemaId.
 *   - Dua skema: ijazah (schemaId 1) dan sertifikat pelatihan (schemaId 2).
 *     Atribut hanya ada di VC dan dilindungi tanda tangan; sirkuit tidak memprosesnya.
 *
 * Istilah:
 *   JWS compact = teks "header.isi.tandatangan" (masing-masing base64url), dipisah titik
 */

const jose = require("jose"); // pustaka standar JOSE: membuat dan memeriksa JWS
const { walletToPrivateJwk, resolveIssuerKey } = require("./did"); // kunci privat issuer (untuk menandatangani) + resolusi DID (untuk memeriksa)

/** Definisi dua skema kredensial yang didemonstrasikan (Bab III 3.2.1, Tabel 3.5). */
const SCHEMAS = {
  1: {
    schemaId: 1, // nomor skema; ikut masuk ke C
    type: "IjazahCredential", // tipe VC (muncul di field "type")
    label: "Ijazah", // nama tampilan
    attributes: ["nama", "nomorIndukMahasiswa", "fakultas", "programStudi", "gelar", "nomorIjazah", "tanggalLulus"], // atribut wajib (fakultas dan nomorIjazah ditambahkan di fase 6, keputusan 6b)
  },
  2: {
    schemaId: 2,
    type: "SertifikatPelatihanCredential",
    label: "Sertifikat pelatihan",
    attributes: ["nama", "namaPelatihan", "jumlahJam", "tanggalTerbit"],
    // "masa berlaku" disimpan di field VC standar validUntil (diperiksa verifier, F10)
  },
};

/** Tipe credentialStatus milik modul ini (Gambar 3.3). */
const STATUS_TYPE = "SMTNonRevocationStatus";

/**
 * Menyusun isi VC (belum ditandatangani). BPS-1 langkah 5.
 * @param {object} p
 * @param {string} p.issuerDid       DID issuer
 * @param {number} p.schemaId        1 atau 2
 * @param {object} p.subject         atribut kredensial sesuai skema
 * @param {string} p.registryAddress alamat kontrak RevocationRegistry
 * @param {bigint} p.C               commitment kredensial
 * @param {string} [p.validFrom]     tanggal mulai berlaku (ISO 8601)
 * @param {string} [p.validUntil]    tanggal akhir berlaku (ISO 8601), untuk sertifikat
 */
function buildCredential({ issuerDid, schemaId, subject, registryAddress, C, validFrom, validUntil }) {
  const schema = SCHEMAS[schemaId]; // ambil definisi skema
  if (!schema) throw new Error(`schemaId ${schemaId} tidak dikenal`); // hanya skema 1 dan 2
  for (const attr of schema.attributes) { // periksa setiap atribut wajib ...
    if (subject[attr] === undefined) throw new Error(`Atribut "${attr}" wajib diisi untuk ${schema.label}`); // ... harus terisi
  }
  const vc = {
    "@context": ["https://www.w3.org/ns/credentials/v2"], // penanda W3C VC Data Model 2.0
    type: ["VerifiableCredential", schema.type], // tipe umum + tipe khusus skema
    issuer: issuerDid, // siapa penerbitnya (DID); dipakai verifier untuk mencari kunci publik
    validFrom: validFrom || new Date().toISOString(), // mulai berlaku: sekarang bila tidak diisi
    credentialSubject: { ...subject }, // atribut pemilik kredensial
    credentialStatus: { // bagian yang dibaca MODUL PENCABUTAN
      type: STATUS_TYPE, // "SMTNonRevocationStatus"
      registry: registryAddress, // kontrak tempat root pencabutan issuer disimpan
      commitment: C.toString(), // C dalam bentuk desimal (Gambar 3.3)
      schemaId, // jenis kredensial (dipakai holder & verifier menghitung ulang C)
    },
  };
  if (validUntil) vc.validUntil = validUntil; // masa berlaku hanya dicantumkan bila ada
  return vc; // VC mentah (belum ditandatangani)
}

/**
 * Menandatangani VC menjadi JWS compact ES256K dengan header typ = "vc+jwt".
 * BPS-1 langkah 6.
 * @param {object} vc hasil buildCredential
 * @param {import("ethers").Wallet} wallet wallet issuer (kunci privat secp256k1)
 * @param {string} issuerDid DID issuer (dipakai sebagai kid)
 * @returns {Promise<string>} VC bertanda tangan (string JWS compact)
 */
async function signCredential(vc, wallet, issuerDid) {
  const key = await jose.importJWK(walletToPrivateJwk(wallet), "ES256K"); // ubah kunci privat issuer ke format yang dipahami jose
  return new jose.CompactSign(new TextEncoder().encode(JSON.stringify(vc))) // isi yang ditandatangani = teks JSON VC
    .setProtectedHeader({ alg: "ES256K", typ: "vc+jwt", kid: `${issuerDid}#controllerKey` }) // header: algoritma, tipe, id kunci
    .sign(key); // tanda tangani → "header.isi.tandatangan"
}

/**
 * Membaca isi VC TANPA memeriksa tanda tangan. Hanya untuk menampilkan isi;
 * keputusan apa pun harus memakai verifyCredential.
 * @param {string} jwt
 */
function decodeCredential(jwt) {
  const [, payload] = jwt.split("."); // ambil bagian tengah (isi)
  return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")); // base64url → teks JSON → objek
}

/**
 * Memverifikasi tanda tangan VC (BPS-3 langkah 6, Algoritma 3.3 baris 3, F9):
 *   1. baca issuer (DID) dari isi VC,
 *   2. resolve DID → kunci publik JWK,
 *   3. periksa JWS ES256K dan header typ = vc+jwt.
 * Melempar galat bila salah satu langkah gagal.
 *
 * @param {string} jwt VC bertanda tangan
 * @param {import("did-resolver").Resolver} resolver resolver did:ethr
 * @returns {Promise<{vc: object, issuerDid: string, issuerAddress: string}>}
 */
async function verifyCredential(jwt, resolver) {
  const claimed = decodeCredential(jwt); // baca isi dulu (belum dipercaya) untuk tahu siapa issuer yang DIAKU
  if (typeof claimed.issuer !== "string" || !claimed.issuer.startsWith("did:ethr:")) { // hanya did:ethr yang didukung
    throw new Error("Issuer VC bukan DID did:ethr");
  }
  const { jwk, address } = await resolveIssuerKey(resolver, claimed.issuer); // langkah 2: DID → kunci publik + alamat issuer
  const publicKey = await jose.importJWK(jwk, "ES256K"); // siapkan kunci publik untuk jose
  const { payload, protectedHeader } = await jose.compactVerify(jwt, publicKey, { algorithms: ["ES256K"] }); // langkah 3: GAGAL (melempar galat) bila isi diubah atau ditandatangani kunci lain
  if (protectedHeader.typ !== "vc+jwt") throw new Error("Header typ bukan vc+jwt"); // pastikan memang VC, bukan JWS jenis lain
  const vc = JSON.parse(new TextDecoder().decode(payload)); // isi yang SUDAH terbukti asli
  return { vc, issuerDid: vc.issuer, issuerAddress: address }; // issuerAddress berasal dari kunci penanda tangan, bukan dari klaim
}

module.exports = { SCHEMAS, STATUS_TYPE, buildCredential, signCredential, decodeCredential, verifyCredential }; // nilai/fungsi yang boleh dipakai file lain
