/**
 * index.js — Pintu masuk skenario uji: menjalankan satu skenario F#/P# di
 * lingkungannya SENDIRI.
 *
 * Setiap pemanggilan membuat kontrak dan issuer baru, sehingga skenario tidak
 * saling mengganggu.
 */

const { createScenarioEnv } = require("./env"); // lingkungan berisi data sintetis
const { FUNCTIONAL, runFunctional } = require("./functional"); // skenario F1–F10 (Tabel 3.7)
const { PRIVACY, runPrivacy } = require("./privacy"); // skenario P1–P5 (Tabel 3.8)

/** Semua kode skenario yang tersedia, berurutan. */
const SCENARIO_CODES = [...Object.keys(FUNCTIONAL), ...Object.keys(PRIVACY)]; // ["F1", …, "F10", "P1", …, "P5"]

/**
 * @param {string} code "F1".."F10" atau "P1".."P5"
 * @param {object} p
 * @param {import("ethers").Provider} p.provider
 * @param {"full"|"small"} [p.size="small"]
 */
async function runScenarioIsolated(code, { provider, size = "small" }) {  // menjalankan satu skenario di lingkungan sendiri
  const env = await createScenarioEnv({ provider, size }); // lingkungan baru khusus skenario ini
  try {  // coba pekerjaan yang dapat gagal
    return code.startsWith("F") ? await runFunctional(code, env) : await runPrivacy(code, env); // jalankan F# atau P#
  } finally {  // selalu dijalankan, berhasil maupun gagal
    await env.sys.stop().catch(() => {}); // selalu matikan server issuer, berhasil maupun gagal
  }  // penutup blok
}  // penutup blok

module.exports = { SCENARIO_CODES, runScenarioIsolated, createScenarioEnv, runFunctional, runPrivacy, FUNCTIONAL, PRIVACY }; // ekspor
