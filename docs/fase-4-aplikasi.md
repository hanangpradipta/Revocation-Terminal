# Fase 4 — Issuer, holder, dan verifier

> **Ringkas:** Fase ini membuat tiga aktor sebagai program: **issuer** (menerbitkan VC bertanda tangan ES256K dengan identitas `did:ethr`, menyimpan pohon pencabutan secara privat, memublikasikan root harian, dan melayani lintasan lewat HTTP), **holder** (menyimpan rahasia `s`, mengambil lintasan, membuat bukti Groth16) dan **verifier** (Algoritma 3.3: tanda tangan VC, masa berlaku, `ctx`, lalu `check()` lewat `eth_call`). Alur **BPS-1 sampai BPS-4** kini berjalan utuh di jaringan lokal.
> **Hasil:** **31 tes lolos** (total 116 dengan fase 0–3); skenario **F5, F6, F9, F10** diuji pada sistem utuh; peragaan `npm run fase4` (10 langkah, 10 dari 10 sesuai).
> **Belum ada di fase ini:** alur end-to-end satu perintah (fase 5), data sintetis 1.200 kredensial dan uji F1–F10 serta P1–P5 skala penuh (fase 6), benchmark resmi (fase 7), Sepolia (fase 8).
> **Penambahan di luar Bab III yang sudah disetujui Anda:** keputusan **4d** dan **4e** (bagian 2).

---

## 0. Posisi fase ini

| Fase | Isi | Status |
|---|---|---|
| 0 | Fondasi: Poseidon, `s`, `h`, `C`, `ctx`, pohon pencabutan | ✔ |
| 1 | Sirkuit `NonRevocation(d)` | ✔ |
| 2 | Trusted setup Groth16, kunci, kontrak Verifier | ✔ |
| 3 | Kontrak `RevocationRegistry` (W = 2) | ✔ |
| **4** | **Issuer, holder, verifier** | **✔ selesai, menunggu Anda** |
| 5–9 | Alur terminal, uji F/P, benchmark, Sepolia, analisis | belum |

---

## 1. Apa yang dikerjakan dan untuk apa

| Pekerjaan | Untuk apa | Rujukan |
|---|---|---|
| `src/common/did.js` | Membuat DID `did:ethr:<chainId>:<kunci publik>`, me-resolve DID dari registri ERC-1056, mengubah kunci menjadi JWK dan alamat | Bab III 3.2.1, Tabel 3.3 |
| `src/common/vc.js` | Menyusun VC W3C 2.0, menandatangani (JWS ES256K, `typ = vc+jwt`), memeriksa tanda tangan lewat resolusi DID | 3.2.1, Gambar 3.3, Algoritma 3.3 baris 3 |
| `src/issuer/Issuer.js` | Menerbitkan VC, menyimpan pohon pencabutan privat, antrean pencabutan, `publishRoot`, `servePath` | BPS-1, BPS-2, BPS-4, keputusan 1a dan 1b |
| `src/issuer/server.js` | Layanan HTTP issuer: hanya `GET /info` dan `POST /path` | BPS-2 langkah 3, kriteria P3 |
| `src/holder/HolderWallet.js` | Menyimpan `s`, memeriksa VC, mengambil lintasan, memeriksa permintaan verifier, membuat bukti | BPS-1 langkah 1–2 dan 7–8, BPS-2, BPS-3 langkah 2–5 |
| `src/verifier/Verifier.js` | Algoritma 3.3: nonce, tanda tangan VC, masa berlaku, `credentialStatus`, `ctx`, `check()` | BPS-3 langkah 1 dan 6–11, F5, F6, F9, F10 |
| `src/app/system.js` | Merakit seluruh sistem lokal: dua issuer, dua verifier, dua holder | Tabel 3.1, 3.5 |
| `src/chain/contracts.js` (tambahan) | `deployDidRegistry` dan `localWallets` | — |
| Tes (31) dan peragaan (10 langkah) | Bukti bahwa aktor bekerja sesuai BPS | Bab III 3.9 |

**Mengapa sesudah kontrak?** Verifier memanggil `Registry.check()` (fase 3), dan holder membuat bukti dengan kunci fase 2. Antarmuka keduanya harus pasti lebih dulu.

---

## 2. Kesesuaian dengan Bab I–III

