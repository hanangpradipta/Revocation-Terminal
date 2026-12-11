# Fase 8 — Demonstrasi di jaringan uji Sepolia

> **Ringkas:** Fase ini menjalankan modul pencabutan di **jaringan uji publik Sepolia**, satu kali, pada kedalaman 32. Dua issuer memublikasikan root, satu ijazah dicabut, tiga hari `updateRoot` berlalu, lalu verifier memeriksa lewat `eth_call`: kredensial sah **diterima**, kredensial dicabut dan root kedaluwarsa **ditolak**. Alamat kontrak dan hash transaksi dicatat di `results/fase8/sepolia.json` agar siapa pun dapat membuktikannya di penjelajah blok.
> **Yang sudah diuji di sesi kerja ini:** seluruh kode demonstrasi, di jaringan **Hardhat lokal** (21 tes). **Yang belum:** menjalankannya di Sepolia sungguhan. Sesi kerja ini tidak dapat menjangkau Sepolia, jadi **hanya Anda yang dapat menjalankannya** (butuh ETH uji dari faucet). Bagian 8 adalah tutorial lengkapnya.
> **Penambahan di luar Bab III yang memerlukan persetujuan Anda:** 8a–8d (bagian 2).

---

## 0. Posisi fase ini

| Fase | Isi | Status |
|---|---|---|
| 0–7 | Fondasi sampai benchmark | ✔ |
| **8** | **Demonstrasi Sepolia** | **✔ kode dan tes lokal; menunggu Anda menjalankan di Sepolia** |
| 9 | Analisis biaya/privasi dan laporan | belum |

---

## 1. Apa yang dikerjakan dan untuk apa

**Analogi.** Fase 3 sampai 7 memakai *simulator*: blockchain palsu di komputer sendiri yang hilang setelah selesai. Fase 8 adalah **uji coba di jalan raya sungguhan**, tetapi di jalan latihan publik (Sepolia): transaksinya sungguh masuk ke jaringan yang dipakai orang lain, tercatat permanen, dan bisa dicari oleh siapa saja di situs penjelajah blok. ETH-nya tidak bernilai uang, jadi tidak ada risiko finansial.

Mengapa perlu? Bab III menyatakan pengukuran di Hardhat lokal, **demonstrasi** di Sepolia. Demonstrasi membuktikan bahwa modul tidak hanya jalan di simulator: kontrak benar-benar terpasang di jaringan publik, issuer benar-benar membayar gas, dan verifier benar-benar memeriksa lewat jaringan nyata tanpa mengirim transaksi.

| Bagian | Berkas | Fungsi |
|---|---|---|
| Konfigurasi dan alat jaringan | `src/chain/sepolia.js` | baca `.env`, buat dompet, penjaga jaringan, tunggu blok, periksa isi transaksi |
| Inti demonstrasi | `src/app/demo-sepolia.js` | seluruh skenario (jaringan apa pun) |
| Pembuat dompet | `scripts/08-siapkan-wallet.js` | `npm run sepolia:wallet` |
| Pemeriksa kesiapan | `scripts/08-cek-sepolia.js` | `npm run sepolia:cek` |
| Demonstrasi Sepolia | `scripts/fase8-sepolia.js` | `npm run fase8` |
| Latihan lokal | `scripts/fase8-lokal.js` | `npm run fase8:lokal` |
| Tes | `test/fase8-sepolia.test.js` | `npm run test:fase8` (21 tes) |

**Satu kode, dua jaringan.** `runSepolia()` menerima `provider` dan dompet dari luar. Tes dan latihan lokal memberinya Hardhat; skrip Sepolia memberinya Sepolia. Karena itu perilaku di Sepolia sudah teruji; yang berbeda hanya kecepatan dan biaya jaringan.

---

## 2. Kesesuaian dengan Bab I–III

> Dibandingkan dengan teks naskah (draf 26-11-2026), bagian 3.6.3, Tabel 3.1, 3.2.1, Tabel 3.11, dan langkah 10 prosedur penelitian.

