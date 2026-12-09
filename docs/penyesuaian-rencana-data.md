# Penyesuaian Rencana Data Percobaan (tanpa mengubah Bab I–III)

Berkas acuan: `Rencana_Data_Percobaan_Paper_ZKP_Revocation.xlsx` (99 butir data, E0–E13, klaim K01–K20).
Prinsip: **Bab I–III tetap dikunci. Yang disesuaikan adalah Excel dan angka `[D]` di paper**, bukan rancangan sistem.
Status dokumen: usulan, menunggu persetujuan peneliti. Teks Bab III tidak tersedia di sesi kerja; pencocokan dengan Bab III dilakukan peneliti.

## 1. Perubahan yang dilakukan di Excel

| No | Sheet / butir | Isi lama (dummy) | Isi baru | Dasar |
|---|---|---|---|---|
| 1 | Daftar Data E8-02 `registerIssuer` | Gas `registerIssuer` 92.300 | Ubah nama butir menjadi "updateRoot pertama (issuer baru)"; isi dari hasil ukur (awal: eksekusi 48.776 gas) | Kontrak tidak punya fungsi `registerIssuer`; issuer terdaftar pada `updateRoot` pertama. `results/fase3-gas.json` |
| 2 | Daftar Data E12-02 | Hash tx `registerIssuer`, 3 `updateRoot`, 1 verifikasi (5 tx) | Hash tx `updateRoot` pertama, 2 `updateRoot` berikutnya, 1 verifikasi (`eth_call` tanpa tx) | Konsisten dengan no 1 |
| 3 | Daftar Data E2-01; F-E2 Sirkuit (baris dummy) | 3.264 / 5.328 / 7.392 / 9.456 | **7.682 / 11.954 / 16.226 / 20.498** (d = 8/16/24/32) | `results/fase1-constraints.json` |
| 4 | Daftar Data E2-05; F-E2 "Dummy paper" | 258 per level, 1.200 konstanta | **534 per level** (intersep dihitung ulang dari 4 titik; R² dihitung otomatis) | Selisih tiap 8 level = 4.272 → 534 per level |
| 5 | Daftar Data E2-04 | zkey 1,9 / 3,0 / 4,1 / 5,2 MB | **3,4 / 5,5 / 7,0 / 9,6 MB** (3.383.854 / 5.457.264 / 7.006.384 / 9.604.080 B) | `results/fase2-setup.json` |
| 6 | Daftar Data E2-07 | 1 kontribusi + beacon | Tidak berubah. Catat sumber beacon: teks tetap `revocation-terminal/beacon/20261130` (beacon tidak menambah keacakan) | Keterbatasan trusted setup, `docs/fase-2-trusted-setup.md` |
| 7 | Daftar Data E8-03, E8-05, E8-07, E8-08, E8-09, E8-10; E11-04 | 83.600 / 43.700 / 226.400 / 253.100 / 43.300 / 24.500 / 26.400–31.400 / 15,95 M | Kosongkan; isi hanya dari hasil ukur E8 | Aturan 5: angka Bab IV hanya dari `results/` |
| 8 | Daftar Data E4-01, E4-02, E4-03, E4-04 | witness 0,04–0,10; bukti 0,34–0,78; median 0,38/0,55/0,71/0,88; RAM 285–418; verifikasi 15–16 ms | Kosongkan; isi dari E4 di laptop uji | Sirkuit sekitar 2 kali lebih besar dari dugaan paper |
| 9 | Ringkasan E13-01 (putusan A1) | "Lulus (0,88 s)" | Tentukan dari data. **Tidak boleh dipilih sebelum data ada** | Ambang A1 = 1,0 s tidak diubah setelah melihat hasil |
| 10 | Klaim K01 | "cukup cepat" | Tidak diubah. Bila A1 gagal, H1 dilaporkan tidak terpenuhi (temuan sah Bab IV) | — |
| 11 | Dataset, parameter | Seed `[isi]` | Isi satu seed tetap sebelum E1 dijalankan | Reproduksibilitas (K20) |

## 2. Butir yang tidak berubah, tetapi perlu penugasan fase

| Butir | Fase | Catatan |
|---|---|---|
| E2-02, E2-03, E2-06 (waktu kompilasi/setup, rincian komponen) | Pelengkap fase 2 | Hasil ke `results/fase2-setup.json` |
| E8-01 (gas deploy, bytecode) | Pelengkap fase 3 | Hasil ke `results/fase3-gas.json` |
| E1 (dataset 1.200), E3-01..08, E5, E9, E10 | Fase 6 | E3-06 (mutasi 500x), E3-07 (ablasi ctx), E5, E9-07 adalah percobaan di Excel, bukan perubahan Bab III |
| E0 (env.json), E4, E6, E7, E8 | Fase 7 | Dijalankan di laptop uji peneliti |
| E12 | Fase 8 | Butuh wallet peneliti, kunci hanya di `.env` lokal |
| E11, E13 | Fase 9 | Pembanding Bitstring dinilai analitik |

## 3. Selisih terhadap Bab III yang sudah diketahui (bukan baru)

| No | Selisih | Status |
|---|---|---|
| 1a | Daun genesis saat pohon dibuat (root pohon kosong = 0 ditolak kontrak) | Disetujui; perlu 1 kalimat di Bab III 3.3.2 (peneliti yang menulis) |
| 1b | Layanan lintasan memakai C dan h = Poseidon(s) | Disetujui; perlu 1 kalimat di 3.2.2 (peneliti yang menulis) |
| 1c | Tanpa constraint `isOld0 * (isOld0 - 1) === 0` | Dipilih peneliti; dicatat sebagai keterbatasan Bab IV |

## 4. Yang tidak dapat diselesaikan hanya dengan mengubah data

1. **Ambang A1 (median total ≤ 1,0 s pada d = 32) bisa gagal.** Hasilnya dilaporkan apa adanya.
2. **Celah isOld0 (1c)** dan **kebocoran terbatas ke holder lewat lintasan non-inklusi** (C milik kredensial yang dicabut) adalah keterbatasan Bab IV. Uji kebocoran lintasan (usulan butir E10-09) belum disetujui.
3. Jaminan trusted setup bersifat asumtif (satu kontributor + beacon tetap).

## 5. Keputusan yang diminta dari peneliti

| No | Keputusan | Usulan |
|---|---|---|
| 4a | Fungsi `registerIssuer` tidak ditambahkan; Excel disesuaikan (butir no 1 dan 2 di atas) | Setuju |
| 4b | Butir E10-09 (apa yang dipelajari holder sah dari lintasan non-inklusinya) ditambahkan ke Excel | Setuju atau tolak |
| 4c | Benchmark awal E4 seri A dijalankan lebih awal di laptop (satu sesi) untuk mengetahui risiko A1 | Setuju atau tolak |
