# Fase 3 — Kontrak `RevocationRegistry`

> **Ringkas:** Fase ini membuat kontrak Solidity yang menyimpan root pohon pencabutan setiap issuer (`updateRoot`), menerapkan jendela riwayat **W = 2** (`isValidRoot`), dan memeriksa bukti lewat `eth_call` tanpa transaksi (`check`), dengan memanggil kontrak Verifier hasil fase 2. Setiap bukti diuji lewat **dua jalur** (kontrak dan off-chain), dan hasil keduanya harus sama.
> **Hasil:** **17 tes lolos** (total 85 dengan fase 0–2); skenario **F1, F2, F3, F5, F6, F8** sesuai harapan; isi storage dan ledger dibaca mentah; peragaan `npm run fase3`.
> **Ini fase pertama yang memakai blockchain**, tetapi baru di jaringan **lokal** Hardhat. Jaringan publik (Sepolia) baru di fase 8.
> **Belum ada di fase ini:** aplikasi issuer/holder/verifier (fase 4), uji fungsional lengkap F1–F10 dan privasi P1–P5 (fase 6), benchmark resmi (fase 7).

---

## 0. Posisi fase ini

| Fase | Isi | Status |
|---|---|---|
| 0 | Fondasi: Poseidon, `s`, `h`, `C`, `ctx`, pohon pencabutan | ✔ |
| 1 | Sirkuit `NonRevocation(d)` | ✔ |
| 2 | Trusted setup Groth16, kunci, kontrak Verifier | ✔ |
| **3** | **Kontrak `RevocationRegistry` (W = 2)** | **✔ selesai, menunggu Anda** |
| 4 | Issuer, holder, verifier | belum |
| 5–9 | Alur terminal, uji F/P, benchmark, Sepolia, analisis | belum |

---

## 1. Apa yang dikerjakan dan untuk apa

| Pekerjaan | Untuk apa | Rujukan |
|---|---|---|
| `contracts/RevocationRegistry.sol` | Menyimpan `root`, `prevRoot`, `epoch` per issuer; memeriksa bukti | Bab III 3.3.4, Algoritma 3.2, Tabel 3.3 |
| `updateRoot(r)` | Transaksi harian issuer yang memublikasikan root baru | Algoritma 3.2 baris 1–3, BPS-4 |
| `isValidRoot(i, r)` | Jendela riwayat W = 2; root 0 selalu ditolak | Algoritma 3.2 baris 4, 3.2.2, keputusan 1a |
| `check(...)` | Memeriksa root **dan** bukti Groth16 lewat `eth_call` | Algoritma 3.2 baris 5, BPS-3 langkah 10 |
| `src/chain/contracts.js` | Memuat artefak dan men-deploy Verifier + Registry | — |
| `src/chain/inspeksi.js` | Membaca storage mentah dan memindai ledger | — |
| Tes kontrak + skenario Tabel 3.7 | Validasi lapis 2 (kontrak) dan lapis 3 (konsistensi dua jalur) | Bab III 3.9 |
| Pencatatan gas awal | Gambaran biaya; pengukuran resmi di fase 7 | Tabel 3.9 |

**Mengapa sesudah trusted setup?** Registry memanggil kontrak `Groth16Verifier_d32`, yang baru ada setelah fase 2. Antarmuka kontrak (`updateRoot`, `isValidRoot`, `check`) juga harus pasti sebelum issuer, holder, dan verifier ditulis di fase 4.

---

## 2. Kesesuaian dengan Bab I–III

| Hal di fase ini | Rujukan | Status |
|---|---|---|
| State per issuer: `root`, `prevRoot`, `epoch` | Algoritma 3.2 | Sesuai |
| `updateRoot`: geser root, epoch + 1, pancarkan event | Algoritma 3.2 baris 1–3 | Sesuai |
| `isValidRoot`: root sama dengan `root` atau `prevRoot` (W = 2) | Algoritma 3.2 baris 4, 3.2.2 | Sesuai |
| `check`: `isValidRoot` lalu `verifyProof(a, b, c, [C, r, ctx])` | Algoritma 3.2 baris 5 | Sesuai |
| Urutan public signal `[C, root, ctx]` | 3.3.3 | Sesuai |
| `check` bertipe `view`, dipanggil lewat `eth_call` (tanpa transaksi, bukti tidak masuk ledger) | Kriteria P2 | Sesuai |
| Event hanya memuat issuer, epoch, root (tanpa `C` atau `ctx`) | BPS-2 | Sesuai |
| Satu kontrak untuk banyak issuer; identitas issuer = `msg.sender` | Algoritma 3.2, Tabel 3.3 | Sesuai |
| Root 0 ditolak karena `prevRoot` bawaan 0 | Keputusan 1a (disetujui; perlu 1 kalimat di 3.3.2) | Sesuai keputusan 1a |
| Solidity 0.8.28, optimizer runs = 200 | Tabel 3.11 | Sesuai (dikunci di fase 0) |
| Validasi lapis 2 (uji unit kontrak) dan lapis 3 (dua jalur harus sama) | 3.9 | Sesuai |
| **Gas awal dicatat di `results/fase3-gas.json`**, dengan kondisi "root tetap" dipecah dua | Bab III menempatkan pengukuran gas resmi di fase 7 (Tabel 3.9) | **Penambahan informatif, disetujui peneliti** (keputusan 3a) |
| **Uji "ledger tidak memuat C, ctx, bukti" di fase 3** | Pengujian privasi resmi P1–P5 ada di fase 6 | **Penambahan, disetujui peneliti** (keputusan 3b) |

