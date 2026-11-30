/**
 * paths.js — Lokasi dan konstanta dasar proyek.
 *
 * FASE 0 menyediakan konstanta dasar. FASE 1 menambah circuitPaths(depth) yang menunjuk ke
 * hasil kompilasi sirkuit (build/circuits/...). FASE 2 menambah lokasi berkas ptau, kunci
 * trusted setup (zkey, verification key), dan kontrak Verifier. Dengan menaruh semua lokasi
 * di satu tempat, skrip dan tes tidak perlu menulis ulang path secara manual.
 *
 *   build/circuits/d32/nonRevocation_d32.r1cs            sistem constraint (R1CS)
 *   build/circuits/d32/nonRevocation_d32.sym             tabel nama sinyal
 *   build/circuits/d32/nonRevocation_d32_js/...wasm      pembangkit witness
 *   build/keys/d32/nonRevocation_d32_final.zkey          proving key Groth16 (fase 2)
 *   build/keys/d32/verification_key.json                 verification key (fase 2)
 *   build/ptau/powersOfTau28_hez_final_16.ptau           powers of tau fase 1 (diunduh, tidak di-commit)
 *   contracts/verifiers/Verifier_d32.sol                 kontrak Verifier hasil snarkjs (fase 2)
 */

const path = require("path"); // pustaka bawaan Node.js untuk menyusun alamat berkas lintas sistem operasi

/** Folder akar repositori. */
const ROOT = path.resolve(__dirname, "..", ".."); // __dirname = src/common → naik dua tingkat = folder utama proyek

/** Empat kedalaman pohon yang diuji (Bab III 3.3.2, Tabel 3.9). */
const DEPTHS = [8, 16, 24, 32]; // d = 8 sampai 32: kapasitas pohon 2^8 … 2^32 daun

/** Kedalaman konfigurasi utama (Bab III 3.3.2). */
const MAIN_DEPTH = 32; // dipakai demonstrasi dan skenario uji

/** Berkas powers of tau 2^16 yang dirujuk dokumentasi snarkjs (Bab III 3.3.6). */
const PTAU_FILE = path.join(ROOT, "build", "ptau", "powersOfTau28_hez_final_16.ptau"); // hasil seremoni trusted setup fase 1 (publik, diunduh, tidak di-commit)

/**
 * Mengembalikan semua path milik satu kedalaman pohon (fase 1 dan fase 2).
 * @param {number} depth kedalaman d
 */
function circuitPaths(depth) { // lokasi berkas build satu kedalaman
  const name = `nonRevocation_d${depth}`; // nama dasar berkas, mis. "nonRevocation_d32"
  const circuitDir = path.join(ROOT, "build", "circuits", `d${depth}`); // folder hasil kompilasi sirkuit
  const keyDir = path.join(ROOT, "build", "keys", `d${depth}`); // folder kunci hasil trusted setup (fase 2)
  return { // daftar lokasi
    name, // nama dasar
    mainCircom: path.join(ROOT, "circuits", "main", `${name}.circom`), // berkas "main" yang memanggil NonRevocation(depth)
    circuitDir, // folder hasil kompilasi
    r1cs: path.join(circuitDir, `${name}.r1cs`), // sistem constraint R1CS (dipakai trusted setup di fase 2)
    sym: path.join(circuitDir, `${name}.sym`), // tabel nama sinyal (untuk debugging)
    wasm: path.join(circuitDir, `${name}_js`, `${name}.wasm`), // program WASM penghitung witness (dipakai holder saat membuat bukti)
    keyDir, // folder kunci
    zkey0: path.join(keyDir, `${name}_0000.zkey`), // zkey awal setup fase 2 (berkas antara, dihapus setelah setup)
    zkey1: path.join(keyDir, `${name}_0001.zkey`), // zkey setelah satu kontribusi (berkas antara, dihapus setelah setup)
    zkeyFinal: path.join(keyDir, `${name}_final.zkey`), // PROVING KEY final (dipakai holder membuat bukti)
    vkey: path.join(keyDir, "verification_key.json"), // VERIFICATION KEY (dipakai verifier off-chain)
    verifierSol: path.join(ROOT, "contracts", "verifiers", `Verifier_d${depth}.sol`), // kontrak Solidity pemeriksa bukti (dibuat snarkjs)
    verifierContractName: `Groth16Verifier_d${depth}`, // nama kontrak di dalam berkas .sol tersebut
  };
}

module.exports = { ROOT, DEPTHS, MAIN_DEPTH, PTAU_FILE, circuitPaths }; // nilai/fungsi yang boleh dipakai file lain
