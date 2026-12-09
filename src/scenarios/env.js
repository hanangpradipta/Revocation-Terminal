/**
 * env.js — Lingkungan skenario uji (dipakai tes fase 6).
 *
 * Menyiapkan sistem lengkap dengan pohon pencabutan yang sudah berisi data sintetis,
 * plus kredensial milik holder demo:
 *   andi : ijazah (aktif), ijazah kedua (untuk dicabut di F4)
 *   sari : ijazah (untuk F8), sertifikat aktif, sertifikat kedaluwarsa (F10)
 *
 * Ukuran data:
 *   "full"  : 1.000 ijazah + 100 dicabut (10%), 200 sertifikat  → bukti resmi (tes fase 6)
 *   "small" : 50 ijazah + 5 dicabut, 20 sertifikat               → percobaan cepat
 */

const { createLocalSystem, SAMPLE_SUBJECTS } = require("../app/system"); // perakit sistem + contoh atribut
const { loadDataset, populateIssuer } = require("../app/dataset"); // data sintetis

/**
 * @param {object} p
 * @param {import("ethers").Provider} p.provider
 * @param {"full"|"small"} [p.size="small"]
 */
async function createScenarioEnv({ provider, size = "small" }) {  // fungsi yang menyiapkan seluruh lingkungan uji
  const sys = await createLocalSystem({ provider }); // kontrak + 2 issuer + 2 verifier + 2 holder
  const [uni, lpk] = sys.issuers;  // issuer 1 (ijazah) dan issuer 2 (sertifikat)
  const [andi, sari] = sys.holders;  // dua holder demo
  const [verifierA, verifierB] = sys.verifiers;  // dua verifier (B dipakai di F5)

  // Isi pohon dengan data sintetis (10%, pola merata).
  const nIjazah = size === "full" ? 1000 : 50; // jumlah ijazah sintetis
  const nSertifikat = size === "full" ? 200 : 20; // jumlah sertifikat sintetis
  const ijazah = loadDataset("ijazah").records.slice(0, nIjazah);  // ambil ijazah sintetis sebanyak yang diminta
  const tenPercent = loadDataset("revocations").scenarios.find((s) => s.rate === "10%" && s.pattern === "merata"); // skenario pencabutan 10% merata
  const revoked = tenPercent.revocations.map((r) => r.index).filter((i) => i < nIjazah); // indeks yang dicabut
  const credIds = await populateIssuer(uni, ijazah, revoked); // terbitkan ijazah sintetis + catat pencabutan
  await populateIssuer(lpk, loadDataset("sertifikat").records.slice(0, nSertifikat)); // terbitkan sertifikat sintetis
  const spareCredIds = credIds.filter((_, i) => !revoked.includes(i)); // ijazah sintetis yang belum dicabut (cadangan untuk F2/F3)

  // Kredensial milik holder demo.
  const creds = {  // kredensial milik holder demo
    ijazahAndi: await sys.issueTo(andi, uni, SAMPLE_SUBJECTS.ijazah(andi.name)),  // ijazah aktif Andi (dipakai F1–F3, F5–F9)
    ijazahAndi2: await sys.issueTo(andi, uni, { ...SAMPLE_SUBJECTS.ijazah(andi.name), programStudi: "Teknik Informatika", gelar: "S.Kom.", nomorIjazah: "FIK/2026/000002" }),  // ijazah kedua Andi, akan dicabut di F4
    ijazahSari: await sys.issueTo(sari, uni, SAMPLE_SUBJECTS.ijazah(sari.name)),  // ijazah Sari, dipakai F8 (C milik orang lain)
    sertifikatSari: await sys.issueTo(sari, lpk, SAMPLE_SUBJECTS.sertifikat(sari.name), "2027-10-01T23:59:59Z"),  // sertifikat Sari yang masih berlaku
    sertifikatKedaluwarsa: await sys.issueTo(sari, lpk, SAMPLE_SUBJECTS.sertifikat(sari.name), "2026-01-31T23:59:59Z"), // sengaja sudah lewat (F10)
  };  // penutup blok
  await sys.advanceDay(); // publikasi pencabutan sintetis + holder sinkron

  return {  // objek lingkungan yang dikembalikan
    sys,  // sistem lengkap (kontrak + aktor)
    uni,  // issuer 1
    lpk,  // issuer 2
    andi,  // holder Andi
    sari,  // holder Sari
    verifierA,  // verifier A
    verifierB,  // verifier B
    creds,  // kredensial holder demo
    revokedCount: revoked.length,  // jumlah ijazah sintetis yang dicabut
    sessionCtx: [], // ctx setiap sesi, untuk pemindaian P2
    detail: {}, // alasan penolakan asli dari skenario terakhir (diisi functional.js)
    /** Pergantian hari dengan SATU pencabutan baru, TANPA holder sinkron (F2/F3). */
    async nextDayWithoutSync() {  // pergantian hari dengan satu pencabutan baru tanpa sinkronisasi holder
      uni.revoke(spareCredIds.pop()); // cabut satu ijazah sintetis agar root berubah
      await uni.publishRoot(); // TRANSAKSI updateRoot; holder sengaja TIDAK mengambil lintasan baru
    },  // penutup blok
  };  // penutup blok
}  // penutup blok

module.exports = { createScenarioEnv }; // fungsi yang boleh dipakai file lain