Tidak ada bagian Bab I–III yang diubah. Dua penambahan di atas bersifat pengukuran; keduanya dapat dihapus tanpa memengaruhi desain.

---

## 3. Konsep dalam satu analogi

Bayangkan **papan pengumuman kampus** yang hanya memuat satu angka per issuer per hari.

| Benda | Di proyek |
|---|---|
| Papan pengumuman | Kontrak `RevocationRegistry` |
| Angka di papan | `root`, ringkasan seluruh daftar pencabutan hari itu |
| Angka kemarin yang masih ditempel | `prevRoot` |
| Mengganti angka dengan yang baru, sekali sehari | `updateRoot` |
| Petugas yang membaca papan lalu memeriksa bukti | `check()` lewat `eth_call` |
| Membaca papan tidak meninggalkan jejak | `eth_call` tidak membuat transaksi |

Isi papan hanyalah ringkasan. Siapa yang dicabut **tidak pernah** tertulis di blockchain. Jendela W = 2 berarti petugas menerima angka hari ini **dan** kemarin, supaya bukti yang dibuat sebelum pergantian hari tidak langsung gagal.

---

## 4. Mini BPS — kontrak dalam alur aplikasi

```
BPS-4  Issuer ──transaksi updateRoot(r)──► Registry: geser root, epoch++, emit RootUpdated
BPS-2  Holder ◄──────event RootUpdated──── Registry   → holder mengambil lintasan terbaru
BPS-3  Verifier ──eth_call check(...)─────► Registry ──► isValidRoot  (root dalam jendela?)
                                                      └─► Groth16Verifier_d32.verifyProof
       Verifier ◄─────────── true / false ─ (TIDAK ada transaksi, TIDAK ada jejak di ledger)
```

---

## 5. Berkas yang dibuat dan urutan membacanya

```
contracts/
  RevocationRegistry.sol        kontrak Registry + antarmuka IGroth16Verifier
  verifiers/Verifier_d*.sol     dari fase 2
src/chain/
  contracts.js                  memuat artefak, deploy Verifier + Registry
  inspeksi.js                   membaca storage mentah, memindai ledger, gas intrinsik
scripts/
  fase3-peragaan.js             peragaan 8 langkah (npm run fase3)
test/
  fase3-registry.test.js        17 tes fase 3
results/
  fase3-gas.json                gas awal (informatif), dibuat oleh tes
```

---

## 6. Penjelasan setiap fungsi

### Kontrak `RevocationRegistry.sol`

| Elemen | Baris | Jenis | Penjelasan | BPS |
|---|---|---|---|---|
| `root`, `prevRoot`, `epoch` | 41, 44, 47 | mapping publik | State issuer `i` (slot 0, 1, 2). Siapa pun dapat membacanya (data publik) | — |
| `verifier` | 52 | immutable | Alamat `Groth16Verifier_d32`, ditetapkan saat deploy. Tidak menempati slot storage | — |
| `event RootUpdated` | 55 | event | Hanya issuer, epoch, root | BPS-2 |
| `constructor` | 58 | — | Menyimpan alamat Verifier | — |
| `updateRoot(r)` | 66 | **transaksi** | Issuer = `msg.sender`; root lama → `prevRoot`; `root = r`; `epoch + 1`; emit. Satu-satunya fungsi yang menulis | BPS-4 |
| `isValidRoot(i, r)` | 80 | view | `true` bila `r ≠ 0` dan `r` = `root` atau `prevRoot` milik `i` | BPS-3 langkah 10 |
| `check(i, a, b, c, C, r, ctx)` | 95 | view | `isValidRoot` lalu `verifier.verifyProof(a, b, c, [C, r, ctx])` | BPS-3 langkah 10 |