| Hal di fase ini | Rujukan | Status |
|---|---|---|
| Demonstrasi **satu kali**, konfigurasi **kedalaman 32** | 3.6.3 | Sesuai |
| Penerapan kontrak Registry dan Verifier | 3.6.3 | Sesuai |
| Penerbitan satu kredensial dari **setiap issuer** (satu ijazah, satu sertifikat) | 3.6.3, Tabel 3.1 | Sesuai. Ijazah kedua (B) diterbitkan khusus untuk dicabut |
| Pencabutan **satu ijazah** | 3.6.3 | Sesuai (ijazah B) |
| Verifikasi lewat `eth_call` untuk kredensial sah, **dicabut**, dan **root kedaluwarsa** | 3.6.3 | Sesuai (bagian 4, langkah 7) |
| Latensi Sepolia **tidak** dicatat sebagai metrik | 3.6.3 | Sesuai: tidak ada waktu yang dicatat di `results/fase8` |
| Dua issuer, dua skema, satu verifier di Sepolia | Tabel 3.1 | Sesuai (satu verifier; pembuatan buktinya di komputer Anda) |
| Registri did:ethr (ERC-1056) resmi di Sepolia; DID berbentuk `did:ethr:0xaa36a7:<kunci publik>` | 3.2.1, Tabel 3.3 | Sesuai. Alamat registri `0x03d5003bf0e79C5F5223588F347ebA39AfbC3818` adalah bawaan pustaka `ethr-did-resolver`; `npm run sepolia:cek` memeriksa bahwa alamat itu memang berisi kode di Sepolia |
| `credentialStatus.registry` = alamat Registry di Sepolia | Gambar 3.3 | Sesuai (diperiksa di langkah 3) |
| Jaringan Sepolia lewat RPC publik | Tabel 3.11 | Sesuai (bawaan: `ethereum-sepolia-rpc.publicnode.com`; dapat diganti) |
| Mencatat **alamat kontrak dan hash transaksi** | Langkah 10 prosedur | Sesuai: `results/fase8/sepolia.json` |
| `updateRoot` hanya oleh issuer pemilik; verifier dan holder tidak mengirim transaksi | 3.3.4, Tabel 3.3 | Sesuai; diperiksa di langkah 8 (pengirim setiap transaksi) |

**Penambahan di luar Bab III (perlu persetujuan Anda):**

| No | Penambahan | Alasan | Status |
|---|---|---|---|
| 8a | **Pembagian akun**: tiga akun baru dibuat di komputer Anda (deployer, issuer 1, issuer 2); **hanya deployer** diisi dari faucet, lalu deployer mengirim 0,01 ETH ke tiap issuer. Verifier memakai kunci acak tanpa saldo | Bab III tidak menyebut siapa membayar apa. Cara ini hanya butuh satu permintaan faucet | **Menunggu persetujuan** |
| 8b | **Empat** panggilan `updateRoot`, bukan tiga: tiga milik issuer 1 (genesis, pencabutan, hari tanpa pencabutan) dan satu genesis issuer 2 | 3.6.3 menyebut "tiga kali"; itu cukup untuk skenario pencabutan issuer 1 (epoch 1, 2, 3, sehingga root epoch 1 **kedaluwarsa** pada jendela W = 2). Issuer 2 juga harus memublikasikan root agar sertifikatnya dapat diverifikasi, sehingga totalnya empat. Tiga saja tidak mungkin memperlihatkan root kedaluwarsa **dan** dua issuer sekaligus | **Menunggu persetujuan** (atau tulis di Bab IV: "tiga kali untuk issuer 1, ditambah satu publikasi awal issuer 2") |
| 8c | Pemeriksaan **isi transaksi** demonstrasi (tidak ada C, h, s, ctx, bukti), perkiraan gas `check()` di Sepolia, dan gas eksekusi `updateRoot` dibandingkan dengan hasil lokal | Bukti tambahan bahwa Sepolia berperilaku seperti simulator. **Bukan metrik resmi**: angka resmi tetap dari fase 7 | **Menunggu persetujuan** |
| 8d | Penjaga keselamatan (menolak bila `chainId` bukan 11155111), latihan lokal `npm run fase8:lokal`, dan perubahan satu baris di `Issuer.publishRoot` (epoch dibaca **pada blok transaksinya**, bukan "terbaru") | Mencegah transaksi ke jaringan keliru; node publik di balik penyeimbang beban kadang tertinggal beberapa blok. Perilaku di jaringan lokal tidak berubah (169 tes lama tetap lolos) | **Menunggu persetujuan** |

Bila Anda menolak salah satu, bagian itu dapat dihapus tanpa memengaruhi desain inti.

---

## 3. Mini BPS — urutan demonstrasi (`npm run fase8`)

