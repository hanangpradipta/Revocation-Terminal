# Fase 6 — Data sintetis dan uji F1–F10 serta P1–P5

> **Ringkas:** Fase ini menyiapkan **data sintetis** (1.000 ijazah, 200 sertifikat, jadwal pencabutan 1%/5%/10% dalam pola merata dan berkelompok, seed tetap), lalu menjalankan **10 skenario fungsional (F1–F10, H3)** dan **5 percobaan serangan privasi (P1–P5, H2)** pada sistem utuh dengan pohon yang sudah berisi 100 pencabutan. Setiap skenario fungsional diperiksa lewat **dua jalur verifikasi** (`eth_call` dan off-chain) dan hasilnya harus sama.
> **Hasil:** semua F1–F10 sesuai harapan di kedua jalur (H3 diterima), P1–P5 semuanya lolos (skor 5 dari 5), tanpa tumbukan posisi daun pada d = 32. Hasil resmi tersimpan di `results/fase6-*.json` dan `.csv`.
> **Temuan baru (terukur):** holder sah yang memiliki banyak kredensial dapat **melihat sebagian nilai C milik kredensial yang dicabut** dari lintasannya sendiri (bagian 7). Ini bukan bagian dari P1–P5.
> **Belum ada di fase ini:** benchmark resmi H1 dan RQ3 (fase 7), Sepolia (fase 8), analisis dan laporan (fase 9).
> **Penambahan di luar Bab III yang sudah disetujui Anda:** keputusan **6a** dan **6b** (bagian 2).

---

## 0. Posisi fase ini

| Fase | Isi | Status |
|---|---|---|
| 0–4 | Fondasi, sirkuit, trusted setup, kontrak Registry, issuer-holder-verifier | ✔ |
| 5 | Alur end-to-end di terminal | ✔ |
| **6** | **Data sintetis, uji F1–F10 dan P1–P5** | **✔ selesai, menunggu Anda** |
| 7–9 | Benchmark, Sepolia, analisis | belum |

---

## 1. Apa yang dikerjakan dan untuk apa

**Analogi.** Fase 5 adalah satu perjalanan keliling kota. Fase 6 adalah **uji jalan resmi**: ada daftar 10 situasi lalu lintas (F1–F10) dan 5 percobaan pencurian data (P1–P5), dan setiap situasi dijalankan di kota yang sudah ramai (1.000 ijazah, 100 di antaranya sudah dicabut), bukan di kota kosong.

1. **Data sintetis** (`scripts/06-generate-data.js`): pembangkit acak ber-seed (mulberry32, seed 20261112) menghasilkan nama dan atribut fiktif. Menjalankannya ulang selalu menghasilkan berkas yang sama (hash dicatat di `data/synthetic/manifest.json`).
2. **Lingkungan uji** (`src/scenarios/env.js`): menerbitkan seluruh data sintetis lewat issuer, mencabut 100 ijazah (10%, pola merata), mempublikasikan root, lalu menyiapkan kredensial holder demo.
3. **Skenario F1–F10** (`src/scenarios/functional.js`) dan **P1–P5** (`src/scenarios/privacy.js`).
4. **Tes** yang menjalankan semuanya dan menulis hasil ke `results/`.
5. **Peragaan** (`npm run fase6`) yang menampilkan bukti teknis tiap skenario, termasuk pesan penolakan asli dari verifier.

Untuk apa: H3 (modul menolak kredensial yang tidak sah dan menerima yang sah) dan H2 (modul tidak membocorkan informasi yang tidak seharusnya) harus diputuskan dari uji terukur, bukan dari klaim.

---

## 2. Kesesuaian dengan Bab I–III

> Teks Bab III tidak tersedia di sesi kerja. Kolom "Rujukan" mengikuti nomor tabel yang tercatat di dokumen sebelumnya dan di kode referensi. **Mohon dicocokkan dengan teks Bab III Anda**, terutama bagian yang saya tandai.

