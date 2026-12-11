/**
 * fase1-peragaan.js — Peragaan FASE 1 di terminal: sirkuit NonRevocation(d).
 *
 * Berbeda dari versi awal, setiap langkah di sini MENAMPILKAN BUKTI TEKNISNYA, bukan hanya
 * "diterima" atau "ditolak". Untuk setiap skenario peragaan:
 *   1. menghitung ulang ketiga aturan sirkuit di JavaScript (scripts/lib/replika-sirkuit.js) dan
 *      mencetak nilai antaranya: C′, simpul demi simpul sampai root′, ctx × ctx,
 *   2. menjalankan sirkuit sungguhan (.wasm) dan, bila ditolak, mencetak PESAN GALAT ASLI beserta
 *      baris kode sumber .circom yang gagal (dibaca dari berkas, bukan ditulis tangan),
 *   3. mencocokkan jawaban replika dengan jawaban sirkuit (dan dengan isi witness).
 * Kalimat keterangan tidak ditulis tetap; yang tercetak adalah hasil perhitungan.
 *
 * Aturan proyek: nilai s dan h TIDAK pernah dicetak. Angka yang tercetak (C, root, ctx, dan seterusnya)
 * berbeda setiap dijalankan karena nilai acak.
 *
 * Cara menjalankan:  npm run fase1        (nilai penuh; PENUH=1 juga untuk sel tabel,
 *                                          RINGKAS=1 untuk memendekkan semua bilangan panjang)
 */

const { tungguEnter } = require("./lib/jeda"); // jeda Enter per langkah
const fs = require("fs"); // membaca berkas hasil kompilasi dan sumber .circom
const path = require("path"); // menyusun alamat berkas
const crypto = require("crypto"); // hash SHA-256 berkas .r1cs
const snarkjs = require("snarkjs"); // r1cs.info, wtns.check, wtns.exportJson
const common = require("../src/common"); // semua fungsi fondasi + zk fase 1
const R = require("./lib/replika-sirkuit"); // replika JavaScript tiga aturan sirkuit
const fx = require("../test/helpers/fixtures"); // pembantu: revokeRandom (isi pohon) dan makeRevokedCredential

const ISSUER = "0x1000000000000000000000000000000000000001"; // issuer contoh (fiktif)
const VERIFIER = "0x00000000000000000000000000000000000000aa"; // verifier contoh (fiktif)
const WASM_ALGORITMA31 = path.join(common.ROOT, "build", "circuits", "test", "nonRevocationAlgoritma31_js", "nonRevocationAlgoritma31.wasm"); // varian uji TANPA constraint isOld0 (Algoritma 3.1 apa adanya)
const R1CS_ALGORITMA31 = path.join(common.ROOT, "build", "circuits", "test", "nonRevocationAlgoritma31.r1cs"); // constraint varian uji

/* ---------- pencetak ---------- */

/** Menyingkat bilangan panjang: 10 digit awal … 6 digit akhir. */
const singkat = (x) => { // fungsi pembantu: memendekkan bilangan panjang
  const s = String(x); // ubah ke teks
  return s.length > 20 ? `${s.slice(0, 10)}…${s.slice(-6)}` : s; // bilangan pendek dicetak utuh
};
const ANGKA = (x) => (process.env.RINGKAS ? singkat(x) : String(x)); // bilangan penting: penuh kecuali RINGKAS=1
const SEL = (x) => (process.env.PENUH ? String(x) : singkat(x)); // sel tabel: ringkas kecuali PENUH=1
const judul = async (teks) => { // judul langkah, lalu menunggu Enter sebelum langkah dijalankan
  console.log(`\n── ${teks} ${"─".repeat(Math.max(0, 74 - teks.length))}`); // mencetak judul langkah beserta garis pemisah
  await tungguEnter(); // jeda: langkah baru berjalan setelah Enter (tanpa jeda bila LANGSUNG=1 atau bukan terminal)
}; // akhir judul
const baris = (nama, isi) => console.log(`   ${nama.padEnd(34)} ${isi}`); // satu pasang nama–isi
const sub = (teks) => console.log(`   - ${teks}`); // sub-judul di dalam langkah
const tf = (b) => (b ? "true" : "false"); // tanda benar/salah
const ms = (t0) => `${Math.round(performance.now() - t0)} ms`; // selisih waktu sejak t0

