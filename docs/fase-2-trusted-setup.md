# Fase 2 — Trusted setup Groth16, kunci, dan kontrak Verifier

> **Ringkas:** Groth16 membutuhkan sepasang "kunci" khusus untuk setiap sirkuit: *proving key* (dipakai holder membuat bukti) dan *verification key* (dipakai verifier memeriksa bukti). Fase ini membuat kunci untuk keempat kedalaman pohon, mengekspor kontrak Verifier Solidity, lalu **membuat dan memverifikasi bukti sungguhan**, off-chain maupun di EVM lokal.
> **Hasil:** 4 set kunci terverifikasi (`ZKey Ok!`); **36 tes lolos** (total 68 dengan fase 0 dan 1); peragaan `npm run fase2`.
> **Temuan baru:** celah `isOld0` (keputusan 1c) ternyata lolos sampai **bukti Groth16 sungguhan**, termasuk pada kontrak Verifier (bagian 8). Ini uji TAMBAHAN di luar Bab III dan **menunggu persetujuan Anda**.
> **Belum ada di fase ini:** kontrak `RevocationRegistry` (fase 3), issuer/holder/verifier sebagai aplikasi (fase 4), benchmark resmi (fase 7).

---

## 0. Posisi fase ini

| Fase | Isi | Status |
|---|---|---|
| 0 | Fondasi: Poseidon, `s`, `h`, `C`, `ctx`, pohon pencabutan | ✔ |
| 1 | Sirkuit `NonRevocation(d)`, constraint, Circomspect, serangan `isOld0` | ✔ |
| **2** | **Trusted setup Groth16, kunci, kontrak Verifier, bukti sungguhan** | **✔ selesai, menunggu Anda** |
| 3 | Kontrak `RevocationRegistry` (W = 2) | belum |
| 4 | Issuer, holder, verifier | belum |
| 5–9 | Alur terminal, uji F/P, benchmark, Sepolia, analisis | belum |

---

## 1. Apa yang dikerjakan dan untuk apa

| Pekerjaan | Untuk apa | Rujukan |
|---|---|---|
| Mengunduh `powersOfTau28_hez_final_16.ptau`, mencocokkan hash BLAKE2b-512 | Setup fase 1 memakai berkas publik, bukan buatan sendiri | Bab III 3.3.6 |
| Setup fase 2 per kedalaman: **1 kontribusi + 1 random beacon** | Kunci khusus sirkuit `NonRevocation(d)` | Bab III 3.3.6 |
| `zkey verify` | Memastikan kunci konsisten dengan sirkuit dan ptau | Bab III 3.9 |
| Ekspor verification key (JSON) | Dipakai verifier di jalur off-chain | Bab III 3.3.5 |
| Ekspor `Verifier_d{d}.sol` | Kontrak pemeriksa bukti, kelak dipanggil Registry | Tabel 3.3 |
| `generateProof`, `verifyProofOffChain`, `toSolidityProof` di `zk.js` | Pembuatan dan pemeriksaan bukti sungguhan | BPS-3 langkah 4 dan 10 |
| Mencatat hash SHA-256 semua berkas dan R1CS | Tes memastikan kunci tidak berubah dan tidak basi | Reprodusibilitas |
| Tes: bukti sah, public input diubah, kunci tertukar, `s` salah, Verifier di EVM lokal | Membuktikan kunci dan kontrak bekerja | Bab III 3.9, uji F7 |

**Mengapa sesudah sirkuit dan sebelum kontrak Registry?** Setup membutuhkan berkas `.r1cs` dari fase 1. Kontrak Registry di fase 3 memanggil Verifier yang dihasilkan fase ini.

---

## 2. Kesesuaian dengan Bab I–III

