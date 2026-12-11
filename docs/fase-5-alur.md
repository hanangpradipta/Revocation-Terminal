# Fase 5 — Alur end-to-end di terminal

> **Ringkas:** Fase ini tidak menambah komponen baru. Ia **merangkai** issuer, holder, verifier, dan kontrak dari fase 0–4 menjadi **satu cerita berurutan** yang dapat dijalankan dengan satu perintah (`npm run fase5`): penerbitan (BPS-1) → lintasan (BPS-2) → presentasi dan verifikasi (BPS-3) → serangan → pencabutan satu hari penuh (BPS-4) → pemindaian seluruh blockchain. Setiap pertukaran data diawali `AKSI dari → ke` dan menunggu **Enter** (19 aksi).
> **Hasil:** **13 tes lolos** (total 129 dengan fase 0–4); peragaan menutup dengan 11 pemeriksaan yang semuanya sesuai harapan.
> **Belum ada di fase ini:** data sintetis 1.200 kredensial dan uji F1–F10 serta P1–P5 skala penuh (fase 6), benchmark resmi (fase 7), Sepolia (fase 8), versi perintah terpisah per langkah (ditunda ke akhir proyek).
> **Penambahan di luar Bab III:** tidak ada. Satu catatan di bagian 2 menyangkut hal yang sudah disetujui sebelumnya.

---

## 0. Posisi fase ini

| Fase | Isi | Status |
|---|---|---|
| 0 | Fondasi: Poseidon, `s`, `h`, `C`, `ctx`, pohon pencabutan | ✔ |
| 1 | Sirkuit `NonRevocation(d)` | ✔ |
| 2 | Trusted setup Groth16, kunci, kontrak Verifier | ✔ |
| 3 | Kontrak `RevocationRegistry` (W = 2) | ✔ |
| 4 | Issuer, holder, verifier | ✔ |
| **5** | **Alur end-to-end di terminal** | **✔ selesai, menunggu Anda** |
| 6–9 | Data sintetis dan uji F/P, benchmark, Sepolia, analisis | belum |

---

## 1. Apa yang dikerjakan dan untuk apa

**Analogi.** Fase 4 seperti memeriksa mesin mobil bagian demi bagian di bengkel (rem, mesin, lampu). Fase 5 membawa mobil itu **jalan keliling kota**: mulai dari pembuatan STNK (penerbitan), pemeriksaan di pos polisi (verifikasi), STNK dicabut (pencabutan), lalu polisi mencoba memakai STNK lama. Yang diperiksa bukan lagi tiap komponen, tetapi **urutan dan hubungan antar-aktor**.

Yang dikerjakan:

1. Satu berkas alur, `scripts/fase5-alur.js`, berisi fungsi `runAlur()` dengan 13 bagian (0 sampai 12 ditambah ringkasan). Fungsi yang sama dipanggil oleh peragaan dan oleh tes, sehingga yang Anda lihat di terminal **sama persis** dengan yang diuji.
2. Setiap bagian mencetak **bukti teknis yang dihitung saat itu**: jumlah blok sebelum dan sesudah, kode status HTTP, catatan langkah verifier, pesan galat asli, isi ledger. Tidak ada kalimat keterangan tetap.
3. Di akhir, seluruh blockchain **dipindai** untuk mencari `C`, `ctx`, `h`, dan `s` (hasil yang diharapkan: nol kemunculan) dan jenis transaksinya dihitung (hanya deploy dan `updateRoot`).

Untuk apa: Bab III menggambarkan BPS-1 sampai BPS-4 sebagai alur. Fase 5 membuktikan alur itu **menyambung** dari ujung ke ujung, sebelum fase 6 mengujinya dalam skala besar dan fase 7 mengukur waktunya.

---

## 2. Kesesuaian dengan Bab I–III

> Teks Bab III tidak tersedia di sesi kerja. Kolom "Rujukan" mengikuti nomor yang tercatat di dokumen fase 0–4. **Mohon dicocokkan dengan teks Bab III Anda.**