**Mengapa `r ≠ 0` wajib?** Setelah `updateRoot` pertama, `prevRoot` bernilai 0 (bawaan). Tanpa aturan ini, holder dapat membuktikan non-inklusi terhadap "pohon kosong" (root 0) yang cocok dengan `prevRoot`, sehingga pencabutan dapat dilewati. Karena itu pohon diberi daun genesis (keputusan 1a).

### `src/chain/contracts.js`

| Fungsi | Baris | Penjelasan |
|---|---|---|
| `loadArtifact(sourceFile, contractName)` | 23 | Membaca ABI dan bytecode dari `build/hardhat-artifacts/` |
| `registryArtifact()`, `verifierArtifact(depth)` | 32, 35 | Artefak Registry dan Verifier per kedalaman |
| `deployRevocationSystem(deployer, depth)` | 43 | Deploy Verifier, lalu Registry dengan alamat Verifier di konstruktor |
| `connectRegistry(address, runner)` | 62 | Menyambung ke Registry yang sudah ada |

### `src/chain/inspeksi.js`

| Fungsi | Baris | Penjelasan |
|---|---|---|
| `slotMapping(kunci, nomorSlot)` | 19 | `keccak256(abi.encode(kunci, nomorSlot))`: aturan Solidity untuk lokasi nilai mapping |
| `bacaState(provider, kontrak, issuer)` | 27 | Membaca tiga slot milik issuer lewat `eth_getStorageAt`, **tanpa** getter kontrak |
| `pindaiLedger(provider, daftar)` | 45 | Menghitung kemunculan nilai (C, ctx, bukti, root) di data seluruh transaksi dan log |
| `ringkasTransaksi(provider)` | 65 | Jumlah transaksi per fungsi, dikenali dari selector calldata |
| `gasIntrinsik(data)` | 85 | 21.000 + 4 gas per byte nol + 16 per byte bukan nol; gas eksekusi = gas total − nilai ini |

### Pembantu di tes

| Fungsi | Baris | Penjelasan |
|---|---|---|
| `onChainCheck(...)` | 48 | Jalur kontrak: `registry.check(...)` (fungsi view, jadi `eth_call`) |
| `offChainCheck(...)` | 54 | Jalur off-chain: `isValidRoot` lewat `eth_call` + `groth16.verify` lokal |
| `bothPaths(...)` | 60 | Menjalankan kedua jalur dan **memastikan hasilnya sama** (lapis validasi 3) |
| `nextDayWithRevocation()` | 68 | Simulasi pergantian hari: cabut satu kredensial lalu `updateRoot` |

### Peragaan `scripts/fase3-peragaan.js`

| Langkah | Baris | Yang diperagakan |
|---|---|---|
| 1 | 53 | Pengaturan compiler, deploy (blok, gas, ukuran kode), `registry.verifier()`, state awal (getter dan storage mentah) |
| 2 | 72 | `updateRoot`: calldata dibongkar, event, slot storage mentah = getter |
| 3 | 96 | Tiga hari berturut-turut; `isValidRoot` kontrak dibandingkan model JavaScript (dua root terakhir, bukan 0) |
| 4 | 122 | `check()`: calldata 388 byte, keluaran mentah `eth_call`, blok dan transaksi tidak bertambah, uraian menjadi dua bagian |
| 5 | 147 | Tabel F1, F2, F3, F5, F6, F8 dengan kolom `isValidRoot`, `verifyProof`, `check()`, off-chain |
| 6 | 172 | Pencabutan berlaku paling lama dua epoch, hari demi hari |
| 7 | 201 | Pemindaian ledger: C, ctx, bukti, root, dan transaksi per fungsi |
| 8 | 215 | Gas `updateRoot` empat kondisi dengan slot storage yang berubah |
| Ringkasan | 243 | ✅ bila hasil sesuai harapan **dan** semua jalur sepakat |

---

## 7. Hasil

### Tes (17 lolos)