| Hal di fase ini | Rujukan | Status |
|---|---|---|
| Protokol Groth16 pada kurva BN254 (`bn128` di snarkjs) | Bab III 3.3.3–3.3.6 | Sesuai |
| Setup fase 1 memakai `powersOfTau28_hez_final_16.ptau` | 3.3.6 | Sesuai |
| Setup fase 2 per kedalaman, 1 kontribusi + 1 random beacon | 3.3.6 | Sesuai |
| `zkey verify` setelah setup | 3.9 | Sesuai |
| Urutan public input `[C, root, ctx]` | 3.3.3 | Sesuai |
| Verification key untuk verifier off-chain, kontrak Verifier untuk on-chain | 3.3.5, Tabel 3.3 | Sesuai |
| Solidity 0.8.28, optimizer runs = 200 | Tabel 3.11 | Sesuai (sudah dikunci di fase 0) |
| snarkjs 0.7.6 | 3.8 | Sesuai, terkunci |
| Jaminan keamanan setup bersifat asumtif (satu kontributor) | 3.3.6, Bab II 2.5 | Sesuai, dicatat di bagian 8 |
| **Kunci proving di-commit ke repositori (±25 MB)** | Tidak diatur Bab III | **Penambahan praktis, perlu persetujuan** (keputusan 2a) |
| **Hash R1CS dicatat di `fase2-setup.json`** supaya kunci basi terdeteksi | Tidak diatur Bab III | **Penambahan, perlu persetujuan** (keputusan 2b) |
| **Verifier diuji di EVM lokal sejak fase 2** (Bab III menempatkan pemeriksaan on-chain di fase Registry) | Tidak diatur Bab III | **Penambahan, perlu persetujuan** (keputusan 2c) |
| **Uji serangan `isOld0` pada bukti sungguhan** | Tidak tertulis di Bab III | **Penambahan di luar Bab III, perlu persetujuan** (keputusan 2d, bagian 8) |

Tidak ada bagian Bab I–III yang diubah. Empat penambahan di atas bersifat praktis atau pembuktian; masing-masing dapat dihapus tanpa memengaruhi desain.

---

## 3. Konsep dalam satu analogi

Bayangkan **mesin pembuat stempel pengesahan**:

| Benda | Padanannya |
|---|---|
| **Powers of tau (ptau)** | Cetakan dasar yang dibuat bersama oleh banyak orang di seluruh dunia, sudah jadi dan publik |
| **Setup fase 2** | Menyesuaikan cetakan dasar itu menjadi cetakan khusus untuk **satu** sirkuit |
| **Proving key (`.zkey`)** | Alat pembuat stempel. Dipegang **holder** |
| **Verification key** | Contoh stempel asli untuk membandingkan. Dipegang **verifier** dan **kontrak** |
| **Toxic waste (entropi)** | Bahan rahasia saat menyetel cetakan. **Harus dimusnahkan**; bila bocor, orang bisa memalsukan stempel |
| **Random beacon** | Pengacakan terakhir dari sumber yang tidak dapat diatur peneliti |

Mengapa harus **per sirkuit**? Kunci terikat pada daftar persamaan (`.r1cs`) tertentu. Mengubah satu baris sirkuit berarti persamaannya berbeda, sehingga kunci lama tidak cocok lagi. Karena empat kedalaman adalah empat sirkuit, ada **empat set kunci** dan **empat kontrak Verifier**.

Mengapa disebut *trusted*? Siapa pun yang mengetahui toxic waste dapat membuat bukti palsu yang lolos. Keamanannya bergantung pada kepercayaan bahwa bahan itu benar-benar dimusnahkan (bagian 8).

---

## 4. Mini BPS — alur setup untuk satu kedalaman

```
powersOfTau28_hez_final_16.ptau (fase 1, publik)  +  nonRevocation_d32.r1cs (dari fase 1 kita)
                           │
          [1] snarkjs groth16 setup            → _0000.zkey
          [2] snarkjs zkey contribute (acak)   → _0001.zkey   entropi dibuang (toxic waste)
          [3] snarkjs zkey beacon              → _final.zkey  proving key akhir
          [4] snarkjs zkey verify              → "ZKey Ok!"
          [5] export verificationkey           → verification_key.json   (verifier off-chain)
          [6] export solidityverifier          → Verifier_d32.sol        (verifier on-chain)
          [7] hapus _0000 dan _0001, catat hash → results/fase2-setup.json
```

### Di mana hasilnya dipakai

| Berkas | Dipakai oleh | Kapan |
|---|---|---|
| `nonRevocation_d{d}_final.zkey` | Holder | BPS-3 langkah 4: membuat bukti |
| `verification_key.json` | Verifier | BPS-3 langkah 10, jalur off-chain (`groth16.verify`) |
| `Verifier_d{d}.sol` | Kontrak Registry (fase 3) | BPS-3 langkah 10, jalur `eth_call` |

---

## 5. Berkas yang dibuat dan urutan membacanya