| Hal di fase ini | Rujukan | Status |
|---|---|---|
| Alur BPS-1 sampai BPS-4 dijalankan berurutan dengan dua issuer, dua skema, dua holder, dua verifier | Tabel 3.1, 3.5 | Sesuai |
| Penerbitan tanpa transaksi blockchain (blok sebelum = sesudah) | BPS-1 | Sesuai |
| Holder mengambil lintasan terjadwal (bukan saat presentasi) dengan C dan h | BPS-2; keputusan 1b | Sesuai |
| Verifier: nonce → tanda tangan VC → masa berlaku → `credentialStatus` → `ctx` → `check()` via `eth_call` | Algoritma 3.3 | Sesuai |
| Pencabutan masuk antrean, pohon berubah hanya saat `publishRoot`, satu `updateRoot` per hari | BPS-4 | Sesuai |
| Bukti dengan root di luar jendela W = 2 ditolak | Kontrak Registry (fase 3) | Sesuai |
| Pemindaian ledger: hanya deploy dan `updateRoot`; `C`, `ctx`, `h`, `s` tidak muncul | Kriteria P2 dan P3 (pengujian resmi di fase 6) | Sesuai; pemeriksaan awal, sama dengan keputusan 4e |
| Hanya issuer (dan deployer) yang mengirim transaksi; holder dan verifier tidak | Bab III (peran aktor) | Sesuai |
| Peragaan interaktif dengan Enter per aksi | Permintaan peneliti, bukan bagian Bab III | Fitur terminal |

Tidak ada bagian Bab I–III yang diubah atau ditambah. Pemeriksaan P1–P3 dan F-series di fase ini adalah **pemeriksaan awal** dengan satu kredensial per kasus; pengujian resmi dan angka Bab IV hanya dari fase 6 dan 7 (`results/`). Gas dan waktu yang tercetak di peragaan hanyalah **gambaran**.

---

## 3. Alur dalam satu gambar

```
Andi (holder)        Issuer 1            Registry (blockchain)         Verifier
   |-- h ------------->|                        |                        |
   |<-- VC, credId ----|     (tanpa transaksi)  |                        |
   |-- C,h (HTTP) ---->|                        |                        |
   |<-- lintasan ------|                        |                        |
   |<------------------------ permintaan: nonce + tanda tangan ----------|
   |-- VC + bukti Groth16 + root ------------------------------------>   |
   |                                            |<-- check() eth_call ---|
   |                                            |--- sah / tidak ------->|
   |                   revoke → antrean         |                        |
   |                   publishRoot ---updateRoot(root)--> epoch 2        |
```

Hanya satu panah yang berupa **transaksi**: `updateRoot` dari issuer. Semua yang lain adalah pesan antar-aktor atau pembacaan (`eth_call`).

---

## 4. Mini BPS — 13 bagian peragaan

| No | Bagian | Aktor | Yang dibuktikan di terminal | Rujukan |
|---|---|---|---|---|
| 0 | Persiapan | Operator | alamat kontrak, root genesis, epoch 1 dibaca dari Registry, blok = 5 (3 deploy + 2 `updateRoot`) | 1a |
| 1 | Penerbitan | Holder, Issuer 1 | C pada VC = hitung ulang; blok sebelum = sesudah | BPS-1 |
| 2 | Lintasan | Holder, Issuer 1 | status HTTP, root lintasan = root pohon, log issuer tanpa C dan h | BPS-2, 1b |
| 3 | Permintaan | Verifier, Holder | tanda tangan sah; nonce diubah → tanda tangan ditolak | BPS-3.1 |
| 4 | Bukti | Holder | isi presentasi hanya `vcJwt, proof, root`; `s`, `credId`, lintasan tidak ikut | BPS-3.2–5 |
| 5 | Verifikasi | Verifier, Registry | enam langkah Algoritma 3.3 dari catatan verifier; 0 transaksi; 0 kontak issuer | BPS-3.6–11 |
| 6 | Replay (F6) | Penyerang | ditolak di langkah "nonce" | F6 |
| 7 | Pemantauan (P1) | Verifier | POST /path tanpa h dan dengan h tebakan → HTTP 401 | P1 |
| 8 | Issuer 2 (RQ1, F10) | Holder Sari | sertifikat berlaku diterima; kedaluwarsa ditolak di langkah "masa berlaku" | RQ1, F10 |
| 9 | Pencabutan | Issuer 1, Registry | antrean 1, pohon belum berubah; dua `updateRoot` (epoch 2 dan 3); root dan prevRoot dibaca dari kontrak | BPS-4 |
| 10 | Dicabut (F4) | Holder | jawaban `{"revoked":true}`; `present()` gagal dengan galat asli | F4 |
| 11 | Bukti lama (F3) | Verifier | `isValidRoot` false → ditolak; bukti baru diterima | F3, F1 |
| 12 | Pindai ledger | Pengamat | 11 nilai dicari → 0 kemunculan; transaksi hanya deploy (3) dan `updateRoot` (4) | P2, P3 |

---

## 5. Berkas dan penjelasan fungsi

