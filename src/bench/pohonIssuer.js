/**
 * pohonIssuer.js — Pengukuran sisi issuer (Excel E6): pohon pencabutan dan layanan lintasan.
 *
 * Per skenario (tingkat 1/5/10% = 10/50/100 pencabutan, pola merata/berkelompok):
 *   E6-01 waktu menyisipkan n pencabutan (total dan per item)           E6-02 jumlah node dan ukuran pohon
 *   E6-03 waktu membangun ulang pohon dari daftar pencabutan            E6-07 root skenario
 *   E6-04 waktu membangkitkan lintasan non-inklusi per kredensial (median dan p95)
 *   E6-05 ukuran muatan lintasan (d = 32)
 *   E6-06 latensi layanan lintasan lewat HTTP (p50, p95, total) — fungsi ukurLayanan
 * Pola merata dan berkelompok memengaruhi HARI pencabutan, bukan letak daun (letak ditentukan hash C),
 * sehingga yang berbeda antar-pola hanya ukuran batch harian terbesar (dilaporkan).
 * Catatan: Excel menyebut 12/60/120 dari 1.200 kredensial; Tabel 3.5 menetapkan 10/50/100 dari 1.000 ijazah (dipakai di sini).
 *
 * Dipakai oleh: scripts/07-benchmark.js, scripts/fase7-peragaan.js, tes fase 7.
 */

const common = require("../common"); // s, h, C, pohon
const { loadDataset } = require("../app/dataset"); // data sintetis (jadwal pencabutan)
const { stats } = require("./stats"); // statistik Persamaan 3.4
const { Issuer } = require("../issuer/Issuer"); // aktor issuer (untuk layanan lintasan)
const { startIssuerServer } = require("../issuer/server"); // layanan HTTP issuer
const { SAMPLE_SUBJECTS } = require("../app/system"); // atribut contoh
const { deployRevocationSystem, localWallets } = require("../chain/contracts"); // kontrak + akun uji

const nowMs = () => Number(process.hrtime.bigint()) / 1e6; // waktu sekarang dalam milidetik presisi tinggi
const ISSUER_ID = common.addressToField("0x1000000000000000000000000000000000000001"); // issuer fiktif

/** Ukuran serialisasi JSON (byte) dari objek yang boleh memuat BigInt. */
const ukuranJson = (obj) => Buffer.byteLength(JSON.stringify(obj, (k, v) => (typeof v === "bigint" ? v.toString() : v))); // BigInt → teks

/** Membuat n commitment acak (kredensial fiktif). */
async function buatCommitments(n, schemaId = 1n) { // daftar C acak
  const daftar = []; // hasil
  for (let i = 0; i < n; i++) daftar.push(await common.computeCommitment({ credId: common.generateCredId(), issuerId: ISSUER_ID, schemaId, h: await common.hashSecret(common.generateSecret()) })); // satu C
  return daftar; // semua C
} // akhir buatCommitments

/**
 * Mengukur pohon untuk satu skenario.
 * @param {object} p
 * @param {string} p.rate "1%" | "5%" | "10%"
 * @param {string} p.pattern "merata" | "berkelompok"
 * @param {number} [p.depth=32] kedalaman pohon
 * @param {number} [p.jumlahIjazah=1000] jumlah ijazah (sisanya aktif untuk uji lintasan)
 */