| Hal di fase ini | Rujukan | Status |
|---|---|---|
| 1.000 ijazah (issuer 1) dan 200 sertifikat (issuer 2) | Tabel 3.5 | Sesuai |
| Tingkat pencabutan 1%, 5%, 10% (10/50/100) | Tabel 3.5 | Sesuai |
| Pola waktu merata dan berkelompok (70% dalam dua minggu akhir semester) | Tabel 3.5 | Sesuai |
| Seed tetap 20261112; menjalankan ulang menghasilkan hash identik | 3.4, 3.9 lapis 4 | Sesuai |
| Tidak ada tumbukan posisi daun pada d = 32 | 3.4 | Sesuai |
| Pohon diisi data yang realistis sebelum uji | 3.4 | Sesuai |
| F1–F10 dengan harapan per skenario; dua jalur verifikasi | Tabel 3.7 | Sesuai |
| P1–P5 sebagai percobaan serangan dari sudut pandang penyerang Bab II 2.1.7 | Tabel 3.8 | Sesuai |
| H3 diterima bila F1–F9 semuanya sesuai; F10 dilaporkan terpisah | Bab III | **Cocokkan** (aturan ini dari kode referensi) |
| Skor modul = jumlah P yang lolos | Tabel 3.8 | **Cocokkan** |
| Akhir semester = hari ke-31 dan ke-212; "dua minggu akhir semester" = 14 hari sampai tanggal itu; himpunan pencabutan bersarang 10 ⊂ 50 ⊂ 100 | Parameter yang tidak dirinci Bab III | **Cocokkan**; ditetapkan di pembangkit dan dicatat di berkas data |
| Rahasia `s` dan `credId` data sintetis memakai pembangkit acak kriptografis (tidak ber-seed) | 3.4 | Sesuai: tidak memengaruhi hasil |
| F9 diuji dua varian (isi VC diubah; VC ditandatangani kunci lain yang mengaku DID issuer); ditolak hanya bila keduanya ditolak | Tabel 3.7 ("tanda tangan tidak valid atau issuer tidak sesuai") | Sesuai |
| **Keputusan 6b (atas permintaan Anda):** ijazah mendapat dua atribut wajib baru, `fakultas` (ditentukan program studi: Fakultas Ilmu Komputer, Fakultas Teknik, Fakultas Ekonomi dan Bisnis) dan `nomorIjazah` (format `KODE/tahun lulus/nomor urut 6 digit`, mis. `FIK/2021/000001`, unik) | Daftar atribut ijazah di Bab III (3.2.1 / Tabel 3.5) | **Penambahan, disetujui peneliti**: daftar atribut di Bab III perlu Anda sesuaikan sendiri |
| **Keputusan 6a:** pengukuran apa yang dipelajari holder sah dari lintasan non-inklusinya (nilai C kredensial dicabut) | Tidak ada di Bab III; P1–P5 hanya menguji pengamat, verifier, dan kolusi | **Penambahan, disetujui peneliti** |

Tidak ada bagian Bab I–III yang diubah atau ditambah. Keputusan 6b dapat dibatalkan dengan menghapus kedua atribut dari `SCHEMAS[1].attributes` (`src/common/vc.js`), `SAMPLE_SUBJECTS.ijazah`, pembangkit data, dan tes `keputusan 6b`; hash sertifikat dan jadwal pencabutan tidak berubah karena kedua atribut tidak memakai pembangkit acak. Keputusan 6a dapat dihapus tanpa memengaruhi desain: hapus `test/fase6-lintasan-holder.test.js`, langkah 6 di peragaan, dan berkas `results/fase6-lintasan-holder.json`.

---

## 3. Skenario F1–F10 (H3) dan P1–P5 (H2)

### Uji fungsional

| Kode | Situasi | Harapan | Yang menolak/menerima (bukti nyata) |
|---|---|---|---|
| F1 | Kredensial sah, root epoch e | diterima | langkah "bukti non-revocation": root dalam jendela |
| F2 | Sah, root epoch e − 1 | diterima | sama; masih dalam jendela W = 2 |
| F3 | Sah, root epoch e − 2 | ditolak | "Root di luar jendela riwayat (W = 2)" |
| F4 | Kredensial dicabut | bukti tidak dapat dibangkitkan | holder: "Kredensial sudah dicabut: bukti non-revocation tidak dapat dibuat" |
| F5 | Bukti untuk verifier A diajukan ke verifier B | ditolak | `ctx` berbeda |
| F6 | Bukti dipakai ulang (nonce lama dan nonce baru) | ditolak | nonce terpakai; `ctx` tidak cocok |
| F7 | Rahasia `s` salah | bukti tidak dapat dibangkitkan | holder: constraint sirkuit tidak terpenuhi |
| F8 | Bukti untuk C Andi, VC milik Sari | ditolak | "Bukti ZK tidak sah untuk C, root, dan ctx ini" |
| F9 | Tanda tangan VC tidak valid / issuer tidak sesuai | ditolak | "signature verification failed" |
| F10 | Sertifikat melewati masa berlaku | ditolak | "Kedaluwarsa sejak 2026-01-31T23:59:59Z" |

