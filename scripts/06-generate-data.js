/**
 * 06-generate-data.js — FASE 6: membangkitkan data sintetis (Bab III 3.4, Tabel 3.5).
 *
 * Spesifikasi (Tabel 3.5):
 *   - Issuer 1 (perguruan tinggi): 1.000 ijazah, schemaId = 1
 *   - Issuer 2 (lembaga pelatihan): 200 sertifikat pelatihan, schemaId = 2
 *   - Tingkat pencabutan issuer 1: 1%, 5%, 10% → 10, 50, 100 kredensial
 *   - Pola waktu: MERATA sepanjang 365 hari, dan BERKELOMPOK (70% dalam dua minggu
 *     akhir semester, sisanya merata)
 *   - Pembangkit acak deterministik dengan seed 20261112
 *   - Rahasia s dan credId TIDAK dibangkitkan di sini: keduanya memakai generator acak
 *     kriptografis saat data dipakai, karena tidak memengaruhi hasil pengukuran.
 *
 * Parameter yang tidak dirinci Bab III ditetapkan di sini dan dicatat di berkas data:
 *   - Akhir semester = hari ke-31 (31 Januari) dan hari ke-212 (31 Juli); "dua minggu
 *     akhir semester" = 14 hari sebelum dan termasuk tanggal itu.
 *   - Himpunan pencabutan bersarang: 10 ⊂ 50 ⊂ 100 (diambil dari urutan acak yang sama),
 *     sehingga ketiga tingkat dapat dibandingkan secara adil.
 *
 * Keluaran: data/synthetic/{ijazah,sertifikat,revocations}.json + manifest.json (hash SHA-256).
 * Menjalankan ulang dengan seed yang sama HARUS menghasilkan hash yang sama (reprodusibilitas).
 * Data sudah tersedia di repo, jadi skrip ini tidak wajib dijalankan.
 *
 * Cara menjalankan:  npm run data:generate
 */

const fs = require("fs"); // menulis berkas data
const path = require("path"); // menyusun alamat berkas
const crypto = require("crypto"); // hash SHA-256 untuk manifest
const { ROOT } = require("../src/common/paths"); // folder utama proyek

const SEED = 20261112; // seed tetap → data selalu sama setiap dijalankan
const OUT_DIR = path.join(ROOT, "data", "synthetic"); // folder keluaran
const N_IJAZAH = 1000; // jumlah ijazah issuer 1
const N_SERTIFIKAT = 200; // jumlah sertifikat issuer 2
const RATES = [ // tingkat pencabutan yang diuji
  { label: "1%", count: 10 },  // tingkat 1%: 10 pencabutan
  { label: "5%", count: 50 },  // tingkat 5%: 50 pencabutan
  { label: "10%", count: 100 },  // tingkat 10%: 100 pencabutan
];  // penutup daftar
const DAYS = 365; // satu tahun
const SEMESTER_END_DAYS = [31, 212]; // 31 Januari dan 31 Juli (urutan hari dalam setahun)
const WINDOW_DAYS = 14; // "dua minggu akhir semester"
const CLUSTER_SHARE = 0.7; // 70% pencabutan pola berkelompok jatuh di jendela akhir semester

/**
 * Mulberry32: pembangkit bilangan acak semu yang deterministik dan sederhana.
 * Seed yang sama selalu menghasilkan deret yang sama.
 * @param {number} seed
 * @returns {() => number} fungsi yang mengembalikan bilangan 0 <= x < 1
 */
function mulberry32(seed) {  // pembangkit acak deterministik (mulberry32)
  let a = seed >>> 0; // keadaan internal 32 bit
  return function () {  // fungsi pembangkit: satu panggilan = satu bilangan
    a = (a + 0x6d2b79f5) >>> 0; // geser keadaan dengan konstanta tetap
    let t = a; // tiga langkah pengacakan bit (rumus baku mulberry32)
    t = Math.imul(t ^ (t >>> 15), t | 1);  // pengacakan bit langkah 2
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);  // pengacakan bit langkah 3
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296; // ubah ke pecahan 0 ≤ x < 1 (dibagi 2^32)
  };  // penutup blok
}  // penutup blok

const rand = mulberry32(SEED); // satu-satunya sumber acak di skrip ini
const pick = (arr) => arr[Math.floor(rand() * arr.length)]; // ambil satu elemen acak
const randInt = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1)); // lo..hi inklusif
const pad = (n, w) => String(n).padStart(w, "0"); // tambahkan nol di depan, mis. 42 → "000042"
const dateOf = (year, dayOfYear) => new Date(Date.UTC(year, 0, dayOfYear)).toISOString().slice(0, 10); // hari ke-n tahun itu → "YYYY-MM-DD"

