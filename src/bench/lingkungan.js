/**
 * lingkungan.js — Pencatatan lingkungan ukur (Excel E0, Bab III Tabel 3.11) ke env.json.
 *
 * Mencatat apa yang DAPAT dibaca otomatis (CPU, RAM, sistem operasi, versi perangkat lunak, hash commit, ptau, seed,
 * metode pengatur waktu) dan menyediakan kolom untuk yang HARUS diisi peneliti (daya listrik, mode kinerja, aplikasi
 * lain ditutup, suhu dan frekuensi awal) lewat variabel lingkungan BENCH_DAYA, BENCH_MODE, BENCH_APLIKASI,
 * BENCH_SUHU_AWAL, BENCH_FREKUENSI_AWAL. Kolom manual yang tidak diisi dicatat "BELUM DIISI" agar tidak terlewat.
 */

const fs = require("fs"); // membaca berkas versi
const os = require("os"); // informasi CPU, RAM, sistem operasi
const path = require("path"); // menyusun alamat berkas
const { execFileSync } = require("child_process"); // menjalankan perintah singkat (git, circom)
const { ROOT, PTAU_FILE } = require("../common/paths"); // folder utama proyek dan alamat ptau
const { sha256Berkas } = require("../common/berkas"); // hash berkas yang tahan CRLF

/** Menjalankan satu perintah dan mengembalikan keluarannya, atau teks cadangan bila gagal. */
function coba(perintah, argumen, cadangan) { // pembantu: perintah luar yang boleh tidak ada
  try { // coba jalankan
    return execFileSync(perintah, argumen, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); // keluaran tanpa spasi tepi
  } catch { // perintah tidak ada atau gagal
    return cadangan; // nilai cadangan
  }
} // akhir coba

/** Versi paket npm yang terpasang, atau "tidak terpasang". */
function versiPaket(nama) { // membaca package.json milik paket
  try { // coba baca
    return JSON.parse(fs.readFileSync(path.join(ROOT, "node_modules", nama, "package.json"), "utf8")).version; // nomor versi
  } catch { // paket tidak ada
    return "tidak terpasang"; // keterangan
  }
} // akhir versiPaket

/** Nilai kolom manual: dari variabel lingkungan, atau penanda belum diisi. */
const manual = (nama) => process.env[nama] || "BELUM DIISI"; // kolom yang hanya dapat diisi peneliti

/**
 * @param {object} [opsi]
 * @param {boolean} [opsi.hashPtau=true] hitung SHA-256 ptau (±72 MB, beberapa detik); tes dapat mematikannya
 * @returns {object} isi env.json
 */
function catatLingkungan({ hashPtau = true } = {}) { // mengumpulkan seluruh catatan E0
  let wsl = false; // apakah berjalan di dalam WSL
  try { // coba baca versi kernel
    wsl = /microsoft/i.test(fs.readFileSync("/proc/version", "utf8")); // WSL mencantumkan "microsoft"
  } catch { /* bukan Linux */ } // sistem lain: tetap false
  const manifest = path.join(ROOT, "data", "synthetic", "manifest.json"); // manifest data sintetis
  const seed = fs.existsSync(manifest) ? JSON.parse(fs.readFileSync(manifest, "utf8")).seed : null; // seed acak data sintetis
  const adaPtau = fs.existsSync(PTAU_FILE); // apakah berkas ptau ada
  return { // objek env.json
    waktuCatat: new Date().toISOString(), // tanggal dan jam sesi (E0-06)
    perangkatKeras: { cpu: os.cpus()[0]?.model, intiLogis: os.cpus().length, frekuensiMHz: os.cpus()[0]?.speed, ramGB: +(os.totalmem() / 1024 ** 3).toFixed(1) }, // E0-01
    sistemOperasi: { platform: os.platform(), rilis: os.release(), arsitektur: os.arch(), wsl, distro: coba("lsb_release", ["-ds"], "tidak diketahui") }, // E0-02
    perangkatLunak: { // E0-03
      node: process.version, // versi Node.js
      snarkjs: versiPaket("snarkjs"), // versi snarkjs
      circom: coba("circom", ["--version"], "tidak terpasang di mesin ini (hasil kompilasi sudah ada)"), // versi compiler circom
      circomlibjs: versiPaket("circomlibjs"), // versi circomlibjs
      ethers: versiPaket("ethers"), // versi ethers
      hardhat: versiPaket("hardhat"), // versi Hardhat
      solidity: "0.8.28 (hardhat.config.js)", // versi compiler Solidity yang dikunci
    },
    ptau: adaPtau ? { berkas: path.basename(PTAU_FILE), ukuranBytes: fs.statSync(PTAU_FILE).size, sha256: hashPtau ? sha256Berkas(PTAU_FILE) : "tidak dihitung" } : { berkas: "tidak ada", ukuranBytes: 0, sha256: "-" }, // E0-04
    kondisiUkur: { daya: manual("BENCH_DAYA"), mode: manual("BENCH_MODE"), aplikasiLain: manual("BENCH_APLIKASI"), suhuAwalC: manual("BENCH_SUHU_AWAL"), frekuensiAwalGHz: manual("BENCH_FREKUENSI_AWAL") }, // E0-05: diisi peneliti
    reproduksibilitas: { commit: coba("git", ["rev-parse", "HEAD"], "tidak diketahui"), perubahanBelumDicommit: coba("git", ["status", "--porcelain"], "") !== "", seedData: seed }, // E0-06
    pengaturWaktu: { metode: "process.hrtime.bigint()", resolusi: "nanodetik (dikonversi ke milidetik)" }, // E0-07
  }; // akhir objek
} // akhir catatLingkungan

module.exports = { catatLingkungan }; // fungsi yang boleh dipakai file lain
