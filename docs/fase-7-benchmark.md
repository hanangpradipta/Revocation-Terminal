# Fase 7 — Benchmark (H1, RQ3)

> **Ringkas:** Fase ini membangun **alat ukur**: waktu pembuatan bukti per kedalaman (H1), RAM puncak, ukuran bukti, sisi issuer (pohon dan layanan lintasan), gas on-chain (RQ3), serta uji menyeluruh 1.200 kredensial × 3 tingkat pencabutan dengan bukti sungguhan. Angka **resmi** untuk Bab IV hanya dari menjalankannya di **laptop uji Anda**; di sesi cloud ini alat hanya diuji **bentuk dan kebenarannya** pada ukuran kecil.
> **Belum ada di fase ini:** Sepolia (fase 8), analisis biaya/privasi dan laporan (fase 9), dan **angka resmi** (menunggu Anda menjalankan `npm run bench` dan `npm run bench:e7`).
> **Penambahan di luar Bab III yang menunggu persetujuan Anda:** keputusan **7a–7d** (bagian 2) dan **satu konflik ambang H1** yang harus Anda putuskan dari Tabel 3.10 (bagian 3).

---

## 0. Posisi fase ini

| Fase | Isi | Status |
|---|---|---|
| 0–6 | Fondasi sampai data sintetis dan uji F/P | ✔ |
| **7** | **Alat benchmark H1 dan RQ3** | **✔ alat selesai; angka resmi menunggu laptop Anda** |
| 8–9 | Sepolia, analisis | belum |

---

## 1. Apa yang dikerjakan dan untuk apa

**Analogi.** Fase 6 menguji apakah mobil *bisa jalan benar*. Fase 7 menyiapkan **uji di lintasan balap dengan stopwatch**: tiap pengukuran diulang 30 kali setelah 3 putaran pemanasan, dicatat median dan sebarannya, dan kondisi lintasan (mesin, daya, suhu) ditulis agar orang lain dapat mengulang.

| Bagian | Berkas | Mengukur | Excel |
|---|---|---|---|
| Lingkungan | `src/bench/lingkungan.js` | CPU, RAM, versi perangkat lunak, commit, seed, ptau, kolom manual (daya, mode, suhu) | E0 |
| Statistik | `src/bench/stats.js` | median, Q1/Q3, IQR, CV, p95, pencilan Tukey | Persamaan 3.4 |
| Pembuktian | `src/bench/pembuktian.js`, `scripts/lib/bench-worker.js` | witness, bukti, total, verifikasi, RAM, ukuran bukti dan kunci per kedalaman | E4 |
| Issuer | `src/bench/pohonIssuer.js` | sisip, ukuran pohon, bangun ulang, lintasan, latensi layanan HTTP | E6 |
| Gas | `src/bench/gas.js`, `contracts/baseline/ExplicitStatus.sol` | deploy, `updateRoot`, `check()`, `verifyProof`, pembanding, analitik | E8 |
| Menyeluruh | `src/bench/e2e.js` | TP/TN/FP/FN pada 1.200 kredensial × 3 skenario | E7 |

Seri pembuktian dijalankan di **proses anak terpisah** (`bench-worker.js`) karena RAM puncak (`maxRSS`) bersifat kumulatif: bila semua seri dalam satu proses, seri awal mengotori angka seri berikutnya.

---

## 2. Kesesuaian dengan Bab I–III

> Teks Bab III tidak tersedia di sesi kerja. Kolom "Rujukan" mengikuti nomor tabel di dokumen sebelumnya dan kode referensi. **Mohon dicocokkan dengan Bab III Anda.**

