/**
 * fase7-pembuktian.test.js — Tes E4 skala kecil: seri d=8 dengan 2 run. Memeriksa bentuk hasil dan jumlah constraint
 * (7.683, CLAUDE.md), bukan kecepatan (angka kecepatan resmi hanya dari laptop uji).
 */

const { expect } = require("chai"); // pernyataan tes
const { ukurSeri } = require("../src/bench/pembuktian"); // fungsi yang diuji
const { verifyProofOffChain } = require("../src/common/zk"); // verifikasi bukti contoh

describe("FASE 7 — E4 pembuktian (skala kecil)", function () { // kelompok tes
  this.timeout(300000); // beri waktu
  let s; // hasil seri
  before(async function () { s = await ukurSeri({ depth: 8, revoked: 10, runs: 2, warmup: 1 }); }); // satu seri kecil

  it("jumlah constraint d=8 = 7.683 dan jumlah pengukuran sesuai", function () { // constraint dan n
    expect(s.constraints).to.equal(7683); // sesuai sirkuit utama
    expect(s.prove.n).to.equal(2); // dua run dihitung, pemanasan tidak
    expect(s.mentah).to.have.length(2); // data mentah tersimpan
  }); // akhir it

  it("total = witness + bukti, dan setiap statistik bernilai positif", function () { // konsistensi
    for (const r of s.mentah) expect(r.totalMs).to.be.closeTo(r.witnessMs + r.proveMs, 5); // total ≈ jumlah
    expect(s.verify.median).to.be.greaterThan(0); // verifikasi terukur
    expect(s.rss.median).to.be.greaterThan(0); // RAM terukur
  }); // akhir it

  it("ukuran artefak: calldata bukti 256 byte, public input 96 byte, kunci terukur", function () { // ukuran
    expect(s.ukuran.buktiCalldata).to.equal(256); // 8 elemen × 32 byte
    expect(s.ukuran.publicInputCalldata).to.equal(96); // 3 input × 32 byte
    expect(s.ukuran.provingKey).to.be.greaterThan(1e6); // zkey nyata
  }); // akhir it

  it("bukti contoh sah menurut verifikasi off-chain", async function () { // bukti contoh
    expect(await verifyProofOffChain(8, s.contoh.proof, s.contoh.publicSignals)).to.equal(true); // diterima
  }); // akhir it
}); // akhir describe