> Teks Bab III tidak tersedia di sesi kerja. Kolom "Rujukan" mengikuti nomor tabel, gambar, dan algoritma yang tercatat di dokumen fase 0–3 dan di kode referensi. **Mohon dicocokkan dengan teks Bab III Anda.**

| Hal di fase ini | Rujukan | Status |
|---|---|---|
| Identitas issuer `did:ethr:<chainId>:<kunci publik secp256k1>`; verifier me-resolve DID untuk memperoleh kunci publik | 3.2.1, Tabel 3.3 | Sesuai |
| VC W3C VC Data Model 2.0, JWS ES256K, header `typ = vc+jwt`, `kid = <DID>#controllerKey` | 3.2.1 | Sesuai |
| `credentialStatus` bertipe `SMTNonRevocationStatus` berisi `registry`, `commitment` (C desimal), `schemaId` | Gambar 3.3 | Sesuai |
| Dua skema: ijazah (`schemaId = 1`) dan sertifikat pelatihan (`schemaId = 2`) | Tabel 3.5 | Sesuai |
| Penerbitan tanpa transaksi; hanya `h = Poseidon(s)` yang dikirim ke issuer; holder menghitung ulang C | BPS-1, Tabel 3.4 | Sesuai |
| Issuer menyimpan pohon pencabutan secara privat; pencabutan masuk pohon saat batch harian `publishRoot`; `updateRoot` setiap hari walau tanpa pencabutan | BPS-4 | Sesuai |
| Layanan lintasan hanya untuk pemegang C **dan** h | BPS-2 langkah 3; **keputusan 1b (disetujui; perlu 1 kalimat di 3.2.2)** | Sesuai keputusan 1b |
| Layanan lintasan tidak melayani kredensial yang sudah dicabut (`{revoked: true}`) | F4, keputusan 1b | Sesuai |
| Pohon dibuat dengan daun genesis dan root genesis dipublikasikan sebagai epoch 1 | **Keputusan 1a (disetujui; perlu 1 kalimat di 3.3.2)** | Sesuai keputusan 1a |
| Verifier mengikuti Algoritma 3.3: nonce → tanda tangan VC → masa berlaku → `credentialStatus` → `ctx` → `check()` via `eth_call` → nonce dibakar | Algoritma 3.3 | Sesuai |
| Masa berlaku (`validUntil`) diperiksa **verifier**, bukan modul pencabutan | F10 | Sesuai |
| Verifier tidak menghubungi layanan issuer dan tidak mengirim transaksi | Kriteria P2 dan P5 | Sesuai |
| Pustaka dan versi terkunci: `did-resolver` 5.0.1, `ethr-did-resolver` 14.1.4, `ethr-did-registry` 2.0.0, `jose` 5.10.0, `express` 5.3.0 | 3.8, Tabel 3.11 | **Cocokkan dengan Tabel 3.11** (versi mengikuti repositori lama) |
| **Keputusan 4d:** uji serangan `isOld0` pada sistem utuh dengan root yang **terdaftar** di Registry | Tidak ada di Bab III | **Penambahan, disetujui peneliti** |
| **Keputusan 4e:** uji awal pada tingkat aplikasi: verifikasi tanpa transaksi dan tanpa kontak issuer (P2, P5), log layanan tanpa C dan h (dasar P4), replay F5 dan F6; pengujian resmi tetap di fase 6 | Pengujian resmi P1–P5 ada di fase 6 | **Penambahan, disetujui peneliti** (analog keputusan 3b) |
| Registri DID ERC-1056 di-deploy lokal untuk pengujian (di Sepolia memakai registri resmi) | 3.2.1 | Penambahan teknis jaringan lokal |

Tidak ada bagian Bab I–III yang diubah atau ditambah. Dua penambahan 4d dan 4e bersifat pengujian dan dapat dihapus tanpa memengaruhi desain: hapus blok `describe("TAMBAHAN keputusan 4d…")` di tes dan langkah 10 di peragaan, serta uji bertanda 4e.

---

## 3. Konsep dalam satu analogi

Bayangkan **kampus, mahasiswa, dan HRD**.