| Berkas | Isi |
|---|---|
| `scripts/fase5-alur.js` | `runAlur()` + penjalan terminal (interaktif) |
| `test/fase5-alur.test.js` | 13 tes yang memanggil `runAlur()` tanpa Enter dan menangkap keluarannya |

Rujukan nomor baris untuk `scripts/fase5-alur.js` (versi saat dokumen ini dibuat):

| Baris | Bagian | Penjelasan |
|---|---|---|
| 35 | `runAlur({ provider, aksi, cetak })` | Fungsi utama. `aksi` = jeda sebelum tiap pertukaran data (bawaan tanpa jeda, dipakai tes); `cetak` = tempat keluaran (tes menangkapnya). |
| 39 | `langkahV(d)` | Mencetak catatan langkah verifier (`d.steps`) apa adanya: nama langkah dan detail dari kode verifier sendiri. |
| 42 | `sesi(holder, cred, verifier)` | Satu sesi: verifier membuat permintaan, ctx dicatat (untuk dicari di ledger), holder membuat bukti. |
| 49–66 | Bagian 0 | Memanggil `createLocalSystem()`; membaca epoch dan keabsahan root genesis dari **kontrak**, bukan dari memori issuer. |
| 68–88 | Bagian 1 | Dua kali `prepareIssuance()` (dua ijazah); `issue()`, `receiveCredential()`; menghitung ulang C dan membandingkannya dengan VC; selisih nomor blok. Nilai `h` dan `s` dikumpulkan di `hasil.rahasia` **hanya agar tes dapat memastikan keduanya tidak tercetak**. |
| 90–101 | Bagian 2 | `syncPaths()`; membandingkan root lintasan dengan root pohon; memeriksa log issuer. |
| 103–111 | Bagian 3 | `createRequest()`; `verifyRequest()` benar dan dengan nonce diubah. |
| 113–122 | Bagian 4 | `present()`; memeriksa isi presentasi tidak memuat `s`, `credId`, `siblings`, `oldKey`, `isOld0`. |
| 124–135 | Bagian 5 | `verifyPresentation(... "eth_call")`; blok dan log issuer sebelum dan sesudah. |
| 137–156 | Bagian 6–7 | Replay; dua POST /path tanpa autentikasi yang benar. |
| 158–173 | Bagian 8 | Issuer kedua, dua sertifikat, masa berlaku. |
| 175–197 | Bagian 9 | Bukti disiapkan **sebelum** pencabutan; `revoke()`; dua `publishRoot()`; tabel epoch/root/prevRoot/pencabutan/gas; pembacaan Registry. |
| 199–208 | Bagian 10 | Jawaban issuer untuk kredensial dicabut; galat `present()`. |
| 210–221 | Bagian 11 | Bukti lama vs baru; `isValidRoot` dibaca langsung. |
| 223–243 | Bagian 12 | `pindaiLedger()` (fase 3) mencari 11 nilai; `ringkasTransaksi()`; mengumpulkan alamat pengirim semua transaksi. |
| 245–266 | Ringkasan | 11 pemeriksaan + 2 baris informasi (gas dan waktu, bukan keputusan). |
| 271–284 | Penjalan | `hardhat run`: provider tanpa cache; `aksi` interaktif (Enter); `LANGSUNG=1` atau non-terminal tanpa jeda; `process.exit` karena koneksi keep-alive `fetch`. |

---

## 6. Hasil

### Tes (13 lolos)

Alur dijalankan **sekali**, lalu 13 pernyataan memeriksa hasilnya: semua pemeriksaan sesuai; penerbitan tanpa transaksi; verifikasi tanpa transaksi dan tanpa kontak issuer; F6; P1; RQ1 dan F10; F4; F3 dan F1; P2 dan P3 (termasuk "verifier tidak pernah mengirim transaksi"); urutan gas; **nilai `s` dan `h` tidak muncul di keluaran**; keluaran memuat pesan galat asli dan tidak memuat angka constraint lama "20.498"; dan tepat 19 aksi, masing-masing dengan pengirim, penerima, dan isi.

### Peragaan (contoh keluaran nyata)

```
epoch  root                 prevRoot             pencabutan  gas
1      8868682256…518674    0                    0           70340
2      1154418139…819839    8868682256…518674    1           56052
3      1154418139…819839    1154418139…819839    0           36152
...
kemunculan di blockchain     0   rincian: {}
transaksi per fungsi         {"(deploy kontrak)":3,"updateRoot":4}
```

Gas di atas adalah **gas total** satu kali jalan (gambaran). Angka untuk Bab IV hanya dari `results/` (fase 7). Ingat catatan fase 3: bandingkan gas **eksekusi**, bukan gas total.

