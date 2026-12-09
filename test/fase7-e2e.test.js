/**
 * fase7-e2e.test.js — Tes E7 skala kecil (n = 6, d = 8): matriks konfusi benar dan dua jalur verifikasi sepakat.
 * Uji penuh (1.200 kredensial × 3 skenario) hanya lewat `npm run bench:e7` di laptop peneliti.
 */

const { expect } = require("chai"); // pernyataan tes
const hre = require("hardhat"); // jaringan lokal
const { BrowserProvider } = require("ethers"); // provider tanpa cache
const { jalankanSkenario } = require("../src/bench/e2e"); // fungsi yang diuji

describe("FASE 7 — E7 uji menyeluruh (skala kecil)", function () { // kelompok tes
  this.timeout(600000); // beri waktu
  it("kredensial sah diterima (TP), yang dicabut tidak dapat dibuktikan (TN), tanpa FP/FN, dua jalur sepakat", async function () { // matriks
    const provider = new BrowserProvider(hre.network.provider, undefined, { cacheTimeout: -1 }); // provider
    const r = await jalankanSkenario({ provider, n: 6, persen: 0.34, depth: 8 }); // 2 dari 6 dicabut
    expect(r.dicabut).to.equal(2); // jumlah dicabut
    expect(r.TP).to.equal(4); // semua sah diterima
    expect(r.TN).to.equal(2); // semua dicabut tidak lolos
    expect(r.FP + r.FN).to.equal(0); // tanpa kesalahan
    expect(r.tidakSepakat).to.equal(0); // off-chain dan check() sepakat
    expect(r.waktuTotalMs.n).to.equal(4); // waktu hanya dari yang sah
  }); // akhir it
}); // akhir describe
