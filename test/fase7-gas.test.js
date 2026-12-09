/**
 * fase7-gas.test.js — Tes E8: gas updateRoot konstan terhadap jumlah pencabutan, pembanding eksplisit tumbuh linear,
 * determinisme, dan komponen analitik. Perbandingan memakai gas EKSEKUSI (catatan fase 3).
 */

const { expect } = require("chai"); // pernyataan tes
const hre = require("hardhat"); // jaringan lokal
const { BrowserProvider } = require("ethers"); // provider tanpa cache
const { ukurGas, komponenAnalitik, bitstringAnalitik } = require("../src/bench/gas"); // fungsi yang diuji

describe("FASE 7 — E8 gas", function () { // kelompok tes
  this.timeout(300000); // beri waktu
  let g; // hasil gas
  before(async function () { // satu pengukuran kecil
    const provider = new BrowserProvider(hre.network.provider, undefined, { cacheTimeout: -1 }); // provider
    g = await ukurGas({ provider, kedalaman: [32], epoch: 4, ns: [1, 10, 50], panggilan: 3 }); // tanpa bukti: check/verifyProof dilewati
  }); // akhir before

  it("gas eksekusi updateRoot (keadaan tunak) sama untuk n = 1, 10, 50 pencabutan per epoch", function () { // konstan terhadap n
    const nilai = Object.values(g.konstanTerhadapN).map((x) => x.eksekusi); // gas eksekusi per n
    expect(new Set(nilai).size).to.equal(1); // satu nilai saja
  }); // akhir it

  it("updateRoot pertama (issuer baru) lebih mahal daripada keadaan tunak, dan sama untuk dua issuer", function () { // pertama vs tunak
    const a = g.updateRoot.issuer1; // issuer 1
    expect(a.pertama.eksekusi).to.be.greaterThan(a.tunak[0].eksekusi); // slot baru lebih mahal
    expect(g.updateRoot.issuer2.pertama.eksekusi).to.equal(a.pertama.eksekusi); // konsisten antar issuer
  }); // akhir it

  it("pembanding status eksplisit: gas tumbuh dengan n, sedangkan modul tetap konstan", function () { // pembanding
    const p = g.pembanding.perEpoch; // pembanding per n
    expect(p[10].eksekusi).to.be.greaterThan(p[1].eksekusi); // tumbuh
    expect(p[50].eksekusi).to.be.greaterThan(p[10].eksekusi); // tumbuh lagi
    expect(p[50].eksekusi).to.be.greaterThan(g.konstanTerhadapN[50].eksekusi); // pada n=50 sudah lebih mahal daripada modul
  }); // akhir it

  it("determinisme: gas identik pada tiga pengulangan urutan yang sama", function () { // pengulangan
    expect(g.determinisme.identik).to.equal(true); // identik
  }); // akhir it

  it("biaya tahunan = gas tunak × 365", function () { // E8-10
    expect(g.biayaTahunan.setahunEksekusi).to.equal(Math.round(g.biayaTahunan.gasTunakEksekusiRata * 365)); // perkalian
  }); // akhir it

  it("komponen analitik EIP-1108 dan Bitstring dengan GZIP nyata", function () { // analitik
    const k = komponenAnalitik(3); // 3 public input
    expect(k.pairing).to.equal(45000 + 34000 * 4); // rumus pairing
    expect(k.total).to.equal(k.pairing + k.perkalian + k.penjumlahan); // jumlah komponen
    const b = bitstringAnalitik(10); // 10 pencabutan
    expect(b.mentahByte).to.equal(16384); // 131.072 bit
    expect(b.gzipByte).to.be.lessThan(b.mentahByte); // GZIP sungguhan mengecilkan
  }); // akhir it
}); // akhir describe