---

## 7. Catatan desain dan keterbatasan

1. **Kedua issuer punya root genesis yang sama** (`8868682256…518674`) karena pohon baru hanya berisi daun genesis yang sama. Wajar, dan tidak membocorkan apa pun: Registry menyimpan root **per issuer**.
2. **Dua `updateRoot` berturut-turut tanpa pencabutan menghasilkan root yang sama** (epoch 2 dan 3 pada tabel di atas), tetapi `prevRoot` ikut bergeser; itu sebabnya bukti epoch 1 jatuh di luar jendela pada epoch 3.
3. **Serangan `isOld0` tidak diperagakan di alur ini.** Celahnya dibuktikan pada varian lama di fase 1, dan sirkuit utama yang sudah diperbaiki menolaknya di fase 2 dan fase 4 (keputusan 4d).
4. **Kebocoran terbatas ke holder lewat lintasan non-inklusi** (lihat catatan di `CLAUDE.md`) belum diuji; direncanakan di fase 6.
5. **Pemeriksaan P2 di sini hanya mencari nilai tertentu** (`C`, `ctx`, `h`, `s`) dalam data transaksi dan log. Itu tidak membuktikan tidak ada informasi lain yang bocor; pengujian resmi di fase 6.
6. **Satu kredensial per kasus.** Hasil di sini bukan data statistik.
7. **Versi perintah terpisah per langkah** ditunda ke akhir proyek sesuai permintaan Anda; saat ini cukup Enter per aksi.

---

## 8. Panduan menjalankan

```bash
git pull
npm ci          # hanya bila belum pernah, atau package-lock berubah
npm run test:fase5
npm run fase5
```

- `npm run fase5` berhenti sebelum setiap aksi dengan `AKSI dari → ke: isi` lalu `[Enter] jalankan aksi ini…`.
- Tanpa jeda: `LANGSUNG=1 npm run fase5` (Linux/WSL) atau `$env:LANGSUNG=1; npm run fase5` (PowerShell). Hardhat menolak opsi seperti `--langsung`, karena itu dipakai variabel lingkungan.
- Pembuatan bukti memakan sekitar 1,5 detik; ada 5 bukti di alur ini, jadi seluruh peragaan sekitar 10 detik di luar waktu Enter Anda.

**Cara membaca keluaran:**

| Yang tercetak | Artinya |
|---|---|
| `blok sebelum / sesudah … ✔ true tidak ada transaksi` | Tidak ada transaksi di langkah itu (BPS-1, verifikasi) |
| `✔ nonce`, `✔ tanda tangan VC`, … `✔ bukti non-revocation` | Enam langkah Algoritma 3.3 dari catatan verifier |
| `✘ false (diharapkan false)` | Pemeriksaan "apakah bocor?" dan jawabannya tidak |
| tabel epoch/root/prevRoot | Bukti nyata `updateRoot` yang diperagakan |
| `kemunculan di blockchain 0` | Pemindaian ledger tidak menemukan C, ctx, h, s |

---

## 9. Uji pemahaman (jawab sebelum "lanjut ke fase 6")

1. Pada bagian 1 blok tetap 5 sebelum dan sesudah penerbitan. Mengapa penerbitan tidak membutuhkan transaksi?
2. Pada bagian 5, verifier memeriksa bukti tanpa transaksi dan tanpa menghubungi issuer. Dari mana verifier tahu root yang dipakai bukti itu sah?
3. Mengapa bukti yang dibuat di epoch 1 ditolak di epoch 3 tetapi akan diterima di epoch 2?
4. Pada bagian 7, verifier memegang C tetapi mendapat HTTP 401. Apa yang tidak dimilikinya, dan mengapa itu menjaga privasi?
5. Pada bagian 12, nilai C dicari di seluruh blockchain dan tidak ditemukan. Apa saja yang **memang** ada di blockchain?
6. Mengapa nilai `s` dan `h` tidak boleh tercetak, dan bagaimana tes memastikannya?

---

## 10. Masalah yang sering terjadi

| Gejala | Penyebab | Perbaikan |
|---|---|---|
| `Missing script: "fase5"` | Belum `git pull` | `git pull` |
| Peragaan menunggu terus | Mode interaktif menunggu Enter | Tekan Enter, atau `LANGSUNG=1` |
| `HH305: unrecognized parameter` | Memberi opsi tambahan ke `hardhat run` | Pakai `LANGSUNG=1`, bukan opsi |
| Tes lambat | Pembuatan bukti Groth16 (±1,5 detik tiap kali) | Normal |
