/**
 * sepolia.js — Konfigurasi dan alat bantu untuk demonstrasi di jaringan uji Sepolia (fase 8).
 *
 * Isi berkas ini:
 *   - membaca `.env` lokal (kunci privat HANYA di sini, berkas ini diabaikan git),
 *   - membuat tiga dompet baru secara lokal dan menuliskannya ke `.env` tanpa pernah mencetak kuncinya,
 *   - membuat provider ke RPC Sepolia dan MEMASTIKAN jaringannya benar-benar Sepolia (penjaga keselamatan),
 *   - alat bantu menunggu blok, mengambil receipt, dan memeriksa isi transaksi sendiri.
 *
 * Istilah:
 *   RPC      = alamat layanan yang menjadi pintu masuk ke blockchain (mis. node publik)
 *   chainId  = nomor identitas jaringan; Sepolia = 11155111, Ethereum utama = 1
 *   faucet   = situs pembagi ETH uji gratis (ETH Sepolia tidak bernilai uang)
 */

const fs = require("fs"); // membaca dan menulis berkas .env
const path = require("path"); // menyusun alamat berkas
const { JsonRpcProvider, Wallet, parseEther } = require("ethers"); // provider RPC, dompet, pengubah ETH ke wei
const { ROOT } = require("../common/paths"); // folder utama proyek
const { hex64 } = require("./inspeksi"); // mengubah bilangan menjadi 64 karakter heksadesimal

/** Nomor jaringan Sepolia. Skrip demonstrasi MENOLAK berjalan bila jaringan yang terhubung bukan ini. */
const CHAIN_ID_SEPOLIA = 11155111n; // chainId Sepolia

/** Saldo minimum tiap issuer (0,01 ETH uji): cukup untuk beberapa updateRoot; kekurangannya dikirim deployer. */
const DANA_ISSUER_WEI = parseEther("0.01"); // 0,01 ETH Sepolia

/** RPC publik tanpa kunci API (bawaan; dapat diganti lewat SEPOLIA_RPC_URL di .env). */
const RPC_BAWAAN = "https://ethereum-sepolia-rpc.publicnode.com"; // pintu masuk publik

/** Nama variabel di .env untuk tiga akun. Nilainya kunci privat: JANGAN dicetak atau dikirim ke mana pun. */
const NAMA_KUNCI = { // peta peran → nama variabel
  deployer: "DEPLOYER_PRIVATE_KEY", // akun pemasang kontrak dan pendana issuer
  universitas: "ISSUER1_PRIVATE_KEY", // issuer 1 (ijazah)
  lpk: "ISSUER2_PRIVATE_KEY", // issuer 2 (sertifikat pelatihan)
};

/** Galat konfigurasi: pesannya boleh dicetak karena tidak pernah memuat nilai kunci. */
class KonfigError extends Error {} // jenis galat khusus agar mudah dikenali

/**
 * Membaca berkas .env sederhana (baris NAMA=nilai; baris berawalan # diabaikan; tanda kutip dibuang).
 * @param {string} [berkas] alamat berkas; bawaan: .env di folder utama proyek
 * @returns {Record<string,string>} peta nama → nilai (kosong bila berkas tidak ada)
 */
function bacaEnv(berkas = path.join(ROOT, ".env")) { // pembaca .env
  if (!fs.existsSync(berkas)) return {}; // berkas belum ada: tidak ada konfigurasi
  const hasil = {}; // penampung
  for (const mentah of fs.readFileSync(berkas, "utf8").split(/\r?\n/)) { // setiap baris (tahan CRLF Windows)
    const baris = mentah.trim(); // buang spasi di tepi
    if (!baris || baris.startsWith("#")) continue; // lewati baris kosong dan komentar
    const i = baris.indexOf("="); // pemisah nama dan nilai
    if (i < 1) continue; // bukan pasangan nama=nilai
    const nama = baris.slice(0, i).trim(); // nama variabel
    let nilai = baris.slice(i + 1).trim(); // nilai variabel
    if (/^(".*"|'.*')$/.test(nilai)) nilai = nilai.slice(1, -1); // buang tanda kutip pembungkus
    hasil[nama] = nilai; // simpan
  }
  return hasil; // peta nama → nilai
}

/**
 * Menyusun konfigurasi Sepolia dari .env (variabel lingkungan proses yang sama namanya didahulukan).
 * Semua pesan galat hanya menyebut NAMA variabel, tidak pernah nilainya.
 * @param {Record<string,string>} [sumber] sumber nilai; bawaan: .env digabung process.env
 * @returns {{rpcUrl: string, kunci: {deployer: string, universitas: string, lpk: string}}}
 */
