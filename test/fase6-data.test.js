/**
 * fase6-data.test.js — Tes FASE 6: data sintetis.
 *
 *   - Reprodusibilitas (Bab III 3.9 lapis 4): membangkitkan ulang dengan seed yang sama
 *     menghasilkan berkas yang identik (hash sama dengan manifest).
 *   - Kesesuaian spesifikasi Tabel 3.5: jumlah rekaman, tingkat pencabutan, himpunan bersarang.
 *   - Keperluan ketiga data (Bab III 3.4): tidak terjadi tumbukan posisi daun pada d = 32
 *     untuk 1.000 commitment dengan 100 pencabutan.
 *
 * Jalankan:  npm run test:fase6
 */

const fs = require("fs"); // membaca berkas data
const path = require("path"); // menyusun alamat berkas
const { execFileSync } = require("child_process"); // menjalankan ulang skrip pembangkit data
const { expect } = require("chai"); // pernyataan tes
const { ROOT, RevocationTree, generateSecret, hashSecret, generateCredId, computeCommitment, addressToField } = require("../src/common");  // fungsi fondasi untuk uji tumbukan
const { loadDataset } = require("../src/app/dataset");  // pembaca data sintetis
const { sha256Berkas } = require("../src/common/berkas"); // hash berkas teks yang tahan CRLF

const DIR = path.join(ROOT, "data", "synthetic"); // folder data sintetis
const sha = (f) => sha256Berkas(path.join(DIR, f)); // hash satu berkas data; CRLF Windows dinormalkan ke LF