| Benda | Di proyek |
|---|---|
| Kampus yang menerbitkan ijazah dan menempelkan angka di papan pengumuman | **Issuer** |
| Stempel basah kampus yang dapat dicek siapa saja lewat nomor registrasinya | Tanda tangan ES256K dan **DID** |
| Mahasiswa yang menyimpan rahasia di dompetnya dan tidak pernah menyerahkannya | **Holder** dan `s` |
| Kampus hanya diberi "sidik jari" rahasia itu, tidak rahasianya | `h = Poseidon(s)` |
| HRD yang memeriksa ijazah, stempel, dan papan pengumuman, tanpa menelepon kampus | **Verifier** |
| Kartu nomor acak yang dipakai satu kali per wawancara | `nonce` |
| Daftar orang yang dicabut, hanya disimpan kampus | Pohon pencabutan privat |

Kunci ide: **kampus tidak pernah tahu kapan dan di mana ijazah dipakai**. Mahasiswa mengambil bahan pembuktiannya (lintasan) sekali sehari, sesuai jadwal, bukan saat wawancara.

---

## 4. Mini BPS — siapa mengerjakan apa

```
BPS-1 Penerbitan
  Holder : s acak → h = Poseidon(s) ───────────────────────► Issuer (hanya h)
  Issuer : credId acak, C = Poseidon(credId, issuerId, schemaId, h), susun VC, tanda tangan ES256K
  Issuer : ──────────────── VC + credId ───────────────────► Holder
  Holder : periksa tanda tangan VC (resolusi DID), hitung ulang C dengan h sendiri, simpan
           (tidak ada transaksi blockchain)

BPS-4 Pencabutan (setiap hari)
  Issuer : revoke(credId) → antrean
  Issuer : publishRoot(): masukkan antrean ke pohon, transaksi updateRoot(root) ──► Registry
           (dipanggil setiap hari, ada atau tidak ada pencabutan)

BPS-2 Pengambilan lintasan (sekali sehari, setelah RootUpdated)
  Holder : POST /path {C, h} ──► Issuer ──► siblings, oldKey, oldValue, isOld0, root, epoch
           kredensial dicabut → {revoked: true}; C atau h salah → HTTP 401

BPS-3 Presentasi
  Verifier: nonce acak, tanda tangan (EIP-191) ───► Holder     (periksa tanda tangan permintaan)
  Holder  : ctx = Poseidon(nonce, verifierId), bukti Groth16 [C, root, ctx]
  Holder  : VC + bukti + root ─────────────────────► Verifier   (s, credId, lintasan tidak ikut)
  Verifier: nonce baru? → tanda tangan VC (DID → JWK) → validUntil → credentialStatus
            → ctx sendiri → Registry.check(...) via eth_call → nonce dibakar
```

---

## 5. Berkas yang dibuat dan urutan membacanya

```
src/common/
  did.js                  DID, JWK, resolusi did:ethr
  vc.js                   skema, VC, tanda tangan dan pemeriksaan ES256K
  index.js                (bertambah: did dan vc)
src/chain/contracts.js    (bertambah: deployDidRegistry, localWallets)
src/issuer/
  Issuer.js               logika issuer
  server.js               layanan HTTP issuer
src/holder/HolderWallet.js
src/verifier/Verifier.js
src/app/system.js         perakit sistem lokal + atribut contoh (fiktif)
scripts/
  fase4-peragaan.js       peragaan 10 langkah (npm run fase4)
  lib/replika-vc.js       pembongkar JWS dan pemeriksa node:crypto
test/fase4-app.test.js    31 tes fase 4
```

**Urutan baca yang disarankan:** `did.js` → `vc.js` → `Issuer.js` → `server.js` → `HolderWallet.js` → `Verifier.js` → `system.js` → tes → peragaan.

---

## 6. Penjelasan setiap fungsi

### `did.js`

| Fungsi | Baris | Penjelasan | BPS |
|---|---|---|---|
| `SEPOLIA_DID_REGISTRY` | 24 | Alamat registri ERC-1056 resmi di Sepolia (dipakai fase 8) | — |
| `chainIdHex(chainId)` | 30 | `31337 → "0x7a69"`, bagian jaringan di DID | — |
| `makeDid(chainId, wallet)` | 40 | `did:ethr:0x7a69:<kunci publik terkompresi 33 byte>` | BPS-1 |
| `walletToPublicJwk(wallet)` | 53 | Kunci publik sebagai JWK (`kty EC`, `crv secp256k1`, `x`, `y`) | — |
| `walletToPrivateJwk(wallet)` | 68 | JWK dengan `d` (kunci privat); hanya dipakai di dalam issuer untuk menandatangani | BPS-1 langkah 6 |
| `jwkToAddress(jwk)` | 77 | JWK → alamat Ethereum (`issuerId`) | — |
| `createDidResolver(...)` | 91 | Resolver `did:ethr` untuk satu jaringan dan alamat registri | BPS-3 langkah 6 |
| `resolveIssuerKey(resolver, did)` | 106 | DID → dokumen DID → JWK dan alamat; melempar galat bila DID tidak dikenal atau tanpa `publicKeyJwk` | BPS-3 langkah 6 |

