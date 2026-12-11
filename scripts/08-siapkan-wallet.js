/**
 * 08-siapkan-wallet.js — Membuat tiga dompet uji untuk demonstrasi Sepolia (fase 8).
 *
 * Perintah:  npm run sepolia:wallet
 *
 * Yang dilakukan: membuat tiga kunci privat BARU di komputer ini (deployer, issuer 1, issuer 2) dan menuliskannya
 * ke berkas `.env` di folder proyek. Layar HANYA menampilkan alamat publik; kunci privat tidak pernah dicetak.
 * Berkas `.env` diabaikan git. Bila `.env` sudah berisi kunci, skrip berhenti dan tidak menimpa apa pun.
 */

const { siapkanEnv, NAMA_KUNCI } = require("../src/chain/sepolia"); // pembuat dompet

const hasil = siapkanEnv(); // buat dan simpan ke .env
if (!hasil.dibuat) { // sudah ada kunci
  console.log(`\n${hasil.alasan}.`); // jelaskan alasannya
  console.log("Lanjut ke: npm run sepolia:cek\n"); // langkah berikutnya
  process.exit(0); // bukan galat
}
console.log("\nTiga dompet uji dibuat dan disimpan di berkas .env (kunci privat TIDAK ditampilkan).\n"); // laporan
console.log(`  deployer   ${hasil.alamat.deployer}   (isi dari faucet; membayar pemasangan kontrak dan pendanaan issuer)`); // alamat deployer
console.log(`  issuer 1   ${hasil.alamat.universitas}   (didanai otomatis oleh deployer)`); // alamat issuer 1
console.log(`  issuer 2   ${hasil.alamat.lpk}   (didanai otomatis oleh deployer)`); // alamat issuer 2
console.log(`\nVariabel di .env: ${Object.values(NAMA_KUNCI).join(", ")}, SEPOLIA_RPC_URL`); // nama variabel (bukan nilai)
console.log("Langkah berikutnya: minta ETH Sepolia untuk alamat DEPLOYER saja, lalu jalankan: npm run sepolia:cek\n"); // petunjuk
