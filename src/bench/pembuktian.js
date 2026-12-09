/**
 * pembuktian.js — Benchmark pembuktian (Excel E4, Bab III 3.6.3 Tabel 3.9).
 *
 * Satu "seri" = satu kombinasi (kedalaman d, jenis kredensial schemaId, jumlah pencabutan di pohon).
 * Untuk setiap seri diukur WARMUP pemanasan (dibuang) lalu RUNS pengukuran:
 *   - waktu witness   (snarkjs.wtns.calculate)
 *   - waktu bukti     (snarkjs.groth16.prove)
 *   - waktu total     = witness + bukti (dasar ambang A1 pada Excel)
 *   - waktu verifikasi off-chain (snarkjs.groth16.verify)
 *   - RAM proses setelah tiap run (rss, sesaat) — RAM PUNCAK per seri diukur oleh pembungkus proses terpisah
 * Seri A: d = 8/16/24/32.  Seri B: d = 32, ijazah (schemaId 1) vs sertifikat (2).  Seri C: d = 32, pohon berisi 10/50/100 pencabutan.
 * Isi pohon tidak memengaruhi ukuran sirkuit (Bab III 3.4); pengisian hanya agar input realistis.
 *
 * Dipakai oleh: scripts/07-benchmark.js (lewat scripts/lib/bench-worker.js), scripts/fase7-peragaan.js, tes fase 7.
 */

const fs = require("fs"); // ukuran berkas kunci
const snarkjs = require("snarkjs"); // witness, bukti, verifikasi
const common = require("../common"); // s, h, C, ctx, pohon, zk
const { circuitPaths } = require("../common/paths"); // alamat wasm, zkey, r1cs per kedalaman
const { loadVerificationKey } = require("../common/zk"); // verification key
const { stats } = require("./stats"); // statistik Persamaan 3.4

const nowMs = () => Number(process.hrtime.bigint()) / 1e6; // waktu sekarang dalam milidetik presisi tinggi

/**
 * Membuat input sirkuit yang SAH: pohon berisi `revoked` pencabutan acak, satu kredensial aktif milik holder yang diukur.
 * @returns {Promise<{input: object, tumbukan: number}>} input snarkjs dan jumlah pencabutan yang dilewati karena tumbukan daun
 */
async function siapkanInput({ depth, revoked = 100, schemaId = 1 }) { // menyusun input untuk satu seri
  const tree = await common.RevocationTree.create(depth); // pohon baru (dengan daun genesis)
  const issuerId = common.addressToField("0x1000000000000000000000000000000000000001"); // alamat issuer contoh
  let tumbukan = 0; // pencabutan yang gagal karena tumbukan posisi daun (wajar pada pohon dangkal)
  for (let i = 0; i < revoked; i++) { // isi pohon dengan pencabutan sintetis
    const C = await common.computeCommitment({ credId: common.generateCredId(), issuerId, schemaId: 1n, h: await common.hashSecret(common.generateSecret()) }); // C acak
    try { await tree.revoke(C); } catch { tumbukan++; } // sisipkan; tumbukan dihitung
  } // akhir pengisian
  const s = common.generateSecret(); // rahasia holder yang diukur
  const credId = common.generateCredId(); // nomor kredensialnya
  const C = await common.computeCommitment({ credId, issuerId, schemaId: BigInt(schemaId), h: await common.hashSecret(s) }); // commitment kredensialnya
  const path = await tree.getNonInclusionWitness(C); // lintasan non-inklusi (C belum dicabut)
  const ctx = await common.computeContext(common.generateNonce(), common.addressToField("0x00000000000000000000000000000000000000aa")); // ctx sesi contoh
  return { input: common.buildCircuitInput({ C, root: path.root, ctx, credId, issuerId, schemaId: BigInt(schemaId), s, path }), tumbukan }; // input lengkap
} // akhir siapkanInput

