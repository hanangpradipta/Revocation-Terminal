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
| 1c | Constraint `isOld0 * (isOld0 - 1) === 0` | **DITAMBAHKAN atas keputusan peneliti (2026-12-11), menggantikan keputusan semula (tidak menambahkan).** Sirkuit utama `circuits/nonRevocation.circom` memuat constraint itu (baris 86). Algoritma 3.1 perlu satu baris tambahan di naskah Bab III. Varian lama (Algoritma 3.1 persis, TANPA constraint) disimpan di `circuits/test/nonRevocationAlgoritma31.circom` hanya sebagai pembanding yang membuktikan celah di `test/fase1-circuit.test.js`. Jangan menghapus constraint ini dari sirkuit utama tanpa persetujuan |

Keputusan fase 2 yang **disetujui peneliti** (sudah diterapkan, dapat dihapus tanpa memengaruhi desain):

| No | Penambahan di luar Bab III | Status |
|---|---|---|
| 2a | Kunci proving (±25 MB, `build/keys/`) di-commit ke repositori; ptau (72 MB) tidak | Disetujui |
| 2b | Hash R1CS dicatat di `results/fase2-setup.json` agar kunci basi terdeteksi | Disetujui |
| 2c | Kontrak Verifier diuji di EVM lokal sejak fase 2 (Bab III menempatkannya di fase Registry) | Disetujui |
| 2d | Uji TAMBAHAN: serangan isOld0 pada pembuatan **bukti sungguhan**. Setelah perbaikan 1c, sirkuit utama menolak witness serangan (bukti tidak dapat dibuat); sebelum perbaikan bukti itu diterima verifier off-chain dan kontrak Verifier | Disetujui |

Jumlah constraint sirkuit utama: 7.683 / 11.955 / 16.227 / **20.499** (d = 8/16/24/32), selisih 534 per level (constraint isOld0 menambah tepat satu, konstan). Sebelum perbaikan 1c: 7.682 / 11.954 / 16.226 / 20.498; bila naskah masih menulis 20.498, ganti. Kunci proving, vkey, dan 4 kontrak Verifier **dibuat ulang** pada 2026-12-11 dari R1CS 20.499 (hash baru di `results/fase2-setup.json`); gas deploy Verifier d=32 jadi 390.437. **Hasil `npm run bench` pertama (Windows tanpa WSL, sirkuit 20.498) tidak berlaku. Angka resmi kini ada di `results/fase7/` (laptop peneliti, WSL2, commit 805d72e, 2026-12-11): median bukti d=32 = 732,0 ms (H1 lolos), total 813,5 ms, Δ constraint 534 konstan, RAM puncak 891 MB. Catatan ukur: suhu awal tidak terukur (`-`), frekuensi awal diisi manual 3,0 GHz (WSL membaca 0), RAM WSL2 11,6 GB (Tabel 3.11 menulis 24 GB), satu pencilan 1.096,7 ms pada seri B sertifikat.**

Keputusan fase 3 yang **disetujui peneliti** (sudah diterapkan, dapat dihapus tanpa memengaruhi desain):

| No | Penambahan di luar Bab III | Status |
|---|---|---|
| 3a | Gas awal `updateRoot` (4 kondisi, total dan eksekusi) dicatat di `results/fase3-gas.json`; Bab III menempatkan pengukuran resmi di fase 7 | Disetujui |
| 3b | Uji "ledger tidak memuat C, ctx, bukti" di fase 3; pengujian privasi resmi P1–P5 di fase 6 | Disetujui |

Catatan teknis fase 3: `ethers` menyimpan permintaan baca identik 250 ms sehingga pembacaan setelah transaksi cepat bisa basi; tes dan peragaan memakai `new BrowserProvider(hre.network.provider, undefined, { cacheTimeout: -1 })`. Gas total `updateRoot` bergantung sedikit pada byte nol di root; bandingkan gas **eksekusi** (gas total dikurangi `gasIntrinsik`). Gas awal: eksekusi 48.776 / 34.476 / 14.576 / 11.776 (issuer baru / root berubah / root tetap pertama / root tetap berturut-turut). `updateRoot` menerima root apa pun dari issuer (issuer dipercaya).

Keputusan fase 4 yang **disetujui peneliti** (sudah diterapkan, dapat dihapus tanpa memengaruhi desain):