| Kelompok | Tes | Arti |
|---|---|---|
| `updateRoot` / `isValidRoot` (7) | Issuer baru: semua 0, root 0 tidak sah | Keadaan awal |
| | `updateRoot` menggeser root, `epoch + 1`, event `RootUpdated(issuer, 1, r)` | Algoritma 3.2 |
| | Root genesis diterima sejak hari pertama | Keputusan 1a |
| | `updateRoot` tanpa pencabutan: epoch naik, root sama | BPS-4 langkah 4 |
| | Issuer lain hanya mengubah root miliknya | Identitas = `msg.sender` |
| | W = 2: e dan e−1 diterima, e−2 ditolak | Jendela riwayat |
| | Tiga slot storage = getter, slot 3–5 kosong | Tidak ada penyimpanan lain |
| `check()` Tabel 3.7 (9) | **F1** root e → diterima, jumlah blok tidak bertambah | |
| | **F2** root e−1 → diterima | |
| | **F3** root e−2 → ditolak | |
| | **F5** verifier lain (ctx berbeda) → ditolak | |
| | **F6** nonce lain → ditolak | |
| | **F8** C berbeda dengan VC → ditolak | |
| | Issuer tidak sesuai → ditolak | |
| | Pencabutan berlaku ≤ 2 epoch: bukti lama lolos di e−1, ditolak di e−2, bukti baru mustahil | |
| | Ledger tidak memuat C, ctx, bukti; tidak ada transaksi `check()` | P2 (informatif) |
| Gas (1) | Empat kondisi `updateRoot` dan gas `check()` | Informatif |

Di semua skenario `check()`, hasil jalur kontrak **sama** dengan jalur off-chain. F4 dan F7 diuji di fase 1 dan 2 (tingkat sirkuit dan bukti). F9 dan F10 (tanda tangan VC dan masa berlaku) milik verifier dan diuji di fase 4.

### Gas awal (Hardhat lokal, d = 32)

Pengaturan: solc 0.8.28, optimizer runs 200, hardfork bawaan Hardhat 2.29.1 (`osaka`).

| Kondisi `updateRoot` | Total | Eksekusi | Slot yang berubah |
|---|---|---|---|
| 1. Issuer baru | 70.340 | 48.776 | `root` nol→isi, `epoch` nol→isi |
| 2. Root berubah | ±56.050 | 34.476 | `root` isi→lain, `prevRoot` nol→isi, `epoch` |
| 3. Root tetap, pertama kali | ±36.150 | 14.576 | `prevRoot` isi→lain, `epoch` |
| 4. Root tetap, berturut-turut | ±33.350 | 11.776 | hanya `epoch` |

Gas **eksekusi** deterministik. Gas **total** berbeda sampai belasan unit antar-run karena biaya calldata bergantung pada berapa byte nol di root (4 gas per byte nol, 16 per byte bukan nol). Karena itu peragaan memisahkan `intrinsik` dan `eksekusi`.

| Operasi lain | Gas |
|---|---|
| Deploy `Groth16Verifier_d32` | 390.209 (kode 1.560 byte) |
| Deploy `RevocationRegistry` | 339.837 (kode 1.320 byte) |
| `check()` lewat `estimateGas` | ±235.980 (tidak dibayar siapa pun karena `eth_call`) |

> **Angka ini bukan data resmi Bab IV.** Catatan tes ada di `results/fase3-gas.json`; pengukuran resmi Tabel 3.9 dan analisis biaya (Persamaan 3.6) dilakukan di fase 7 dan 9. Hardfork Sepolia dapat berbeda dari Hardhat lokal sehingga gas bisa berbeda.

---

## 8. Catatan desain dan keterbatasan

| Hal | Status |
|---|---|
| `updateRoot` menerima **nilai apa pun** dari issuer; kontrak tidak memeriksa bahwa root berasal dari pohon yang sah | **Diasumsikan**: issuer dipercaya mengelola pohonnya |
| Pencabutan baru berlaku di verifier paling lama **2 epoch** (bukti lama masih lolos di e−1) | **Terbukti** oleh tes dan peragaan langkah 6; konsekuensi W = 2 |
| `check()` bergantung pada Verifier satu kedalaman (d = 32) | Benchmark kedalaman lain men-deploy Registry terpisah (fase 7) |
| Celah `isOld0` (keputusan 1c) | Kini dapat diuji dengan syarat root terdaftar di Registry (fase 4–6); eksploitabilitas di sistem utuh **belum dianalisis** |
| Gas dari Hardhat lokal | Sepolia dapat berbeda (fase 8) |

**Catatan teknis ethers.** `ethers` menyimpan permintaan baca yang identik selama 250 ms. Setelah transaksi yang cepat, pembacaan storage atau `eth_call` yang sama dapat mengembalikan hasil **basi**. Tes dan peragaan memakai `cacheTimeout: -1` untuk mematikan cache itu. Peragaan awal fase ini sempat menampilkan "epoch 3" setelah dua transaksi tambahan karena hal ini.

---

## 9. User guide

### 9.1 Mengambil pembaruan dan menjalankan

```bash
cd ~/Revocation-Terminal && git pull && npm ci
```

```bash
npm run test:fase3
```

```bash
npm run fase3
```

