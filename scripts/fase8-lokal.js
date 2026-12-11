/**
 * fase8-lokal.js — Latihan demonstrasi fase 8 di jaringan Hardhat LOKAL (tanpa internet, tanpa wallet, tanpa ETH uji).
 *
 * Kode yang dijalankan sama persis dengan demonstrasi Sepolia (src/app/demo-sepolia.js). Yang berbeda hanya jaringannya:
 * di sini jaringan lokal yang hilang setelah skrip selesai, dan tidak ada yang dicatat ke results/.
 * Gunakan untuk memahami alurnya sebelum menjalankan `npm run fase8` di Sepolia.
 *
 * Cara menjalankan:  npm run fase8:lokal              interaktif: tiap aksi menunggu Enter
 *                    LANGSUNG=1 npm run fase8:lokal   tanpa jeda
 */

const hre = require("hardhat"); // jaringan Hardhat lokal
const { ethers, Wallet, parseEther } = require("ethers"); // provider, dompet acak, pengubah ETH ke wei
const { localWallets, deployDidRegistry } = require("../src/chain/contracts"); // akun uji Hardhat dan registri DID lokal
const { runSepolia } = require("../src/app/demo-sepolia"); // inti demonstrasi (sama dengan Sepolia)
const { DANA_ISSUER_WEI } = require("../src/chain/sepolia"); // saldo minimum issuer (sama dengan Sepolia)

(async () => { // fungsi utama
  const provider = new ethers.BrowserProvider(hre.network.provider, undefined, { cacheTimeout: -1 }); // jaringan lokal; cache dimatikan
  const [deployer] = localWallets(provider, 1); // akun uji Hardhat sebagai deployer
  const dompet = { deployer, universitas: Wallet.createRandom().connect(provider), lpk: Wallet.createRandom().connect(provider) }; // issuer baru dengan saldo 0, seperti di Sepolia
  const didRegistry = await deployDidRegistry(deployer); // registri did:ethr lokal (di Sepolia memakai registri resmi)
  console.log("\nLATIHAN di jaringan Hardhat lokal. Tidak ada transaksi ke Sepolia; semua hilang setelah skrip selesai."); // pengingat
  const langsung = Boolean(process.env.LANGSUNG) || !process.stdin.isTTY; // tanpa jeda bila diminta atau bukan terminal
  const rl = langsung ? null : require("readline").createInterface({ input: process.stdin, output: process.stdout }); // pembaca Enter
  const aksi = async (dari, ke, isi) => { // jeda tiap pertukaran data
    console.log(`\n   AKSI  ${dari} → ${ke}: ${isi}`); // apa yang akan terjadi
    if (rl) await new Promise((r) => rl.question("     [Enter] jalankan aksi ini… ", () => r())); // tunggu peneliti
  };
  const hasil = await runSepolia({ provider, dompet, alamatRegistriDid: await didRegistry.getAddress(), danaIssuerWei: DANA_ISSUER_WEI, aksi }); // jalankan demonstrasi
  process.exit(hasil.semuaSesuai ? 0 : 1); // keluar eksplisit: koneksi keep-alive fetch menahan proses
})().catch((e) => { console.error(e); process.exit(1); }); // galat tak terduga
