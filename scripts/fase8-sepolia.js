/**
 * fase8-sepolia.js — FASE 8: demonstrasi di jaringan uji Sepolia (Bab III 3.6.3), satu kali, kedalaman 32.
 *
 * Yang dikerjakan (inti ada di src/app/demo-sepolia.js): pasang Verifier dan Registry, dua issuer memublikasikan root,
 * terbitkan kredensial, cabut satu ijazah, tiga hari updateRoot, lalu verifikasi lewat eth_call untuk kredensial sah,
 * kredensial dicabut, dan root kedaluwarsa. Alamat kontrak dan hash transaksi dicatat ke results/fase8/sepolia.json.
 *
 * PERINGATAN: skrip ini mengirim TRANSAKSI SUNGGUHAN ke Sepolia (jaringan uji; ETH-nya tidak bernilai uang).
 * Penjaga keselamatan: skrip berhenti bila jaringan yang terhubung bukan Sepolia (chainId 11155111).
 *
 * Persiapan (lihat docs/fase-8-sepolia.md):  npm run sepolia:wallet  →  isi ETH ke deployer  →  npm run sepolia:cek
 * Cara menjalankan:  npm run fase8              interaktif: tiap aksi menunggu Enter
 *                    LANGSUNG=1 npm run fase8   tanpa jeda
 */

const fs = require("fs"); // menulis hasil
const path = require("path"); // menyusun alamat berkas
const { execFileSync } = require("child_process"); // membaca commit git
const { Wallet } = require("ethers"); // dompet dari kunci di .env
const { ROOT } = require("../src/common/paths"); // folder utama proyek
const { SEPOLIA_DID_REGISTRY } = require("../src/common/did"); // alamat registri did:ethr resmi di Sepolia
const { muatKonfigSepolia, hostRpc, buatProvider, periksaJaringan, DANA_ISSUER_WEI, KonfigError, tautanTx, tautanAlamat } = require("../src/chain/sepolia"); // alat Sepolia
const { runSepolia } = require("../src/app/demo-sepolia"); // inti demonstrasi

/** Menulis hasil ke results/fase8/sepolia.json; berkas lama (bila ada) disimpan dengan nama bercap waktu. */
function simpanHasil(hasil, rpcUrl, folder = path.join(ROOT, "results", "fase8")) { // penyimpan hasil (folder dapat diganti oleh tes)
  fs.mkdirSync(folder, { recursive: true }); // buat bila belum ada
  const berkas = path.join(folder, "sepolia.json"); // berkas utama
  if (fs.existsSync(berkas)) fs.renameSync(berkas, path.join(folder, `sepolia-lama-${new Date().toISOString().replace(/[:.]/g, "-")}.json`)); // jangan menimpa hasil lama
  let commit = "tidak diketahui"; // commit kode yang dijalankan
  try { commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT }).toString().trim(); } catch { /* bukan repositori git: biarkan */ } // baca commit
  const { rahasia, ...tanpaRahasia } = hasil; // buang daftar rahasia (hanya untuk tes)
  const isi = { // isi berkas: hanya data PUBLIK (alamat, hash, gas); tanpa kunci, s, h, atau alamat RPC lengkap
    generatedAt: new Date().toISOString(), // waktu pencatatan
    jaringan: "Sepolia", // nama jaringan
    rpcHost: hostRpc(rpcUrl), // hanya nama host RPC (alamat lengkap bisa memuat kunci API)
    commit, // versi kode
    ...tanpaRahasia, // alamat, transaksi, verifikasi, ledger, gas
    tautan: Object.fromEntries([ // tautan penjelajah blok
      ...Object.entries(hasil.alamat).map(([k, a]) => [k, tautanAlamat(a)]), // alamat
      ...hasil.transaksi.map((t) => [t.label, tautanTx(t.hash)]), // transaksi
    ]),
  };
  fs.writeFileSync(berkas, JSON.stringify(isi, null, 2) + "\n"); // tulis
  return berkas; // lokasi berkas
}

async function utama() { // fungsi utama (hanya dijalankan bila berkas ini dipanggil langsung)
  let cfg; // konfigurasi
  try { cfg = muatKonfigSepolia(); } catch (e) { // .env belum lengkap
    if (!(e instanceof KonfigError)) throw e; // galat tak terduga
    console.error(`\n${e.message}\nPetunjuk lengkap: docs/fase-8-sepolia.md\n`); // pesan tanpa nilai kunci
    process.exit(1); // berhenti
  }
  const provider = buatProvider(cfg.rpcUrl); // koneksi ke Sepolia
  try { await periksaJaringan(provider); } catch (e) { console.error(`\n${e.shortMessage || e.message}\n`); process.exit(1); } // jaringan harus Sepolia
  const dompet = Object.fromEntries(Object.entries(cfg.kunci).map(([p, k]) => [p, new Wallet(k, provider)])); // tiga dompet tersambung
  console.log(`\nJaringan Sepolia (chainId 11155111) lewat ${hostRpc(cfg.rpcUrl)}. Transaksi yang dikirim bersifat NYATA di jaringan uji.`); // pengingat
  const langsung = Boolean(process.env.LANGSUNG) || !process.stdin.isTTY; // tanpa jeda bila diminta atau bukan terminal
  const rl = langsung ? null : require("readline").createInterface({ input: process.stdin, output: process.stdout }); // pembaca Enter
  const aksi = async (dari, ke, isi) => { // jeda tiap pertukaran data
    console.log(`\n   AKSI  ${dari} → ${ke}: ${isi}`); // apa yang akan terjadi
    if (rl) await new Promise((r) => rl.question("     [Enter] jalankan aksi ini… ", () => r())); // tunggu peneliti
  };
  const hasil = await runSepolia({ // jalankan demonstrasi
    provider, dompet, alamatRegistriDid: SEPOLIA_DID_REGISTRY, danaIssuerWei: DANA_ISSUER_WEI, aksi, tautanTx, // registri DID resmi Sepolia
  });
  const berkas = simpanHasil(hasil, cfg.rpcUrl); // catat alamat dan hash transaksi
  console.log(`\nHasil dicatat di ${path.relative(ROOT, berkas)} (alamat kontrak, hash transaksi, gas; tanpa kunci dan tanpa s/h).`); // lokasi
  console.log("Cari tiap hash di https://sepolia.etherscan.io untuk membuktikan transaksi benar-benar ada.\n"); // petunjuk
  process.exit(hasil.semuaSesuai ? 0 : 1); // keluar eksplisit: koneksi keep-alive fetch menahan proses
}

module.exports = { simpanHasil }; // dipakai test/fase8-sepolia.test.js

if (require.main === module) utama().catch((e) => { console.error(e.shortMessage || e); process.exit(1); }); // dijalankan langsung lewat `hardhat run`; galat tak terduga dicetak