| No | Penambahan di luar Bab III | Status |
|---|---|---|
| 4d | Uji TAMBAHAN: serangan isOld0 pada sistem utuh dengan root yang **terdaftar di Registry** (siblings disimulasikan dari pohon issuer = penyerang terkuat). Setelah perbaikan 1c, bukti tidak dapat dibuat, sehingga F4 terjamin oleh sirkuit; sebelum perbaikan bukti kredensial dicabut diterima verifier | Disetujui |
| 4e | Uji awal tingkat aplikasi: verifikasi tanpa transaksi dan tanpa kontak issuer (P2, P5), log layanan tanpa C dan h (dasar P4), replay F5/F6; pengujian resmi tetap fase 6 | Disetujui |

Usulan penyesuaian Excel `Rencana_Data_Percobaan_Paper_ZKP_Revocation.xlsx` tanpa mengubah Bab I–III ada di `docs/penyesuaian-rencana-data.md` (keputusan 4a–4c di sana, belum dijawab peneliti: tidak menambah `registerIssuer`, butir E10-09, benchmark E4 awal). Catatan: 4a–4c adalah usulan Excel, 4d–4e adalah penambahan uji fase 4.

Catatan teknis fase 4: pustaka terkunci `did-resolver` 5.0.1, `ethr-did-resolver` 14.1.4, `ethr-did-registry` 2.0.0, `jose` 5.10.0, `express` 5.3.0 (mengikuti repositori lama; cocokkan dengan Tabel 3.11). Akun uji Hardhat memakai mnemonic publik (jangan untuk Sepolia). Peragaan `hardhat run` memanggil `process.exit` karena koneksi keep-alive `fetch`. Peragaan fase 4 interaktif (permintaan peneliti): setiap pertukaran data diawali "AKSI dari → ke" dan menunggu Enter (18 aksi); `LANGSUNG=1` atau keluaran non-terminal menjalankan tanpa jeda; Hardhat menolak opsi `--langsung`. Fase 5 sebaiknya meneruskan pola ini. Catatan fase 5: `runAlur({provider, aksi, cetak})` dipakai peragaan dan tes (tes memberi `aksi` kosong dan menangkap `cetak`); 19 aksi; pemeriksaan P1–P3/F awal bukan data Bab IV; `hasil.rahasia` hanya untuk tes (memastikan s dan h tak tercetak). Tidak ada penambahan di luar Bab III. Kode fase 4 diadaptasi dari repositori lama `Revocation-Blockchain.V1` (branch `terminal`, tidak diubah).

Keputusan fase 6 yang **disetujui peneliti** (dapat dihapus tanpa memengaruhi desain):

| No | Penambahan di luar Bab III | Status |
|---|---|---|
| 6a | Pengukuran apa yang dipelajari holder sah dari lintasan non-inklusinya (`test/fase6-lintasan-holder.test.js`, `results/fase6-lintasan-holder.json`, langkah 6 peragaan). Hasil awal: 30 lintasan satu holder → 18–22 nilai C kredensial dicabut berbeda terlihat dari 100 | Disetujui |
| 6b | Ijazah mendapat atribut wajib `fakultas` dan `nomorIjazah` (`SCHEMAS[1].attributes`, `SAMPLE_SUBJECTS.ijazah`, data sintetis; permintaan peneliti). Daftar atribut di Bab III perlu disesuaikan oleh peneliti. Tanpa panggilan acak baru: hash sertifikat dan jadwal pencabutan tetap sama dengan repositori lama, hanya hash ijazah.json berubah | Disetujui |

Catatan fase 6: data sintetis identik dengan repositori lama (hash manifest sama; seed 20261112). H3 = F1–F9 sesuai (F10 terpisah) dan skor P = jumlah P lolos: aturan dari kode referensi, **peneliti perlu mencocokkan dengan Bab III**. F9 diuji dua varian (isi diubah, kunci lain). `results/fase6-*.json` berisi `generatedAt`; tes menimpanya tiap jalan (seperti `fase3-gas.json`): `git checkout results/` bila bukan data Bab IV yang dimaksud. P4 memakai `Math.random`.

Keputusan fase 7 yang **disetujui peneliti** (dapat dihapus tanpa memengaruhi desain):

| No | Penambahan di luar Bab III | Status |
|---|---|---|
| 7a | Seri B (ijazah vs sertifikat) dan seri C (pohon berisi 10/50/100 pencabutan) pada E4 | Disetujui |
| 7b | Pengukuran sisi issuer E6 (sisip, ukuran, bangun ulang, lintasan, latensi HTTP) | Disetujui |
| 7c | Uji menyeluruh E7 (1.200 kredensial × 3 skenario, TP/TN/FP/FN) | **Dihapus** atas permintaan peneliti (kode, tes, `bench:e7`, langkah peragaan dibuang) |
| 7d | Pembanding status eksplisit (`contracts/baseline/ExplicitStatus.sol`) dan Bitstring analitik (GZIP nyata) | Disetujui dengan syarat: kontrak eksplisit hanya memeriksa rumus g_e analitis (Pers. 3.6); di Bab IV pembanding tetap ditulis analitis (3.6.4) |