| Langkah | Aktor → Aktor | Transaksi? | Isi |
|---|---|---|---|
| 0 | Deployer → Issuer 1, 2 | 2 transfer ETH | Periksa jaringan; isi saldo issuer hingga 0,01 ETH |
| 1 | Deployer → Jaringan | 2 deploy | `Groth16Verifier_d32`, lalu `RevocationRegistry(alamat Verifier)` |
| 2 | Issuer 1, 2 → Registry | 2 `updateRoot` | Pohon + daun genesis; root genesis dipublikasikan (epoch 1) |
| 3 | Holder ⇄ Issuer | tidak | Dua ijazah (A dan B) untuk Andi, satu sertifikat untuk Sari; lintasan diambil lewat HTTP lokal |
| 4 | Holder → Verifier → Registry | tidak (`eth_call`) | Kredensial sah diterima; jalur off-chain memberi hasil sama; dua bukti lama (A dan B) disimpan |
| 5 | Issuer 1 → Registry | 1 `updateRoot` | Ijazah B dicabut (epoch 2). Root epoch 1 masih sah (masa toleransi) |
| 6 | Issuer 1 → Registry | 1 `updateRoot` | Hari ketiga tanpa pencabutan (epoch 3). Root epoch 1 **keluar dari jendela** |
| 7 | Holder → Verifier → Registry | tidak (`eth_call`) | Bukti lama ijazah A **ditolak** (root kedaluwarsa); bukti lama ijazah B **ditolak**; bukti baru ijazah B **tidak dapat dibuat**; bukti baru ijazah A dan sertifikat **diterima** |
| 8 | Pengamat → Blockchain | tidak | Memeriksa data dan log 8 transaksi: C, h, s, ctx, bukti ada **0** kali; pengirim hanya deployer dan issuer |

Total transaksi: **8** (2 transfer, 2 deploy, 4 `updateRoot`). Verifikasi (langkah 4 dan 7) tidak menambah transaksi.

**Mengapa bukti B yang dibuat sebelum pencabutan ditolak di epoch 3?** Bukti itu memakai root epoch 1. Di epoch 2 root tersebut masih sah (prevRoot), sehingga bukti lama masih bisa lolos sehari: itulah arti "pencabutan berlaku paling lama dua hari". Di epoch 3 root epoch 1 keluar dari jendela dan bukti itu ditolak. Holder tidak dapat membuat bukti baru karena issuer sudah menjawab `{revoked: true}` pada sinkronisasi lintasan, sehingga wallet menolak. Seandainya holder memaksa membuatnya, sirkuit menolak witness untuk kredensial yang ada di pohon (constraint isOld0).

---

## 4. Berkas dan penjelasan fungsi (nomor baris)

### `src/chain/sepolia.js`
| Baris | Fungsi | Penjelasan |
|---|---|---|
| 39 | `KonfigError` | Jenis galat konfigurasi. Pesannya hanya menyebut **nama** variabel, tidak pernah nilainya |
| 46 | `bacaEnv` | Membaca `.env` (komentar, kutip, CRLF Windows) |
| 68 | `muatKonfigSepolia` | Memeriksa tiga kunci ada, berbentuk `0x` + 64 heksa, dan berbeda satu sama lain; RPC bawaan bila kosong |
| 87 | `hostRpc` | Hanya nama host dari alamat RPC. Alamat RPC Alchemy/Infura memuat kunci API, jadi tidak pernah dicetak atau dicatat |
| 99 | `siapkanEnv` | Membuat tiga kunci baru, menulisnya ke `.env` dengan izin 0600, mengembalikan **alamat saja**. Menolak menimpa kunci yang sudah ada |
| 122 | `buatProvider` | Provider JSON-RPC tanpa cache (agar pembacaan sesudah transaksi tidak basi) |
| 133 | `periksaJaringan` | Bertanya `eth_chainId` ke node; menolak bila bukan Sepolia. Mencegah transaksi nyasar ke Ethereum utama bila RPC keliru |
| 141 | `tungguBlok` | Menunggu node melaporkan blok yang sudah dibuat. Node publik di balik penyeimbang beban kadang tertinggal |
| 150 | `ambilReceipt` | Mengambil receipt dengan percobaan ulang |
| 169 | `cariDiTransaksi` | Menghitung kemunculan nilai di data dan log **transaksi demonstrasi saja** (Sepolia terlalu besar untuk dipindai seluruhnya) |

