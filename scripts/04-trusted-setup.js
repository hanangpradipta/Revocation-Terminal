/**
 * 04-trusted-setup.js — FASE 2: trusted setup Groth16 fase 2 untuk 4 kedalaman.
 *
 * Rujukan: Bab III 3.3.6.
 *   Fase 1 : berkas powers of tau publik 2^16 (scripts/03-download-ptau.js).
 *   Fase 2 : dilakukan lokal untuk SETIAP kedalaman pohon, dengan SATU kontribusi dan
 *            SATU random beacon.
 *
 * Untuk setiap kedalaman d, skrip menjalankan perintah snarkjs berikut (sama seperti di
 * dokumentasi snarkjs, sehingga mudah dicocokkan):
 *   1. groth16 setup          r1cs + ptau            -> _0000.zkey
 *   2. zkey contribute        _0000.zkey             -> _0001.zkey  (entropi acak)
 *   3. zkey beacon            _0001.zkey             -> _final.zkey (random beacon)
 *   4. zkey verify            r1cs + ptau + _final   -> memastikan zkey sah
 *   5. zkey export verificationkey  -> verification_key.json  (dipakai verifier off-chain)
 *   6. zkey export solidityverifier -> contracts/verifiers/Verifier_d{d}.sol (on-chain)
 *   7. Menghapus zkey antara (_0000, _0001) dan mencatat hash berkas hasil.
 *
 * Catatan keamanan (Bab III 3.3.6, Bab II 2.5):
 *   Entropi kontribusi dibangkitkan acak dan TIDAK disimpan di mana pun ("toxic waste"
 *   dibuang). Karena fase 2 hanya berisi kontribusi peneliti, jaminan keamanan setup
 *   prototipe ini bersifat asumtif.
 *
 * PERHATIAN: jangan dijalankan tanpa alasan. Kunci baru membuat tes hash fase 2 gagal dan
 * kontrak Verifier berubah. Kunci hasil setup resmi sudah ada di build/keys/.
 *
 * Cara menjalankan:  npm run setup:groth16
 * (butuh hasil npm run circuit:compile, yaitu build/circuits/, dan npm run ptau:download)
 */

const fs = require("fs"); // membaca, menulis, dan menghapus berkas
const path = require("path"); // menyusun alamat berkas
const crypto = require("crypto"); // entropi acak dan hash SHA-256
const { execFileSync } = require("child_process"); // menjalankan snarkjs versi baris perintah
const { ROOT, DEPTHS, PTAU_FILE, circuitPaths } = require("../src/common/paths"); // lokasi berkas
const { sha256Berkas } = require("../src/common/berkas"); // hash berkas yang tahan perbedaan CRLF/LF

/** Lokasi program baris perintah snarkjs di node_modules. */
const SNARKJS_CLI = path.join(ROOT, "node_modules", "snarkjs", "build", "cli.cjs"); // berkas yang dijalankan Node.js

/**
 * Nilai random beacon. Pada seremoni sungguhan, beacon diambil dari sumber publik yang
 * tidak dapat diprediksi (misalnya hash blok di masa depan). Pada prototipe ini beacon
 * ditetapkan sebagai SHA-256 dari teks yang terdokumentasi agar dapat diperiksa ulang.
 * Eksponen 10 berarti hash beacon diiterasi 2^10 kali.
 */
const BEACON_LABEL = "revocation-terminal/beacon/20261130"; // teks sumber beacon (terdokumentasi)
const BEACON_HEX = crypto.createHash("sha256").update(BEACON_LABEL).digest("hex"); // nilai beacon heksadesimal
const BEACON_ITER_EXP = "10"; // beacon diiterasi 2^10 kali

/** Menjalankan satu perintah snarkjs dan menampilkan keluarannya. */
function snarkjs(args) { // membungkus pemanggilan snarkjs CLI
  execFileSync(process.execPath, [SNARKJS_CLI, ...args], { stdio: "inherit" }); // process.execPath = program node yang sedang berjalan
}

/** Hash SHA-256 sebuah berkas, untuk dicatat di results/fase2-setup.json (berkas teks dinormalkan ke LF). */
function sha256File(file) { // hash berkas
  return sha256Berkas(file); // berkas teks (.sol, .json) di-hash setelah CRLF → LF; berkas biner apa adanya
}