Perintah `npm run contracts:compile` mengompilasi kontrak saja; `hardhat test` dan `hardhat run` melakukannya otomatis.

### 9.2 Cara membaca keluaran `npm run fase3`

| Langkah | Yang perlu Anda lihat |
|---|---|
| 1 | Deploy dua kontrak (blok, gas, ukuran kode); `registry.verifier()` sama dengan alamat Verifier; state awal 0 baik lewat getter maupun storage mentah |
| 2 | Calldata 36 byte (selector + 1 argumen) dibongkar menjadi `updateRoot(uint256)`; event 2 topik; tiga slot storage terisi dan sama dengan getter |
| 3 | `isValidRoot` tiga hari: root hari 1 `false`, hari 2 dan 3 `true`, root 0 `false`, sama dengan model JavaScript |
| 4 | Calldata 388 byte (4 + 12 × 32); keluaran mentah 32 byte; blok sebelum dan sesudah sama; `check()` = `isValidRoot` **DAN** `verifyProof` |
| 5 | Tabel: pada F3 `verifyProof = true` tetapi `isValidRoot = false`, jadi akar penolakannya jendela root, bukan bukti. Pada F5, F6, F8 sebaliknya |
| 6 | Tiga baris hari: `check(bukti lama)` `true → true → false`, `bukti baru` `true → false → false`, lengkap dengan pesan galat pohon |
| 7 | Kemunculan `C`, `ctx`, dan titik bukti = **0**; root > 0; transaksi `check` = 0 |
| 8 | Tabel gas: total, intrinsik, eksekusi, dan jenis perubahan setiap slot; gas eksekusi sama dengan `results/fase3-gas.json` |
| Ringkasan | 13 baris ✅ |

Angka acak (root, `C`, `ctx`) berbeda setiap kali; gas eksekusi dan jumlah byte kode tidak. Gas total dan angka waktu **jangan dikutip** ke Bab IV; gunakan `results/`.

### 9.3 Keluaran `npm run test:fase3` yang diharapkan

```
  FASE 3 — Kontrak RevocationRegistry (d = 32)
    updateRoot dan isValidRoot (Algoritma 3.2)   (7 tes)
    check() lewat eth_call: skenario Tabel 3.7    (9 tes)
    Pengukuran gas awal (informatif; ...)         (1 tes)

  17 passing
```

---

## 10. Uji pemahaman (jawab sebelum lanjut ke fase 4)

1. Apa saja yang disimpan Registry untuk setiap issuer, dan di slot mana? Mengapa tidak ada data kredensial? *(bagian 6)*
2. Mengapa `check()` tidak membuat transaksi, dan bagaimana peragaan langkah 4 dan 7 membuktikannya? *(bagian 4 dan 9.2)*
3. Pada skenario F3 di langkah 5, mengapa `verifyProof` bernilai `true` tetapi `check()` `false`? *(bagian 9.2)*
4. Apa arti W = 2, dan mengapa pencabutan baru berlaku paling lama dua epoch? *(bagian 3 dan 8)*
5. Mengapa root 0 ditolak, dan apa kaitannya dengan daun genesis (1a)? *(bagian 6)*
6. Mengapa gas total `updateRoot` berbeda tipis antar-run, sedangkan gas eksekusi tidak? *(bagian 7)*
7. Mengapa kondisi "issuer baru" lebih mahal daripada "root tetap berturut-turut"? Lihat kolom slot yang berubah. *(bagian 7)*
8. Mengapa cache `ethers` dapat membuat pembacaan setelah transaksi tampak tidak berubah? *(bagian 8)*

---

## 11. Masalah yang sering terjadi

| Gejala | Penyebab | Solusi |
|---|---|---|
| `HH501: Couldn't download compiler` | Jaringan tidak dapat menjangkau `binaries.soliditylang.org` | Periksa koneksi; sekali di-cache tidak perlu lagi |
| `Artefak RevocationRegistry belum ada` | Kontrak belum dikompilasi | `npm run contracts:compile` |
| `Artifact … Groth16Verifier_d32 not found` | Berkas `contracts/verifiers/` tidak ada | `git pull` |
| Pembacaan storage atau `eth_call` tidak berubah setelah transaksi | Cache `ethers` 250 ms | Buat provider dengan `{ cacheTimeout: -1 }` |
| Gas total sedikit berbeda dari `results/fase3-gas.json` | Byte nol di root berbeda | Bandingkan **gas eksekusi**, yang tepat sama |
| `npm test` lebih lama | Pembuatan bukti Groth16 di tiap tes skenario | Normal (±45 detik untuk 85 tes) |