### `vc.js`

| Fungsi | Baris | Penjelasan | BPS |
|---|---|---|---|
| `SCHEMAS` | 20 | Dua skema, atribut wajib masing-masing | — |
| `STATUS_TYPE` | 37 | `"SMTNonRevocationStatus"` | — |
| `buildCredential(...)` | 50 | Menyusun VC mentah; menolak skema tidak dikenal dan atribut kurang | BPS-1 langkah 5 |
| `signCredential(vc, wallet, did)` | 81 | JWS compact ES256K dengan header `typ vc+jwt`, `kid` | BPS-1 langkah 6 |
| `decodeCredential(jwt)` | 93 | Membaca isi tanpa memeriksa tanda tangan (hanya untuk tampilan) | — |
| `verifyCredential(jwt, resolver)` | 109 | Baca issuer yang **diaku**, resolve DID, `jose.compactVerify`, periksa `typ`; alamat issuer diambil dari **kunci penanda tangan**, bukan dari klaim | BPS-3 langkah 6, F9 |

### `Issuer.js`

| Fungsi | Baris | Penjelasan | BPS |
|---|---|---|---|
| `Issuer.create(...)` | 63 | Membuat issuer + pohon (daun genesis) + `publishRoot` pertama = epoch 1 | keputusan 1a |
| `issue({h, subject, validUntil})` | 80 | `credId` acak → `C` → VC bertanda tangan; menyimpan `credId, C, h` di basis data issuer | BPS-1 langkah 3–6 |
| `revoke(credId)` | 117 | Mengantre pencabutan; belum berlaku sampai `publishRoot` | BPS-4 langkah 1 |
| `publishRoot()` | 132 | Memasukkan antrean ke pohon, transaksi `updateRoot`, membaca epoch baru, mencatat gas | BPS-4 langkah 2–6 |
| `servePath({C, h})` | 162 | Memeriksa `C` dan `h` (galat `AuthError` bila salah); kredensial dicabut → `{revoked: true}`; selain itu lintasan non-inklusi dari pohon privat | BPS-2 langkah 3, keputusan 1b |
| `recordRequest(entry)` | 188 | Mencatat waktu, metode, endpoint, status; **tanpa C dan h** | dasar P4 |
| `summary()` | 193 | Ringkasan keadaan (tanpa `h`) | — |

### `server.js`

| Fungsi | Baris | Penjelasan |
|---|---|---|
| `startIssuerServer(issuer, port)` | 25 | Server `express` di `127.0.0.1`. Hanya `GET /info` dan `POST /path`; selain itu 404. `AuthError` → HTTP 401. Setiap permintaan dicatat ke log issuer. Dapat dimatikan (`close`) untuk uji P5 |

### `HolderWallet.js`

| Fungsi | Baris | Penjelasan | BPS |
|---|---|---|---|
| `requestMessage(nonce, verifierAddress)` | 27 | Teks permintaan yang ditandatangani verifier; harus sama persis di kedua sisi | BPS-3 langkah 1 |
| `prepareIssuance()` | 52 | `s` acak, `h = Poseidon(s)`; hanya `h` yang dikembalikan | BPS-1 langkah 1–2 |
| `receiveCredential(...)` | 69 | Memeriksa tanda tangan VC, menghitung ulang C dengan `h` sendiri; menolak bila tidak sama | BPS-1 langkah 7–8 |
| `syncPaths()` | 113 | `POST /path {C, h}`; mencatat kredensial dicabut; bila issuer mati, lintasan terakhir dipertahankan | BPS-2 |
| `verifyRequest(request)` | 148 | Memulihkan penanda tangan dari tanda tangan EIP-191, harus sama dengan `verifierId` | BPS-3 langkah 2 |
| `present(id, request)` | 164 | Menghitung `ctx`, menyusun input sirkuit, `generateProof`; menolak kredensial dicabut dan `s` salah; mengembalikan **hanya** `{vcJwt, proof, root}` | BPS-3 langkah 3–5 |
| `summary()` | 206 | Ringkasan dompet tanpa `s` dan `h` | — |