Catatan fase 7: **ambang H1 diputuskan** (sesudah peneliti menyerahkan draf Bab I–III 26-11-2026): Tabel 3.10 = median waktu **bukti** d=32 ≤ 1 detik dan Δ constraint konstan; Excel A1 (median total witness+bukti ≤ 1,0 s) mengalah dan hanya dilaporkan sebagai informasi tambahan. `results/fase7/h1.json` memuat keduanya. Aturan H3 = F1–F9 dan Skor P = jumlah P lolos juga **sudah cocok** dengan Tabel 3.10 dan Persamaan 3.7. Angka resmi hanya dari laptop peneliti (isi `BENCH_DAYA/MODE/APLIKASI/SUHU_AWAL/FREKUENSI_AWAL`); hasil cloud tidak di-commit; tes menulis ke memori. Seri pembuktian lewat proses anak (`scripts/lib/bench-worker.js`) agar RAM puncak bersih. Banding gas pada gas eksekusi. Gas deterministik: `updateRoot` eksekusi 48.776 / 34.476 / 17.376 (pertama / root berubah / tunak), `check()` estimateGas 235.979, verifyProof 226.142.

Keputusan fase 8 yang **MENUNGGU persetujuan peneliti** (dapat dihapus tanpa memengaruhi desain inti):

| No | Penambahan di luar Bab III | Status |
|---|---|---|
| 8a | Pembagian akun: tiga akun baru dibuat lokal (`npm run sepolia:wallet` → `.env`); hanya deployer diisi dari faucet, deployer mendanai issuer 0,01 ETH; verifier memakai kunci acak tanpa saldo | Menunggu |
| 8b | **Empat** `updateRoot` (3 issuer 1: genesis, pencabutan, hari tanpa pencabutan + 1 genesis issuer 2), bukan "tiga kali" di 3.6.3; tiga saja tidak dapat memperlihatkan root kedaluwarsa dan dua issuer sekaligus | Menunggu (atau peneliti menulis di Bab IV) |
| 8c | Pemeriksaan isi transaksi demonstrasi (tanpa C/h/s/ctx/bukti), `estimateGas` `check()` di Sepolia, gas eksekusi dibandingkan lokal; bukan metrik resmi | Menunggu |
| 8d | Penjaga `chainId` 11155111, latihan lokal `fase8:lokal`, dan `Issuer.publishRoot` membaca epoch pada blok transaksinya (`blockTag`); perilaku lokal tidak berubah | Menunggu |

Catatan fase 8: kode demonstrasi satu untuk dua jaringan: `runSepolia({provider, dompet, alamatRegistriDid, danaIssuerWei, aksi, cetak, tautanTx})` di `src/app/demo-sepolia.js` (dipakai `scripts/fase8-sepolia.js` untuk Sepolia, `scripts/fase8-lokal.js` dan `test/fase8-sepolia.test.js` untuk Hardhat). **Sesi cloud tidak dapat menjangkau Sepolia** (proxy menolak host RPC), jadi Sepolia nyata BELUM pernah dijalankan; hanya Hardhat lokal (21 tes). Peragaan menampilkan bukti asal-usul mentah per langkah (`src/chain/bukti.js`: hash transaksi dihitung ulang, pengirim dipulihkan dari tanda tangan, alamat kontrak, hash kode vs kompilasi, storage mentah, tanda tangan VC, root dari lintasan; ringkasan menghitung perbandingan yang lolos); permintaan peneliti setelah kritik bahwa keluaran awal hanya kata-kata. Hasil resmi nanti di `results/fase8/sepolia.json` (alamat, hash, gas; tanpa kunci, s, h, alamat RPC lengkap); `hasil.rahasia` hanya untuk tes. Kunci privat hanya di `.env` lokal peneliti (izin 0600, diabaikan git); jangan pernah diminta atau diterima di chat. RPC bawaan `ethereum-sepolia-rpc.publicnode.com`; alamat RPC lengkap tidak boleh dicetak/dicatat (bisa memuat kunci API), hanya host. Registri did:ethr resmi Sepolia `0x03d5003bf0e79C5F5223588F347ebA39AfbC3818` (bawaan ethr-did-resolver; `sepolia:cek` memeriksa kodenya). Regex tes "tanpa rujukan dokumen" harus tahan potongan alamat acak seperti `...Bab`.