```
scripts/
  03-download-ptau.js          unduh ptau + cek hash BLAKE2b-512
  04-trusted-setup.js          setup fase 2 untuk 4 kedalaman
  fase2-peragaan.js            peragaan 8 langkah (npm run fase2), menampilkan bukti teknis tiap langkah
  lib/replika-groth16.js       replika verifikasi Groth16 di JavaScript dan pemanggil precompile EVM
src/common/berkas.js           sha256Berkas: hash berkas yang tahan perbedaan akhir baris CRLF/LF
.gitattributes                 menandai .zkey/.r1cs/.wasm/.ptau sebagai biner, .sol dan vkey sebagai LF
src/common/
  paths.js                     (diperluas) lokasi ptau, kunci, kontrak Verifier
  zk.js                        (diperluas) generateProof, verifikasi, format kontrak
build/ptau/                    72 MB, TIDAK di-commit (diunduh ulang)
build/keys/d{8,16,24,32}/      proving key + verification key (di-commit)
contracts/verifiers/           Verifier_d{8,16,24,32}.sol (di-commit)
results/fase2-setup.json       hash ptau, beacon, hash dan ukuran semua kunci
test/
  fase2-setup.test.js          36 tes
  helpers/fixtures.js          (diperluas) makeIsOld0AttackInput
```

### Apa yang di-commit dan apa yang tidak

| Berkas | Di GitHub? | Alasan |
|---|---|---|
| `.zkey` final (3,4 sampai 9,6 MB per kedalaman, total ±25 MB) | **Ya** | Setiap setup ulang menghasilkan kunci yang berbeda. Supaya benchmark (fase 7) dan Sepolia (fase 8) memakai kunci yang sama dengan Verifier, kunci tidak boleh dibuat ulang tanpa alasan |
| `verification_key.json`, `Verifier_d{d}.sol`, `fase2-setup.json` | Ya | Kecil dan harus cocok dengan zkey |
| `.zkey` antara (`_0000`, `_0001`) | Tidak | Dihapus oleh skrip (tidak diperlukan) |
| `powersOfTau28_hez_final_16.ptau` (72 MB) | **Tidak** (`.gitignore`) | Publik, dapat diunduh ulang dan hash-nya diperiksa |

---

## 6. Penjelasan setiap fungsi

### `src/common/zk.js` (fungsi baru)

| Fungsi | Baris | Penjelasan | BPS |
|---|---|---|---|
| `generateProof(depth, input)` | 79 | `snarkjs.groth16.fullProve`: menghitung witness lalu membuat bukti dari proving key. **Melempar galat** bila constraint dilanggar (tidak ada bukti) | BPS-3 langkah 4 |
| `loadVerificationKey(depth)` | 92 | Membaca `verification_key.json`, disimpan di cache | — |
| `verifyProofOffChain(depth, proof, publicSignals)` | 109 | `snarkjs.groth16.verify`: `true` bila bukti sah untuk `[C, root, ctx]` | BPS-3 langkah 10, off-chain |
| `toSolidityProof(proof)` | 121 | Mengubah bukti ke format argumen kontrak `(a, b, c)`. Koordinat `b` **ditukar urutannya** sesuai aturan precompile pairing Ethereum | BPS-3 langkah 10, `eth_call` |

### `src/common/paths.js` (tambahan)

| Bagian | Baris | Penjelasan |
|---|---|---|
| `PTAU_FILE` | 30 | Lokasi berkas ptau |
| `circuitPaths(depth)` | 36 | Kini juga mengembalikan `keyDir`, `zkey0`, `zkey1`, `zkeyFinal`, `vkey`, `verifierSol`, `verifierContractName` |

### `scripts/03-download-ptau.js`

| Bagian | Baris | Penjelasan |
|---|---|---|
| `PTAU_URL`, `PTAU_BLAKE2B` | 27, 30 | Alamat resmi dan hash acuan dari tabel README snarkjs (sudah dicocokkan dengan README snarkjs saat fase ini dibuat) |
| `download(url, dest)` | 33 | Unduh dengan modul `https` Node, mengikuti pengalihan |
| `blake2b(file)` | 50 | Hash berkas secara streaming |
| `fetchPtau(url, dest)` | 65 | Memakai `curl` (mengikuti proxy sistem), atau `download` bila curl tidak ada |
| `main()` | 72 | Unduh bila belum ada, hitung hash, **hapus berkas bila hash tidak cocok** |

### `scripts/04-trusted-setup.js`

