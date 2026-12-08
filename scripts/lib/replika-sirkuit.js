/**
 * replika-sirkuit.js — Replika JavaScript dari tiga aturan sirkuit NonRevocation, untuk peragaan fase 1.
 *
 * Tujuan: menunjukkan DARI MANA hasil setiap langkah peragaan berasal. Sirkuit sebenarnya (.wasm)
 * adalah kotak tertutup yang hanya menjawab "diterima" atau "ditolak". Berkas ini menghitung ulang,
 * dengan fungsi hash yang sama (Poseidon) dan urutan yang sama dengan circomlib, nilai-nilai antara
 * yang dihitung sirkuit: C′, nilai ujung lintasan, simpul demi simpul sampai root′, dan ctx².
 * Peragaan lalu mencocokkan hasil replika ini dengan jawaban sirkuit (dan dengan isi witness).
 *
 * Sumber aturan yang direplikasi:
 *   - circuits/nonRevocation.circom (Constraint 1, 2, 3)
 *   - node_modules/circomlib/circuits/smt/smtverifier.circom, smtverifierlevel.circom, smtverifiersm.circom
 *
 * Berkas ini TIDAK dipakai oleh sistem; hanya oleh peragaan. Nilai s dan h tidak pernah dikembalikan
 * ke pemanggil (aturan proyek: s dan h tidak boleh dicatat di keluaran).
 */

const fs = require("fs"); // membaca berkas .circom untuk pelacakan galat
const path = require("path"); // menyusun alamat berkas
const { poseidonHash, FIELD_P, ROOT } = require("../../src/common"); // Poseidon, orde field BN254, folder utama proyek

/** Reduksi ke rentang 0 <= x < FIELD_P (aritmetika field, seperti di sirkuit). */
const mod = (x) => ((x % FIELD_P) + FIELD_P) % FIELD_P; // sisa bagi yang selalu non-negatif

/** Hash daun SMT: Hash1(key, value) = Poseidon(key, value, 1) (smthash_poseidon.circom). */
const hashDaun = (key, value) => poseidonHash([BigInt(key), BigInt(value), 1n]); // hash sebuah daun

/** Hash simpul dalam SMT: Hash2(kiri, kanan) = Poseidon(kiri, kanan). */
const hashSimpul = (kiri, kanan) => poseidonHash([BigInt(kiri), BigInt(kanan)]); // hash dua anak menjadi satu simpul

/** Bit ke-i (dari bit terkecil) sebuah kunci: 0 = belok kiri, 1 = belok kanan (Num2Bits di smtverifier.circom baris 108). */
const bitKunci = (key, i) => Number((BigInt(key) >> BigInt(i)) & 1n); // geser lalu ambil bit terendah

/**
 * Panjang lintasan: tingkat tempat ujung berada = indeks sibling bukan nol terdalam + 1
 * (aturan SMTLevIns di smtlevins.circom). Bila semua sibling nol, ujung ada di akar (panjang 0).
 */
function panjangLintasan(siblings) { // menghitung tingkat ujung lintasan
  let terdalam = -1; // belum ada sibling bukan nol
  siblings.forEach((s, i) => { if (BigInt(s) !== 0n) terdalam = i; }); // catat indeks bukan nol yang paling dalam
  return terdalam + 1; // ujung berada satu tingkat di bawahnya
}

/**
 * Aturan 1: C′ = Poseidon(credId, issuerId, schemaId, Poseidon(s)). Nilai h dihitung di dalam fungsi
 * ini dan TIDAK dikembalikan.
 */
async function hitungCPrime({ credId, issuerId, schemaId, s }) { // menghitung ulang C dari atribut dan rahasia
  const h = await poseidonHash([BigInt(s)]); // h = Poseidon(s), hanya dipakai di sini
  return poseidonHash([BigInt(credId), BigInt(issuerId), BigInt(schemaId), h]); // C′ (Persamaan 3.1)
}

/** Nilai ujung lintasan: (1 − isOld0) × Hash1(oldKey, oldValue) (smtverifierlevel.circom baris 68–70). */
async function nilaiUjung({ oldKey, oldValue, isOld0 }) { // nilai simpul di ujung lintasan
  const daun = await hashDaun(oldKey, oldValue); // Hash1 daun lain (old1leaf)
  return mod((1n - BigInt(isOld0)) * daun); // dikali status st_iold = 1 − isOld0
}

/**
 * Naik dari ujung ke akar. Pada tiap tingkat i (dari yang terdalam), bit kunci menentukan urutan:
 * bit 0 → Hash2(simpul, sibling); bit 1 → Hash2(sibling, simpul) (Switcher di smtverifierlevel.circom).
 * @returns {{root: bigint, langkah: object[]}} root′ dan jejak tiap tingkat
 */
async function naikKeAkar(key, ujung, siblings) { // menghitung root′ dari ujung dan siblings
  const k = panjangLintasan(siblings); // tingkat ujung
  let simpul = BigInt(ujung); // mulai dari nilai ujung
  const langkah = []; // jejak perhitungan
  for (let i = k - 1; i >= 0; i--) { // dari tingkat terdalam naik ke akar
    const bit = bitKunci(key, i); // arah belok pada tingkat ini
    const sib = BigInt(siblings[i]); // saudara pada tingkat ini
    const hasil = bit === 0 ? await hashSimpul(simpul, sib) : await hashSimpul(sib, simpul); // urutan sesuai bit
    langkah.push({ tingkat: i, bit, sibling: sib, hasil }); // catat langkah ini
    simpul = hasil; // naik satu tingkat
  }
  return { root: simpul, langkah }; // root′ dan jejaknya
}