### `src/app/demo-sepolia.js`
| Baris | Bagian | Penjelasan |
|---|---|---|
| 61 | `runSepolia` | Fungsi utama; menerima provider, tiga dompet, alamat registri did:ethr |
| 75 | `catat` | Mencatat satu transaksi **dan menampilkan buktinya**: hash menurut node vs hash dihitung ulang dari isi bertanda tangan, pengirim dipulihkan dari tanda tangan, nonce/tujuan/nilai, data masukan, blok dan hash blok, gas |
| 103 | `sinkron` | Menunggu node menyusul sebelum membaca |
| 106 | `sesi` | Satu sesi verifier ↔ holder; mencatat ctx dan bukti untuk diperiksa di langkah 8 |
| 116 | `bukaStorage` | Membaca mentah tiga slot storage Registry (`eth_getStorageAt`, alamat slot dihitung `keccak256`) dan membandingkannya dengan nilai hitungan issuer |
| 128 | `buktiUpdateRoot` | Bukti satu `updateRoot`: selector dihitung ulang dari teks fungsi, argumen di data = root issuer, event `RootUpdated` didekode (topik dihitung ulang), storage setelahnya |
| 141 | langkah 0 | `eth_chainId` mentah, blok terbaru dan `parentHash`, saldo dalam wei, transaksi pendanaan |
| 169 | langkah 1 | Deploy Verifier dan Registry; alamat kontrak dihitung ulang dari (pengirim, nonce); hash kode di jaringan vs hasil kompilasi; `alpha_x` dari `verification_key.json` tertanam di kode Verifier |
| 197 | langkah 2 | Issuer dan root genesis; root genesis dihitung ulang dari pohon kosong baru; DID → kunci → alamat |
| 221 | langkah 3 | Penerbitan |
| 241 | `buktiVC` | Header JWS, SHA-256 yang ditandatangani, r/s, kunci dari DID, tanda tangan diperiksa ulang dengan `node:crypto`, C dihitung ulang dari credId/issuerId/schemaId/h |
| 267 | `buktiLintasan` | Nilai ujung, jumlah tingkat, root dihitung ulang dari lintasan lalu dibandingkan dengan root di storage Registry |
| 281 | langkah 4 | Verifikasi kredensial sah; perbandingan `eth_call` dan off-chain; `estimateGas` `check()` |
| 293 | `buktiSesiVerifikasi` | Tanda tangan permintaan verifier dipulihkan, ctx dihitung ulang, public signal, data `eth_call` mentah (C, root, ctx tampak di data), jawaban 32 byte |
| 336 | langkah 5 | Pencabutan ijazah B (epoch 2); jawaban HTTP mentah issuer |
| 361 | langkah 6 | Epoch 3; `isValidRoot` mentah untuk root epoch 1 dan 2 |
| 377 | langkah 7 | Verifikasi setelah epoch 3 |
| 379 | `bukaAlasan` | Menunjukkan MENGAPA bukti ditolak: root bukti dibandingkan dengan `root` dan `prevRoot` di storage |
| 432 | langkah 8 | Tabel transaksi, calldata penuh satu `updateRoot`, pencarian nilai C dan ctx (64 heksa) di data dan log, pengirim |
| 466 | Ringkasan | Sepuluh baris, termasuk jumlah perbandingan asal-usul yang lolos |
| 491 | `finally` | Layanan HTTP issuer selalu dimatikan, berhasil maupun gagal |

### `src/chain/bukti.js` (baru: pembuktian asal-usul)
| Baris | Fungsi | Penjelasan |
|---|---|---|
| 17 | `pendek` | Memotong teks heksa panjang untuk tampilan |
| 26 | `periksaTransaksi` | Mengambil transaksi dan receipt dari node, lalu **membangun ulang** transaksi dari isinya (`Transaction.from`): hash dan pengirim dihitung sendiri, tidak mempercayai klaim node |
| 65 | `alamatDeployHitung` | Alamat kontrak = `keccak256(rlp[pengirim, nonce])`, 20 byte terakhir |
| 77 | `bandingkanKode` | Hash kode di jaringan vs hasil kompilasi; memeriksa nilai tertentu tertanam di kode |
| 98 | `periksaEthCall` | Membentuk data panggilan mentah, mengirim `eth_call`, mengembalikan selector (juga dihitung ulang), ukuran, nilai yang tampak di data, dan jawaban 32 byte |
| 118 | `dekodeRootUpdated` | Mendekode event `RootUpdated`, topik dihitung ulang dari teks event |

### `scripts/fase8-sepolia.js`
| Baris | Fungsi | Penjelasan |
|---|---|---|
| 26 | `simpanHasil` | Menulis `results/fase8/sepolia.json` berisi data **publik** saja. Hasil lama tidak ditimpa: dipindah ke `sepolia-lama-<waktu>.json` |
| 48 | `utama` | Memuat konfigurasi, memeriksa jaringan, menjalankan `runSepolia` dengan jeda Enter per aksi |