| Hal di fase ini | Rujukan | Status |
|---|---|---|
| Kedalaman 8/16/24/32, konfigurasi utama 32 | Tabel 3.9 | Sesuai |
| 3 pemanasan + 30 pengukuran per seri | 3.6 / E4 | Sesuai (dapat diubah dengan `BENCH_RUNS`, `BENCH_WARMUP`) |
| Statistik median, Q1, Q3, IQR, CV = sd/rata-rata, p95, pencilan Tukey | Persamaan 3.4 | **Cocokkan** rumus kuantil (interpolasi linear) |
| Selisih constraint per level (534) sebagai kriteria linear | Persamaan 3.5, Tabel 3.10 | Sesuai |
| Pencatatan lingkungan, versi terkunci, commit, seed | Tabel 3.11, 3.8 | Sesuai; kolom manual (daya, mode kinerja, aplikasi lain, suhu, frekuensi) **harus Anda isi** lewat `BENCH_*` |
| RAM puncak per seri lewat proses terpisah | E4-03 | Sesuai |
| Gas `updateRoot` pertama dan tunak, konstan terhadap n; `check()` via `estimateGas` 30 panggilan; Verifier; deploy | 3.6.3, 3.7 | Sesuai |
| Perbandingan memakai gas **eksekusi** (total dikurangi gas intrinsik) di samping gas total | Catatan fase 3 | Sesuai; keduanya dilaporkan |
| **Ambang H1** | Tabel 3.10 | **Konflik**, lihat bagian 3 |
| **7a** Seri B (ijazah vs sertifikat) dan seri C (pohon berisi 10/50/100 pencabutan) | Excel E4; tidak ada di Bab III | **Penambahan, perlu persetujuan** |
| **7b** Pengukuran sisi issuer E6 (pohon, bangun ulang, lintasan, latensi HTTP) | Excel E6; tidak ada di Bab III | **Penambahan, perlu persetujuan** |
| **7c** Uji menyeluruh E7 (1.200 × 3 skenario, matriks TP/TN/FP/FN, dua jalur verifikasi) | Excel E7; Bab III hanya F1–F10 | **Penambahan, perlu persetujuan** |
| **7d** Pembanding status eksplisit (`contracts/baseline/ExplicitStatus.sol`) dan Bitstring Status List analitik (GZIP nyata) untuk RQ3 | Excel E8-08/09, E11; pembanding bukan modul | **Penambahan, perlu persetujuan** |

Tidak ada bagian Bab I–III yang diubah atau ditambah. Keputusan 7a–7d dapat dihapus tanpa memengaruhi desain modul: hapus bagian terkait di `scripts/07-benchmark.js`, berkas `src/bench/` yang bersangkutan dan `contracts/baseline/`.

---

## 3. Konflik ambang H1 (harus Anda putuskan)

Dua sumber merumuskan lulus-tidaknya H1 berbeda:

| Sumber | Rumusan | Yang dibandingkan |
|---|---|---|
| Kode referensi (diduga Tabel 3.10) | median waktu **bukti** d = 32 ≤ 1.000 ms **dan** selisih constraint per level konstan | `prove.median` |
| Excel A1 | median **total** (witness + bukti) d = 32 ≤ 1,0 s | `total.median` |

`scripts/07-benchmark.js` menulis **keduanya** ke `results/fase7/h1.json`. Ambang tidak dipilih setelah melihat hasil: Anda mencocokkannya dengan teks Tabel 3.10 **sebelum** menjalankan benchmark resmi. Sebagai gambaran dari mesin cloud (bukan data resmi): median bukti d = 32 sekitar 0,8 detik pada satu run, sehingga selisih dua rumusan bisa menentukan keputusan.

---

## 4. Mini BPS — urutan `npm run fase7`

1. **Lingkungan:** CPU, versi, commit, kolom manual "BELUM DIISI".
2. **Statistik dengan tangan:** data `[10,12,11,13,40]` → median 12, IQR 2, pagar Tukey [8, 16], pencilan 40.
3. **Seri d = 8:** 5 bukti sungguhan; waktu witness, bukti, verifikasi per run.
4. **Kedalaman 8/16/24/32:** constraint 7.682 / 11.954 / 16.226 / 20.498, selisih **534 per level** pada ketiga langkah.
5. **Issuer:** pohon 1.000 ijazah, 10% dicabut, bangun ulang → root sama; layanan `/path`.
6. **Gas:** `updateRoot` konstan (eksekusi 17.376 untuk n = 1, 10, 50) versus status eksplisit yang tumbuh (22.751 → 223.685 → 1.116.725).
7. **Menyeluruh kecil:** 6 kredensial, 2 dicabut → TP 4, TN 2, FP 0, FN 0; dua jalur verifikasi sepakat.

