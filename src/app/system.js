/**
 * system.js — Merakit seluruh sistem di jaringan LOKAL (Hardhat).
 *
 * Satu fungsi createLocalSystem() menyiapkan semua yang dibutuhkan alur BPS-1
 * sampai BPS-4, sesuai skenario demonstrasi Bab III (Tabel 3.1): dua issuer dengan
 * dua skema kredensial, dua verifier, dan dua holder fiktif.
 *
 * Dipakai oleh: tes dan peragaan fase 4, alur terminal (fase 5), serta uji F1–F10 dan P1–P5 (fase 6).
 */

const { Issuer } = require("../issuer/Issuer"); // aktor issuer
const { startIssuerServer } = require("../issuer/server"); // layanan lintasan HTTP issuer
const { HolderWallet } = require("../holder/HolderWallet"); // aktor holder
const { Verifier } = require("../verifier/Verifier"); // aktor verifier
const { createDidResolver } = require("../common/did"); // resolver did:ethr
const { deployDidRegistry, deployRevocationSystem, localWallets } = require("../chain/contracts"); // deploy kontrak + akun uji

/**
 * @param {object} p
 * @param {import("ethers").Provider} p.provider provider jaringan lokal
 * @param {number} [p.depth=32] kedalaman pohon (konfigurasi utama 32)
 */
async function createLocalSystem({ provider, depth = 32 }) {
  // Akun bawaan Hardhat: 0 = deployer, 1 = issuer 1, 2 = issuer 2, 3 = verifier A, 4 = verifier B.
  const [deployer, w1, w2, wv, wv2] = localWallets(provider, 5);
  const { chainId } = await provider.getNetwork(); // 31337 untuk Hardhat

  // Kontrak: registri DID (ERC-1056) lokal, Groth16Verifier_d{depth}, RevocationRegistry.
  const didRegistry = await deployDidRegistry(deployer); // TRANSAKSI: registri DID
  const { registry, verifier: verifierContract } = await deployRevocationSystem(deployer, depth); // TRANSAKSI: Verifier + Registry
  const resolver = createDidResolver({ provider, chainId, registryAddress: await didRegistry.getAddress() }); // resolver untuk holder & verifier

  // Dua issuer (Tabel 3.5): perguruan tinggi (ijazah) dan lembaga pelatihan (sertifikat).
  const issuerDefs = [
    { id: "universitas", name: "Universitas Nusantara (fiktif)", schemaId: 1, wallet: w1 },
    { id: "lpk", name: "Lembaga Pelatihan Digital (fiktif)", schemaId: 2, wallet: w2 },
  ];
  const issuers = [];
  for (const d of issuerDefs) {
    const issuer = await Issuer.create({ ...d, registry, depth, chainId }); // pohon + genesis + updateRoot epoch 1
    issuer.id = d.id; // pengenal singkat
    issuers.push(issuer);
  }
  // Server HTTP layanan lintasan untuk setiap issuer.
  const servers = [];
  for (const issuer of issuers) {
    const srv = await startIssuerServer(issuer); // nyalakan di port acak
    issuer.url = srv.url; // simpan alamatnya
    servers.push(srv);
  }

  // Dua verifier (verifier B dipakai untuk skenario F5) dan holder fiktif.
  const verifiers = [
    { id: "pt-contoh", name: "PT Contoh Rekrutmen (fiktif)", wallet: wv },
    { id: "verifier-b", name: "Yayasan Beasiswa B (fiktif)", wallet: wv2 },
  ].map((d) => {
    const v = new Verifier({ name: d.name, wallet: d.wallet, registry: registry.connect(provider), resolver, depth }); // registry hanya-baca
    v.id = d.id;
    return v;
  });

  const holders = [];
  /**
   * Menambah holder baru.
   * @param {string} id pengenal, mis. "andi"
   * @param {string} name nama tampilan (fiktif)
   */
  function addHolder(id, name) {
    const h = new HolderWallet({ name, depth, resolver }); // wallet holder kosong
    h.id = id;
    holders.push(h);
    return h;
  }
  addHolder("andi", "Andi Pratama (fiktif)"); // holder 1
  addHolder("sari", "Sari Wulandari (fiktif)"); // holder 2

  /**
   * BPS-1 lengkap: holder menyiapkan h → issuer menerbitkan VC → holder memeriksa dan menyimpan.
   * @returns {Promise<object>} kredensial di wallet holder
   */
  async function issueTo(holder, issuer, subject, validUntil) {
    const { requestId, h } = await holder.prepareIssuance(); // holder: s baru, kirim h
    const { vcJwt, credId } = await issuer.issue({ h, subject, validUntil }); // issuer: C + VC bertanda tangan
    return holder.receiveCredential(requestId, { vcJwt, credId, issuerUrl: issuer.url }); // holder: periksa & simpan
  }

  /**
   * Pergantian hari: setiap issuer memublikasikan root (BPS-4), lalu setiap holder
   * mengambil lintasan terbarunya sesuai jadwal setelah RootUpdated (BPS-2).
   */
  async function advanceDay() {
    const published = [];
    for (const issuer of issuers) published.push({ issuer: issuer.name, ...(await issuer.publishRoot()) }); // TRANSAKSI updateRoot per issuer
    for (const holder of holders) await holder.syncPaths(); // semua holder mengambil lintasan baru
    return published;
  }

  /** Mematikan server HTTP semua issuer (dipakai uji P5 dan saat selesai). */
  async function stop() {
    for (const s of servers) await s.close();
  }

  return { // "paket" sistem yang dipakai pemanggil
    provider,
    chainId,
    depth,
    contracts: { registry, verifier: verifierContract, didRegistry },
    resolver,
    issuers, // [universitas, lpk]
    servers,
    holders, // [andi, sari]
    verifiers, // [pt-contoh, verifier-b]
    verifier: verifiers[0], // verifier utama
    addHolder,
    issueTo,
    advanceDay,
    stop,
  };
}

/** Atribut contoh (fiktif) untuk ijazah dan sertifikat pelatihan. */
const SAMPLE_SUBJECTS = {
  ijazah: (nama) => ({
    nama,
    nomorIndukMahasiswa: "2101234567",
    fakultas: "Fakultas Ilmu Komputer",
    programStudi: "Magister Teknik Informatika",
    gelar: "M.Kom.",
    nomorIjazah: "FIK/2026/000001",
    tanggalLulus: "2026-08-30",
  }),
  sertifikat: (nama) => ({
    nama,
    namaPelatihan: "Pengembangan Smart Contract",
    jumlahJam: 40,
    tanggalTerbit: "2026-10-01",
  }),
};

module.exports = { createLocalSystem, SAMPLE_SUBJECTS }; // fungsi & data yang boleh dipakai file lain