/**
 * Mengukur satu seri.
 * @param {object} p
 * @param {number} p.depth kedalaman pohon
 * @param {number} [p.revoked=100] jumlah pencabutan di pohon
 * @param {number} [p.schemaId=1] jenis kredensial
 * @param {number} [p.runs=30] jumlah pengukuran yang dihitung
 * @param {number} [p.warmup=3] jumlah pemanasan
 * @param {(teks: string) => void} [p.progres] pelapor kemajuan
 */
async function ukurSeri({ depth, revoked = 100, schemaId = 1, runs = 30, warmup = 3, progres = () => {} }) { // satu seri pengukuran
  const p = circuitPaths(depth); // alamat artefak sirkuit
  const { input, tumbukan } = await siapkanInput({ depth, revoked, schemaId }); // input sah
  const vkey = loadVerificationKey(depth); // verification key
  const mentah = []; // data mentah tiap pengukuran
  let bukti = null; // bukti terakhir (untuk ukuran dan uji gas)
  let publik = null; // public signals terakhir
  for (let i = 0; i < warmup + runs; i++) { // pemanasan lalu pengukuran
    const wtns = { type: "mem" }; // witness disimpan di memori
    const t0 = nowMs(); // mulai witness
    await snarkjs.wtns.calculate(input, p.wasm, wtns); // pembangkitan witness
    const t1 = nowMs(); // selesai witness, mulai bukti
    const hasil = await snarkjs.groth16.prove(p.zkeyFinal, wtns); // pembuatan bukti
    const t2 = nowMs(); // selesai bukti, mulai verifikasi
    const sah = await snarkjs.groth16.verify(vkey, hasil.publicSignals, hasil.proof); // verifikasi off-chain
    const t3 = nowMs(); // selesai verifikasi
    if (!sah) throw new Error(`Bukti d=${depth} tidak sah saat benchmark`); // pengaman: bukti harus selalu sah
    bukti = hasil.proof; // simpan bukti
    publik = hasil.publicSignals; // simpan public signals
    if (i >= warmup) mentah.push({ run: i - warmup + 1, witnessMs: t1 - t0, proveMs: t2 - t1, totalMs: t2 - t0, verifyMs: t3 - t2, rssMB: process.memoryUsage().rss / 1024 ** 2 }); // hanya setelah pemanasan
    progres(`d=${depth} schemaId=${schemaId} pencabutan=${revoked}: ${i < warmup ? "pemanasan" : "pengukuran"} ${i + 1}/${warmup + runs}`); // kemajuan
  } // akhir loop
  const info = await snarkjs.r1cs.info(p.r1cs); // jumlah constraint
  return { // hasil seri
    depth, schemaId, revoked, tumbukan, // identitas seri
    constraints: info.nConstraints, // jumlah constraint
    witness: stats(mentah.map((r) => r.witnessMs)), // statistik witness (ms)
    prove: stats(mentah.map((r) => r.proveMs)), // statistik bukti (ms)
    total: stats(mentah.map((r) => r.totalMs)), // statistik total witness + bukti (ms)
    verify: stats(mentah.map((r) => r.verifyMs)), // statistik verifikasi (ms)
    rss: stats(mentah.map((r) => r.rssMB)), // statistik RAM sesaat (MB)
    ukuran: { // ukuran artefak (byte)
      buktiJson: Buffer.byteLength(JSON.stringify(bukti)), // bukti sebagai JSON
      buktiCalldata: 8 * 32, // a (2) + b (4) + c (2) elemen 32 byte
      publicInputCalldata: publik.length * 32, // 3 public input × 32 byte
      provingKey: fs.statSync(p.zkeyFinal).size, // zkey akhir
      verificationKey: fs.statSync(p.vkey).size, // verification key
    },
    mentah, // data mentah (untuk CSV)
    contoh: { proof: bukti, publicSignals: publik }, // satu bukti sah (dipakai pengukuran gas)
  }; // akhir hasil
} // akhir ukurSeri

module.exports = { siapkanInput, ukurSeri }; // fungsi yang boleh dipakai file lain