// Daftar nama dan atribut FIKTIF (bukan data pribadi siapa pun).
const FIRST = ["Andi", "Budi", "Citra", "Dewi", "Eko", "Fajar", "Gita", "Hadi", "Indah", "Joko", "Kartika", "Lestari", "Made", "Nanda", "Oki", "Putri", "Rizki", "Sari", "Tono", "Wulan", "Yusuf", "Zahra"];  // daftar nama depan fiktif
const LAST = ["Pratama", "Saputra", "Wibowo", "Lestari", "Santoso", "Hidayat", "Kusuma", "Nugroho", "Rahmawati", "Siregar", "Wijaya", "Utami", "Harahap", "Gunawan"];  // daftar nama belakang fiktif
const PRODI = [  // daftar program studi dan gelar
  { programStudi: "Teknik Informatika", gelar: "S.Kom.", fakultas: "Fakultas Ilmu Komputer", kodeFakultas: "FIK" },  // Teknik Informatika
  { programStudi: "Sistem Informasi", gelar: "S.Kom.", fakultas: "Fakultas Ilmu Komputer", kodeFakultas: "FIK" },  // Sistem Informasi
  { programStudi: "Teknik Elektro", gelar: "S.T.", fakultas: "Fakultas Teknik", kodeFakultas: "FT" },  // Teknik Elektro
  { programStudi: "Manajemen", gelar: "S.M.", fakultas: "Fakultas Ekonomi dan Bisnis", kodeFakultas: "FEB" },  // Manajemen
  { programStudi: "Akuntansi", gelar: "S.Ak.", fakultas: "Fakultas Ekonomi dan Bisnis", kodeFakultas: "FEB" },  // Akuntansi
  { programStudi: "Magister Teknik Informatika", gelar: "M.Kom.", fakultas: "Fakultas Ilmu Komputer", kodeFakultas: "FIK" },  // Magister Teknik Informatika
];  // penutup daftar
const PELATIHAN = ["Pengembangan Smart Contract", "Keamanan Siber Dasar", "Analisis Data", "Cloud Computing", "Pemrograman Web", "Manajemen Proyek TI"];  // daftar nama pelatihan fiktif

/** Membangkitkan 1.000 ijazah fiktif (atribut Bab III 3.2.1). */
function generateIjazah() {  // membangkitkan ijazah fiktif
  return Array.from({ length: N_IJAZAH }, (_, i) => {  // satu rekaman per indeks
    const p = pick(PRODI); // program studi + gelar
    const year = randInt(2018, 2026); // tahun lulus
    return {  // rekaman ijazah
      index: i, // nomor urut (dipakai jadwal pencabutan)
      nama: `${pick(FIRST)} ${pick(LAST)}`,  // nama fiktif
      nomorIndukMahasiswa: `${year - 4}${pad(randInt(0, 999999), 6)}`, // angkatan (lulus − 4) + 6 digit
      fakultas: p.fakultas,  // fakultas, ditentukan oleh program studi (tanpa panggilan acak baru, sehingga sertifikat dan jadwal pencabutan tidak berubah)
      programStudi: p.programStudi,  // program studi
      gelar: p.gelar,  // gelar
      nomorIjazah: `${p.kodeFakultas}/${year}/${pad(i + 1, 6)}`,  // nomor ijazah: kode fakultas/tahun lulus/nomor urut 6 digit (unik karena nomor urut unik; tanpa panggilan acak baru)
      tanggalLulus: dateOf(year, randInt(1, 365)),  // tanggal lulus acak
    };  // penutup blok
  });  // penutup blok
}  // penutup blok

/** Membangkitkan 200 sertifikat pelatihan fiktif dengan masa berlaku 1–3 tahun. */
function generateSertifikat() {  // membangkitkan sertifikat fiktif
  return Array.from({ length: N_SERTIFIKAT }, (_, i) => {  // satu rekaman per indeks
    const year = randInt(2023, 2026); // tahun terbit
    const day = randInt(1, 365); // hari terbit
    return {  // rekaman sertifikat
      index: i,  // nomor urut
      nama: `${pick(FIRST)} ${pick(LAST)}`,  // nama fiktif
      namaPelatihan: pick(PELATIHAN),  // nama pelatihan
      jumlahJam: randInt(8, 80),  // jumlah jam pelatihan
      tanggalTerbit: dateOf(year, day),  // tanggal terbit
      validUntil: `${dateOf(year + randInt(1, 3), day)}T23:59:59Z`, // berlaku 1–3 tahun
    };  // penutup blok
  });  // penutup blok
}  // penutup blok