describe("FASE 6 — Data sintetis", function () {  // kelompok tes data sintetis
  it("membangkitkan ulang dengan seed 20261112 menghasilkan berkas IDENTIK", function () {  // tes reprodusibilitas
    const before = JSON.parse(fs.readFileSync(path.join(DIR, "manifest.json"), "utf8")); // hash yang tercatat
    execFileSync(process.execPath, [path.join(ROOT, "scripts", "06-generate-data.js")], { stdio: "ignore" }); // bangkitkan ulang
    for (const [file, hash] of Object.entries(before.files)) expect(sha(file), file).to.equal(hash); // hash harus sama persis
  });  // penutup blok

  it("sesuai Tabel 3.5: 1.000 ijazah, 200 sertifikat, pencabutan 10/50/100 untuk dua pola", function () {  // tes kesesuaian Tabel 3.5
    expect(loadDataset("ijazah").records).to.have.length(1000);  // ada 1.000 ijazah
    expect(loadDataset("sertifikat").records).to.have.length(200);  // ada 200 sertifikat
    const sc = loadDataset("revocations").scenarios;  // enam skenario pencabutan
    for (const pattern of ["merata", "berkelompok"]) {  // untuk setiap pola
      const counts = sc.filter((s) => s.pattern === pattern).map((s) => s.revocations.length);  // jumlah pencabutan per tingkat
      expect(counts).to.deep.equal([10, 50, 100]); // 1%, 5%, 10%
      // himpunan bersarang: 10 ⊂ 50 ⊂ 100
      const sets = sc.filter((s) => s.pattern === pattern).map((s) => s.revocations.map((r) => r.index));  // indeks yang dicabut per tingkat
      expect(sets[1].slice(0, 10)).to.deep.equal(sets[0]);  // 10 pertama dari 50 = himpunan 10
      expect(sets[2].slice(0, 50)).to.deep.equal(sets[1]);  // 50 pertama dari 100 = himpunan 50
    }  // penutup blok
  });  // penutup blok

  it("keputusan 6b: setiap ijazah punya fakultas yang konsisten dengan program studi dan nomor ijazah yang unik", function () { // atribut tambahan ijazah
    const rec = loadDataset("ijazah").records; // 1.000 ijazah
    const fak = {}; // pemetaan program studi -> fakultas yang teramati
    for (const r of rec) { // setiap ijazah
      expect(r.fakultas, "fakultas kosong").to.be.a("string").and.not.equal(""); // fakultas terisi
      expect(r.nomorIjazah).to.match(/^(FIK|FT|FEB)\/\d{4}\/\d{6}$/); // format kode/tahun/urutan
      expect(fak[r.programStudi] ?? r.fakultas, r.programStudi).to.equal(r.fakultas); // satu program studi = satu fakultas
      fak[r.programStudi] = r.fakultas; // catat pemetaan
    }
    expect(new Set(rec.map((r) => r.nomorIjazah)).size).to.equal(rec.length); // semua nomor ijazah berbeda
  });

  it("pola berkelompok: sekitar 70% pencabutan jatuh di dua minggu akhir semester", function () {  // tes pola berkelompok
    const s = loadDataset("revocations").scenarios.find((x) => x.rate === "10%" && x.pattern === "berkelompok");  // skenario 10% berkelompok
    const inWindow = s.revocations.filter((r) => (r.day >= 18 && r.day <= 31) || (r.day >= 199 && r.day <= 212)).length; // 14 hari terakhir Januari dan Juli
    expect(inWindow).to.be.within(60, 85); // 70% ± variasi acak pada 100 sampel
  });  // penutup blok

  it("tidak ada tumbukan posisi daun pada d = 32 untuk 1.000 commitment dan 100 pencabutan", async function () {  // tes tumbukan posisi daun
    const issuerId = addressToField("0x1000000000000000000000000000000000000001");  // issuer fiktif untuk menghitung C
    const commitments = []; // 1.000 C acak
    for (let i = 0; i < 1000; i++) {  // buat 1.000 commitment
      commitments.push(await computeCommitment({ credId: generateCredId(), issuerId, schemaId: 1n, h: await hashSecret(generateSecret()) }));  // satu commitment acak
    }  // penutup blok
    const revoked = loadDataset("revocations").scenarios.find((x) => x.rate === "10%" && x.pattern === "merata");  // jadwal pencabutan 10% merata
    const tree = await RevocationTree.create(32);  // pohon kosong kedalaman 32
    let collisions = 0; // jumlah tumbukan posisi daun
    for (const r of revoked.revocations) {  // sisipkan 100 pencabutan
      try {  // coba pekerjaan yang dapat gagal
        await tree.revoke(commitments[r.index]);  // sisipkan daun C
      } catch {  // galat ditangkap di sini
        collisions++;  // hitung tumbukan
      }  // penutup blok
    }  // penutup blok
    // Semua kredensial yang TIDAK dicabut tetap punya lintasan non-inklusi.
    const revokedSet = new Set(revoked.revocations.map((r) => r.index));  // himpunan indeks yang dicabut
    let missingPaths = 0; // kredensial aktif yang tidak punya lintasan
    for (let i = 0; i < commitments.length; i++) {  // periksa setiap kredensial
      if (revokedSet.has(i)) continue; // lewati yang dicabut
      try {  // coba pekerjaan yang dapat gagal
        await tree.getNonInclusionWitness(commitments[i]);  // minta lintasan non-inklusi
      } catch {  // galat ditangkap di sini
        missingPaths++;  // hitung yang tak punya lintasan
      }  // penutup blok
    }  // penutup blok
    fs.writeFileSync( // catat hasil sebagai bukti
      path.join(ROOT, "results", "fase6-collision.json"),  // alamat berkas hasil
      JSON.stringify({ depth: 32, commitments: 1000, revoked: 100, collisions, missingPaths, theoreticalProbability: (100 ** 2) / 2 ** 33 }, null, 2) + "\n"  // isi hasil, termasuk peluang tumbukan teoretis
    );  // akhir pemanggilan tulis
    expect(collisions).to.equal(0);  // tidak boleh ada tumbukan
    expect(missingPaths).to.equal(0);  // semua kredensial aktif punya lintasan
  });  // penutup blok
});  // penutup blok