const cacheBerkas = new Map(); // isi berkas yang sudah dibaca
/** Teks sebuah baris kode sumber (nomor baris mulai dari 1). */
function kodeBaris(berkas, nomor) { // membaca satu baris dari berkas sumber
  const p = path.join(common.ROOT, berkas); // alamat lengkap
  if (!cacheBerkas.has(p)) cacheBerkas.set(p, fs.readFileSync(p, "utf8").split(/\r?\n/)); // baca sekali
  return cacheBerkas.get(p)[nomor - 1].trim().replace(/\s*\/\/.*$/, ""); // buang komentar di ujung baris
}

/** Menjalankan fungsi sambil menyenyapkan keluaran konsol (sirkuit mencetak "ERROR" saat menolak input). */
async function senyap(fn) { // menjalankan fungsi tanpa keluaran konsol
  const log = console.log, err = console.error; // simpan konsol asli
  console.log = () => {}; // matikan sementara
  console.error = () => {}; // matikan sementara
  try { // jalankan fungsi yang diberikan
    return await fn(); // jalankan
  } finally { // selalu pulihkan konsol, berhasil maupun gagal
    console.log = log; // pulihkan konsol
    console.error = err; // pulihkan konsol
  }
}

/** Invers modular di field BN254 (teorema Fermat kecil), untuk menyusun serangan isOld0. */
function inv(x) { // x^(p-2) mod p
  let hasil = 1n, dasar = R.mod(x), e = common.FIELD_P - 2n; // nilai awal
  while (e > 0n) { // perpangkatan cepat
    if (e & 1n) hasil = (hasil * dasar) % common.FIELD_P; // kalikan bila bit terendah 1
    dasar = (dasar * dasar) % common.FIELD_P; // kuadratkan dasar
    e >>= 1n; // geser eksponen satu bit
  }
  return hasil; // hasil invers
}

/** Menjalankan sirkuit sungguhan dan mengembalikan jawaban, witness, waktu, dan pesan galat aslinya. */
async function jalankan(depth, input, wasm) { // satu percobaan pada sirkuit
  const t0 = performance.now(); // mulai hitung waktu
  try { // coba hitung witness
    const witness = await senyap(() => common.calculateWitness(depth, input, wasm)); // galat bila ada aturan dilanggar
    return { diterima: true, witness, galat: null, waktu: ms(t0) }; // semua aturan terpenuhi
  } catch (e) { // galat berarti sirkuit menolak
    return { diterima: false, witness: null, galat: String(e.message), waktu: ms(t0) }; // simpan pesan galat asli
  }
}

/** Mencetak pesan galat asli sirkuit dan jejaknya ke baris kode sumber. */
function cetakGalat(galat) { // memetakan pesan galat ke baris sumber
  const pesan = galat.split("\n")[0].replace(/\s+/g, " ").trim(); // pesan pertama, satu baris
  baris("  pesan galat sirkuit", pesan); // tampilkan pesan asli
  for (const b of R.lacakGalat(galat)) baris(`  pada ${b.template}`, `${b.berkas}:${b.baris}   ${b.kode.replace(/\s*\/\/.*$/, "")}`); // tiap bingkai dengan teks barisnya
}

/**
 * Mencetak nilai antara aturan dari hasil replika.
 * rinci: cetak juga jenis ujung lintasan (isOld0, oldKey, nilai ujung); ctx3: cetak juga aturan 3.
 */
