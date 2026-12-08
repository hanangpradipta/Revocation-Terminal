/**
 * berkas.js — Hash berkas yang tahan perbedaan akhir baris (LF di Linux/macOS, CRLF di Windows).
 *
 * Masalah yang dipecahkan: git di Windows sering mengubah berkas TEKS (.sol, .json) menjadi akhir baris CRLF
 * saat checkout. Isinya sama, tetapi byte-nya berbeda, sehingga SHA-256 berubah dan pemeriksaan "berkas
 * utuh" gagal padahal tidak ada yang rusak. Berkas BINER (.zkey, .r1cs, .wasm, .ptau) tidak boleh diubah
 * apa pun, jadi hanya berkas teks yang dinormalkan ke LF sebelum di-hash.
 *
 * Dipakai oleh: scripts/04-trusted-setup.js (mencatat hash), test/fase2-setup.test.js dan
 * scripts/fase2-peragaan.js (memeriksa hash).
 */

const fs = require("fs"); // membaca isi berkas
const path = require("path"); // mengambil ekstensi berkas
const crypto = require("crypto"); // pustaka bawaan Node.js untuk hash SHA-256

/** Ekstensi yang dianggap berkas teks (akhir barisnya dinormalkan sebelum di-hash). */
const EKSTENSI_TEKS = new Set([".sol", ".json", ".circom", ".js", ".md"]); // daftar ekstensi teks

/**
 * Hash SHA-256 sebuah berkas. Berkas teks dinormalkan CRLF → LF lebih dulu; berkas biner di-hash apa adanya.
 * @param {string} file alamat berkas (absolut atau relatif terhadap folder kerja)
 * @returns {string} hash heksadesimal 64 karakter
 */
function sha256Berkas(file) { // menghitung hash berkas dengan memperhatikan jenisnya
  let isi = fs.readFileSync(file); // baca isi berkas sebagai byte
  if (EKSTENSI_TEKS.has(path.extname(file).toLowerCase())) { // berkas teks
    isi = Buffer.from(isi.toString("utf8").replace(/\r\n/g, "\n"), "utf8"); // ganti CRLF menjadi LF
  }
  return crypto.createHash("sha256").update(isi).digest("hex"); // hash heksadesimal
}

module.exports = { sha256Berkas, EKSTENSI_TEKS }; // fungsi yang boleh dipakai file lain