---

## 5. Hasil

### Tes (21 lolos): `npm run test:fase8`
Tes **tidak menyentuh Sepolia**. Isinya:
- 7 tes konfigurasi dan keselamatan: pembaca `.env`; kunci hilang/salah/kembar ditolak **tanpa** nilai kunci di pesan; kunci API tidak tercetak; pembuat dompet (tiga kunci berbeda, izin 0600, tidak menimpa, tidak menghapus isi `.env` lain); jaringan yang salah ditolak.
- 2 tes bukti asal-usul: (1) seluruh perbandingan bukti (±100) lolos dan tiap hash transaksi tampil bersama hitung ulangnya; (2) uji negatif: pemeriksa **menolak** hash palsu, alamat kontrak palsu, kode berbeda, dan topik/issuer event yang salah, sehingga tulisan `sama: true` bukan sekadar cetakan tetap.
- 12 tes demonstrasi di Hardhat lokal: 8 transaksi dengan hitungan benar; gas eksekusi sama dengan fase 3 dan 7 (48.776 dan 34.476); epoch akhir 3 dan 1; kredensial sah diterima dan dua jalur sama; ijazah dicabut tidak dapat dibuktikan; jendela W = 2; ledger tanpa C/h/s/ctx/bukti; pengirim hanya deployer dan issuer; keluaran tanpa s, h, kunci privat, ikon, atau rujukan dokumen; berkas hasil tanpa rahasia dan tanpa alamat RPC lengkap.

Seluruh rangkaian: **190 tes** (169 lama + 21 baru).

### Gambaran dari Hardhat lokal (bukan data Bab IV)
`updateRoot` gas eksekusi 48.776 / 48.776 / 34.476 / 14.576, `check()` `estimateGas` 235.967. Di Sepolia angkanya dapat sedikit berbeda (hardfork dan aturan biaya calldata berbeda dari Hardhat lokal). Itu bukan kesalahan; catat selisihnya di Bab IV.

### Isi `results/fase8/sepolia.json` (setelah Anda menjalankan)
`jaringan`, `rpcHost` (host saja), `commit`, `alamat` (deployer, issuer, Registry, Verifier, registri DID), `transaksi` (8 buah: label, hash, blok, pengirim, gas, gas eksekusi, harga gas, biaya), `verifikasi` (tiap pemeriksaan: diterima/ditolak, langkah yang menolak, alasan), `ledger`, `gasCheck`, `ringkasanIssuer`, `tautan` (penjelajah blok). **Tidak ada** kunci privat, s, h, atau alamat RPC lengkap.

---

### Bukti tiap langkah: dari mana nilai berasal

Peragaan tidak hanya mencetak `DITERIMA` atau `true`. Setiap klaim diikuti **data mentah** dan **hitung ulang independen** di komputer Anda. Baris yang menjorok adalah bukti.

| Klaim | Data mentah yang ditampilkan | Hitung ulang / pembanding |
|---|---|---|
| Transaksi benar-benar ada | hash, nonce, tujuan, nilai wei, data masukan, nomor dan hash blok, status | hash = `keccak256` isi bertanda tangan; pengirim dipulihkan dari tanda tangan ECDSA; hash blok dibaca ulang |
| Rantai blok utuh | `parentHash` blok terbaru | sama dengan hash blok sebelumnya |
| Alamat kontrak | alamat di receipt | `keccak256(rlp[pengirim, nonce])` |
| Kontrak yang berjalan = hasil kompilasi | `eth_getCode` | hash kode vs hash `deployedBytecode` hasil kompilasi; `alpha_x` dari `verification_key.json` ada di dalam kode Verifier |
| `updateRoot` benar | data masukan 36 byte, log, tiga slot storage | selector = `keccak256("updateRoot(uint256)")`; argumen = root issuer; topik event dihitung ulang; isi storage = root |
| Root genesis | root di storage | dihitung ulang dari pohon kosong baru |
| VC asli | header, SHA-256 yang ditandatangani, r dan s | tanda tangan diperiksa ulang dengan `node:crypto` memakai kunci dari resolusi DID; C dihitung ulang dari atribut |
| Lintasan non-inklusi | sibling, nilai ujung, tingkat | root dihitung ulang naik dari ujung = root di storage Registry |
| Verifikasi `eth_call` | selector, ukuran data, C/root/ctx tampak di data, jawaban 32 byte | tanda tangan permintaan verifier dipulihkan; ctx = Poseidon(nonce, verifierId) dihitung ulang; dua jalur (on-chain dan off-chain) sama |
| Mengapa bukti lama ditolak | root bukti, `root` dan `prevRoot` di storage | perbandingan langsung; buktinya sendiri sah off-chain, hanya rootnya yang kedaluwarsa |
| Ijazah dicabut | jawaban HTTP mentah issuer, galat asli pohon | C ada di pohon |
| Tidak ada rahasia di blockchain | calldata penuh, nilai C dan ctx (64 heksa) yang dicari | jumlah kemunculan per kelompok = 0 (nilai h dan s tidak ditampilkan) |