function cetakAturan(ev, input, { biner, rinci, ctx3, tanpaBiner } = {}) { // tampilkan nilai antara tiap aturan
  const F = tanpaBiner ? "circuits/test/nonRevocationAlgoritma31.circom" : "circuits/nonRevocation.circom"; // berkas sumber yang sedang dijalankan
  const [b1, b2, b3] = tanpaBiner ? [60, "67–78", 86] : [61, "68–79", 94]; // nomor baris aturan 1, 2, dan 3 pada berkas itu
  sub(`Aturan 1 · ${F}:${b1} · ${kodeBaris(F, b1)}`); // baris sumber aturan 1
  baris("  C′ (dihitung ulang)", ANGKA(ev.cPrime)); // C′ dari replika
  baris("  C  (input publik)", ANGKA(input.C)); // C dari input
  baris("  C′ === C", tf(ev.aturan1)); // keputusan aturan 1
  sub(`Aturan 2 · ${F}:${b2} · SMTVerifier mode non-inklusi`); // aturan 2
  if (rinci) { // jenis ujung lintasan
    baris("  isOld0", singkat(input.isOld0)); // 1 = ujung kosong, 0 = ujung daun lain
    baris("  oldKey", BigInt(input.oldKey) === 0n ? "0" : singkat(input.oldKey)); // kunci daun lain di ujung
    baris("  tingkat ujung / nilai ujung", `${ev.panjang} / ${ANGKA(ev.ujung)}`); // tempat dan nilai ujung lintasan
  }
  baris("  root′ (naik dari ujung)", ANGKA(ev.rootPrime)); // root′ dari replika
  baris("  root  (input publik)", ANGKA(input.root)); // root dari input
  baris("  root′ === root", tf(ev.aturan2Root)); // keputusan aturan 2 bagian root
  baris("  keysOk (harus 0)", `${singkat(ev.keysOk)}   ${tf(ev.aturan2Kunci)}`); // oldKey tidak boleh sama dengan C
  if (ctx3) { // aturan 3 hanya dicetak bila diminta (nilainya sama di semua skenario)
    sub(`Aturan 3 · ${F}:${b3} · ${kodeBaris(F, b3)}`); // aturan 3
    baris("  ctx × ctx mod p", ANGKA(ev.ctxKuadrat)); // kuadrat ctx
  }
  if (biner) { // sirkuit utama: constraint isOld0 biner (perbaikan celah isOld0)
    sub(`Aturan 2b · circuits/nonRevocation.circom:86 · ${kodeBaris("circuits/nonRevocation.circom", 86)}`); // baris aturan isOld0 biner
    baris("  isOld0 × (isOld0 − 1) mod p", `${ANGKA(biner.nilai)}   ${tf(biner.nilai === 0n)}`); // hasil perkalian
  }
}

/**
 * Satu skenario lengkap: replika JavaScript → sirkuit sungguhan → pencocokan jawaban.
 * @returns {Promise<{replika: boolean, sirkuit: boolean, witness: any}>}
 */
async function skenario(depth, input, { wasm, tanpaBiner, rinci } = {}) { // replika, sirkuit, lalu cocokkan
  const ev = await R.evaluasi(input); // hitung ulang aturan 1, 2, 3
  const extra = tanpaBiner ? null : { nilai: R.mod(BigInt(input.isOld0) * (BigInt(input.isOld0) - 1n)) }; // constraint isOld0 biner (hanya sirkuit utama)
  cetakAturan(ev, input, { biner: extra, rinci, tanpaBiner }); // cetak nilai antara
  const replika = ev.aturan1 && ev.aturan2Root && ev.aturan2Kunci && (!extra || extra.nilai === 0n); // keputusan replika
  sub(`Sirkuit sungguhan · calculateWitness(${depth}, input${wasm ? ", varian Algoritma 3.1" : ""})`); // jalankan .wasm
  const r = await jalankan(depth, input, wasm); // jawaban sirkuit
  baris("  jawaban sirkuit", `${r.diterima ? "DITERIMA" : "DITOLAK"}   (${r.waktu})`); // diterima atau ditolak
  if (!r.diterima) cetakGalat(r.galat); // pesan galat asli dan jejak baris
  baris("  replika vs sirkuit", `replika ${replika ? "menerima" : "menolak"}, sirkuit ${r.diterima ? "menerima" : "menolak"}   ${tf(replika === r.diterima)}`); // pencocokan
  return { replika, sirkuit: r.diterima, witness: r.witness, ev }; // hasil untuk ringkasan
}

