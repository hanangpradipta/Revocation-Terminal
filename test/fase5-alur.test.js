/**
 * fase5-alur.test.js — Tes FASE 5: alur end-to-end (BPS-1 sampai BPS-4) dijalankan sebagai satu cerita.
 *
 * Yang diuji (lihat docs/fase-5-alur.md): alur lengkap menghasilkan keputusan yang diharapkan di setiap langkah,
 * tidak ada rahasia (s, h) di keluaran terminal, dan keluaran memuat bukti teknis (bukan kalimat tetap).
 * Uji resmi F1–F10 dan P1–P5 ada di fase 6.
 *
 * Jalankan:  npm run test:fase5
 */

const { expect } = require("chai"); // pernyataan tes
const hre = require("hardhat"); // jaringan lokal Hardhat
const { ethers } = require("ethers"); // ethers.js: provider
const { runAlur } = require("../scripts/fase5-alur"); // alur end-to-end (tanpa jeda Enter)

describe("FASE 5 — Alur end-to-end di terminal", function () { // kelompok tes fase 5
  this.timeout(300000); // pembuatan bukti Groth16 beberapa kali: beri waktu panjang
  const provider = new ethers.BrowserProvider(hre.network.provider, undefined, { cacheTimeout: -1 }); // jaringan lokal; cache dimatikan
  let hasil; // objek hasil alur
  let keluaran; // seluruh teks yang tercetak
  const aksiDipanggil = []; // daftar aksi yang diminta (dari → ke)

  before(async function () { // jalankan alur sekali untuk semua tes
    const baris = []; // penampung keluaran
    hasil = await runAlur({ // jalankan seluruh alur
      provider, // jaringan lokal
      cetak: (t) => baris.push(t), // tangkap keluaran
      aksi: async (dari, ke, isi) => { aksiDipanggil.push({ dari, ke, isi }); }, // catat aksi, tanpa menunggu Enter
    });
    keluaran = baris.join("\n"); // gabungkan keluaran
  });

  it("semua pemeriksaan alur sesuai harapan", function () { // ringkasan keseluruhan
    expect(hasil.semuaSesuai).to.equal(true); // semua baris ringkasan lolos
  });

  it("BPS-1: penerbitan tanpa transaksi blockchain", function () { // penerbitan di luar blockchain
    expect(hasil.penerbitanTanpaTransaksi).to.equal(true); // blok tidak bertambah
  });

  it("BPS-3: kredensial sah diterima lewat eth_call tanpa transaksi dan tanpa kontak issuer (P2, P5)", function () { // verifikasi
    expect(hasil.diterima).to.equal(true); // diterima
    expect(hasil.verifikasiTanpaTransaksi).to.equal(true); // tanpa transaksi dan tanpa log baru di issuer
  });

  it("F6: presentasi ulang ditolak", function () { // replay
    expect(hasil.replayDitolak).to.equal(true); // nonce sudah dibakar
  });

  it("P1: verifier tidak dapat mengambil lintasan (401 tanpa h dan dengan h tebakan)", function () { // pemantauan
    expect(hasil.pantauDitolak).to.equal(true); // dua-duanya ditolak
  });

  it("RQ1 dan F10: sertifikat issuer kedua diterima, yang kedaluwarsa ditolak di langkah masa berlaku", function () { // issuer kedua
    expect(hasil.sertifikatDiterima).to.equal(true); // sertifikat berlaku diterima
    expect(hasil.kedaluwarsaDitolak).to.equal(true); // sertifikat kedaluwarsa ditolak
  });

  it("F4: kredensial dicabut tidak dapat dibuktikan", function () { // pencabutan
    expect(hasil.dicabutTakBisaBukti).to.equal(true); // present gagal
  });

  it("F3 dan F1: bukti lama (root di luar jendela W = 2) ditolak, bukti baru diterima", function () { // masa toleransi
    expect(hasil.buktiLamaDitolak).to.equal(true); // bukti epoch 1 pada epoch 3
    expect(hasil.buktiBaruDiterima).to.equal(true); // bukti baru
  });

  it("P2 dan P3: blockchain hanya berisi deploy dan updateRoot; C, ctx, h, s tidak muncul; verifier tidak mengirim transaksi", function () { // pemindaian ledger
    expect(hasil.cDanCtxTidakDiChain).to.equal(true); // nol kemunculan
    expect(hasil.hanyaDeployDanUpdateRoot).to.equal(true); // hanya dua jenis transaksi
    expect(hasil.holderVerifierTanpaTransaksi).to.equal(true); // verifier tidak pernah mengirim transaksi
  });

  it("gas updateRoot tercatat sebagai gambaran: genesis > root berubah > root tetap", function () { // urutan gas
    expect(hasil.gas.genesis).to.be.greaterThan(hasil.gas.rootBerubah); // issuer baru termahal
    expect(hasil.gas.rootBerubah).to.be.greaterThan(hasil.gas.rootTetap); // root berubah lebih mahal dari tetap
  });

  it("aturan 6: nilai s dan h tidak muncul di keluaran terminal", function () { // kerahasiaan keluaran
    expect(hasil.rahasia.length).to.equal(4); // dua h dan dua s untuk Andi
    for (const r of hasil.rahasia) expect(keluaran.includes(r), "rahasia tercetak").to.equal(false); // tidak ada yang tercetak
  });

  it("gaya peragaan: keluaran memuat bukti teknis (catatan langkah verifier, pesan galat asli) dan tidak memuat angka constraint lama '20.498'", function () { // bukti nyata
    expect(keluaran).to.include("Nonce sudah pernah dipakai"); // pesan asli verifier
    expect(keluaran).to.include("Kredensial sudah dicabut: bukti non-revocation tidak dapat dibuat"); // pesan asli holder
    expect(keluaran).to.include("Root di luar jendela riwayat (W = 2)"); // pesan asli kontrak/verifier
    expect(keluaran).to.not.include("20.498"); // angka lama (sebelum perbaikan isOld0)
  });

  it("interaktif: setiap pertukaran data diawali satu aksi (dari → ke) dengan isi yang jelas", function () { // pola aksi
    expect(aksiDipanggil.length).to.equal(19); // alur memiliki tepat 19 aksi (satu per pertukaran data)
    for (const a of aksiDipanggil) { // setiap aksi
      expect(a.dari).to.be.a("string").and.not.equal(""); // pengirim terisi
      expect(a.ke).to.be.a("string").and.not.equal(""); // penerima terisi
      expect(a.isi.length).to.be.greaterThan(10); // isi menjelaskan apa yang terjadi
    }
  });
});