Ringkasan menutup dengan jumlah perbandingan yang lolos. Bila ada yang gagal, namanya dicetak dan `Semua sesuai harapan` menjadi `TIDAK`.

## 6. Catatan desain dan keterbatasan

| Hal | Catatan |
|---|---|
| Belum pernah dijalankan di Sepolia | Sesi kerja tidak dapat menjangkau Sepolia. Jaringan nyata dapat menimbulkan hal yang tidak muncul di simulator (RPC lambat, batas laju, node tertinggal). Kode sudah dilengkapi penantian dan percobaan ulang untuk itu; bila masih bermasalah, lihat bagian 9 |
| Layanan lintasan issuer berjalan di **komputer Anda** | Holder mengambil lintasan lewat HTTP ke `127.0.0.1`, bukan lewat Sepolia. Yang di Sepolia hanya kontrak, `updateRoot`, registri did:ethr, dan `eth_call` |
| Pembuatan bukti terjadi di komputer Anda | Verifier hanya memeriksa. Total sekitar 6 bukti (±1 detik tiap bukti pada d = 32) |
| `eth_call` ke RPC publik | RPC melihat bahwa ada permintaan `check()` dari alamat verifier, dan melihat C serta root sebagai argumen. Ini bagian dari model ancaman Bab II (penyedia node), bukan kebocoran di blockchain |
| Satu kali | Bab III menyebut demonstrasi satu kali. Menjalankan ulang memasang kontrak **baru** (alamat baru). Hasil lama disimpan, bukan ditimpa; yang Anda pakai di Bab IV adalah satu berkas `sepolia.json` |
| Biaya | Sekitar 1 juta gas seluruhnya (di Hardhat lokal: 1,0 juta). Pada harga gas Sepolia yang lazim (beberapa gwei) itu kurang dari 0,01 ETH; `npm run sepolia:cek` menghitung perkiraan langsung dari harga gas saat itu, ditambah cadangan 30% dan dana 0,01 ETH untuk tiap issuer |
| Kunci privat | Hanya di `.env` lokal (diabaikan git, izin 0600). Skrip tidak pernah mencetaknya, dan tes memastikan keluaran dan berkas hasil tidak memuatnya |
| Akun Hardhat bermnemonic publik | **Tidak dipakai** di Sepolia. Tiga akun dibuat baru dan acak |

---

## 7. Apa yang terlihat di penjelajah blok

Setelah demonstrasi, buka `https://sepolia.etherscan.io` dan tempelkan salah satu hash dari `results/fase8/sepolia.json`. Yang akan terlihat:

- **Deploy**: pembuatan kontrak, gas ±390 ribu (Verifier) dan ±340 ribu (Registry).
- **`updateRoot`**: masukan 32 byte (satu angka: root) dan satu event `RootUpdated(issuer, epoch, root)`. **Tidak ada** C, ctx, atau bukti. Itulah kriteria privasi P2 dan P3 pada jaringan nyata.
- **Tidak ada transaksi verifikasi**: seluruh verifikasi lewat `eth_call`, yang tidak dicatat di blockchain.

Bukti hash seperti ini adalah bahan inti untuk subbab demonstrasi di Bab IV.

---

## 8. Panduan menjalankan (tutorial lengkap, dari awal sampai selesai)

Semua perintah dijalankan di **terminal Ubuntu (WSL2)**, di folder repositori yang benar (`~/Revocation-Terminal`, bukan `~/rb-terminal`).

### Langkah A — Ambil kode terbaru dan pasang
```bash
cd ~/Revocation-Terminal
```
```bash
git pull
```
```bash
npm ci
```
Pastikan fase 8 sudah ada:
```bash
npm run test:fase8
```
Hasil yang benar: `21 passing`.

### Langkah B — Berlatih dulu di jaringan lokal (tanpa wallet, tanpa ETH)
```bash
npm run fase8:lokal
```
Setiap AKSI menunggu **Enter**. Ini demonstrasi yang sama persis dengan Sepolia, tetapi di simulator. Kenali 9 bagian keluarannya (judul `0.` sampai `8.` dan Ringkasan). Hasil akhir yang benar: `Semua sesuai harapan: YA`. Tanpa jeda: `LANGSUNG=1 npm run fase8:lokal`.

