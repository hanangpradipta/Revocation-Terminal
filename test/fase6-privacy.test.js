/**
 * fase6-privacy.test.js — Tes FASE 6: uji privasi P1–P5 (Bab III Tabel 3.8) → H2.
 *
 * Logika setiap percobaan serangan ada di src/scenarios/privacy.js; tes ini
 * menjalankannya satu per satu dan mencatat hasilnya.
 *
 * Lingkungan: data LENGKAP. P5 mematikan layanan issuer, jadi dijalankan terakhir.
 * Keluaran: results/fase6-privacy.csv dan results/fase6-privacy.json (skor modul).
 * Jalankan:  npm run test:fase6
 */

const fs = require("fs"); // menulis hasil
const path = require("path"); // menyusun alamat berkas
const { expect } = require("chai"); // pernyataan tes
const hre = require("hardhat"); // lingkungan Hardhat: jaringan lokal
const { ethers } = require("ethers"); // ethers.js: provider
const { ROOT } = require("../src/common");  // folder utama proyek (untuk menulis results/)
const { createScenarioEnv, runPrivacy, PRIVACY } = require("../src/scenarios"); // lingkungan + skenario P1–P5

describe("FASE 6 — Uji privasi P1–P5 (H2)", function () {  // kelompok tes P1–P5
  let env; // lingkungan berisi data sintetis lengkap
  const rows = []; // hasil setiap percobaan serangan

  before(async function () {  // satu kali sebelum semua percobaan
    env = await createScenarioEnv({ provider: new ethers.BrowserProvider(hre.network.provider, undefined, { cacheTimeout: -1 }), // jaringan lokal; cache dimatikan agar pembacaan setelah transaksi tidak basi
      size: "full" });  // ukuran data lengkap
  });  // penutup blok

  after(async function () { // tulis hasil setelah semua percobaan
    await env.sys.stop().catch(() => {}); // server mungkin sudah mati karena P5
    const header = ["code", "attacker", "attempt", "passWhen", "result", "evidence"];  // kolom berkas CSV
    const csv = [header.join(",")].concat(rows.map((r) => header.map((k) => `"${String(r[k]).replace(/"/g, "'")}"`).join(",")));  // susun baris CSV dari hasil
    fs.mkdirSync(path.join(ROOT, "results"), { recursive: true });  // pastikan folder results/ ada
    fs.writeFileSync(path.join(ROOT, "results", "fase6-privacy.csv"), csv.join("\n") + "\n");  // tulis hasil CSV
    fs.writeFileSync(  // tulis hasil JSON
      path.join(ROOT, "results", "fase6-privacy.json"),  // alamat berkas JSON
      JSON.stringify({ generatedAt: new Date().toISOString(), rows, scoreModule: rows.filter((r) => r.passed).length }, null, 2) + "\n" // skor modul = jumlah P yang LOLOS
    );  // akhir pemanggilan tulis
  });  // penutup blok

  for (const code of Object.keys(PRIVACY)) { // satu tes per kriteria P1–P5
    it(`${code}: ${PRIVACY[code].passWhen} (${PRIVACY[code].attacker})`, async function () {  // satu tes per kriteria
      const r = await runPrivacy(code, env); // jalankan percobaan serangan
      rows.push(r);  // catat hasil percobaan
      expect(r.passed, `${code} gagal: ${r.evidence}`).to.equal(true); // serangan harus gagal
    });  // penutup blok
  }  // penutup blok
});  // penutup blok
