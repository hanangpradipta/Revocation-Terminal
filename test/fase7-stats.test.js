/**
 * fase7-stats.test.js — Tes statistik Persamaan 3.4 (median, kuartil, IQR, CV, p95, pencilan Tukey).
 * Jalankan: npm run test:fase7
 */

const { expect } = require("chai"); // pernyataan tes
const { stats, quantile } = require("../src/bench/stats"); // fungsi yang diuji

describe("FASE 7 — statistik (Persamaan 3.4)", function () { // kelompok tes
  it("kuantil memakai interpolasi linear pada data terurut", function () { // kuantil
    expect(quantile([1, 2, 3, 4, 5], 0.5)).to.equal(3); // median ganjil
    expect(quantile([1, 2, 3, 4], 0.5)).to.equal(2.5); // median genap = rata-rata dua tengah
    expect(quantile([10, 20], 0)).to.equal(10); // batas bawah
    expect(quantile([10, 20], 1)).to.equal(20); // batas atas
  }); // akhir it

  it("stats menghitung median, Q1, Q3, IQR, rata-rata, sd, CV, min, max dari contoh tangan", function () { // contoh kecil
    const s = stats([1, 2, 3, 4, 5]); // lima nilai
    expect(s.n).to.equal(5); // jumlah
    expect(s.median).to.equal(3); // median
    expect(s.q1).to.equal(2); // kuartil bawah
    expect(s.q3).to.equal(4); // kuartil atas
    expect(s.iqr).to.equal(2); // IQR = Q3 − Q1
    expect(s.mean).to.equal(3); // rata-rata
    expect(s.sd).to.be.closeTo(Math.sqrt(2.5), 1e-12); // simpangan baku sampel
    expect(s.cv).to.be.closeTo(Math.sqrt(2.5) / 3, 1e-12); // CV = sd / rata-rata
    expect([s.min, s.max]).to.deep.equal([1, 5]); // rentang
    expect(s.outliers).to.equal(0); // tak ada pencilan
  }); // akhir it

  it("pencilan memakai pagar Tukey (Q1 − 1,5·IQR, Q3 + 1,5·IQR)", function () { // pencilan
    expect(stats([10, 11, 12, 13, 14, 100]).outliers).to.equal(1); // 100 jauh di atas pagar
  }); // akhir it

  it("urutan masukan tidak memengaruhi hasil dan masukan asli tidak diubah", function () { // keamanan
    const a = [5, 1, 4, 2, 3]; // tak terurut
    const salinan = [...a]; // pembanding
    expect(stats(a).median).to.equal(3); // median benar
    expect(a).to.deep.equal(salinan); // tidak diubah
  }); // akhir it
}); // akhir describe