function muatKonfigSepolia(sumber = { ...bacaEnv(), ...process.env }) { // memuat dan memeriksa konfigurasi
  const kunci = {}; // penampung kunci
  for (const [peran, nama] of Object.entries(NAMA_KUNCI)) { // tiga peran
    const nilai = (sumber[nama] || "").trim(); // nilai dari sumber
    if (!nilai) throw new KonfigError(`${nama} belum diisi di .env. Jalankan: npm run sepolia:wallet`); // belum ada
    if (!/^0x[0-9a-fA-F]{64}$/.test(nilai)) throw new KonfigError(`${nama} bukan kunci privat yang sah (harus 0x + 64 karakter heksadesimal)`); // bentuk salah
    kunci[peran] = nilai; // simpan
  }
  const alamat = Object.values(kunci).map((k) => new Wallet(k).address.toLowerCase()); // tiga alamat
  if (new Set(alamat).size !== 3) throw new KonfigError("Ketiga kunci privat harus berbeda (deployer, issuer 1, issuer 2)"); // tidak boleh kembar
  const rpcUrl = (sumber.SEPOLIA_RPC_URL || RPC_BAWAAN).trim(); // alamat RPC
  if (!/^https?:\/\//.test(rpcUrl)) throw new KonfigError("SEPOLIA_RPC_URL harus diawali http:// atau https://"); // bentuk salah
  return { rpcUrl, kunci }; // konfigurasi lengkap
}

/**
 * Hanya nama host dari alamat RPC. Alamat RPC bisa memuat kunci API (Alchemy, Infura),
 * jadi alamat lengkapnya TIDAK PERNAH dicetak atau dicatat di hasil.
 */
function hostRpc(rpcUrl) { // mengambil nama host
  try { return new URL(rpcUrl).hostname; } catch { return "(tidak dikenal)"; } // nama host saja
}

/**
 * Membuat tiga dompet baru dan menuliskannya ke .env. Kunci tidak pernah dicetak atau dikembalikan.
 * Berkas ditulis dengan izin 0600 (hanya pemilik yang dapat membaca) di Linux/WSL.
 * @param {object} [p]
 * @param {string} [p.berkas] alamat .env; bawaan: .env di folder utama proyek
 * @param {string} [p.rpcUrl] alamat RPC yang ditulis bila belum ada
 * @returns {{dibuat: boolean, alasan?: string, alamat?: {deployer: string, universitas: string, lpk: string}}}
 */
function siapkanEnv({ berkas = path.join(ROOT, ".env"), rpcUrl = RPC_BAWAAN } = {}) { // pembuat dompet
  const ada = bacaEnv(berkas); // isi .env yang sudah ada
  if (Object.values(NAMA_KUNCI).some((n) => (ada[n] || "").trim())) { // sudah ada kunci
    return { dibuat: false, alasan: "Kunci sudah ada di .env; tidak ditimpa (menimpa berarti kehilangan dana uji di akun lama)" }; // jangan menimpa
  }
  const dompet = { deployer: Wallet.createRandom(), universitas: Wallet.createRandom(), lpk: Wallet.createRandom() }; // tiga kunci baru acak
  const baris = [ // isi yang ditambahkan
    "", // pemisah bila berkas sudah berisi hal lain
    "# Dibuat oleh: npm run sepolia:wallet. BERKAS INI RAHASIA: jangan di-commit, jangan dikirim ke siapa pun.", // peringatan
    ...Object.entries(NAMA_KUNCI).map(([peran, nama]) => `${nama}=${dompet[peran].privateKey}`), // tiga kunci privat
    ...(ada.SEPOLIA_RPC_URL ? [] : [`SEPOLIA_RPC_URL=${rpcUrl}`]), // alamat RPC bila belum ada
    "", // baris akhir
  ].join("\n"); // satukan
  if (fs.existsSync(berkas)) fs.appendFileSync(berkas, baris); // tambahkan ke .env yang sudah berisi hal lain
  else fs.writeFileSync(berkas, baris.replace(/^\n/, ""), { mode: 0o600 }); // berkas baru: hanya pemilik yang boleh membaca
  try { fs.chmodSync(berkas, 0o600); } catch { /* sistem berkas tanpa izin Unix: abaikan */ } // perketat izin bila bisa
  return { dibuat: true, alamat: Object.fromEntries(Object.entries(dompet).map(([p, w]) => [p, w.address])) }; // HANYA alamat publik
}

/**
 * Membuat provider ke RPC. Cache permintaan dimatikan (cacheTimeout -1) agar pembacaan sesudah transaksi tidak basi.
 * @param {string} rpcUrl alamat RPC
 */
function buatProvider(rpcUrl) { // provider JSON-RPC
  return new JsonRpcProvider(rpcUrl, undefined, { cacheTimeout: -1, pollingInterval: 3000 }); // tanpa cache; cek receipt tiap 3 detik
}

/**
 * Penjaga keselamatan: menolak bila jaringan yang terhubung bukan jaringan yang diharapkan.
 * Mencegah transaksi terkirim ke jaringan yang salah (misalnya Ethereum utama) bila alamat RPC keliru.
 * @param {import("ethers").Provider} provider koneksi
 * @param {bigint} [diharapkan] chainId yang diharapkan (bawaan: Sepolia)
 * @returns {Promise<bigint>} chainId yang sebenarnya
 */
async function periksaJaringan(provider, diharapkan = CHAIN_ID_SEPOLIA) { // pemeriksa jaringan
  const hex = await provider.send("eth_chainId", []); // tanya node langsung (bukan nilai tebakan)
  const chainId = BigInt(hex); // ubah ke bilangan
  if (chainId !== diharapkan) throw new KonfigError(`Jaringan salah: chainId ${chainId}, seharusnya ${diharapkan}. Periksa SEPOLIA_RPC_URL.`); // hentikan
  return chainId; // jaringan benar
}

/** Menunggu sampai node melaporkan blok >= nomor. Node publik di balik penyeimbang beban kadang tertinggal beberapa blok. */
async function tungguBlok(provider, nomor, batasMs = 90000) { // menunggu node menyusul
  const mulai = Date.now(); // waktu mulai
  while ((await provider.getBlockNumber()) < nomor) { // selama node belum sampai blok itu
    if (Date.now() - mulai > batasMs) throw new Error(`Node belum melaporkan blok ${nomor} setelah ${batasMs / 1000} detik`); // terlalu lama
    await new Promise((r) => setTimeout(r, 700)); // tunggu sebentar
  }
}

/** Mengambil receipt sebuah transaksi; mengulang bila node yang ditanya belum mengetahuinya. */
async function ambilReceipt(provider, hash, batasMs = 90000) { // receipt dengan percobaan ulang
  const mulai = Date.now(); // waktu mulai
  for (;;) { // ulangi sampai ada
    const r = await provider.getTransactionReceipt(hash); // tanya node
    if (r) return r; // ditemukan
    if (Date.now() - mulai > batasMs) throw new Error(`Receipt ${hash} tidak ditemukan setelah ${batasMs / 1000} detik`); // menyerah
    await new Promise((res) => setTimeout(res, 1000)); // tunggu sebentar
  }
}

/**
 * Menghitung berapa kali tiap nilai muncul di data masukan dan log milik transaksi-transaksi TERTENTU.
 * Berbeda dengan pindaiLedger (fase 3) yang memindai seluruh blok: Sepolia terlalu besar untuk dipindai,
 * jadi yang diperiksa hanya transaksi milik demonstrasi ini.
 * @param {import("ethers").Provider} provider koneksi
 * @param {string[]} daftarHash hash transaksi yang diperiksa
 * @param {Record<string, bigint|string>} daftar peta nama → bilangan atau heksadesimal yang dicari
 * @returns {Promise<Record<string, number>>} peta nama → jumlah kemunculan
 */
async function cariDiTransaksi(provider, daftarHash, daftar) { // pemindai transaksi terpilih
  const hasil = Object.fromEntries(Object.keys(daftar).map((k) => [k, 0])); // mulai dari nol
  const cari = Object.fromEntries(Object.entries(daftar).map(([k, v]) => [k, typeof v === "string" && v.startsWith("0x") ? v.slice(2).toLowerCase() : hex64(BigInt(v))])); // bentuk teks yang dicari
  const tambah = (teks) => { // hitung kemunculan di satu teks heksadesimal
    const t = teks.toLowerCase(); // seragamkan huruf
    for (const [k, c] of Object.entries(cari)) { let i = t.indexOf(c); while (i !== -1) { hasil[k]++; i = t.indexOf(c, i + 1); } } // semua kemunculan
  };
  for (const hash of daftarHash) { // setiap transaksi demonstrasi
    const tx = await provider.getTransaction(hash); // isi transaksi
    tambah(tx.data); // data masukan (calldata atau kode deploy)
    const receipt = await ambilReceipt(provider, hash); // receipt berisi log
    for (const log of receipt.logs) tambah(log.data + log.topics.map((t) => t.slice(2)).join("")); // data dan topik event
  }
  return hasil; // jumlah kemunculan per nama
}

/** Tautan penjelajah blok untuk sebuah transaksi di Sepolia. */
const tautanTx = (hash) => `https://sepolia.etherscan.io/tx/${hash}`; // alamat halaman transaksi
/** Tautan penjelajah blok untuk sebuah alamat di Sepolia. */
const tautanAlamat = (alamat) => `https://sepolia.etherscan.io/address/${alamat}`; // alamat halaman alamat

module.exports = { // fungsi yang boleh dipakai file lain
  CHAIN_ID_SEPOLIA, RPC_BAWAAN, NAMA_KUNCI, DANA_ISSUER_WEI, KonfigError, // konstanta dan jenis galat
  bacaEnv, muatKonfigSepolia, hostRpc, siapkanEnv, // konfigurasi
  buatProvider, periksaJaringan, tungguBlok, ambilReceipt, cariDiTransaksi, // alat jaringan
  tautanTx, tautanAlamat, // pembantu tampilan
};
