/**
 * fase7-pohon.test.js — Tes E6: pohon issuer (waktu, ukuran, bangun ulang menghasilkan root sama) dan layanan lintasan HTTP.
 */

const { expect } = require("chai"); // pernyataan tes
const hre = require("hardhat"); // jaringan lokal
const { BrowserProvider } = require("ethers"); // provider tanpa cache
const { ukurPohon, ukurLayanan } = require("../src/bench/pohonIssuer"); // fungsi yang diuji

describe("FASE 7 — E6 pohon dan layanan lintasan", function () { // kelompok tes
  this.timeout(300000); // beri waktu
  it("pohon: pencabutan sesuai jadwal, bangun ulang menghasilkan root yang sama, root bukan nol", async function () { // pohon
    const r = await ukurPohon({ rate: "10%", pattern: "merata", jumlahIjazah: 1000, depth: 16 }); // semua indeks jadwal berada dalam 1.000 ijazah
    expect(r.pencabutan).to.be.greaterThan(0); // ada pencabutan
    expect(r.rootSama).to.equal(true); // bangun ulang deterministik
    expect(r.root).to.not.equal("0"); // root pohon tidak nol (daun genesis, keputusan 1a)
    expect(r.lintasan.jumlah).to.be.greaterThan(0); // lintasan diukur
    expect(r.ukuranLintasanByte).to.be.greaterThan(0); // ukuran muatan
    expect(r.pohon.nodeTersimpan).to.be.greaterThan(0); // simpul tersimpan
  }); // akhir it

  it("layanan HTTP: kredensial aktif mendapat lintasan, yang dicabut dinyatakan dicabut, tak ada galat lain", async function () { // layanan
    const provider = new BrowserProvider(hre.network.provider, undefined, { cacheTimeout: -1 }); // provider
    const r = await ukurLayanan({ provider, jumlah: 20, dicabut: 5 }); // skala kecil
    expect(r.status.lintasan).to.equal(15); // aktif
    expect(r.status.dicabut).to.equal(5); // dicabut
    expect(r.status.lain).to.equal(0); // tak ada galat
    expect(r.ms.median).to.be.greaterThan(0); // latensi terukur
  }); // akhir it
}); // akhir describe