| Bagian | Baris | Penjelasan |
|---|---|---|
| `BEACON_LABEL`, `BEACON_HEX`, `BEACON_ITER_EXP` | 46–48 | Beacon = SHA-256 dari teks `revocation-terminal/beacon/20261130`, diiterasi 2¹⁰ kali. Ditetapkan agar dapat diperiksa ulang |
| `snarkjs(args)` | 51 | Menjalankan perintah snarkjs yang sama persis dengan di dokumentasi snarkjs |
| `sha256File(file)` | 56 | Hash berkas untuk catatan setup |
| `setupDepth(depth)` | 61 | Langkah 1–7 di mini BPS untuk satu kedalaman. Nama kontrak diganti `Groth16Verifier_d{d}` agar keempatnya tidak bertabrakan nama |
| `main()` | 106 | Menjalankan untuk d = 8, 16, 24, 32 dan menulis `results/fase2-setup.json` |

### Pembantu di tes

| Fungsi | Berkas dan baris | Penjelasan |
|---|---|---|
| `deployVerifier(depth)` | `test/fase2-setup.test.js` 55 | Memasang kontrak Verifier hasil kompilasi di EVM lokal Hardhat lewat ethers |
| `inverse(x)` | `test/helpers/fixtures.js` 105 | Invers modular (teorema Fermat) |
| `makeIsOld0AttackInput(tree, cred, ctx)` | `test/helpers/fixtures.js` 127 | Menyusun input serangan `isOld0` (isinya sama dengan di tes fase 1) |

### Peragaan `scripts/fase2-peragaan.js`

Setiap langkah mencetak nilai yang dihitung, bukan kalimat keterangan tetap.

| Bagian | Baris | Penjelasan |
|---|---|---|
| `deployVerifier(provider, depth)` | 63 | Memasang kontrak Verifier hasil kompilasi di EVM lokal |
| `cetakGalat(galat)` | 83 | Memetakan pesan galat sirkuit ke baris `.circom` (memakai `lacakGalat` fase 1) |
| `semuaJalur(...)` | 92 | Memeriksa satu bukti lewat **lima jalur**: replika JavaScript, precompile EVM, kontrak, snarkjs |
| Langkah 1 | 109 | Hash zkey, R1CS, vkey, kontrak; beacon dihitung ulang; 22 konstanta kontrak dicocokkan dengan vkey; `zkey verify` langsung bila ptau ada |
| Langkah 2 | 158 | Witness lalu `groth16.prove` secara bertahap; isi bukti; titik pada kurva; ukuran |
| Langkah 3 | 184 | Uraian `vk_x` dan pemeriksaan pairing di JavaScript, dibandingkan dengan snarkjs |
| Langkah 4 | 200 | Kontrak diulang lewat precompile `ecMul`, `ecAdd`, dan `pairing` |
| Langkah 5 | 219 | `C`, `root`, atau `ctx` + 1: `vk_x` berubah, pairing gagal di semua jalur |
| Langkah 6 | 233 | Perbandingan α, β, γ, δ, IC antara kunci d = 8 dan d = 32 |
| Langkah 7 | 253 | `s` salah: tahap tempat berhenti, galat asli, baris sumber |
| Langkah 8 | 274 | **TAMBAHAN**: aritmetika `t`, bukti dari witness serangan, diterima semua jalur |
| Ringkasan | 302 | ✅ bila hasil sesuai harapan **dan** semua jalur sepakat |

### `src/common/berkas.js`

| Fungsi | Baris | Penjelasan |
|---|---|---|
| `sha256Berkas(file)` | 25 | Hash SHA-256 berkas. Berkas **teks** (`.sol`, `.json`) dinormalkan CRLF → LF lebih dulu; berkas **biner** (`.zkey`, `.r1cs`) di-hash apa adanya. Dipakai skrip 04 (mencatat), tes, dan peragaan (memeriksa) |

Mengapa perlu: git di Windows mengubah berkas teks menjadi akhir baris CRLF saat checkout. Isinya sama, tetapi byte-nya berbeda, sehingga hash berubah dan pemeriksaan "berkas utuh" gagal padahal tidak ada yang rusak.

### `scripts/lib/replika-groth16.js`