## Temuan yang harus dicatat (belum dimasukkan ke dokumen)

**Kebocoran terbatas ke holder lewat lintasan non-inklusi.** Bila jalur C berakhir di daun lain (`isOld0 = 0`), lintasan memuat `oldKey`/`oldValue` daun itu: daun genesis (publik, tidak sensitif) **atau commitment C milik kredensial yang sudah dicabut**. Yang bocor hanya nilai C (tanpa atribut/identitas), hanya ke holder yang memiliki h, dan tidak ke verifier (input privat sirkuit). Holder yang meminta berulang dapat mengumpulkan beberapa C yang dicabut dan memperkirakan jumlah pencabutan; bila ia mengenal C milik orang lain, ia dapat memastikan orang itu dicabut. **Belum diperiksa** apakah Bab III sudah membahasnya. Uji P3 hanya memeriksa blockchain dan pihak tanpa autentikasi, jadi tidak mencakup ini. **Sudah diukur di fase 6 (keputusan 6a):** holder dengan 30 kredensial melihat 18–22 dari 100 nilai C dicabut.

Rekomendasi yang belum disetujui/dikerjakan:
- Catat sebagai keterbatasan di Bab IV (usulan kalimat ada di percakapan; tulis ulang bila diminta).
- Fase 6 (selesai, keputusan 6a): uji yang mengukur seberapa banyak yang dipelajari holder sah dari lintasannya sendiri.
- Fase 1 dokumen bagian 8: tambahkan catatan ini di samping keputusan 1c, bila peneliti setuju.

Celah isOld0 (diperbaiki): template SMTVerifier circomlib tidak membatasi isOld0 pada 0 atau 1; varian Algoritma 3.1 persis terbukti rentan (fase 1 dan, sebelum perbaikan, fase 2 dan 4d); sirkuit utama sekarang menolak serangan itu. Narasi Bab IV: temuan dan perbaikan, bukan keterbatasan tersisa (kalimat usulan di `docs/fase-1-sirkuit.md` bagian 8 dan `docs/fase-2-trusted-setup.md` bagian 8). Kebocoran C ke holder lewat lintasan non-inklusi (6a) tetap keterbatasan.

Catatan trusted setup (fase 2): satu kontributor + beacon dari teks tetap (`revocation-terminal/beacon/20261130`), jadi keamanan setup asumtif; beacon tidak menambah keacakan. Usulan kalimat keterbatasan ada di `docs/fase-2-trusted-setup.md` bagian 9.

## Status fase

| Fase | Isi | Status |
|---|---|---|
| 0 | Fondasi: field, Poseidon, s/h/C/ctx, pohon pencabutan + genesis | ✔ |
| 1 | Sirkuit `NonRevocation(d)`, Circomspect, serangan isOld0 | ✔ (menunggu peneliti) |
| 2 | Trusted setup Groth16, kunci, kontrak Verifier, bukti sungguhan | ✔ (menunggu peneliti) |
| 3 | Kontrak `RevocationRegistry` (W = 2), check() eth_call, gas awal | ✔ (menunggu peneliti) |
| 4 | Issuer (did:ethr, VC ES256K), holder, verifier | ✔ (menunggu peneliti) |
| 5 | Alur end-to-end di terminal (`scripts/fase5-alur.js`, `runAlur`) | ✔ (menunggu peneliti) |
| 6 | Data sintetis, uji F1–F10 dan P1–P5 (`src/scenarios/`, `data/synthetic/`) | ✔ (menunggu peneliti) |
| 7 | Benchmark (H1, RQ3): alat di `src/bench/`, `scripts/07-*.js` | ✔ alat (menunggu peneliti menjalankan di laptop uji) |
| 8 | Demonstrasi Sepolia (`src/app/demo-sepolia.js`, `scripts/fase8-*.js`, `src/chain/sepolia.js`) | ✔ kode dan tes lokal; **belum dijalankan di Sepolia** (menunggu peneliti: wallet, faucet, `npm run fase8`) |
| 9 | Analisis biaya/privasi, laporan | belum |

Repositori lama (referensi, jangan diubah): `hanangpradipta/Revocation-Blockchain.V1`, branch `v1-web-lengkap` (dengan web) dan `terminal`.

## Perintah