---

## 5. Berkas dan penjelasan fungsi (nomor baris)

| Berkas | Fungsi | Baris | Isi |
|---|---|---|---|
| `src/bench/stats.js` | `quantile` | 12 | kuantil interpolasi linear pada deret terurut |
| | `stats` | 24 | semua statistik Persamaan 3.4 sekaligus |
| `src/bench/lingkungan.js` | `coba`, `versiPaket`, `manual` | 18, 27, 36 | perintah luar yang boleh gagal; versi paket; kolom manual |
| | `catatLingkungan` | 43 | seluruh isi `env.json` |
| `src/bench/pembuktian.js` | `siapkanInput` | 30 | pohon dengan n pencabutan dan input sirkuit untuk satu kredensial aktif |
| | `ukurSeri` | 56 | pemanasan + pengukuran witness/bukti/verifikasi/RAM, ukuran artefak |
| `scripts/lib/bench-worker.js` | (skrip) | — | satu seri di proses anak, `ramPuncakMB` dari `maxRSS` |
| `src/bench/pohonIssuer.js` | `buatCommitments` | 32 | C acak untuk mengisi pohon |
| | `ukurPohon` | 46 | sisip, ukuran, bangun ulang (root harus sama), lintasan, muatan |
| | `ukurLayanan` | 92 | latensi HTTP `POST /path`, status lintasan/dicabut |
| `src/bench/gas.js` | `kirim` | 36 | transaksi + gas total dan gas eksekusi |
| | `majuEpoch` | 45 | n pencabutan → root nyata baru |
| | `komponenAnalitik` | 54 | pairing 45.000 + 34.000k, perkalian 6.000, penjumlahan 150 (EIP-1108) |
| | `bitstringAnalitik` | 65 | daftar bit, GZIP sungguhan, gas model |
| | `ukurGas` | 86 | seluruh E8 (deploy, dua issuer × epoch, konstan terhadap n, pembanding, tahunan, determinisme) |
| `contracts/baseline/ExplicitStatus.sol` | `revoke`, `revokeBatch`, `isRevoked` | — | kontrak pembanding; **bukan** bagian modul |
| `src/bench/e2e.js` | `jalankanSkenario` | 34 | satu skenario: terbitkan, cabut, publikasi, coba semua kredensial |
| | `ujiMenyeluruh` | 84 | tiga skenario 1%/10%/30% |
| `scripts/07-benchmark.js` | `seri`, `main` | 30, 39 | E0, E4 A/B/C, H1 dua versi, E6, E8 → `results/fase7/` |
| `scripts/07-e2e.js` | `main` | 15 | E7 → `results/fase7/e7-menyeluruh.json` |
| `scripts/fase7-peragaan.js` | `main` | — | peragaan interaktif ukuran kecil, tidak menulis `results/` |

Aturan penilaian E7: kredensial **sah** diterima di dua jalur → TP, selain itu FN; kredensial **dicabut** yang tidak dapat dibuktikan → TN, bila diterima → FP. Waktu total hanya dari satu presentasi sah (permintaan + bukti + verifikasi off-chain).

---

## 6. Hasil

### Tes (19 lolos): `npm run test:fase7`

Statistik dari contoh tangan, kolom manual E0, seri d = 8 (7.682 constraint, calldata 256 + 96 byte, bukti sah), pohon dan layanan, gas (konstan terhadap n, pertama > tunak, pembanding tumbuh, determinisme, analitik), dan E7 kecil (TP 4, TN 2, FP 0, FN 0). Tes menulis ke memori, bukan `results/`.

### Gambaran dari mesin cloud (BUKAN data Bab IV)

| d | constraint | median bukti | RAM puncak |
|---|---|---|---|
| 8 | 7.682 | ≈ 340 ms | ≈ 379 MB |
| 16 | 11.954 | ≈ 540 ms | ≈ 384 MB |

