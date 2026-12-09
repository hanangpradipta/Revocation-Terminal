/**
 * fase6-functional.test.js — Tes FASE 6: uji fungsional F1–F10 (Bab III Tabel 3.7) → H3.
 *
 * Logika setiap skenario ada di src/scenarios/functional.js; tes ini menjalankannya
 * satu per satu dan mencatat hasilnya.
 *
 * Lingkungan: data LENGKAP (issuer 1: 1.000 ijazah, 100 dicabut; issuer 2: 200 sertifikat).
 * Keluaran: results/fase6-functional.csv dan results/fase6-functional.json (keputusan H3).
 * Jalankan:  npm run test:fase6
 */

const fs = require("fs"); // menulis hasil
const path = require("path"); // menyusun alamat berkas
const { expect } = require("chai"); // pernyataan tes
const hre = require("hardhat"); // lingkungan Hardhat: jaringan lokal
const { ethers } = require("ethers"); // ethers.js: provider
const { ROOT } = require("../src/common");  // folder utama proyek (untuk menulis results/)
const { createScenarioEnv, runFunctional, FUNCTIONAL } = require("../src/scenarios"); // lingkungan + skenario F1–F10
const { MODES } = require("../src/scenarios/functional"); // ["eth_call", "offchain"]

describe("FASE 6 — Uji fungsional F1–F10 (H3)", function () {  // kelompok tes F1–F10
  let env; // lingkungan berisi data sintetis lengkap
  const rows = []; // hasil setiap skenario

  before(async function () { // SEKALI sebelum semua skenario
    env = await createScenarioEnv({ provider: new ethers.BrowserProvider(hre.network.provider, undefined, { cacheTimeout: -1 }), // jaringan lokal; cache dimatikan agar pembacaan setelah transaksi tidak basi
      size: "full" });  // ukuran data lengkap
    expect(env.uni.summary().credentials.filter((c) => c.status === "dicabut")).to.have.length(100); // pastikan 100 ijazah sintetis dicabut
  });  // penutup blok

  after(async function () { // SEKALI setelah semua skenario: tulis hasil
    await env.sys.stop();  // matikan server issuer
    const header = ["code", "scenario", "expected", ...MODES, "sesuai"];  // kolom berkas CSV
    const csv = [header.join(",")].concat(rows.map((r) => header.map((k) => `"${String(r[k] ?? "")}"`).join(",")));  // susun baris CSV dari hasil
    fs.mkdirSync(path.join(ROOT, "results"), { recursive: true });  // pastikan folder results/ ada
    fs.writeFileSync(path.join(ROOT, "results", "fase6-functional.csv"), csv.join("\n") + "\n");  // tulis hasil CSV
    const h3 = ["F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9"].every((c) => rows.some((r) => r.code === c && r.sesuai === "ya")); // H3 diterima bila F1–F9 semuanya sesuai
    fs.writeFileSync(  // tulis hasil JSON
      path.join(ROOT, "results", "fase6-functional.json"),  // alamat berkas JSON
      JSON.stringify({ generatedAt: new Date().toISOString(), rows, H3: h3 ? "DITERIMA" : "DITOLAK" }, null, 2) + "\n"  // isi JSON: waktu, baris hasil, keputusan H3
    );  // akhir pemanggilan tulis
  });  // penutup blok

  for (const code of Object.keys(FUNCTIONAL)) { // satu tes per skenario F1–F10
    it(`${code}: ${FUNCTIONAL[code].title} -> ${FUNCTIONAL[code].expected}`, async function () {  // satu tes per skenario
      const r = await runFunctional(code, env); // jalankan skenario
      rows.push({ code, scenario: r.title, expected: r.expected, ...r.results, sesuai: r.passed ? "ya" : "TIDAK" });  // catat hasil skenario
      expect(r.results, `${code}: hasil tidak sesuai harapan`).to.deep.equal({ eth_call: r.expected, offchain: r.expected }); // kedua jalur = harapan
    });  // penutup blok
  }  // penutup blok
});  // penutup blok