### `Verifier.js`

| Fungsi | Baris | Penjelasan | BPS |
|---|---|---|---|
| `createRequest()` | 48 | Nonce acak (dicatat sebagai belum dipakai), tanda tangan EIP-191 | BPS-3 langkah 1 |
| `verifyPresentation(p, {nonce, mode, now})` | 66 | Algoritma 3.3: nonce → tanda tangan VC → masa berlaku → `credentialStatus` (tipe dan Registry yang dipercaya) → `ctx` sendiri → `check()` (`eth_call`) atau `isValidRoot` + `groth16.verify`. Setiap langkah dicatat di `steps` | BPS-3 langkah 6–11 |
| `finish(...)` | 134 | Membakar nonce (diterima maupun ditolak) dan mencatat keputusan | baris 8 |

### `system.js`

| Fungsi | Baris | Penjelasan |
|---|---|---|
| `createLocalSystem({provider, depth})` | 23 | Men-deploy registri DID, Verifier, Registry; membuat dua issuer (+ layanan HTTP), dua verifier, dua holder. Mengembalikan `issueTo`, `advanceDay`, `stop` |
| `SAMPLE_SUBJECTS` | 122 | Atribut contoh **fiktif** untuk ijazah dan sertifikat |

### Peragaan `scripts/fase4-peragaan.js` dan `lib/replika-vc.js`

| Langkah | Isi |
|---|---|
| 1 | DID, dokumen DID dari registri, JWK, alamat |
| 2 | `h`, `C` dihitung ulang tiga kali, tanpa transaksi |
| 3 | VC dibongkar; tanda tangan diperiksa oleh `node:crypto` dan `jose`; isi diubah → gagal |
| 4 | HTTP asli: 401, 401, 200, 404; log issuer |
| 5 | Permintaan verifier, `ctx`, bukti, isi presentasi |
| 6 | Setiap langkah Algoritma 3.3; dua jalur sepakat; tanpa transaksi |
| 7 | F5, F6, F9, F10 dengan pesan galat asli |
| 8 | Pencabutan satu hari penuh dan masa toleransi dua epoch |
| 9 | Issuer dimatikan, verifikasi tetap jalan |
| 10 | **Tambahan 4d:** serangan `isOld0` dengan root terdaftar (ditolak sirkuit) |

---

## 7. Hasil

### Tes (31 lolos)

| Kelompok | Tes | Menguji |
|---|---|---|
| Identitas issuer | 3 | DID dan genesis (1a); resolusi DID = kunci wallet; DID jaringan lain gagal |
| BPS-1 Penerbitan | 6 | Bentuk VC dan tanda tangan 64 byte; **dua pemeriksa tanda tangan sepakat**; tanpa transaksi; `s` tidak keluar; holder menolak C tidak cocok; validasi atribut dan skema |
| BPS-2 Lintasan | 4 | 200/401/404; epoch dan root lintasan; log tanpa C dan h; issuer mati |
| BPS-3 Presentasi | 13 | Dua skema × dua jalur; tanpa transaksi dan tanpa kontak issuer; isi presentasi; tanda tangan permintaan; **F6, F5 (dua cara), F9 (dua cara)**; Registry asing; **F10 (dua tes)**; P5 |
| BPS-4 Pencabutan | 4 | Batch harian; masa toleransi e−1 dan e−2; isolasi antar-issuer; lintasan tidak melayani yang dicabut |
| Tambahan 4d | 1 | Serangan `isOld0` dengan root terdaftar: bukti tidak dapat dibuat |

### Peragaan

`npm run fase4` menghasilkan 10 baris ringkasan, semuanya sesuai harapan. Hal yang paling penting untuk dibaca ada di bagian 9.2.

---

## 8. Catatan desain dan keterbatasan