Gas (deterministik, jadi angka ini berlaku): deploy Verifier 390.209 (d = 32) dan Registry 339.837; `updateRoot` eksekusi 48.776 (pertama), 34.476 (root berubah), 17.376 (tunak); `check()` `estimateGas` 235.979; `verifyProof` sebagai transaksi 226.142.

---

## 7. Catatan desain dan keterbatasan

- **Angka resmi hanya dari laptop uji.** Hasil cloud tidak di-commit sebagai data (aturan 5). `results/fase7/` belum ada di repositori.
- **Gas total `updateRoot` sedikit berubah** menurut byte nol di root; bandingkan gas eksekusi (catatan fase 3).
- **Bangun ulang** pohon mencakup pembuatan daun genesis, sehingga sedikit lebih besar daripada total sisip.
- **E7 penuh panjang:** 3 skenario × 1.200 kredensial × 2 bukti sungguhan (satu per jalur verifikasi) ≈ beberapa jam di laptop. Uji cepat: `E7_N=30 E7_DEPTH=8 npm run bench:e7`.
- **Pembanding bukan klaim kesetaraan fungsi:** status eksplisit membuka identitas kredensial; modul tidak.
- **Bitstring analitik:** gas model (21.000 + calldata terkompresi + 22.100 per slot), bukan kontrak yang dijalankan.
- Kondisi ukur manual (daya, mode, suhu) hanya tercatat bila Anda mengisinya.

---

## 8. Panduan menjalankan di laptop uji

Sebelum run resmi: colok charger, mode kinerja tinggi, tutup aplikasi lain, biarkan laptop dingin beberapa menit, lalu isi kondisi ukur.

```bash
git pull
npm ci
npm run test:fase7
npm run fase7
```

Benchmark resmi (bash/WSL):

```bash
BENCH_DAYA="charger" BENCH_MODE="kinerja tinggi" BENCH_APLIKASI="semua ditutup" BENCH_SUHU_AWAL="45" BENCH_FREKUENSI_AWAL="3.0" npm run bench
```

```bash
npm run bench:e7
```

- Keluaran: `results/fase7/{env,e4-pembuktian,h1,e6-pohon,e8-gas}.json` dan `e7-menyeluruh.json`.
- Variabel lain: `BENCH_RUNS`, `BENCH_WARMUP`, `BENCH_DEPTHS`, `BENCH_OUT`, `BENCH_SKIP_E6`, `BENCH_SKIP_E8`, `E7_N`, `E7_DEPTH`. `LANGSUNG=1 npm run fase7` tanpa jeda.
- Jalankan benchmark **tanpa** pekerjaan lain; jangan menjalankan `npm test` bersamaan.

---

## 9. Uji pemahaman (jawab sebelum "lanjut ke fase 8")

1. Mengapa tiap seri pembuktian dijalankan di proses anak sendiri?
2. Mengapa ada 3 putaran pemanasan sebelum 30 pengukuran?
3. Apa beda median dan rata-rata, dan mengapa CV (sd / rata-rata) berguna untuk menilai kestabilan?
4. Selisih constraint per level 534 pada tiga langkah. Apa artinya bagi kriteria linear H1?
5. Dua rumusan ambang H1 (bukti saja vs witness + bukti). Mengapa tidak boleh memilih setelah melihat hasil?
6. Mengapa gas `updateRoot` sama untuk 1, 10, atau 50 pencabutan, padahal status eksplisit tumbuh?
7. Mengapa gas dibandingkan sebagai gas eksekusi, bukan hanya gas total?
8. Pada E7, mengapa kredensial dicabut yang "tidak dapat dibuktikan" dihitung TN, dan kapan ia akan menjadi FP?

---

## 10. Masalah yang sering terjadi

| Gejala | Penyebab | Perbaikan |
|---|---|---|
| `Artefak ExplicitStatus belum ada` | kontrak belum dikompilasi | `npm run contracts:compile` |
| Kolom `BELUM DIISI` di `env.json` | variabel `BENCH_*` kosong | isi lalu jalankan ulang |
| RAM puncak tidak masuk akal | seri dijalankan dalam satu proses | pakai `npm run bench` (worker per seri) |
| `Missing script: "bench"` | belum `git pull` | `git pull` |