/** Menjalankan seluruh langkah setup untuk satu kedalaman; mengembalikan catatan hash. */
function setupDepth(depth) { // setup satu kedalaman
  const p = circuitPaths(depth); // semua lokasi berkas untuk kedalaman ini
  if (!fs.existsSync(p.r1cs)) throw new Error(`R1CS d=${depth} belum ada. Jalankan npm run circuit:compile`); // sirkuit harus sudah dikompilasi
  fs.mkdirSync(p.keyDir, { recursive: true }); // folder kunci
  fs.mkdirSync(path.dirname(p.verifierSol), { recursive: true }); // folder kontrak Verifier

  console.log(`\n=== Trusted setup fase 2, d = ${depth} ===`); // tampilkan kemajuan
  // Langkah 1: zkey awal dari R1CS dan ptau.
  snarkjs(["groth16", "setup", p.r1cs, PTAU_FILE, p.zkey0]); // membuat _0000.zkey

  // Langkah 2: satu kontribusi dengan entropi acak (tidak disimpan).
  const entropy = crypto.randomBytes(32).toString("hex"); // "toxic waste": hilang setelah fungsi selesai
  snarkjs(["zkey", "contribute", p.zkey0, p.zkey1, `--name=Kontribusi peneliti d${depth}`, `-e=${entropy}`]); // membuat _0001.zkey

  // Langkah 3: satu random beacon.
  snarkjs(["zkey", "beacon", p.zkey1, p.zkeyFinal, BEACON_HEX, BEACON_ITER_EXP, `-n=Random beacon d${depth}`]); // membuat _final.zkey

  // Langkah 4: verifikasi bahwa zkey akhir konsisten dengan R1CS dan ptau.
  snarkjs(["zkey", "verify", p.r1cs, PTAU_FILE, p.zkeyFinal]); // mencetak "ZKey Ok!" bila sah

  // Langkah 5: ekspor verification key (JSON) untuk verifikasi off-chain.
  snarkjs(["zkey", "export", "verificationkey", p.zkeyFinal, p.vkey]); // membuat verification_key.json

  // Langkah 6: ekspor kontrak Verifier Solidity. Nama kontrak diganti menjadi
  // Groth16Verifier_d{d} agar keempat kontrak tidak bertabrakan nama di Hardhat.
  snarkjs(["zkey", "export", "solidityverifier", p.zkeyFinal, p.verifierSol]); // membuat Verifier_d{d}.sol
  const sol = fs.readFileSync(p.verifierSol, "utf8"); // baca kontrak hasil snarkjs
  const header = // komentar yang ditambahkan di atas kontrak hasil snarkjs
    `// Kontrak ini DIBUAT OTOMATIS oleh scripts/04-trusted-setup.js (snarkjs zkey export solidityverifier).\n` + // asal kontrak
    `// Fungsinya: memverifikasi bukti Groth16 untuk sirkuit NonRevocation(${depth}) memakai precompile pairing.\n` + // fungsi kontrak
    `// Jangan diedit manual; jalankan ulang trusted setup bila sirkuit berubah.\n`; // peringatan
  fs.writeFileSync(p.verifierSol, header + sol.replace("contract Groth16Verifier", `contract ${p.verifierContractName}`)); // ganti nama kontrak dan tulis ulang

  // Langkah 7: hapus zkey antara, catat hash dan ukuran berkas hasil.
  fs.rmSync(p.zkey0, { force: true }); // hapus _0000.zkey
  fs.rmSync(p.zkey1, { force: true }); // hapus _0001.zkey
  return { // catatan hash: dicek ulang oleh test/fase2-setup.test.js
    depth, // kedalaman pohon
    r1cs: { file: path.relative(ROOT, p.r1cs), sha256: sha256File(p.r1cs) }, // sirkuit yang dipakai (kunci hanya sah untuk r1cs ini)
    zkey: { file: path.relative(ROOT, p.zkeyFinal), bytes: fs.statSync(p.zkeyFinal).size, sha256: sha256File(p.zkeyFinal) }, // proving key
    vkey: { file: path.relative(ROOT, p.vkey), bytes: fs.statSync(p.vkey).size, sha256: sha256File(p.vkey) }, // verification key
    verifierSol: { file: path.relative(ROOT, p.verifierSol), sha256: sha256File(p.verifierSol) }, // kontrak Verifier
  };
}

function main() { // fungsi utama: setup untuk semua kedalaman
  if (!fs.existsSync(PTAU_FILE)) throw new Error("Berkas ptau belum ada. Jalankan npm run ptau:download"); // fase 1 setup harus ada
  const results = DEPTHS.map(setupDepth); // jalankan setup untuk d = 8, 16, 24, 32
  const out = { // catatan resmi setup
    generatedAt: new Date().toISOString(), // waktu pembuatan
    ptau: { file: path.relative(ROOT, PTAU_FILE), sha256: sha256File(PTAU_FILE) }, // berkas powers of tau yang dipakai
    beacon: { label: BEACON_LABEL, hex: BEACON_HEX, iterationsExp: Number(BEACON_ITER_EXP) }, // nilai beacon
    contributions: 1, // satu kontribusi peneliti + satu beacon
    results, // catatan hash per kedalaman
  };
  fs.mkdirSync(path.join(ROOT, "results"), { recursive: true }); // pastikan folder results ada
  fs.writeFileSync(path.join(ROOT, "results", "fase2-setup.json"), JSON.stringify(out, null, 2) + "\n"); // simpan catatan resmi setup
  console.log("\nRingkasan berkas hasil setup:"); // judul ringkasan
  console.table(results.map((r) => ({ depth: r.depth, zkeyBytes: r.zkey.bytes, vkeyBytes: r.vkey.bytes }))); // tabel ukuran kunci
  console.log("Hasil disimpan di results/fase2-setup.json"); // tampilkan lokasi catatan
}

main(); // jalankan