async function main() { // fungsi utama: seluruh peragaan
  const hasil = []; // ringkasan akhir: [nama, jawaban sirkuit, harapan, replika sama?]
  const catat = (nama, s, harap) => hasil.push({ nama, sirkuit: s.sirkuit ? "DITERIMA" : "DITOLAK", harap, cocok: s.replika === s.sirkuit }); // satu baris ringkasan

  // ── Langkah 1 ──────────────────────────────────────────────────────────────
  await judul("1. Ukuran sirkuit, diukur langsung dari berkas .r1cs"); // mencetak judul langkah 1
  const ukur = []; // hasil ukur tiap kedalaman
  for (const d of common.DEPTHS) { // d = 8, 16, 24, 32
    const p = common.circuitPaths(d); // lokasi berkas kedalaman ini
    const info = await snarkjs.r1cs.info(p.r1cs); // membaca header .r1cs (bukan dari JSON)
    ukur.push({ d, n: info.nConstraints }); // simpan untuk menghitung selisih
    const sha = crypto.createHash("sha256").update(fs.readFileSync(p.r1cs)).digest("hex").slice(0, 12); // hash berkas
    baris(`d = ${d}`, `${String(info.nConstraints).padStart(6)} constraint · ${info.nVars} sinyal · ${info.nPubInputs} publik + ${info.nPrvInputs} privat · ${(fs.statSync(p.r1cs).size / 1e6).toFixed(2)} MB · sha256 ${sha}…`); // satu baris per kedalaman
  }
  const selisih = []; // selisih per level
  for (let k = 0; k < ukur.length - 1; k++) { // tiap pasangan berurutan
    const a = ukur[k], b = ukur[k + 1]; // dua kedalaman bertetangga
    selisih.push((b.n - a.n) / (b.d - a.d)); // (N2 − N1) / (d2 − d1)
    baris(`Δ ${a.d}→${b.d}`, `(${b.n} − ${a.n}) / (${b.d} − ${a.d}) = ${selisih[k]}`); // tampilkan perhitungannya
  }
  const linear = selisih.every((x) => x === selisih[0]); // linear bila semua selisih sama
  const json = JSON.parse(fs.readFileSync(path.join(common.ROOT, "results", "fase1-constraints.json"), "utf8")); // catatan hasil kompilasi
  const cocokJson = json.rows.every((r, i) => r.constraints === ukur[i].n); // pengukuran sekarang = catatan?
  baris("selisih sama (linear)?", tf(linear)); // kriteria H1 untuk constraint
  baris("tercatat di results/fase1-constraints.json", json.rows.map((r) => r.constraints).join(" / ")); // nilai catatan
  baris("terukur sekarang dari berkas .r1cs", ukur.map((u) => u.n).join(" / ")); // nilai pengukuran langsung
  baris("cocok results/fase1-constraints.json?", tf(cocokJson)); // pengukuran langsung vs catatan
  hasil.push({ nama: "ukuran sirkuit linear", sirkuit: linear && cocokJson ? "LINEAR" : "TIDAK", harap: "LINEAR", cocok: true }); // catat untuk ringkasan

  // ── Persiapan umum ─────────────────────────────────────────────────────────
  const issuerId = common.addressToField(ISSUER); // alamat issuer sebagai bilangan
  const tree = await common.RevocationTree.create(32); // pohon d = 32 (konfigurasi utama)
  await fx.revokeRandom(tree, 40); // isi pohon dengan 40 pencabutan acak agar lintasan memiliki beberapa tingkat
  const s = common.generateSecret(); // rahasia holder (tidak pernah dicetak)
  const credId = common.generateCredId(); // nomor kredensial
  const C = await common.computeCommitment({ credId, issuerId, schemaId: 1n, h: await common.hashSecret(s) }); // commitment kredensial AKTIF
  const nonce = common.generateNonce(); // nonce sesi
  const ctx = await common.computeContext(nonce, common.addressToField(VERIFIER)); // ctx sesi
  const path32 = await tree.getNonInclusionWitness(C); // lintasan non-inklusi untuk C
  const input = common.buildCircuitInput({ C, root: path32.root, ctx, credId, issuerId, schemaId: 1n, s, path: path32 }); // input sirkuit yang SAH

  // ── Langkah 2 ──────────────────────────────────────────────────────────────
  await judul("2. Witness SAH, d = 32: dari input sampai seluruh constraint terpenuhi"); // mencetak judul langkah 2
  sub("Input publik (common.buildCircuitInput)"); // asal input
  baris("  C", ANGKA(input.C)); // commitment
  baris("  root", ANGKA(input.root)); // root pohon
  baris("  ctx", ANGKA(input.ctx)); // konteks sesi
  sub("Masukan Poseidon aturan 1"); // bahan C′
  baris("  credId", SEL(input.credId)); // nomor kredensial
  baris("  issuerId", `${ISSUER} → ${SEL(input.issuerId)}`); // alamat issuer dan bentuk bilangannya
  baris("  schemaId", input.schemaId); // jenis kredensial
  baris("  h = Poseidon(s)", "(tidak dicetak: s dan h dirahasiakan)"); // sesuai aturan proyek
  const ev2 = await R.evaluasi(input); // replika untuk input sah
  cetakAturan(ev2, input, { rinci: true, ctx3: true }); // nilai antara tiga aturan
  sub(`Naik dari ujung ke akar (${ev2.panjang} tingkat berisi sibling bukan nol dari ${input.siblings.length})`); // jejak lintasan
  const bitPath = Array.from({ length: ev2.panjang }, (_, i) => R.bitKunci(input.C, i)).join(" "); // bit kunci yang dipakai
  baris("  bit kunci C (tingkat 0..)", ev2.panjang ? bitPath : "(tidak ada: ujung di akar)"); // 0 = kiri, 1 = kanan
  for (const l of ev2.langkah) baris(`  tingkat ${l.tingkat}  bit ${l.bit}`, `Poseidon(${l.bit ? "sibling, simpul" : "simpul, sibling"})  sibling ${SEL(l.sibling)} → ${SEL(l.hasil)}`); // satu baris per tingkat
  sub("Mesin .wasm dan pemeriksa .r1cs"); // dua alat dari fase 1
  const r2 = await jalankan(32, input); // sirkuit sungguhan
  baris("  calculateWitness(32, input)", `${r2.diterima ? "DITERIMA" : "DITOLAK"}   (${r2.waktu})`); // jawaban sirkuit
  let semua = false; // hasil wtns.check
  if (r2.diterima) { // witness hanya ada bila diterima
    const w = await snarkjs.wtns.exportJson({ type: "mem", data: r2.witness }); // seluruh nilai sinyal
    baris("  jumlah nilai di witness", `${w.length}   (sama dengan "sinyal" d = 32 di langkah 1: ${w.length === (await snarkjs.r1cs.info(common.circuitPaths(32).r1cs)).nVars ? "ya" : "tidak"})`); // witness vs header r1cs
    baris("  w[1], w[2], w[3]", `${tf(BigInt(w[1]) === BigInt(input.C))} C · ${tf(BigInt(w[2]) === BigInt(input.root))} root · ${tf(BigInt(w[3]) === BigInt(input.ctx))} ctx   (urutan input publik)`); // urutan public signal
    const semuaIdx = (v) => w.map((x, i) => (i > 3 && BigInt(x) === v ? i : -1)).filter((i) => i >= 0); // semua indeks sinyal turunan (lewati input publik) yang bernilai v
    const daftar = (ix) => (ix.length ? ix.map((i) => `w[${i}]`).join(", ") : "TIDAK DITEMUKAN"); // teks daftar indeks
    baris("  C′ replika = w[1] (C)?", `${tf(BigInt(w[1]) === ev2.cPrime)}   (aturan 1 memaksa C′ sama dengan C)`); // hitungan JS vs nilai di witness
    baris("  root′ replika muncul di", `${daftar(semuaIdx(ev2.rootPrime))}   (sinyal turunan milik .wasm)`); // nilai hitungan JS = nilai hitungan .wasm
    baris("  ctx × ctx replika muncul di", `${daftar(semuaIdx(ev2.ctxKuadrat))}   (sinyal turunan milik .wasm)`); // nilai hitungan JS = nilai hitungan .wasm
    semua = await snarkjs.wtns.check(common.circuitPaths(32).r1cs, { type: "mem", data: r2.witness }); // periksa SEMUA constraint R1CS
  }
  baris("  wtns.check (semua constraint)", tf(semua)); // harus true
  baris("  replika vs sirkuit", `${tf((ev2.aturan1 && ev2.aturan2Root && ev2.aturan2Kunci) === r2.diterima)}`); // pencocokan
  hasil.push({ nama: "witness sah (d = 32)", sirkuit: semua ? "DITERIMA" : "DITOLAK", harap: "DITERIMA", cocok: (ev2.aturan1 && ev2.aturan2Root && ev2.aturan2Kunci) === r2.diterima }); // catat untuk ringkasan

  // ── Langkah 3 ──────────────────────────────────────────────────────────────
  await judul("3. Rahasia s salah (s + 1)"); // mencetak judul langkah 3
  baris("yang diubah", "input.s → s + 1 (nilai tidak dicetak)"); // hanya satu nilai diubah
  catat("s salah (F7)", await skenario(32, { ...input, s: (s + 1n).toString() }), "DITOLAK"); // jalankan skenario dan catat

  // ── Langkah 4 ──────────────────────────────────────────────────────────────
  await judul("4. C milik kredensial lain (meminjam commitment)"); // mencetak judul langkah 4
  const lain = await common.computeCommitment({ credId: common.generateCredId(), issuerId, schemaId: 1n, h: await common.hashSecret(common.generateSecret()) }); // C kredensial orang lain
  baris("yang diubah", "input.C → C kredensial lain; s, lintasan, dan root tetap milik sendiri"); // hanya C publik diganti
  catat("C milik orang lain", await skenario(32, { ...input, C: lain.toString() }), "DITOLAK"); // jalankan skenario dan catat

  // ── Langkah 5 ──────────────────────────────────────────────────────────────
  await judul("5. Root palsu (root + 1)"); // mencetak judul langkah 5
  baris("yang diubah", "input.root → root + 1; s dan lintasan tetap benar"); // hanya root publik diganti
  catat("root palsu", await skenario(32, { ...input, root: (BigInt(input.root) + 1n).toString() }), "DITOLAK"); // jalankan skenario dan catat

  // ── Langkah 6 ──────────────────────────────────────────────────────────────
  await judul("6. Kredensial DICABUT (d = 8)"); // mencetak judul langkah 6
  const t8 = await common.RevocationTree.create(8); // pohon d = 8 untuk langkah 6 dan 7
  await fx.revokeRandom(t8, 12); // pencabutan lain agar lintasan memiliki beberapa tingkat
  const cabut = await fx.makeRevokedCredential(t8); // kredensial yang SUDAH DICABUT (s dan h tidak dicetak)
  const ditemukan = await t8.smt.find(cabut.C); // telusuri pohon ke posisi C
  baris("smt.find(C).found", `${ditemukan.found}   (C ada di pohon pada tingkat ${ditemukan.siblings.length}, nilai daun ${t8.F.toObject(ditemukan.foundValue)})`); // bukti C ada di pohon
  let galatPohon = null; // pesan galat bila pohon menolak
  try { await t8.getNonInclusionWitness(cabut.C); } catch (e) { galatPohon = e.message; } // seharusnya melempar galat
  baris("getNonInclusionWitness(C)", galatPohon ? `GALAT "${galatPohon}"` : "menghasilkan lintasan (tidak diharapkan)"); // pohon menolak
  hasil.push({ nama: "dicabut: lintasan jujur", sirkuit: galatPohon ? "TIDAK ADA" : "ADA", harap: "TIDAK ADA", cocok: true }); // catat untuk ringkasan
  const inc = await t8.getInclusionPath(cabut.C); // penyerang memakai lintasan INKLUSI asli
  const ctx8 = await common.computeContext(nonce, common.addressToField(VERIFIER)); // ctx untuk pohon d = 8
  const dasar8 = { C: cabut.C, root: inc.root, ctx: ctx8, credId: cabut.credId, issuerId, schemaId: 1n, s: cabut.s }; // nilai tetap kedua pemalsuan
  sub("Pemalsuan A: lintasan inklusi dengan isOld0 = 1 (mengaku ujung kosong)"); // pemalsuan pertama
  catat("pemalsuan isOld0 = 1", await skenario(8, common.buildCircuitInput({ ...dasar8, path: { siblings: inc.siblings, oldKey: 0n, oldValue: 0n, isOld0: 1n } }), { rinci: true }), "DITOLAK"); // jalankan dan catat
  sub("Pemalsuan B: lintasan inklusi dengan oldKey = C, isOld0 = 0 (mengaku daun lain)"); // pemalsuan kedua
  catat("pemalsuan isOld0 = 0", await skenario(8, common.buildCircuitInput({ ...dasar8, path: { siblings: inc.siblings, oldKey: cabut.C, oldValue: 1n, isOld0: 0n } }), { rinci: true }), "DITOLAK"); // jalankan dan catat

  // ── Langkah 7 ──────────────────────────────────────────────────────────────
  await judul("7. Serangan isOld0 NON-BINER (d = 8)"); // mencetak judul langkah 7
  const fakeKey = cabut.C + 1n; // key daun palsu (bukan C, agar keysOk lolos)
  const daunAsli = await R.hashDaun(cabut.C, 1n); // Hash1(C, 1): daun C yang sesungguhnya
  const daunPalsu = await R.hashDaun(fakeKey, 1n); // Hash1(C + 1, 1): daun palsu
  const t = R.mod(1n - daunAsli * inv(daunPalsu)); // isOld0 "ajaib": (1 − t) × daunPalsu = daunAsli
  baris("daun asli  Hash1(C, 1)", ANGKA(daunAsli)); // nilai yang harus dicapai
  baris("daun palsu Hash1(C+1, 1)", ANGKA(daunPalsu)); // nilai yang tersedia bagi penyerang
  baris("t = 1 − asli × palsu⁻¹ mod p", ANGKA(t)); // isOld0 pilihan penyerang
  baris("t ∈ {0, 1}?", tf(t === 0n || t === 1n)); // bukan biner
  baris("(1 − t) × palsu mod p", ANGKA(R.mod((1n - t) * daunPalsu))); // harus sama dengan daun asli
  baris("  = daun asli?", tf(R.mod((1n - t) * daunPalsu) === daunAsli)); // pembuktian aritmetika
  baris("st_iold + st_i0 = (1 − t) + t", `${ANGKA(R.mod(1n - t + t))}   ${tf(R.mod(1n - t + t) === 1n)}   (smtverifier.circom:92, lolos untuk t apa pun)`); // pemeriksaan jumlah status
  const serangan = common.buildCircuitInput({ ...dasar8, path: { siblings: inc.siblings, oldKey: fakeKey, oldValue: 1n, isOld0: t } }); // penyerang memilih isOld0 = t
  sub("Varian uji Algoritma 3.1 apa adanya (TANPA constraint isOld0 biner)"); // sirkuit lama sebelum perbaikan
  const lama = await skenario(8, serangan, { wasm: WASM_ALGORITMA31, tanpaBiner: true, rinci: true }); // replika dan sirkuit varian
  const lengkap = lama.witness ? await snarkjs.wtns.check(R1CS_ALGORITMA31, { type: "mem", data: lama.witness }) : false; // semua constraint R1CS varian?
  baris("  wtns.check (semua constraint varian)", tf(lengkap)); // bukti seluruh constraint varian terpenuhi
  catat("serangan isOld0: varian Algoritma 3.1", lama, "DITERIMA (celah)"); // catat untuk ringkasan
  sub("Sirkuit UTAMA (dengan constraint isOld0 × (isOld0 − 1) = 0)"); // sirkuit setelah perbaikan
  const utama = await skenario(8, serangan, { rinci: true }); // replika dan sirkuit utama
  catat("serangan isOld0: sirkuit utama", utama, "DITOLAK"); // catat untuk ringkasan

  // ── Ringkasan ──────────────────────────────────────────────────────────────
  await judul("Ringkasan"); // mencetak judul ringkasan
  for (const h of hasil) { // satu baris per skenario
    const sesuai = h.harap.startsWith(h.sirkuit) || h.harap === h.sirkuit; // hasil sirkuit sesuai harapan?
    console.log(`   ${sesuai && h.cocok ? "[ok]" : "[gagal]"} ${h.nama.padEnd(36)} ${h.sirkuit.padEnd(10)} (diharapkan ${h.harap}; replika JS ${h.cocok ? "sama" : "BERBEDA"})`); // ✅ bila sesuai harapan dan replika sama dengan sirkuit
  }
  const baik = hasil.filter((h) => (h.harap.startsWith(h.sirkuit) || h.harap === h.sirkuit) && h.cocok).length; // skenario yang sesuai harapan dan sama dengan replika
  console.log(`\n${baik} dari ${hasil.length} skenario sesuai harapan dan sama dengan replika JavaScript.\n`); // penutup berdasarkan hitungan
  process.exit(baik === hasil.length ? 0 : 1); // kode keluar 0 bila semua sesuai
}

main().catch((e) => { // galat tak terduga → tampilkan dan keluar dengan kode 1
  console.error(e); // tampilkan galat
  process.exit(1); // keluar dengan kode gagal
});