| Fungsi | Baris | Penjelasan |
|---|---|---|
| `hitungVkx(vkey, publicSignals)` | 46 | `vk_x = IC0 + C·IC1 + root·IC2 + ctx·IC3` di JavaScript, beserta tiap suku |
| `titikBukti(proof)` | 60 | Apakah titik A, B, C pada kurva BN254 |
| `pairingJs(vkey, proof, vkx)` | 67 | `e(−A,B)·e(α,β)·e(vk_x,γ)·e(C,δ) = 1` di JavaScript |
| `vkxDiEvm(provider, vkey, publicSignals)` | 90 | Menghitung `vk_x` langsung di EVM dengan `eth_call` ke precompile 0x07 (ecMul) dan 0x06 (ecAdd) |
| `pairingDiEvm(provider, vkey, proof, vkx)` | 115 | Memanggil precompile 0x08 dengan 768 byte (4 pasang × 192 byte), sama dengan yang dikirim kontrak |
| `cocokkanKontrak(solFile, vkey)` | 132 | Membandingkan 22 konstanta `uint256` di `Verifier.sol` dengan verification key |

Replika ini **bukan** bagian sistem; ia hanya alat peragaan. Kebenarannya diuji setiap peragaan dijalankan: bila replika, precompile, kontrak, dan snarkjs berbeda jawaban, ringkasan menandai ❌. Pustaka `ffjavascript` (0.3.1, versi yang sama dengan snarkjs) kini dicatat eksplisit di `package.json`.

---|---|---|
| 1 | 82 | Hasil setup dan pencocokan hash empat kedalaman |
| 2 | 103 | Holder membuat bukti Groth16 (d = 32) |
| 3 | 118 | Verifikasi off-chain |
| 4 | 126 | Verifikasi oleh kontrak di EVM lokal |
| 5 | 137 | Mengubah `C`, `root`, atau `ctx` |
| 6 | 149 | Bukti d = 8 dengan kunci d = 32 |
| 7 | 161 | `s` salah (uji F7) |
| 8 | 170 | **TAMBAHAN**: serangan `isOld0` pada bukti sungguhan |

---

## 7. Hasil

### Berkas hasil setup

| d | Proving key | Verification key | `Verifier.sol` | `zkey verify` | sha256 zkey (12 awal) |
|---|---|---|---|---|---|
| 8 | 3.383.854 B | 3.284 B | 8.116 B | OK | `4e41c5103984` |
| 16 | 5.457.264 B | 3.291 B | 8.125 B | OK | `4c92d3964bf4` |
| 24 | 7.006.384 B | 3.289 B | 8.123 B | OK | `8b8a2855ff5c` |
| 32 | 9.604.080 B | 3.289 B | 8.123 B | OK | `935ae4d10ddd` |

Ukuran verification key hampir sama di semua kedalaman karena hanya bergantung pada jumlah public input (3), bukan ukuran sirkuit.

> **Angka dari peragaan bukan data Bab IV.** Pada peragaan di lingkungan pengembangan: pembuatan bukti d = 32 ±1,8 detik, bukti ±725 byte (JSON), perkiraan gas panggilan `verifyProof` ±229 ribu. Itu hanya gambaran. Data resmi diukur di fase 7 (laptop uji) dan fase 3 (gas Registry), lalu disimpan di `results/`.

> **Sirkuit lama vs baru.** Kunci di repositori lama (`Revocation-Blockchain.V1`) dibuat dari sirkuit dengan constraint `isOld0` (20.499 constraint) dan **tidak cocok** dengan sirkuit ini (20.498). Karena itu kunci dibuat ulang di sini.

### Tes (36 lolos)

| Tes | Untuk tiap d? | Arti |
|---|---|---|
| ptau = `powersOfTau28_hez_final_16`, 1 kontribusi, beacon tercatat | — | Sesuai 3.3.6 |
| Hash zkey, vkey, `Verifier.sol` sama dengan catatan | ✔ | Kunci tidak berubah diam-diam |
| Hash R1CS sekarang = hash R1CS saat setup | ✔ | Kunci tidak basi terhadap sirkuit |
| vkey: groth16, bn128, 3 public input | ✔ | Format benar |
| Nama kontrak `Groth16Verifier_d{d}` | ✔ | Siap untuk fase 3 |
| Bukti sah diterima; urutan public signal `[C, root, ctx]` | ✔ | Urutan cocok dengan kontrak |
| Mengubah `C`, `root`, **atau** `ctx` → ditolak | ✔ | Ketiga public input terikat |
| Hardhat menghasilkan `verifyProof(a, b, c, uint256[3])` | ✔ | Kontrak dikompilasi benar |
| Kontrak di EVM lokal menerima bukti sah, menolak public input yang diubah | ✔ | Kontrak bekerja dengan bukti sungguhan |
| Bukti d = 8 ditolak oleh vkey d = 32 | — | Kunci tidak tertukar |
| F7: `s` salah → bukti tidak dapat dibuat | — | Bab III uji F7 pada tingkat bukti |
| **TAMBAHAN**: serangan `isOld0` menghasilkan bukti yang diterima | — | Keputusan 1c (bagian 8) |

