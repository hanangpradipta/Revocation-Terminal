/**
 * dataset.js — Memuat data sintetis (fase 6) dan mengisinya ke issuer.
 *
 * Dipakai uji fungsional dan uji privasi agar pohon pencabutan berisi data yang
 * realistis (Bab III 3.4: "mengisi pohon pencabutan dengan isi yang realistis").
 * Holder pada data sintetis tidak punya wallet; rahasia s mereka dibangkitkan acak
 * (generator kriptografis) lalu dibuang, karena yang dibutuhkan hanya C di pohon.
 */

const fs = require("fs"); // membaca berkas JSON
const path = require("path"); // menyusun alamat berkas
const { ROOT } = require("../common/paths"); // folder utama proyek
const { generateSecret, hashSecret } = require("../common/commitment"); // s acak dan h = Poseidon(s)

/**
 * Membaca satu berkas data sintetis.
 * @param {"ijazah"|"sertifikat"|"revocations"} name
 */
function loadDataset(name) {  // membaca satu berkas data sintetis
  const file = path.join(ROOT, "data", "synthetic", `${name}.json`); // mis. data/synthetic/ijazah.json
  if (!fs.existsSync(file)) throw new Error(`Data sintetis belum ada. Jalankan: npm run data:generate`); // data dibuat oleh scripts/06-generate-data.js
  return JSON.parse(fs.readFileSync(file, "utf8")); // isi berkas sebagai objek
}  // penutup blok

/**
 * Menerbitkan seluruh rekaman data sintetis lewat issuer (tanpa transaksi), lalu
 * mencatat pencabutan untuk indeks yang diminta. Root BELUM dipublikasikan;
 * pemanggil yang memutuskan kapan publishRoot() dijalankan.
 *
 * @param {import("../issuer/Issuer").Issuer} issuer
 * @param {object[]} records rekaman dari loadDataset(...).records
 * @param {number[]} [revokeIndices=[]] indeks rekaman yang dicabut
 * @returns {Promise<string[]>} credId setiap rekaman, berurutan sesuai indeks
 */
async function populateIssuer(issuer, records, revokeIndices = []) {  // menerbitkan semua rekaman lewat issuer, lalu mencatat pencabutan
  const credIds = []; // credId setiap rekaman, sesuai urutan
  for (const rec of records) { // untuk setiap orang fiktif di data sintetis ...
    const h = await hashSecret(generateSecret()); // rahasia holder sintetis, langsung dibuang
    const { index, validUntil, ...subject } = rec; // pisahkan nomor urut & masa berlaku dari atribut kredensial
    const { credId } = await issuer.issue({ h, subject, validUntil }); // terbitkan VC (tanpa transaksi)
    credIds.push(credId.toString()); // simpan credId-nya
  }  // penutup blok
  for (const idx of revokeIndices) issuer.revoke(credIds[idx]); // catat pencabutan (masuk antrean, belum ke pohon)
  return credIds;  // kembalikan credId setiap rekaman
}  // penutup blok

module.exports = { loadDataset, populateIssuer }; // fungsi yang boleh dipakai file lain
