/**
 * fase7-lingkungan.test.js — Tes pencatatan lingkungan ukur (E0): kolom otomatis terisi, kolom manual ditandai bila kosong.
 */

const { expect } = require("chai"); // pernyataan tes
const { catatLingkungan } = require("../src/bench/lingkungan"); // fungsi yang diuji

describe("FASE 7 — E0 lingkungan ukur", function () { // kelompok tes
  this.timeout(60000); // beri waktu
  it("mencatat perangkat keras, sistem operasi, versi perangkat lunak, commit, seed, dan pengatur waktu", async function () { // kolom otomatis
    const env = await catatLingkungan({ hashPtau: false }); // tanpa hash ptau agar cepat
    expect(env.perangkatKeras).to.be.an("object"); // CPU dan RAM
    expect(env.sistemOperasi).to.be.an("object"); // OS
    expect(env.perangkatLunak.node).to.match(/^v?\d+\./); // versi Node
    expect(env.perangkatLunak.snarkjs).to.equal("0.7.6"); // versi snarkjs terkunci
    expect(env.reproduksibilitas).to.have.property("commit"); // commit
    expect(env.reproduksibilitas.seedData).to.equal(20261112); // seed data sintetis
    expect(JSON.stringify(env.pengaturWaktu)).to.match(/hrtime/); // metode pengatur waktu
  }); // akhir it

  it("kolom manual tanpa isian ditandai BELUM DIISI, dan isian dari variabel lingkungan dipakai apa adanya", async function () { // kolom manual
    const lama = process.env.BENCH_DAYA; // simpan nilai lama
    delete process.env.BENCH_DAYA; // kosongkan
    expect((await catatLingkungan({ hashPtau: false })).kondisiUkur.daya).to.equal("BELUM DIISI"); // belum diisi
    process.env.BENCH_DAYA = "charger"; // isi
    expect((await catatLingkungan({ hashPtau: false })).kondisiUkur.daya).to.equal("charger"); // dipakai apa adanya
    if (lama === undefined) delete process.env.BENCH_DAYA; else process.env.BENCH_DAYA = lama; // kembalikan
  }); // akhir it
}); // akhir describe
