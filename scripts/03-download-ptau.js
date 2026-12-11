/**
 * 03-download-ptau.js — FASE 2: mengunduh berkas powers of tau fase 1.
 *
 * Groth16 membutuhkan trusted setup dua fase (Bab III 3.3.6). Fase 1 tidak dibuat sendiri,
 * melainkan memakai berkas publik powersOfTau28_hez_final_16.ptau yang dirujuk dokumentasi
 * snarkjs (hasil seremoni Hermez dengan banyak kontribusi dan satu random beacon).
 * Ukuran 2^16 cukup untuk sirkuit hingga ±65 ribu constraint; sirkuit d = 32 berisi 20.499.
 *
 * Yang dilakukan:
 *   1. Mengunduh berkas (±72 MB) ke build/ptau/ bila belum ada.
 *   2. Menghitung hash BLAKE2b-512 dan mencocokkannya dengan hash yang dipublikasikan
 *      di README snarkjs. Bila tidak cocok, berkas dihapus.
 *
 * Skrip ini hanya dibutuhkan bila trusted setup diulang. Berkas ptau TIDAK di-commit.
 *
 * Cara menjalankan:  npm run ptau:download
 */

const fs = require("fs"); // menulis dan menghapus berkas
const path = require("path"); // menyusun alamat berkas
const crypto = require("crypto"); // menghitung hash BLAKE2b
const https = require("https"); // mengunduh lewat HTTPS (cadangan bila curl tidak ada)
const { spawnSync } = require("child_process"); // menjalankan curl
const { PTAU_FILE } = require("../src/common/paths"); // lokasi tujuan berkas ptau

/** Sumber resmi berkas (tabel "Prepared (phase2) Ptau files" di README snarkjs). */
const PTAU_URL = "https://circom.info/powersOfTau28_hez_final_16.ptau"; // alamat unduhan

/** Hash BLAKE2b-512 yang dipublikasikan README snarkjs untuk berkas 2^16. */
const PTAU_BLAKE2B = "6a6277a2f74e1073601b4f9fed6e1e55226917efb0f0db8a07d98ab01df1ccf43eb0e8c3159432acd4960e2f29fe84a4198501fa54c8dad9e43297453efec125"; // hash acuan

/** Mengunduh URL ke berkas tujuan, mengikuti pengalihan (redirect) bila ada. */
function download(url, dest) { // unduh lewat modul https bawaan Node.js
  return new Promise((resolve, reject) => { // dibungkus Promise agar bisa di-await
    https.get(url, (res) => { // kirim permintaan GET
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) { // dialihkan ke alamat lain
        res.resume(); // buang isi jawaban pengalihan ini
        return resolve(download(res.headers.location, dest)); // unduh dari alamat baru
      }
      if (res.statusCode !== 200) return reject(new Error(`Unduhan gagal: HTTP ${res.statusCode}`)); // selain 200 dianggap gagal
      const out = fs.createWriteStream(dest); // tulis langsung ke berkas sambil mengunduh
      res.pipe(out); // alirkan isi jawaban ke berkas
      out.on("finish", () => out.close(resolve)); // selesai menulis
      out.on("error", reject); // galat saat menulis
    }).on("error", reject); // galat jaringan
  });
}

/** Menghitung hash BLAKE2b-512 sebuah berkas secara streaming. */
function blake2b(file) { // hash berkas besar tanpa memuat semuanya ke memori sekaligus
  return new Promise((resolve, reject) => { // dibungkus Promise agar bisa di-await
    const hash = crypto.createHash("blake2b512"); // penghitung hash BLAKE2b 512 bit
    fs.createReadStream(file) // baca berkas sedikit demi sedikit
      .on("data", (d) => hash.update(d)) // masukkan tiap potongan ke penghitung hash
      .on("end", () => resolve(hash.digest("hex"))) // selesai: keluarkan hash heksadesimal
      .on("error", reject); // galat saat membaca
  });
}

/**
 * Mengunduh dengan curl bila tersedia. curl otomatis memakai pengaturan proxy sistem
 * (HTTPS_PROXY), sedangkan modul https bawaan Node tidak. Bila curl tidak ada, dipakai
 * modul https bawaan.
 */
async function fetchPtau(url, dest) { // memilih cara unduh yang tersedia
  const curl = spawnSync("curl", ["-fSL", "--retry", "3", "-o", dest, url], { stdio: "inherit" }); // -f gagal bila HTTP error, -L ikuti redirect, ulangi 3 kali
  if (!curl.error && curl.status === 0) return; // berhasil dengan curl
  if (!curl.error) throw new Error("Unduhan dengan curl gagal"); // curl ada tetapi gagal
  await download(url, dest); // curl tidak terpasang → pakai https bawaan
}

async function main() { // fungsi utama: unduh lalu periksa hash
  fs.mkdirSync(path.dirname(PTAU_FILE), { recursive: true }); // pastikan folder build/ptau ada
  if (!fs.existsSync(PTAU_FILE)) { // belum pernah diunduh
    console.log(`Mengunduh ${PTAU_URL} ...`); // tampilkan kemajuan
    await fetchPtau(PTAU_URL, PTAU_FILE); // unduh berkas
  } else { // sudah ada
    console.log("Berkas ptau sudah ada, hanya memeriksa hash."); // tidak perlu unduh ulang
  }
  const hash = await blake2b(PTAU_FILE); // hash berkas yang ada di disk
  if (hash !== PTAU_BLAKE2B) { // berbeda dengan hash resmi → berkas rusak atau palsu
    fs.unlinkSync(PTAU_FILE); // hapus berkas yang tidak dipercaya
    throw new Error("Hash ptau TIDAK cocok dengan README snarkjs; berkas dihapus."); // hentikan dengan pesan jelas
  }
  console.log("Hash BLAKE2b-512 cocok dengan yang dipublikasikan snarkjs."); // berkas dapat dipercaya
  console.log(`Berkas siap: ${path.relative(process.cwd(), PTAU_FILE)}`); // tampilkan lokasi berkas
}

main().catch((err) => { // galat tak terduga → tampilkan dan keluar dengan kode 1
  console.error(err.message); // tampilkan pesan galat
  process.exit(1); // keluar dengan kode gagal
});