### Langkah C — Buat tiga dompet uji
```bash
npm run sepolia:wallet
```
Layar menampilkan tiga **alamat** (deployer, issuer 1, issuer 2). Kunci privat tidak ditampilkan; tersimpan di berkas `.env` di folder proyek.

Catat atau salin **alamat deployer** (yang pertama). Hanya alamat ini yang perlu diisi ETH.

> **Aturan keselamatan.** Jangan pernah mengirim isi `.env` ke chat, email, atau siapa pun. Jangan menjalankan `git add .env` (git sudah mengabaikannya). Jangan memakai kunci ini di jaringan utama. Bila `.env` sudah berisi kunci, perintah ini tidak menimpanya. Jika Anda ingin mengulang dari nol, hapus dulu baris kunci di `.env` secara manual (akun lama dan sisa ETH ujinya akan hilang).

### Langkah D — Pilih RPC (opsional)
Bawaan sudah berfungsi: `https://ethereum-sepolia-rpc.publicnode.com` (RPC publik tanpa kunci). Bila lambat atau sering gagal, ganti nilai `SEPOLIA_RPC_URL` di `.env` dengan RPC Sepolia lain (misalnya dari Alchemy atau Infura; alamat RPC semacam itu memuat kunci API, jadi simpan hanya di `.env`). Buka `.env` dengan editor teks:
```bash
nano .env
```
Simpan dengan Ctrl+O, Enter, lalu keluar dengan Ctrl+X. Jangan menempelkan isi `.env` ke chat.

### Langkah E — Isi ETH Sepolia ke alamat deployer
ETH uji gratis diberikan oleh *faucet*. Cari di mesin pencari kata kunci **"Sepolia faucet"**. Contoh yang dikenal: faucet Google Cloud Web3, faucet Alchemy, dan faucet berbasis *proof-of-work* (pk910). Ketersediaan, syarat (akun, saldo di jaringan utama, batas harian), dan besaran faucet **berubah-ubah**, jadi saya tidak dapat memastikan mana yang aktif hari ini; coba beberapa bila satu gagal.

Langkah umumnya: buka faucet, tempelkan **alamat deployer** (hanya alamat, bukan kunci), minta ETH, tunggu beberapa menit. Kebutuhan sekitar **0,05 ETH**; angka pastinya dihitung oleh langkah F.

### Langkah F — Periksa kesiapan
```bash
npm run sepolia:cek
```
Perintah ini tidak mengirim transaksi. Ia memeriksa: `.env` lengkap, RPC terjangkau, jaringan benar Sepolia (`chainId 11155111`), registri did:ethr ada di jaringan, saldo deployer cukup. Hasil yang diharapkan:

```
chainId           11155111   (Sepolia)
registri did:ethr 0x03d5…3818   ada (… byte kode)
perkiraan butuh   0.0xx ETH di deployer (termasuk 0.02 ETH untuk dua issuer)
deployer          0x…   0.1 ETH
...
SIAP. Jalankan: npm run fase8
```
Kalau tertulis `BELUM SIAP`, baca alasannya dan lihat bagian 9.

### Langkah G — Jalankan demonstrasi Sepolia
```bash
npm run fase8
```
Skrip menampilkan peringatan bahwa transaksi bersifat nyata di jaringan uji. Setiap AKSI menunggu **Enter**. Setiap transaksi menampilkan nomor blok, gas, dan tautan `sepolia.etherscan.io` yang bisa langsung Anda buka. Tiap transaksi menunggu masuk blok (sekitar 12 detik per blok di Sepolia), jadi seluruh demonstrasi memakan waktu beberapa menit.

Hasil akhir yang benar: `Semua sesuai harapan: YA` dan kalimat `Hasil dicatat di results/fase8/sepolia.json`.

Jangan menutup terminal di tengah jalan. Bila terhenti (RPC putus, saldo habis), jalankan ulang: skrip memasang kontrak **baru** dan tidak melanjutkan yang lama. Hasil yang sebelumnya selesai tidak ditimpa.

### Langkah H — Buktikan di penjelajah blok
Buka satu tautan `sepolia.etherscan.io/tx/...` dari keluaran. Periksa: status **Success**, pengirim sesuai (deployer atau issuer), dan untuk `updateRoot` hanya satu angka sebagai masukan. Ambil tangkapan layar untuk Bab IV: halaman satu transaksi `updateRoot`, halaman alamat Registry, dan halaman alamat Verifier.

