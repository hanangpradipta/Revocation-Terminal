/**
 * 08-cek-sepolia.js — Memeriksa kesiapan sebelum demonstrasi Sepolia (fase 8). Tidak mengirim transaksi apa pun.
 *
 * Perintah:  npm run sepolia:cek
 *
 * Yang diperiksa: konfigurasi .env, sambungan ke RPC, jaringan benar-benar Sepolia (chainId 11155111),
 * registri did:ethr resmi ada di jaringan, saldo deployer cukup untuk perkiraan biaya demonstrasi.
 * Keluar dengan kode 0 bila siap, 1 bila belum.
 */

const { Wallet, formatEther } = require("ethers"); // dompet dan pemformat ETH
const { muatKonfigSepolia, hostRpc, buatProvider, periksaJaringan, DANA_ISSUER_WEI: DANA_ISSUER, KonfigError } = require("../src/chain/sepolia"); // alat konfigurasi
const { SEPOLIA_DID_REGISTRY } = require("../src/common/did"); // alamat registri did:ethr resmi di Sepolia

/** Perkiraan gas seluruh demonstrasi: 2 deploy (±730 ribu) + 4 updateRoot + 2 transfer + cadangan. */
const GAS_PERKIRAAN = 1_300_000n; // dibulatkan ke atas

(async () => { // fungsi utama
  const masalah = []; // daftar hal yang belum siap
  let cfg; // konfigurasi
  try { cfg = muatKonfigSepolia(); } catch (e) { // .env belum lengkap
    if (!(e instanceof KonfigError)) throw e; // galat tak terduga
    console.log(`\nBELUM SIAP: ${e.message}\n`); // pesan (tanpa nilai kunci)
    process.exit(1); // berhenti
  }
  const alamat = Object.fromEntries(Object.entries(cfg.kunci).map(([p, k]) => [p, new Wallet(k).address])); // alamat publik
  console.log(`\nRPC (host saja)   ${hostRpc(cfg.rpcUrl)}`); // alamat lengkap tidak dicetak: bisa memuat kunci API
  const provider = buatProvider(cfg.rpcUrl); // provider
  try {
    const chainId = await periksaJaringan(provider); // harus Sepolia
    console.log(`chainId           ${chainId}   (Sepolia)`); // jaringan benar
    console.log(`blok terakhir     ${await provider.getBlockNumber()}`); // node hidup
  } catch (e) { // jaringan salah atau RPC tidak terjangkau
    console.log(`BELUM SIAP: ${e.message}`); // pesan
    console.log("  Periksa koneksi internet dan SEPOLIA_RPC_URL di .env (bisa diganti RPC lain).\n"); // petunjuk
    process.exit(1); // berhenti
  }
  const kode = await provider.getCode(SEPOLIA_DID_REGISTRY); // registri did:ethr resmi
  const adaDid = kode !== "0x"; // ada kodenya?
  console.log(`registri did:ethr ${SEPOLIA_DID_REGISTRY}   ${adaDid ? `ada (${(kode.length - 2) / 2} byte kode)` : "TIDAK ADA KODE"}`); // hasil
  if (!adaDid) masalah.push("Registri did:ethr tidak ditemukan di jaringan ini"); // masalah
  const fee = await provider.getFeeData(); // harga gas saat ini
  const harga = fee.maxFeePerGas ?? fee.gasPrice ?? 0n; // batas harga gas
  const butuh = (GAS_PERKIRAAN * harga * 13n) / 10n + 2n * DANA_ISSUER; // biaya + cadangan 30% + dana dua issuer
  console.log(`harga gas         ${(Number(harga) / 1e9).toFixed(2)} gwei (batas)`); // harga
  console.log(`perkiraan butuh   ${formatEther(butuh)} ETH di deployer (termasuk ${formatEther(2n * DANA_ISSUER)} ETH untuk dua issuer)`); // perkiraan
  for (const [peran, a] of Object.entries(alamat)) { // saldo tiap akun
    const s = await provider.getBalance(a); // saldo
    console.log(`${peran.padEnd(17)} ${a}   ${formatEther(s)} ETH`); // tampilkan
    if (peran === "deployer" && s < butuh) masalah.push(`Saldo deployer kurang (${formatEther(s)} ETH, perlu sekitar ${formatEther(butuh)} ETH). Minta dari faucet Sepolia ke ${a}`); // masalah
  }
  if (masalah.length) { // belum siap
    console.log("\nBELUM SIAP:"); // kepala
    masalah.forEach((m) => console.log(`  - ${m}`)); // daftar masalah
    console.log(""); // baris kosong
    process.exit(1); // berhenti
  }
  console.log("\nSIAP. Jalankan: npm run fase8\n"); // lanjut
  process.exit(0); // keluar eksplisit (koneksi keep-alive)
})().catch((e) => { console.error(`BELUM SIAP: ${e.shortMessage || e.message}`); process.exit(1); }); // galat tak terduga (mis. RPC mati)
