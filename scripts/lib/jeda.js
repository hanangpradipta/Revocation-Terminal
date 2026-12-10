/**
 * jeda.js — Jeda "tekan Enter" untuk peragaan terminal.
 *
 * Dipakai peragaan fase 0 sampai 3 agar setiap langkah menunggu Enter sebelum dijalankan.
 * Peragaan fase 4 sampai 7 memakai pola yang sama lewat jeda per aksi.
 * Mode langsung (tanpa jeda): LANGSUNG=1, atau otomatis bila keluaran bukan terminal interaktif.
 */

const readline = require("readline"); // pembaca baris dari papan ketik

// true = jalankan semua tanpa jeda (LANGSUNG=1, atau otomatis bila bukan terminal interaktif)
const langsung = Boolean(process.env.LANGSUNG) || !process.stdin.isTTY; // Hardhat menolak opsi --langsung, jadi memakai variabel lingkungan

/**
 * Menunggu peneliti menekan Enter. Pembaca dibuat lalu ditutup pada setiap jeda
 * supaya proses Node dapat selesai sendiri setelah langkah terakhir.
 * @param {string} [pesan] teks petunjuk di depan kursor
 * @returns {Promise<void>}
 */
function tungguEnter(pesan = "     [Enter] jalankan langkah ini... ") { // satu jeda
  if (langsung) return Promise.resolve(); // mode langsung: tanpa jeda
  return new Promise((selesai) => { // menunggu sampai Enter ditekan
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); // pembaca baru untuk satu pertanyaan
    rl.question(pesan, () => { rl.close(); selesai(); }); // setelah Enter: tutup pembaca dan lanjut
  }); // akhir Promise
} // akhir tungguEnter

module.exports = { langsung, tungguEnter }; // dipakai peragaan fase 0 sampai 3