`npm ci` · `npm test` (190 tes) · `npm run fase0` … `fase7` · `npm run test:fase0` … `test:fase8` · `npm run fase8:lokal` (latihan) · `npm run sepolia:wallet` / `sepolia:cek` / `fase8` (Sepolia, butuh `.env` dan ETH uji) · `npm run bench` (E0/E4/E6/E8 → `results/fase7/`, di laptop uji) · `npm run data:generate` · `npm run circuit:compile` / `circuit:lint` (butuh circom 2.2.2 dan circomspect 0.9.0; hasil kompilasi sudah ada di `build/circuits/`) · `npm run ptau:download` / `setup:groth16` (hanya bila setup diulang; jangan diulang tanpa alasan karena kunci dan kontrak Verifier berubah). Sejak fase 2, `hardhat test` mengompilasi kontrak (compiler Solidity 0.8.28 diunduh otomatis pertama kali).

## Git

- Push biasa saja ke `main`, dan cabang `fase-N` untuk menandai akhir fase. **Jangan force push.** Tag ditolak proxy, pakai cabang.
- Jangan membuat PR kecuali diminta.
- Akhiri pesan commit dengan baris `Co-Authored-By: …` dan `Claude-Session: …` sesuai pengingat sesi.
- Peneliti memakai Windows 11 + WSL2 Ubuntu (Node via nvm, tanpa sudo npm). Folder lokal peneliti: `~/Revocation-Terminal`.

## Gaya peragaan terminal (permintaan peneliti)

Keluaran peragaan **tanpa ikon** (tanpa tanda centang atau silang) dan **tanpa rujukan dokumen** (BPS, Bab, Tabel, Persamaan, Algoritma, nomor keputusan); setiap langkah fase 0 sampai 3 menunggu Enter lewat `scripts/lib/jeda.js`, fase 4 sampai 7 menunggu Enter pada setiap AKSI. Peragaan harus menampilkan **bukti teknis nyata per langkah** (nilai antara, perhitungan ulang, pesan galat asli, baris kode sumber), bukan kalimat keterangan tetap seperti "✔ ...". Peragaan fase 1 (`scripts/lib/replika-sirkuit.js`), fase 2 (`scripts/lib/replika-groth16.js`), dan fase 3 (`src/chain/inspeksi.js`) sudah memakai gaya ini; fase 0 belum diubah ke gaya yang sama. Peneliti sudah mengedit peragaan fase 0 sendiri (nilai penuh, tanpa kalimat ✔); jangan menimpanya. Berkas di komputer peneliti berakhiran baris CRLF (Windows); perbedaan CRLF di `git diff` bukan perubahan isi (gunakan `--ignore-cr-at-eol`). Hash berkas teks (.sol, .json) harus lewat `sha256Berkas` (`src/common/berkas.js`) yang menormalkan CRLF → LF; pemeriksaan hash mentah akan gagal di Windows. Uji perilaku Windows dengan mengganti `\n` menjadi `\r\n` (jangan `sed s/$/\r/`, itu menambah `\r` pada baris terakhir tanpa newline).

## Kebiasaan penjelasan

Peneliti belajar sambil jalan dan sering meminta penjelasan ulang yang lebih sederhana. Mulai dari analogi dan contoh kecil, baru istilah teknis. Cocokkan penjelasan dengan keluaran nyata dari peragaan.

## Catatan untuk naskah Bab III (hasil pembacaan draf 26-11-2026; peneliti yang mengubah, Bab III tetap dikunci bagi Claude)

1. 3.3.2: tambah satu kalimat daun genesis (keputusan 1a; root kosong = 0 ditolak `r ≠ 0` pada Algoritma 3.2).
2. 3.2.2: tambah satu kalimat bahwa layanan lintasan memakai C dan h (keputusan 1b).
3. 3.2.1 dan Tabel 3.5: atribut ijazah menjadi nama, nomor induk, program studi, **fakultas, nomor ijazah**, gelar, tanggal lulus (keputusan 6b), atau kembalikan data ke versi semula.
4. 3.4: bila seri C (7a) dipakai, tambah kalimat bahwa klaim "jumlah pencabutan tidak memengaruhi waktu bukti" juga diperiksa pengukuran. 3.6.4: tulis bahwa kontrak status eksplisit hanya memeriksa rumus g_e (7d).
5. Salah ketik: kata "Tertumpuk" (3.3.2, 3.4; kemungkinan hasil ganti-otomatis dari "collision"); "diterbitkanmasih" di 1.2.
6. Algoritma 3.1: tambah satu baris setelah baris 6 (`6b: constrain isOld0 · (isOld0 − 1) = 0`), dan angka constraint (bila ditulis) menjadi 20.499 pada d = 32 (keputusan 1c diubah).
7. Bab IV/V: ceritakan celah isOld0 sebagai temuan dan perbaikan (varian lama dibuktikan rentan); kebocoran C ke holder lewat lintasan non-inklusi (6a) tetap keterbatasan.