/** Pemeriksaan keysOk (smtverifier.circom baris 117–128): bernilai 1 bila isOld0 = 0 dan oldKey sama dengan key. */
function keysOk({ oldKey, key, isOld0 }) { // harus 0 agar sirkuit menerima
  return mod((1n - BigInt(isOld0)) * (BigInt(oldKey) === BigInt(key) ? 1n : 0n)); // fnc = 1 pada mode non-inklusi
}

/** Aturan 3: ctxSquared = ctx × ctx (nonRevocation.circom baris 86). */
const ctxKuadrat = (ctx) => mod(BigInt(ctx) * BigInt(ctx)); // kuadrat di dalam field

/**
 * Mengevaluasi tiga aturan untuk satu input sirkuit (format buildCircuitInput) dan mengembalikan
 * semua nilai antara. Tidak ada nilai yang melempar galat: kegagalan aturan hanya tampak sebagai sama = false.
 */
async function evaluasi(input) { // menghitung ulang aturan 1, 2, 3 untuk satu input
  const cPrime = await hitungCPrime(input); // aturan 1
  const ujung = await nilaiUjung(input); // nilai ujung lintasan
  const { root: rootPrime, langkah } = await naikKeAkar(input.C, ujung, input.siblings); // aturan 2: naik ke akar
  const kok = keysOk({ oldKey: input.oldKey, key: input.C, isOld0: input.isOld0 }); // pemeriksaan oldKey ≠ key
  const sq = ctxKuadrat(input.ctx); // aturan 3
  return { // semua nilai antara dan keputusan tiap aturan
    cPrime, // C′ hasil hitung ulang
    aturan1: cPrime === BigInt(input.C), // C′ === C ?
    ujung, // nilai ujung lintasan
    langkah, // jejak naik ke akar
    panjang: panjangLintasan(input.siblings), // tingkat ujung
    rootPrime, // root′ hasil hitung ulang
    aturan2Root: rootPrime === BigInt(input.root), // root′ === root ?
    keysOk: kok, // harus 0
    aturan2Kunci: kok === 0n, // oldKey tidak boleh sama dengan C bila isOld0 = 0
    ctxKuadrat: sq, // ctx × ctx
  };
}

/* ---------- pelacak galat sirkuit: dari pesan galat ke baris kode sumber ---------- */

/** Mengumpulkan semua berkas .circom di bawah satu folder (rekursif). */
function daftarCircom(folder, hasil = []) { // menelusuri folder
  if (!fs.existsSync(folder)) return hasil; // folder tidak ada: lewati
  for (const nama of fs.readdirSync(folder)) { // setiap isi folder
    const p = path.join(folder, nama); // alamat lengkap
    if (fs.statSync(p).isDirectory()) daftarCircom(p, hasil); // masuk subfolder
    else if (nama.endsWith(".circom")) hasil.push(p); // simpan berkas .circom
  }
  return hasil; // daftar berkas
}

let petaCache = null; // peta nama template → berkas (dibuat sekali)

/** Peta nama template → alamat berkas. Folder circuits/ didahulukan di atas circomlib. */
function petaTemplate() { // membangun peta template
  if (petaCache) return petaCache; // sudah pernah dibuat
  petaCache = new Map(); // peta kosong
  const folder = [path.join(ROOT, "circuits"), path.join(ROOT, "node_modules", "circomlib", "circuits")]; // urutan prioritas
  for (const f of folder) { // setiap folder sumber
    for (const berkas of daftarCircom(f)) { // setiap berkas .circom
      const teks = fs.readFileSync(berkas, "utf8"); // isi berkas
      for (const m of teks.matchAll(/template\s+(\w+)\s*\(/g)) { // setiap deklarasi template
        if (!petaCache.has(m[1])) petaCache.set(m[1], berkas); // simpan bila belum ada (prioritas pertama menang)
      }
    }
  }
  return petaCache; // peta siap
}

/**
 * Mengubah pesan galat pembangkit witness menjadi daftar bingkai {template, berkas, baris, kode}.
 * Contoh pesan: "Assert Failed. Error in template NonRevocation_300 line: 60".
 */
function lacakGalat(pesan) { // pelacak galat
  const peta = petaTemplate(); // peta template → berkas
  const bingkai = []; // hasil
  for (const m of String(pesan).matchAll(/Error in template (\w+?)_\d+ line: (\d+)/g)) { // setiap bingkai tumpukan
    const berkas = peta.get(m[1]); // cari berkas template ini
    const baris = Number(m[2]); // nomor baris
    let kode = "(sumber tidak ditemukan)"; // isi baris
    if (berkas) kode = fs.readFileSync(berkas, "utf8").split(/\r?\n/)[baris - 1].trim(); // ambil teks baris itu
    bingkai.push({ template: m[1], berkas: berkas ? path.relative(ROOT, berkas) : "?", baris, kode }); // simpan bingkai
  }
  return bingkai; // daftar bingkai, dari yang terdalam ke terluar
}

module.exports = { // fungsi yang dipakai peragaan
  mod, hashDaun, hashSimpul, bitKunci, panjangLintasan, hitungCPrime, nilaiUjung, naikKeAkar, keysOk, ctxKuadrat, evaluasi, lacakGalat,
};