Hitungan: 1 + 4 × 8 + 1 + 1 + 1 = **36**.

---

## 8. Temuan: celah `isOld0` lolos sampai bukti sungguhan

### Apa yang terjadi

Pada fase 1, serangan `isOld0` terbukti lolos pada tingkat **witness** (seluruh constraint terpenuhi). Fase 2 memberi kunci Groth16, sehingga untuk pertama kali dapat diuji pada tingkat **bukti**. Hasilnya (tes TAMBAHAN dan langkah 8 peragaan, d = 8):

| Pemeriksaan | Hasil |
|---|---|
| Bukti untuk kredensial yang **sudah dicabut** dapat dibuat | Ya |
| Verifikasi off-chain (`groth16.verify`) | **Diterima** |
| Verifikasi oleh kontrak `Groth16Verifier_d8` di EVM lokal | **Diterima** |

Penyebabnya sama dengan fase 1: sirkuit utama mengikuti Algoritma 3.1 persis dan tidak membatasi `isOld0` pada 0 atau 1 (keputusan 1c).

### Yang sudah dan belum terbukti

| Hal | Status |
|---|---|
| Bukti sungguhan dari witness serangan diterima verifier dan kontrak | **Terbukti** (fase 2) |
| Penyerang perlu `s`, `credId`, dan siblings jalur `C` | Ya |
| Layanan issuer memberi siblings untuk kredensial dicabut | Tidak (keputusan 1b) |
| Seberapa mudah penyerang mendapat siblings dari sumber lain | **Belum dianalisis** |
| Root yang dipakai harus terdaftar di Registry (fase 3) | Belum diuji karena Registry belum ada |

Jadi celah kini terbukti sampai tingkat bukti dan kontrak Verifier, tetapi eksploitabilitas di sistem utuh tetap belum diukur.

### Keputusan yang diminta dari Anda (keputusan 2d)

Tes TAMBAHAN ini melampaui Bab III. Pilihan:

| Pilihan | Dampak |
|---|---|
| A. Pertahankan sebagai uji tambahan berlabel (saran saya) | Bab IV dapat menulis keterbatasan dengan bukti pada tingkat bukti, tidak hanya witness |
| B. Hapus kelompok tes dan langkah 8 peragaan | Celah tetap tercatat dari fase 1, tetapi tidak ada bukti pada tingkat bukti |

Menghapusnya cukup menghilangkan blok `describe("TAMBAHAN …")` di `test/fase2-setup.test.js` dan langkah 8 di `scripts/fase2-peragaan.js`.

### Kalimat usulan untuk Bab IV (Keterbatasan), versi diperbarui

> Sirkuit mengikuti Algoritma 3.1 apa adanya dan tidak membatasi sinyal `isOld0` pada nilai 0 atau 1. Pengujian menunjukkan bahwa pemegang kredensial yang sudah dicabut dapat menyusun witness yang memenuhi seluruh constraint dan menghasilkan bukti Groth16 yang diterima oleh verifier off-chain maupun kontrak Verifier. Eksploitabilitas pada sistem lengkap bergantung pada kemampuan penyerang memperoleh siblings jalur kredensialnya, yang tidak disediakan oleh layanan issuer dan belum dianalisis lebih jauh. Perbaikannya berupa satu constraint tambahan, `isOld0 · (isOld0 − 1) = 0`.

---

## 9. Catatan keamanan trusted setup

