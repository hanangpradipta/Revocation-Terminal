/**
 * fase6-lintasan-holder.test.js — Tes TAMBAHAN fase 6 (keputusan 6a, MENUNGGU PERSETUJUAN, bukan bagian Bab III):
 * seberapa banyak yang dipelajari HOLDER SAH dari lintasan non-inklusi miliknya sendiri?
 *
 * Latar belakang: bila jalur C berakhir di daun lain (isOld0 = 0), lintasan memuat oldKey dan oldValue daun itu.
 * Daun itu bisa daun genesis (publik) atau commitment C milik kredensial yang SUDAH DICABUT.
 * Uji P1–P5 tidak mencakup ini karena penyerangnya pengamat, verifier, atau kolusi, bukan holder sah.
 *
 * Tes ini MENGUKUR (tidak menilai lolos/gagal atas kebocoran): satu holder menerbitkan banyak kredensial,
 * mengambil lintasan masing-masing, lalu dihitung berapa nilai C milik kredensial dicabut yang terlihat.
 * Yang dipastikan hanya konsistensi: setiap oldKey adalah genesis atau C kredensial dicabut (tidak ada nilai lain).
 * Hasil ditulis ke results/fase6-lintasan-holder.json sebagai dasar kalimat keterbatasan Bab IV.
 *
 * Jalankan:  npm run test:fase6
 */

const fs = require("fs"); // menulis hasil pengukuran
const path = require("path"); // menyusun alamat berkas
const { expect } = require("chai"); // pernyataan tes
const hre = require("hardhat"); // lingkungan Hardhat: jaringan lokal
const { ethers } = require("ethers"); // ethers.js: provider
const { ROOT } = require("../src/common"); // folder utama proyek
const { getGenesisKey } = require("../src/common/revocationTree"); // key daun genesis (keputusan 1a)
const { createScenarioEnv } = require("../src/scenarios"); // lingkungan dengan data sintetis lengkap
const { SAMPLE_SUBJECTS } = require("../src/app/system"); // atribut contoh

describe("FASE 6 — TAMBAHAN 6a: yang dipelajari holder sah dari lintasannya sendiri", function () { // kelompok tes tambahan
  this.timeout(600000); // penerbitan puluhan kredensial dan data lengkap: beri waktu panjang
  const JUMLAH = 30; // jumlah kredensial tambahan yang diminta satu holder
  let env; // lingkungan berisi 1.000 ijazah sintetis dengan 100 dicabut
  let hasil; // hasil pengukuran

  before(async function () { // satu kali: siapkan lingkungan lalu ukur
    env = await createScenarioEnv({ provider: new ethers.BrowserProvider(hre.network.provider, undefined, { cacheTimeout: -1 }), size: "full" }); // data lengkap
    const genesis = (await getGenesisKey()).toString(); // key daun genesis
    const dicabut = new Set([...env.uni.records.values()].filter((r) => r.status === "dicabut").map((r) => r.C)); // C semua kredensial dicabut di issuer 1
    const daftar = [env.creds.ijazahAndi]; // satu kredensial yang sudah ada
    for (let i = 0; i < JUMLAH - 1; i++) daftar.push(await env.sys.issueTo(env.andi, env.uni, { ...SAMPLE_SUBJECTS.ijazah(env.andi.name), nomorIndukMahasiswa: `99${i}`, nomorIjazah: `FIK/2026/9${String(i).padStart(5, "0")}` })); // holder yang sama menerbitkan kredensial baru
    await env.andi.syncPaths(); // ambil lintasan semua kredensial
    const klas = { kosong: 0, genesis: 0, dicabut: 0, lain: 0 }; // jenis ujung lintasan
    const terlihat = new Set(); // nilai C dicabut yang berhasil dilihat holder
    for (const c of daftar) { // setiap kredensial milik holder
      const p = c.path; // lintasan non-inklusi miliknya
      if (p.isOld0 === "1") klas.kosong++; // ujung lintasan kosong: tidak ada daun lain terlihat
      else if (p.oldKey === genesis) klas.genesis++; // daun genesis: publik
      else if (dicabut.has(p.oldKey)) { klas.dicabut++; terlihat.add(p.oldKey); } // C milik kredensial dicabut
      else klas.lain++; // nilai tak dikenal (tidak diharapkan)
    }
    hasil = { kredensialDiminta: daftar.length, dicabutDiIssuer: dicabut.size, ujungLintasan: klas, nilaiCDicabutTerlihat: terlihat.size }; // ringkasan
    fs.mkdirSync(path.join(ROOT, "results"), { recursive: true }); // pastikan folder ada
    fs.writeFileSync(path.join(ROOT, "results", "fase6-lintasan-holder.json"), JSON.stringify({ generatedAt: new Date().toISOString(), keputusan: "6a (tambahan, menunggu persetujuan)", ...hasil }, null, 2) + "\n"); // simpan sebagai hasil terukur
  });

  after(async function () { await env.sys.stop(); }); // matikan server issuer

  it("setiap ujung lintasan adalah posisi kosong, daun genesis, atau C milik kredensial dicabut (tidak ada nilai lain)", function () { // konsistensi
    expect(hasil.ujungLintasan.lain).to.equal(0); // tidak ada oldKey yang tak dikenal
    const { kosong, genesis, dicabut } = hasil.ujungLintasan; // jumlah per jenis
    expect(kosong + genesis + dicabut).to.equal(hasil.kredensialDiminta); // setiap lintasan terklasifikasi
  });

  it("PENGUKURAN: holder yang meminta banyak kredensial dapat melihat sebagian nilai C milik kredensial dicabut", function () { // temuan terukur
    console.log(`      ${hasil.kredensialDiminta} lintasan → ujung: ${JSON.stringify(hasil.ujungLintasan)}; nilai C dicabut terlihat: ${hasil.nilaiCDicabutTerlihat} dari ${hasil.dicabutDiIssuer}`); // cetak angka terukur
    expect(hasil.nilaiCDicabutTerlihat).to.equal(hasil.ujungLintasan.dicabut > 0 ? hasil.nilaiCDicabutTerlihat : 0); // konsisten dengan klasifikasi
    expect(hasil.nilaiCDicabutTerlihat).to.be.at.most(hasil.ujungLintasan.dicabut); // satu lintasan memperlihatkan paling banyak satu nilai
  });
});