/** Urutan acak indeks 0..n-1 (Fisher–Yates) memakai PRNG ber-seed. */
function shuffledIndices(n) {  // urutan acak indeks (Fisher–Yates)
  const a = Array.from({ length: n }, (_, i) => i); // [0, 1, …, n−1]
  for (let i = n - 1; i > 0; i--) { // tukar setiap elemen dengan posisi acak sebelumnya
    const j = Math.floor(rand() * (i + 1));  // posisi acak sebelumnya
    [a[i], a[j]] = [a[j], a[i]];  // tukar dua elemen
  }  // penutup blok
  return a;  // kembalikan urutan acak
}  // penutup blok

/** Hari pencabutan pola MERATA: setiap pencabutan jatuh pada hari acak 1..365. */
const uniformDay = () => randInt(1, DAYS);  // hari pencabutan pola merata

/** Hari pencabutan pola BERKELOMPOK: 70% di jendela akhir semester, 30% merata. */
function clusteredDay() {  // hari pencabutan pola berkelompok
  if (rand() < CLUSTER_SHARE) { // 70% kemungkinan ...
    const end = pick(SEMESTER_END_DAYS); // ... pilih salah satu akhir semester
    return randInt(end - WINDOW_DAYS + 1, end); // hari acak dalam 14 hari terakhir semester itu
  }  // penutup blok
  return uniformDay(); // 30% sisanya merata
}  // penutup blok

/** Jadwal pencabutan untuk setiap tingkat dan pola. */
function generateRevocations() {  // jadwal pencabutan semua tingkat dan pola
  const order = shuffledIndices(N_IJAZAH); // urutan yang sama → himpunan bersarang 10 ⊂ 50 ⊂ 100
  const max = RATES[RATES.length - 1].count; // 100
  const uniform = order.slice(0, max).map((idx) => ({ index: idx, day: uniformDay() })); // 100 pencabutan pola merata
  const clustered = order.slice(0, max).map((idx) => ({ index: idx, day: clusteredDay() })); // 100 pencabutan pola berkelompok (orang yang sama, hari berbeda)
  const scenarios = [];  // daftar skenario hasil
  for (const r of RATES) { // untuk 1%, 5%, 10% ambil r.count pertama
    scenarios.push({ rate: r.label, count: r.count, pattern: "merata", revocations: uniform.slice(0, r.count) });  // skenario pola merata
    scenarios.push({ rate: r.label, count: r.count, pattern: "berkelompok", revocations: clustered.slice(0, r.count) });  // skenario pola berkelompok
  }  // penutup blok
  return scenarios; // 6 skenario (3 tingkat × 2 pola)
}  // penutup blok

function main() {  // fungsi utama pembangkit
  const params = { // parameter dicatat di setiap berkas agar data dapat diaudit
    seed: SEED,  // seed
    prng: "mulberry32",  // jenis pembangkit acak
    nIjazah: N_IJAZAH,  // jumlah ijazah
    nSertifikat: N_SERTIFIKAT,  // jumlah sertifikat
    rates: RATES,  // tingkat pencabutan
    days: DAYS,  // jumlah hari
    semesterEndDays: SEMESTER_END_DAYS,  // hari akhir semester
    windowDays: WINDOW_DAYS,  // lebar jendela akhir semester
    clusterShare: CLUSTER_SHARE,  // porsi pencabutan berkelompok
  };  // penutup blok
  // Urutan pemanggilan PRNG tetap: ijazah → sertifikat → pencabutan.
  const files = {  // isi tiga berkas data
    "ijazah.json": { params, schemaId: 1, records: generateIjazah() },  // berkas ijazah
    "sertifikat.json": { params, schemaId: 2, records: generateSertifikat() },  // berkas sertifikat
    "revocations.json": { params, issuer: "issuer 1 (ijazah)", scenarios: generateRevocations() },  // berkas jadwal pencabutan
  };  // penutup blok

  fs.mkdirSync(OUT_DIR, { recursive: true });  // pastikan folder keluaran ada
  const manifest = { seed: SEED, files: {} }; // daftar hash setiap berkas
  for (const [name, content] of Object.entries(files)) {  // tulis tiap berkas dan catat hash-nya
    const text = JSON.stringify(content, null, 2) + "\n";  // isi berkas sebagai teks JSON
    fs.writeFileSync(path.join(OUT_DIR, name), text); // tulis berkas data
    manifest.files[name] = crypto.createHash("sha256").update(text).digest("hex"); // hash untuk bukti reprodusibilitas (dicek test fase 6)
  }  // penutup blok
  fs.writeFileSync(path.join(OUT_DIR, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");  // tulis manifest hash
  console.log("Data sintetis dibangkitkan (seed 20261112):");  // cetak keterangan
  console.table(Object.entries(manifest.files).map(([f, h]) => ({ berkas: f, sha256: h.slice(0, 16) + "…" })));  // cetak tabel hash
}  // penutup blok

if (require.main === module) main(); // jalankan main() hanya bila file ini dipanggil langsung (bukan di-require)
module.exports = { mulberry32 }; // dipakai tes