### Uji privasi (percobaan serangan)

| Kode | Penyerang | Percobaan | Lolos bila |
|---|---|---|---|
| P1 | Verifier ingin tahu | Minta lintasan untuk C ke layanan issuer (tanpa h, h tebakan) dan buat bukti tanpa `s` | semua upaya gagal (HTTP 401, witness gagal) |
| P2 | Pengamat pasif on-chain | Pindai semua blok untuk C dan `ctx`; hitung transaksi selama verifikasi | 0 kemunculan, 0 transaksi |
| P3 | Pengamat on-chain, pihak tanpa autentikasi | Periksa isi Registry; minta `/tree`, `/credentials`, `/path` kosong | hanya `updateRoot` dengan root terpublikasi; 404, 404, 401 |
| P4 | Kolusi issuer dan verifier | Presentasi pada waktu acak, lalu periksa log issuer | log hanya berisi pengambilan lintasan terjadwal |
| P5 | Kolusi issuer dan verifier | Layanan issuer dimatikan, lalu verifikasi | semua verifikasi tetap diterima (4 dari 4) |

---

## 4. Mini BPS — urutan peragaan

| No | Langkah | Yang dibuktikan di terminal |
|---|---|---|
| 1 | Data sintetis | pembangkit dijalankan ulang; 3 hash = manifest; jumlah data; contoh rekaman memuat `fakultas` dan `nomorIjazah`; 75 dari 100 pencabutan berkelompok jatuh di akhir semester; himpunan bersarang |
| 2 | Tumbukan daun | 1.000 C dan 100 pencabutan di d = 32: 0 penyisipan gagal, 0 kredensial tanpa lintasan; peluang teoretis 1,16·10⁻⁶ |
| 3 | Lingkungan | 903 aktif + 100 dicabut (issuer 1), epoch 2 di Registry, root sah, 7 blok |
| 4 | F1–F10 | tiap skenario: hasil dua jalur dan pesan asli |
| 5 | P1–P5 | tiap percobaan: LOLOS/GAGAL dan bukti terukur |
| 6 | Tambahan 6a | 30 lintasan satu holder diklasifikasi (bagian 7) |

Peragaan memiliki **19 aksi interaktif** (1 data, 1 tumbukan, 1 lingkungan, 10 F, 5 P, 1 tambahan); setiap skenario diawali `AKSI penguji/penyerang → sistem: isi` dan menunggu Enter.

---

## 5. Berkas dan penjelasan fungsi

| Berkas | Isi |
|---|---|
| `scripts/06-generate-data.js` | pembangkit data sintetis (`mulberry32`, `generateIjazah`, `generateSertifikat`, `generateRevocations`, `main`) |
| `data/synthetic/*.json`, `manifest.json` | data hasil bangkit dan hash-nya |
| `src/app/dataset.js` | `loadDataset(nama)`, `populateIssuer(issuer, rekaman, indeksDicabut)` |
| `src/scenarios/env.js` | `createScenarioEnv({provider, size})`: kontrak, aktor, data sintetis, kredensial demo, `nextDayWithoutSync()` |
| `src/scenarios/functional.js` | `FUNCTIONAL` (F1–F10), `runBoth()`, `proofFails()`, `runFunctional()` |
| `src/scenarios/privacy.js` | `PRIVACY` (P1–P5), `session()`, `runPrivacy()` |
| `src/scenarios/index.js` | pintu masuk; `runScenarioIsolated()` |
| `test/fase6-data.test.js` | 5 tes data (termasuk fakultas dan nomor ijazah, keputusan 6b) |
| `test/fase6-functional.test.js` | 10 tes F1–F10 → `results/fase6-functional.{csv,json}` |
| `test/fase6-privacy.test.js` | 5 tes P1–P5 → `results/fase6-privacy.{csv,json}` |
| `test/fase6-lintasan-holder.test.js` | 2 tes tambahan 6a → `results/fase6-lintasan-holder.json` |
| `scripts/fase6-peragaan.js` | peragaan interaktif |

Cara kerja inti:

- **`createScenarioEnv`** memanggil `createLocalSystem` (fase 4), lalu `populateIssuer` untuk menerbitkan 1.000 ijazah dan 200 sertifikat. Pencabutan 100 ijazah dicatat, root dipublikasikan lewat `advanceDay()`. Holder sintetis tidak punya wallet; `s`-nya dibuang karena yang dibutuhkan hanya C di pohon.
- **`runBoth`** menjalankan satu skenario sekali untuk jalur `eth_call` dan sekali untuk jalur off-chain, dengan nonce baru tiap kali. Alasan keputusan verifier (langkah terakhir) disimpan untuk dicetak.
- **F2 dan F3** memakai `nextDayWithoutSync()`: issuer mencabut satu ijazah lagi dan memublikasikan root baru, **holder sengaja tidak mengambil lintasan baru**, sehingga lintasannya tertinggal satu atau dua epoch. Pencabutan dipakai agar root selalu berbeda.
- **P2** memindai setiap blok dan event untuk C dan seluruh `ctx` sesi. **P3** memeriksa bahwa setiap transaksi ke Registry adalah `updateRoot` dengan root yang memang dipublikasikan, dan daftar fungsi kontrak tidak memuat fungsi isi pohon.
- **P4** memakai `Math.random()` untuk jumlah presentasi (1–3 per hari selama 3 hari), jadi angka log di peragaan bisa berbeda antarmenjalankan; kriterianya tetap sama.

---

## 6. Hasil

### Tes (21 lolos)

5 tes data + 10 tes F + 5 tes P + 2 tes tambahan 6a. Total semua fase: **151 tes lolos** (129 + 22).

### Hasil peragaan (contoh nyata)

```
F3  eth_call: ditolak · off-chain: ditolak · harapan: ditolak
      alasan eth_call   bukti non-revocation: Root di luar jendela riwayat (W = 2)
F10 eth_call: ditolak · off-chain: ditolak · harapan: ditolak
      alasan eth_call   masa berlaku: Kedaluwarsa sejak 2026-01-31T23:59:59Z
P2  LOLOS  bukti: 20 blok, 19 transaksi dipindai; 7 nilai C/ctx dicari; ditemukan 0; transaksi selama 4 sesi verifikasi: 0
P5  LOLOS  bukti: layanan issuer mati: ya; verifikasi diterima: 4/4 (2 issuer × 2 jalur)
H3 (F1–F9 semuanya sesuai)   DITERIMA        skor modul (P yang lolos)   5 dari 5
```

Hasil resmi untuk Bab IV hanya dari tes (`results/fase6-functional.json`, `fase6-privacy.json`, `fase6-collision.json`, `fase6-lintasan-holder.json`), bukan dari peragaan.

---

## 7. Temuan: apa yang dipelajari holder sah dari lintasannya (keputusan 6a)

Bila jalur C berakhir di daun lain (`isOld0 = 0`), lintasan memuat `oldKey` daun itu. Pada pohon yang sudah memuat 100 pencabutan, daun itu hampir selalu **C milik kredensial yang dicabut**. Satu holder yang memiliki 30 kredensial mengambil 30 lintasan dan mengklasifikasi ujungnya:

| Ujung lintasan | Tes (3 kali jalan) | Satu peragaan |
|---|---|---|
| posisi kosong (`isOld0 = 1`) | 6 / 9 / 9 | 3 |
| daun genesis (publik) | 0 | 0 |
| C milik kredensial dicabut | 24 / 21 / 21 | 27 |
| nilai lain | 0 | 0 |
| **C dicabut berbeda yang terlihat** | **19 / 18 / 18 dari 100** | **22 dari 100** |

Angkanya bervariasi tiap menjalankan karena `credId` dan `s` acak (letak daun berubah). Kisaran ini baru dari beberapa kali jalan, bukan distribusi yang diukur; bila akan dikutip di Bab IV perlu pengulangan terkontrol.

Artinya: **holder yang dapat memperoleh banyak kredensial dari issuer yang sama dapat mengumpulkan sebagian nilai C milik kredensial yang dicabut**, tanpa autentikasi tambahan di luar C dan h miliknya sendiri. Batasannya:

- yang bocor hanya **nilai C** (tanpa atribut atau identitas);
- **tidak sampai ke verifier**: `oldKey` dan `oldValue` adalah input privat sirkuit dan tidak ada di presentasi (diperiksa di fase 5 dan 6);
- penyerang harus memiliki kredensial sah (biaya: penerbitan sungguhan) dan, untuk memastikan seseorang dicabut, harus mengenal C milik orang itu;
- jumlah nilai yang terlihat naik dengan jumlah kredensial yang dimiliki dan dengan jumlah pencabutan.

