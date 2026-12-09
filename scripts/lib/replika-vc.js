/**
 * replika-vc.js — Pembongkar JWS dan pemeriksa tanda tangan ES256K yang TIDAK memakai jose (fase 4).
 *
 * Dipakai peragaan fase 4 untuk menunjukkan isi nyata sebuah VC bertanda tangan dan memeriksa ulang tanda
 * tangannya dengan pustaka kriptografi bawaan Node (node:crypto), sehingga hasilnya dapat dibandingkan dengan
 * jawaban jose yang dipakai aplikasi. Dua pemeriksa yang berbeda memberi jawaban sama = bukti yang kuat.
 */

const crypto = require("crypto"); // ECDSA dan SHA-256 bawaan Node

/** base64url → Buffer. */
const b64 = (t) => Buffer.from(t, "base64url"); // JWS memakai base64url

/**
 * Membongkar JWS compact menjadi bagian-bagiannya.
 * @param {string} jwt teks "header.isi.tandatangan"
 * @returns {{header: object, payload: object, signingInput: string, r: string, s: string, sigBytes: number}}
 */
function bongkarJws(jwt) { // memecah JWS
  const [h, p, s] = jwt.split("."); // tiga bagian dipisah titik
  const sig = b64(s); // tanda tangan dalam byte
  return {
    header: JSON.parse(b64(h).toString()), // header JWS (alg, typ, kid)
    payload: JSON.parse(b64(p).toString()), // isi VC
    signingInput: `${h}.${p}`, // teks yang SEBENARNYA ditandatangani: "header.isi" (masih base64url)
    r: sig.subarray(0, 32).toString("hex"), // bagian r tanda tangan ECDSA (32 byte)
    s: sig.subarray(32).toString("hex"), // bagian s tanda tangan ECDSA (32 byte)
    sigBytes: sig.length, // panjang tanda tangan (harus 64 pada ES256K)
  };
}

/**
 * Memeriksa tanda tangan ES256K dengan node:crypto: ECDSA(secp256k1) atas SHA-256 dari signingInput.
 * @param {string} jwt VC bertanda tangan
 * @param {{kty: string, crv: string, x: string, y: string}} jwk kunci publik issuer
 * @returns {boolean}
 */
function periksaEs256kNode(jwt, jwk) { // pemeriksa independen
  const [h, p, s] = jwt.split("."); // tiga bagian
  const kunci = crypto.createPublicKey({ key: jwk, format: "jwk" }); // kunci publik dari JWK
  return crypto.verify("sha256", Buffer.from(`${h}.${p}`), { key: kunci, dsaEncoding: "ieee-p1363" }, b64(s)); // ieee-p1363 = r || s, format JWS
}

/** SHA-256 dari signingInput (nilai yang benar-benar ditandatangani), dalam heksadesimal. */
function hashPenandatanganan(jwt) { // ringkasan pesan
  const [h, p] = jwt.split("."); // header dan isi
  return crypto.createHash("sha256").update(`${h}.${p}`).digest("hex"); // SHA-256
}

module.exports = { bongkarJws, periksaEs256kNode, hashPenandatanganan }; // fungsi yang boleh dipakai file lain