### Langkah I — Kirim hasil untuk dicatat
Kirim berkas **`results/fase8/sepolia.json`** ke saya (boleh diunggah di chat; berkas ini hanya memuat alamat dan hash publik). Saya periksa isinya (termasuk memastikan tidak ada rahasia), lalu mencatatnya di repositori. **Jangan** mengirim `.env`.

```bash
cd ~/Revocation-Terminal && cat results/fase8/sepolia.json | head -40
```
Lihat sekilas bahwa tidak ada `PRIVATE_KEY` atau teks `0x` sepanjang 64 karakter yang merupakan kunci (yang ada hanya alamat 40 karakter dan hash transaksi).

### Tangkapan layar yang disarankan (folder `fase 8 - …`)
1. `npm run fase8:lokal` (latihan, ringkasan akhir)
2. `npm run sepolia:cek` (hasil `SIAP`; pastikan tidak ada kunci di layar)
3. `npm run fase8` (langkah 1: alamat kontrak dan tautan; langkah 7: tiga keputusan; langkah 8 dan Ringkasan)
4. Halaman Etherscan satu transaksi `updateRoot`

---

## 9. Masalah yang sering terjadi

| Gejala | Penyebab | Perbaikan |
|---|---|---|
| `DEPLOYER_PRIVATE_KEY belum diisi` | `.env` belum dibuat | `npm run sepolia:wallet` |
| `Kunci sudah ada di .env; tidak ditimpa` | `sepolia:wallet` dijalankan dua kali | Normal. Lanjut ke `npm run sepolia:cek` |
| `Jaringan salah: chainId …` | `SEPOLIA_RPC_URL` menunjuk jaringan lain | Ganti dengan RPC Sepolia. Skrip berhenti sebelum mengirim apa pun |
| `getaddrinfo ENOTFOUND` / `ECONNREFUSED` / timeout | Tidak ada internet atau RPC mati | Periksa koneksi; ganti `SEPOLIA_RPC_URL` |
| `429` / `Too Many Requests` | RPC publik membatasi laju | Ganti ke RPC lain (langkah D), tunggu satu menit, ulangi |
| `Saldo deployer kurang` | Faucet belum masuk atau terlalu sedikit | Tunggu beberapa menit; periksa saldo di `sepolia.etherscan.io/address/<alamat deployer>`; minta lagi dari faucet |
| `insufficient funds for gas` saat demonstrasi | Harga gas naik di tengah jalan | Tambah ETH ke deployer, jalankan ulang |
| `nonce too low` / `replacement transaction underpriced` | Node publik tertinggal beberapa blok | Tunggu semenit lalu ulangi; atau ganti RPC |
| `Node belum melaporkan blok … setelah 90 detik` | RPC sangat lambat | Ganti RPC, jalankan ulang |
| `Artefak … belum ada` | kontrak belum terkompilasi | `npm run contracts:compile`, lalu ulangi |
| Gas Sepolia sedikit beda dari lokal | Aturan biaya calldata dan hardfork berbeda | Bukan kesalahan; catat selisihnya di Bab IV |
| `Missing script: "fase8"` | belum `git pull` | `git pull` |

---

## 10. Uji pemahaman (jawab sebelum "lanjut ke fase 9")

1. Mengapa demonstrasi memakai tiga akun, dan mengapa hanya satu yang diisi dari faucet?
2. Mengapa verifier tidak butuh saldo ETH sama sekali?
3. Di langkah 7, mengapa bukti lama ijazah B **ditolak** padahal ijazah B baru dicabut satu hari yang lalu? Apa yang terjadi pada hari kedua?
4. Mengapa bukti baru untuk ijazah B **tidak dapat dibuat**? Siapa yang menolak: issuer, holder, sirkuit, atau kontrak?
5. Apa yang terlihat di Etherscan untuk transaksi `updateRoot`, dan apa yang **tidak** terlihat? Hubungkan dengan kriteria P2 dan P3.
6. Mengapa `check()` lewat `eth_call` tidak menambah transaksi dan tidak memerlukan gas yang dibayar? Siapa yang tetap bisa melihat permintaannya?
7. Mengapa jumlah `updateRoot` adalah empat, padahal Bab III menyebut tiga? Apa yang akan hilang bila hanya tiga?
8. Mengapa alamat RPC lengkap tidak boleh dicatat di berkas hasil?
9. Mengapa latensi Sepolia tidak dijadikan metrik?