| Hal | Penjelasan |
|---|---|
| Satu kontributor | Fase 2 hanya berisi kontribusi peneliti, sehingga jaminan keamanan setup **bersifat asumtif**. Pada seremoni sungguhan ada banyak kontributor, dan cukup satu yang jujur |
| Toxic waste | Entropi dibangkitkan acak (`crypto.randomBytes(32)`) dan tidak disimpan. Entropi dilewatkan sebagai argumen proses `snarkjs`, sehingga sesaat dapat terlihat di daftar proses komputer yang sama |
| Beacon | Ditetapkan dari teks terdokumentasi supaya dapat diperiksa ulang. Pada seremoni sungguhan beacon diambil dari sumber publik yang tidak dapat diprediksi, misalnya hash blok di masa depan. Jadi beacon di sini **tidak menambah keamanan acak**; ia hanya menambah keterulangan |
| Ptau publik | Dipercaya bila hash BLAKE2b-512 sama dengan yang dipublikasikan README snarkjs. Skrip 03 memeriksanya dan menghapus berkas bila berbeda |
| Kunci proving | Bukan rahasia kriptografis dalam arti kunci privat, tetapi ukurannya besar. Siapa pun boleh memilikinya; yang berbahaya hanya toxic waste |

Usulan kalimat keterbatasan untuk Bab IV: *"Trusted setup fase 2 dilakukan oleh satu pihak (peneliti), sehingga keamanan kunci bergantung pada asumsi bahwa entropi kontribusi tidak bocor."*

---

## 10. User guide

### 10.1 Yang dibutuhkan

| Keperluan | Butuh |
|---|---|
| Menjalankan tes dan peragaan fase 2 | Node.js ≥ 20, `npm ci`, **internet saat pertama kali** (Hardhat mengunduh compiler Solidity 0.8.28) |
| Setup ulang kunci (tidak disarankan) | Tambahan: berkas ptau (`npm run ptau:download`) dan hasil kompilasi sirkuit |
| Membangun ulang sirkuit | circom (lihat dokumen fase 1) |

### 10.2 Mengambil pembaruan dan menjalankan

```bash
cd ~/Revocation-Terminal && git pull
```

```bash
npm ci
```

```bash
npm run test:fase2
```

```bash
npm run fase2
```

Mulai fase ini, `hardhat test` dan `hardhat run` **mengompilasi kontrak** lebih dulu. Pada pertama kali, compiler Solidity 0.8.28 (±10 MB) diunduh otomatis dan empat kontrak Verifier dikompilasi (`Compiled 4 Solidity files successfully`). Sesudahnya memakai cache.

### 10.3 Cara membaca keluaran `npm run fase2`