| Hal | Status | Catatan |
|---|---|---|
| **Serangan `isOld0` pada sistem utuh** (keputusan 4d) | **Ditutup oleh sirkuit** | Dengan root terdaftar di Registry dan penyerang yang memegang siblings jalur C (simulasi penyerang terkuat), witness serangan melanggar constraint `isOld0 * (isOld0 - 1) === 0` sehingga bukti **tidak dapat dibuat** (tes dan peragaan langkah 10). Pada varian lama tanpa constraint, bukti serangan diterima `check()`; itu dibuktikan sebelum perbaikan. F4 kini terjamin oleh sirkuit, bukan hanya oleh layanan issuer |
| **Kebocoran terbatas lewat lintasan non-inklusi** | Terdokumentasi di CLAUDE.md, **belum diukur** | Lintasan dapat memuat `oldKey` daun lain (genesis atau C kredensial yang dicabut). Pada peragaan langkah 4 pohon hanya berisi genesis, sehingga `oldKey` = genesis. Pengukuran ada di keputusan 4b dan fase 6 |
| Autentikasi lintasan memakai `h`, bukan tanda tangan | **Diasumsikan** | Pemegang C dan h dilayani. Bila basis data issuer bocor, `h` ikut bocor. `h` tidak membuka `s` |
| Nonce verifier tidak punya batas waktu dan hanya di memori | **Diasumsikan** | Nonce valid selama proses berjalan; belum ada kedaluwarsa nonce |
| Verifier mempercayai satu Registry yang dikonfigurasi | **Terbukti** (uji) | VC yang menunjuk Registry lain ditolak di langkah `credentialStatus` |
| Akun Hardhat memakai mnemonic publik | Berlaku lokal | Kunci privatnya diketahui semua orang. **Jangan dipakai di Sepolia**; fase 8 memakai wallet Anda dari `.env` |
| Resolusi DID di Sepolia dengan registri resmi | **Belum diuji** | Baru diuji dengan registri yang di-deploy lokal; fase 8 |
| Waktu pembuatan bukti (±1,4 s di peragaan) | Gambaran | Bukan data Bab IV; ambang A1 diputuskan dari E4 di laptop uji |
| Layanan HTTP hanya di `127.0.0.1` | Disengaja | Versi terminal; tidak ada akses jaringan luar |

**Catatan teknis.** `hardhat run` tidak berhenti sendiri bila koneksi HTTP keep-alive dari `fetch` masih terbuka, sehingga peragaan memanggil `process.exit` di akhir. `hardhat test` berhenti sendiri. Setiap pembuatan bukti memakan ±1 detik, jadi `npm run test:fase4` memakan sekitar 45 detik.

---

## 9. User guide

### 9.1 Mengambil pembaruan dan menjalankan

```bash
cd ~/Revocation-Terminal && git pull && npm ci
```

```bash
npm run test:fase4
```

```bash
npm run fase4
```

**Mode interaktif (bawaan).** `npm run fase4` berhenti **sebelum setiap pertukaran data** dan menampilkan siapa mengirim ke siapa, misalnya `AKSI  Holder → Issuer: mengirim h; …`, lalu menunggu **Enter**. Dengan begitu setiap pertukaran terlihat sendiri-sendiri, tidak sebagai satu log panjang. Ada 18 aksi. Untuk menjalankan semuanya tanpa jeda:

```bash
LANGSUNG=1 npm run fase4
```

Di PowerShell Windows:

```bash
$env:LANGSUNG=1; npm run fase4
```

Mode tanpa jeda juga otomatis dipakai bila keluaran dialihkan ke berkas atau pipa (bukan terminal interaktif). Opsi `--langsung` tidak dipakai karena Hardhat menolak opsi yang tidak dikenalnya.

Fase ini menambah lima pustaka (jose, did-resolver, ethr-did-resolver, ethr-did-registry, express), jadi `npm ci` wajib dijalankan sekali setelah `git pull`.

### 9.2 Cara membaca keluaran `npm run fase4`