async function ukurPohon({ rate, pattern, depth = 32, jumlahIjazah = 1000 }) { // satu skenario E6
  const skenario = loadDataset("revocations").scenarios.find((s) => s.rate === rate && s.pattern === pattern); // jadwal pencabutan
  if (!skenario) throw new Error(`Skenario ${rate}/${pattern} tidak ada`); // pengaman
  const cs = await buatCommitments(jumlahIjazah); // satu C per ijazah
  const dicabut = skenario.revocations.map((r) => r.index).filter((i) => i < jumlahIjazah); // indeks yang dicabut
  const aktif = cs.map((C, i) => ({ C, i })).filter((x) => !dicabut.includes(x.i)).map((x) => x.C); // kredensial aktif
  const tree = await common.RevocationTree.create(depth); // pohon baru
  const t0 = nowMs(); // mulai penyisipan
  let tumbukan = 0; // penyisipan gagal karena tumbukan
  for (const i of dicabut) { try { await tree.revoke(cs[i]); } catch { tumbukan++; } } // sisipkan setiap pencabutan
  const sisipMs = nowMs() - t0; // total waktu penyisipan
  const t1 = nowMs(); // mulai pembangunan ulang
  const ulang = await common.RevocationTree.create(depth); // pohon baru kosong
  for (const i of dicabut) { try { await ulang.revoke(cs[i]); } catch { /* tumbukan sama seperti sebelumnya */ } } // sisipkan lagi dari daftar
  const ulangMs = nowMs() - t1; // waktu pembangunan ulang
  const waktuLintasan = []; // waktu per lintasan (ms)
  let contohLintasan = null; // satu lintasan untuk ukuran muatan
  for (const C of aktif) { // lintasan untuk setiap kredensial aktif
    const a = nowMs(); // mulai
    const lintasan = await tree.getNonInclusionWitness(C); // lintasan non-inklusi
    waktuLintasan.push(nowMs() - a); // catat
    contohLintasan = lintasan; // simpan yang terakhir
  } // akhir loop
  const perHari = {}; // jumlah pencabutan per hari menurut jadwal
  for (const r of skenario.revocations) perHari[r.day] = (perHari[r.day] || 0) + 1; // hitung per hari
  return { // hasil skenario
    rate, pattern, depth, // identitas
    pencabutan: dicabut.length, tumbukan, // jumlah dicabut dan tumbukan
    sisipan: { totalMs: sisipMs, perItemMs: dicabut.length ? sisipMs / dicabut.length : 0 }, // E6-01
    batchHarianTerbesar: Math.max(...Object.values(perHari)), // pencabutan terbanyak dalam satu hari (pembeda pola)
    pohon: { nodeTersimpan: Object.keys(tree.smt.db.nodes).length, ukuranJsonByte: ukuranJson(tree.smt.db.nodes) }, // E6-02
    bangunUlangMs: ulangMs, // E6-03
    rootSama: ulang.root === tree.root, // pembangunan ulang menghasilkan root yang sama
    lintasan: { jumlah: aktif.length, ms: stats(waktuLintasan) }, // E6-04
    ukuranLintasanByte: ukuranJson(contohLintasan), // E6-05
    root: tree.root.toString(), // E6-07
  }; // akhir hasil
} // akhir ukurPohon

/**
 * E6-06: latensi layanan lintasan lewat HTTP untuk satu pengambilan per holder per epoch.
 * @param {object} p
 * @param {import("ethers").Provider} p.provider jaringan lokal
 * @param {number} [p.jumlah=1200] jumlah pengambilan (satu per kredensial)
 * @param {number} [p.dicabut=100] jumlah kredensial yang dicabut sebelum pengambilan
 */
async function ukurLayanan({ provider, jumlah = 1200, dicabut = 100 }) { // latensi layanan
  const [deployer, w1] = localWallets(provider, 2); // akun uji
  const { registry } = await deployRevocationSystem(deployer, 32); // kontrak
  const { chainId } = await provider.getNetwork(); // chainId jaringan
  const issuer = await Issuer.create({ name: "Issuer ukur", schemaId: 1, wallet: w1, registry, depth: 32, chainId }); // issuer baru
  const server = await startIssuerServer(issuer); // layanan HTTP
  try { // pastikan server dimatikan
    const daftar = []; // {C, h} tiap kredensial (h hanya untuk permintaan, tidak dicetak)
    for (let i = 0; i < jumlah; i++) { // terbitkan kredensial
      const h = await common.hashSecret(common.generateSecret()); // h acak
      const { C, credId } = await issuer.issue({ h, subject: SAMPLE_SUBJECTS.ijazah(`Fiktif ${i}`) }); // penerbitan (tanpa transaksi)
      daftar.push({ C, h, credId }); // simpan
    } // akhir penerbitan
    for (let i = 0; i < Math.min(dicabut, jumlah); i++) issuer.revoke(daftar[i].credId); // cabut sebagian
    await issuer.publishRoot(); // satu updateRoot memasukkan semua pencabutan
    const waktu = []; // latensi tiap pengambilan (ms)
    const status = { lintasan: 0, dicabut: 0, lain: 0 }; // hasil pengambilan
    const t0 = nowMs(); // mulai total
    for (const { C, h } of daftar) { // satu pengambilan per kredensial
      const a = nowMs(); // mulai
      const res = await fetch(`${server.url}/path`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ C: C.toString(), h: h.toString() }) }); // POST /path
      const isi = await res.json(); // jawaban
      waktu.push(nowMs() - a); // catat
      if (res.status === 200 && isi.revoked) status.dicabut++; else if (res.status === 200) status.lintasan++; else status.lain++; // klasifikasi
    } // akhir pengambilan
    return { jumlah, status, totalMs: nowMs() - t0, ms: stats(waktu) }; // hasil layanan
  } finally { // selalu
    await server.close(); // matikan layanan
  } // akhir try
} // akhir ukurLayanan

module.exports = { ukurPohon, ukurLayanan, buatCommitments }; // fungsi yang boleh dipakai file lain