| Langkah | Yang perlu Anda lihat |
|---|---|
| 1 | Per kedalaman: hash zkey dan R1CS `✔ true`, `IC 4 titik (1 + 3)`, dan `22/22 konstanta uint256 sama`. Beacon dihitung ulang dari label. Bila ptau ada: `zkey verify langsung`, dengan sidik jari sirkuit (`Circuit hash`) dan daftar kontribusi (#1 peneliti, #2 beacon) asli dari snarkjs |
| 2 | Witness dan `groth16.prove` dipisah; isi bukti hanya `pi_a, pi_b, pi_c, protocol, curve`; titik A, B, C pada kurva; 256 byte sebagai argumen kontrak |
| 3 | `vk_x` beserta tiga suku `pub_i · IC_i`; pairing replika `true` dan sama dengan `snarkjs groth16.verify` |
| 4 | Kontrak `true`; rangkaian `0x07 ecMul` dan `0x06 ecAdd` yang mengulang isi kontrak; `vk_x EVM = vk_x JavaScript`; `0x08 pairing` menerima 768 byte dan mengembalikan `1` |
| 5 | Untuk `C`, `root`, `ctx`: `vk_x` berubah, lalu pairing JavaScript, precompile, kontrak, dan snarkjs semuanya `false` |
| 6 | α, β, γ sama di d = 8 dan d = 32, sedangkan δ dan semua titik IC berbeda; bukti d = 8 benar di kunci d = 8 dan salah di kunci d = 32 |
| 7 | Proses berhenti di tahap `calculateWitness`, `groth16.prove` tidak pernah dijalankan; galat asli menunjuk `nonRevocation.circom:60` |
| 8 | `t ∉ {0,1}` tetapi `(1 − t) × palsu = asli`; bukti dari witness serangan diterima kelima jalur (**perilaku yang diharapkan**, bukan kegagalan) |
| Ringkasan | ✅ bila hasil sesuai harapan dan semua jalur sepakat |

Angka acak, waktu, ukuran, dan gas berbeda setiap kali dan di setiap komputer; jangan dikutip ke Bab IV. Bila ptau tidak ada di komputer Anda, bagian `zkey verify langsung` dilewati dengan petunjuk (`npm run ptau:download`).

### 10.4 Keluaran `npm run test:fase2` yang diharapkan

```
  FASE 2 — Trusted setup Groth16
    ✔ berkas ptau fase 1 yang dipakai adalah powersOfTau28_hez_final_16.ptau, 1 kontribusi + beacon
    ✔ bukti kedalaman 8 tidak berlaku untuk verification key kedalaman 32
    ✔ F7: rahasia s yang salah tidak dapat menghasilkan bukti
    kedalaman d = 8   (8 tes) … d = 16, d = 24, d = 32 (masing-masing 8 tes)
    TAMBAHAN di luar Bab III (keputusan 1c): serangan isOld0 pada tingkat bukti
      ✔ sirkuit utama: kredensial yang SUDAH DICABUT dapat menghasilkan bukti yang diterima verifier (celah 1c)

  36 passing
```

Baris `ERROR: … Error in template NonRevocation_300 line: 60` yang tampil adalah keluaran sirkuit saat menolak `s` yang salah. Itu **diharapkan**.

### 10.5 Setup ulang kunci (jangan dilakukan tanpa alasan)

```bash
npm run ptau:download
```

```bash
npm run setup:groth16
```

Setup ulang menghasilkan kunci **baru** (entropi acak). Akibatnya hash di `results/fase2-setup.json` dan isi `Verifier_d*.sol` berubah, dan kontrak yang sudah di-deploy (misalnya di Sepolia) tidak cocok lagi. Bila dilakukan, commit semua berkas kunci, kontrak, dan `fase2-setup.json` **bersamaan**. Lamanya sekitar 1,5 menit untuk empat kedalaman.

---

## 11. Uji pemahaman (jawab sebelum lanjut ke fase 3)

1. Apa beda proving key dan verification key, dan siapa yang memegang masing-masing? *(bagian 3 dan 4)*
2. Mengapa ada empat set kunci, bukan satu? *(bagian 3)*
3. Apa itu toxic waste, dan mengapa pada prototipe ini jaminan keamanannya hanya asumtif? *(bagian 9)*
4. Mengapa file ptau tidak di-commit tetapi file zkey di-commit? *(bagian 5)*
5. Apa yang diperiksa tes "hash R1CS sekarang = hash R1CS saat setup", dan kapan tes itu gagal? *(bagian 7)*
6. Mengapa mengubah `C`, `root`, atau `ctx` membuat bukti ditolak, padahal bukti tidak berisi ketiganya secara tertulis? *(bagian 7, adegan aturan 3 di animasi)*
7. Mengapa koordinat `b` ditukar dalam `toSolidityProof`? *(bagian 6)*
8. Apa yang baru terbukti tentang celah `isOld0` di fase 2 dibandingkan fase 1, dan apa yang masih belum? *(bagian 8)*

---

## 12. Masalah yang sering terjadi

| Gejala | Penyebab | Solusi |
|---|---|---|
| `Hash ptau TIDAK cocok` | Unduhan rusak | Jalankan ulang `npm run ptau:download` |
| `R1CS d=… belum ada` | Hasil kompilasi sirkuit tidak ada | `git pull`, atau `npm run circuit:compile` |
| Tes "hash … sama dengan catatan" gagal | Kunci dibuat ulang tetapi `results/fase2-setup.json` lama (atau sebaliknya) | Commit kunci dan `fase2-setup.json` bersamaan; atau `git checkout` kedua-duanya |
| Tes "kunci dibuat untuk sirkuit yang sekarang" gagal | Sirkuit atau `.r1cs` berubah tanpa setup ulang | Jalankan `npm run setup:groth16` (kunci baru), atau kembalikan sirkuit |
| Hardhat gagal mengunduh compiler | Tidak ada internet saat pertama kali | Sambungkan internet, jalankan lagi; setelah di-cache tidak perlu internet |
| `Cannot find module '…/build/keys/…'` | Berkas kunci belum ada | `git pull` |
| Peragaan langkah 1 menampilkan `❌ RUSAK`, atau tes "hash … sama dengan catatan" gagal di **Windows** | Git di Windows mengubah `.sol` dan `.json` menjadi CRLF sehingga hash byte-nya berbeda | `git pull` (hash kini dinormalkan ke LF dan ada `.gitattributes`). Memeriksa penyebabnya: `file contracts/verifiers/Verifier_d8.sol` menampilkan "with CRLF line terminators" |
| `npm test` lebih lama dari fase 1 | Pembuatan bukti Groth16 dan kompilasi kontrak | Normal (±20 detik untuk 68 tes) |