| Langkah | Yang perlu Anda lihat |
|---|---|
| 1 | Dokumen DID memuat dua `verificationMethod`; `controllerKey` berisi `publicKeyJwk`. JWK hasil resolusi sama dengan JWK dari wallet, dan alamatnya = alamat issuer di Registry |
| 2 | `C` dihitung ulang tiga kali dengan hasil sama; blok sebelum dan sesudah penerbitan sama (tanpa transaksi); `s` tidak ada di VC maupun di issuer |
| 3 | Header JWS, isi VC, tanda tangan 64 byte (`r`, `s`). `node:crypto` dan `jose` sama-sama `true`; setelah gelar diubah, **keduanya `false`** |
| 4 | Tanpa `h` → HTTP 401; `h` salah → 401; benar → 200 dengan 7 bidang; `/tree` → 404; log issuer memuat empat bidang saja dan tidak memuat C atau h |
| 5 | Tanda tangan permintaan 65 byte dipulihkan menjadi `verifierId`; `ctx` dihitung; presentasi hanya berisi `vcJwt, proof, root` |
| 6 | Enam langkah Algoritma 3.3 dengan ✔ dan alasannya; dua jalur sepakat; blok tidak bertambah; **0 permintaan ke issuer** |
| 7 | F6 ditolak di langkah `nonce`, F5 di `nonce` atau `bukti non-revocation`, F9 di `tanda tangan VC` (pesan jose asli `signature verification failed`), F10 di `masa berlaku` |
| 8 | `epoch 1 → 2`, gas `updateRoot`, `prevRoot` = root lama; holder: `revoked true`, bukti baru mustahil; bukti lama **diterima di e−1, ditolak di e−2** |
| 9 | Layanan mati (`fetch failed`), `syncPaths` gagal tetapi lintasan lama dipertahankan, verifikasi tetap **DITERIMA** |
| 10 | **Tambahan 4d:** `isOld0` pilihan penyerang bukan 0 atau 1; sirkuit menolak (`Assert Failed ... line: 86`); **tidak ada bukti** yang dapat dipresentasikan |
| Ringkasan | 10 baris ✅ |

Angka acak (credId, C, nonce, root, tanda tangan) berbeda setiap kali. Waktu dan gas **jangan dikutip** ke Bab IV.

### 9.3 Keluaran `npm run test:fase4` yang diharapkan

```
  FASE 4 — Aplikasi issuer, holder, verifier
    Identitas issuer: did:ethr dan resolusi DID   (3 tes)
    BPS-1 Penerbitan                               (6 tes)
    BPS-2 Pengambilan lintasan                     (4 tes)
    BPS-3 Presentasi dan verifikasi                (13 tes)
    BPS-4 Pencabutan dan publikasi root harian     (4 tes)
    TAMBAHAN keputusan 4d                          (1 tes, serangan ditolak sirkuit)

  31 passing
```

---

## 10. Uji pemahaman (jawab sebelum lanjut ke fase 5)

1. Apa saja yang dikirim holder ke issuer saat penerbitan, dan mengapa `s` tidak boleh ikut? *(bagian 3 dan 4)*
2. Bagaimana verifier mengetahui kunci publik issuer tanpa menghubungi issuer? *(bagian 6, `resolveIssuerKey`)*
3. Mengapa alamat issuer pada `verifyCredential` diambil dari **kunci penanda tangan**, bukan dari klaim di VC? *(F9)*
4. Mengapa layanan lintasan meminta `h`, dan apa yang terjadi bila hanya `C` yang dikirim? *(langkah 4 peragaan)*
5. Mengapa holder mengambil lintasan sekali sehari dan bukan saat presentasi? *(bagian 3)*
6. Mengapa `nonce` dibakar baik saat diterima maupun ditolak? *(F6)*
7. Pada langkah 8 peragaan, mengapa bukti lama masih diterima di epoch 2 tetapi ditolak di epoch 3? *(fase 3, W = 2)*
8. Mengapa `validUntil` diperiksa verifier dan bukan Registry? *(F10)*
9. Apa yang dibuktikan langkah 10, dan apa yang **belum** dibuktikan? *(bagian 8)*

---

## 11. Masalah yang sering terjadi

| Gejala | Penyebab | Solusi |
|---|---|---|
| `Cannot find module 'jose'` (atau `did-resolver`, `express`, dst.) | Pustaka fase 4 belum terpasang | `npm ci` |
| `npm run fase4` tidak kembali ke prompt | Koneksi HTTP keep-alive menahan proses | Tidak terjadi pada versi ini (ada `process.exit`); bila terjadi, tekan `Ctrl+C` |
| `Artefak … belum ada` | Kontrak belum dikompilasi | `npm run contracts:compile` |
| Pembacaan setelah transaksi tampak basi | Cache `ethers` 250 ms | Pakai provider dengan `{ cacheTimeout: -1 }` (sudah di tes dan peragaan) |
| `HardhatError: HH305: Unrecognized param` | Opsi tambahan di belakang `npm run fase4 --` ditolak Hardhat | Pakai variabel `LANGSUNG=1`, bukan opsi |
| Tes lambat (±45 detik) | Setiap bukti ±1 detik, ada belasan bukti | Normal |