Ini **tidak membatalkan P1–P5** (kriteria itu tidak mencakup holder sah). Disarankan dicatat sebagai keterbatasan di Bab IV. Usulan kalimat dapat saya tuliskan bila Anda setuju; saya belum memeriksa apakah Bab III sudah membahasnya.

---

## 8. Catatan desain dan keterbatasan

1. **Tidak ada tumbukan posisi daun** pada d = 32 untuk 1.000 commitment dan 100 pencabutan (peluang teoretis sekitar 1,16·10⁻⁶); ini satu percobaan, bukan bukti umum.
2. **H3 dan skor P bergantung pada definisi** (F1–F9 untuk H3; F10 terpisah). Cocokkan dengan teks Bab III.
3. **P4 memakai acak** (`Math.random`) pada jumlah presentasi; hasil tidak ber-seed.
4. **Satu eksekusi per skenario.** F1–F10 dan P1–P5 adalah uji penerimaan (lolos/gagal), bukan pengukuran statistik; tidak ada interval kepercayaan.
5. **Serangan `isOld0`** tidak diuji ulang di fase ini; celahnya dibuktikan pada varian lama di fase 1 dan ditolak sirkuit utama di fase 2 dan 4. F4 pada fase ini diuji dengan holder jujur (bukti tidak dapat dibangkitkan).
6. **Pesan galat dari pustaka circom** (`ERROR: Error in template NonRevocation_300 line: 60`) tercetak di terminal pada F7 dan P1; itu bukti nyata constraint gagal, bukan galat tes.
7. **Data sintetis dan hasil di-commit.** Berkas `results/fase6-*.json` berisi `generatedAt` sehingga berubah setiap tes dijalankan; commit hanya bila hasilnya memang dimaksudkan sebagai data Bab IV.

---

## 9. Panduan menjalankan

```bash
git pull
npm run test:fase6
npm run fase6
```

- `npm run test:fase6` memerlukan sekitar 1 menit dan menulis `results/fase6-*`.
- `npm run fase6` interaktif; `LANGSUNG=1 npm run fase6` (PowerShell: `$env:LANGSUNG=1; npm run fase6`) tanpa jeda. Peragaan **tidak** menulis ke `results/`.
- `npm run data:generate` membangkitkan ulang data; hash harus sama dengan `data/synthetic/manifest.json`.

| Yang tercetak | Artinya |
|---|---|
| `eth_call: ditolak · off-chain: ditolak` | dua jalur verifikasi memberi keputusan sama |
| `alasan eth_call … Root di luar jendela …` | pesan asli dari langkah verifier yang menolak |
| `alasan holder …` | pesan asli dari holder (bukti tidak dapat dibuat) |
| `bukti: … ditemukan 0` | pemindaian blockchain tidak menemukan C atau ctx |
| `ujung: kosong/genesis/C dicabut/lain` | klasifikasi ujung lintasan (bagian 7) |

---

## 10. Uji pemahaman (jawab sebelum "lanjut ke fase 7")

1. Mengapa data sintetis dibangkitkan dengan seed tetap, tetapi `s` dan `credId` tidak?
2. Pada F2 bukti dengan root e − 1 diterima, pada F3 root e − 2 ditolak. Mengapa `nextDayWithoutSync()` mencabut satu ijazah setiap hari?
3. F4 dan F7 sama-sama "bukti tidak dapat dibangkitkan". Apa beda penyebabnya?
4. Mengapa F5 ditolak padahal buktinya sah secara matematis?
5. P2 menemukan 0 kemunculan C dan ctx di blockchain. Apa saja yang **ada** di blockchain?
6. Mengapa temuan di bagian 7 tidak membuat P1 gagal? Siapa penyerangnya di P1 dan di temuan 6a?
7. Apa yang berbeda antara menolak sebuah bukti di langkah "masa berlaku" (F10) dan di langkah "bukti non-revocation" (F3)?

---

## 11. Masalah yang sering terjadi

| Gejala | Penyebab | Perbaikan |
|---|---|---|
| `Data sintetis belum ada. Jalankan: npm run data:generate` | folder `data/synthetic/` tidak ada | `npm run data:generate` |
| Tes `membangkitkan ulang ... IDENTIK` gagal | seed atau pembangkit diubah | kembalikan; hash harus = `manifest.json` |
| `Missing script: "fase6"` | belum `git pull` | `git pull` |
| `results/fase6-*.json` muncul sebagai perubahan | `generatedAt` ikut berubah | `git checkout results/` bila bukan data yang dimaksud |
