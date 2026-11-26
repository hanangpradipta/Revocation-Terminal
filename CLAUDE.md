# Revocation-Terminal — catatan proyek (memori lintas sesi)

Prototipe modul pencabutan kredensial digital pendidikan (Sparse Merkle Tree + Groth16), **versi terminal**, untuk tesis. Dibangun **bertahap per fase**. Bahasa kerja: **Indonesia**.

## Aturan kerja (dari peneliti)

1. **Satu fase per giliran.** Setelah fase selesai, berhenti. Fase berikutnya baru dibuat bila peneliti berkata "lanjut".
2. **Setiap baris kode diberi komentar penjelasan** (bahasa Indonesia), termasuk tes dan skrip peragaan. Pernyataan perilaku tidak boleh berubah saat menambah komentar.
3. **Setiap fase membawa:** kode, tes (`npm run test:faseN`), peragaan terminal (`npm run faseN`), dan `docs/fase-N-….md` (apa dan mengapa, penjelasan fungsi dengan nomor baris, mini BPS, **tabel kesesuaian Bab I–III**, panduan menjalankan, uji pemahaman).
4. **Bab I–III dikunci.** Jangan mengubah atau menambah isinya. Hal yang melampaui teks Bab III harus ditandai jelas sebagai penambahan yang perlu persetujuan.
5. Angka untuk Bab IV hanya dari hasil terukur di `results/`, bukan dari peragaan (nilai acak).
6. Jangan meminta atau menerima rahasia di chat. Kunci privat hanya di `.env` lokal, tidak pernah di-commit. Jangan mencatat `s` atau `h` di keluaran aplikasi.

## Keputusan yang sudah dibuat

| No | Keputusan | Status |
|---|---|---|
| 1a | Daun genesis saat pohon dibuat (root pohon kosong = 0 ditolak kontrak) | Disetujui. Perlu 1 kalimat di Bab III 3.3.2 |
| 1b | Layanan lintasan memakai C **dan** h = Poseidon(s) | Disetujui. Perlu 1 kalimat di 3.2.2 |
| 1c | Constraint `isOld0 * (isOld0 - 1) === 0` | **Peneliti memilih TIDAK menambahkan** (ikuti Algoritma 3.1 persis). Jangan menambahkannya ke sirkuit utama tanpa persetujuan. Celahnya dibuktikan di tes dan dicatat sebagai keterbatasan Bab IV. Varian uji pembanding ada di `circuits/test/nonRevocationDiperbaiki.circom` |

Jumlah constraint sirkuit utama: 7.682 / 11.954 / 16.226 / **20.498** (d = 8/16/24/32), selisih 534 per level. Versi lama (dengan constraint isOld0) 20.499; bila naskah masih menulis 20.499, ganti.

## Temuan yang harus dicatat (belum dimasukkan ke dokumen)

**Kebocoran terbatas ke holder lewat lintasan non-inklusi.** Bila jalur C berakhir di daun lain (`isOld0 = 0`), lintasan memuat `oldKey`/`oldValue` daun itu: daun genesis (publik, tidak sensitif) **atau commitment C milik kredensial yang sudah dicabut**. Yang bocor hanya nilai C (tanpa atribut/identitas), hanya ke holder yang memiliki h, dan tidak ke verifier (input privat sirkuit). Holder yang meminta berulang dapat mengumpulkan beberapa C yang dicabut dan memperkirakan jumlah pencabutan; bila ia mengenal C milik orang lain, ia dapat memastikan orang itu dicabut. **Belum diperiksa** apakah Bab III sudah membahasnya. Uji P3 yang direncanakan hanya memeriksa blockchain dan pihak tanpa autentikasi, jadi tidak mencakup ini.

Rekomendasi yang belum disetujui/dikerjakan:
- Catat sebagai keterbatasan di Bab IV (usulan kalimat ada di percakapan; tulis ulang bila diminta).
- Fase 6: tambahkan uji yang mengukur seberapa banyak yang dipelajari holder sah dari lintasannya sendiri.
- Fase 1 dokumen bagian 8: tambahkan catatan ini di samping keputusan 1c, bila peneliti setuju.

Eksploitabilitas celah isOld0 di sistem lengkap: penyerang butuh siblings jalur C, sedangkan layanan issuer tidak melayani kredensial dicabut (1b). Seberapa mudah mendapatkan siblings dari sumber lain **belum dianalisis**.

## Status fase

| Fase | Isi | Status |
|---|---|---|
| 0 | Fondasi: field, Poseidon, s/h/C/ctx, pohon pencabutan + genesis | ✔ |
| 1 | Sirkuit `NonRevocation(d)`, Circomspect, serangan isOld0 | ✔ (menunggu peneliti) |
| 2 | Trusted setup Groth16, kunci, kontrak Verifier | belum |
| 3 | Kontrak `RevocationRegistry` (W = 2) | belum |
| 4 | Issuer (did:ethr, VC ES256K), holder, verifier | belum |
| 5 | Alur end-to-end di terminal | belum |
| 6 | Data sintetis, uji F1–F10 dan P1–P5 | belum |
| 7 | Benchmark (H1, RQ3) di laptop uji | belum |
| 8 | Demonstrasi Sepolia (butuh wallet peneliti + `.env`) | belum |
| 9 | Analisis biaya/privasi, laporan | belum |

Repositori lama (referensi, jangan diubah): `hanangpradipta/Revocation-Blockchain.V1`, branch `v1-web-lengkap` (dengan web) dan `terminal`.

## Perintah

`npm ci` · `npm test` · `npm run fase0` · `npm run fase1` · `npm run test:fase0` · `npm run test:fase1` · `npm run circuit:compile` / `circuit:lint` (butuh circom 2.2.2 dan circomspect 0.9.0; hasil kompilasi sudah ada di `build/circuits/`).

## Git

- Push biasa saja ke `main`, dan cabang `fase-N` untuk menandai akhir fase. **Jangan force push.** Tag ditolak proxy, pakai cabang.
- Jangan membuat PR kecuali diminta.
- Akhiri pesan commit dengan baris `Co-Authored-By: …` dan `Claude-Session: …` sesuai pengingat sesi.
- Peneliti memakai Windows 11 + WSL2 Ubuntu (Node via nvm, tanpa sudo npm). Folder lokal peneliti: `~/Revocation-Terminal`.

## Kebiasaan penjelasan

Peneliti belajar sambil jalan dan sering meminta penjelasan ulang yang lebih sederhana. Mulai dari analogi dan contoh kecil, baru istilah teknis. Cocokkan penjelasan dengan keluaran nyata dari peragaan.
