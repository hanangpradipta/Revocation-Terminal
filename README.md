# Revocation-Terminal

Prototipe **modul pencabutan kredensial digital pendidikan** berbasis Sparse Merkle Tree dan zk-SNARK Groth16 (penelitian tesis), **versi terminal**, dibangun **bertahap per fase**.

Holder membuktikan bahwa kredensialnya **belum dicabut** tanpa membuka daftar kredensial yang dicabut dan tanpa memberi verifier kemampuan memantau statusnya. Blockchain hanya menyimpan root harian pohon pencabutan untuk setiap issuer.

```
Issuer ──updateRoot (1×/hari)──► RevocationRegistry (root, prevRoot, epoch)
  │                                       ▲
  │ VC + lintasan (C + h)                 │ eth_call check() — tanpa transaksi
  ▼                                       │
Holder ──VC + bukti ZK [C, root, ctx]──► Verifier
```

## Cara memakai repositori ini

Repositori dibangun **satu fase per giliran** supaya mudah dipahami. Setiap fase berisi:

- kode dengan **komentar penjelasan di setiap baris**,
- **dokumen fase** (`docs/fase-N-….md`): apa dan mengapa, penjelasan setiap fungsi, mini BPS, kesesuaian dengan Bab I–III, panduan menjalankan, dan uji pemahaman,
- **peragaan di terminal** (`npm run faseN`) dan **tes otomatis** (`npm run test:faseN`).

Fase berikutnya baru dibuat setelah fase sebelumnya Anda pahami.

## Status

| Fase | Isi | Dokumen | Status |
|---|---|---|---|
| 0 | Fondasi: Poseidon, s, h, C, ctx, pohon pencabutan + daun genesis | [fase-0-fondasi.md](docs/fase-0-fondasi.md) | ✔ |
| 1 | Sirkuit `NonRevocation(d)`, constraint, Circomspect, serangan `isOld0` | [fase-1-sirkuit.md](docs/fase-1-sirkuit.md) | ✔ |
| 2 | Trusted setup Groth16, kunci, kontrak Verifier, bukti sungguhan | [fase-2-trusted-setup.md](docs/fase-2-trusted-setup.md) | ✔ |
| 3 | Kontrak `RevocationRegistry` (W = 2), `check()` lewat eth_call, gas awal | [fase-3-kontrak.md](docs/fase-3-kontrak.md) | ✔ |
| 4 | Issuer (did:ethr, VC ES256K), holder, verifier | [fase-4-aplikasi.md](docs/fase-4-aplikasi.md) | ✔ |
| 5 | Alur end-to-end di terminal | [fase-5-alur.md](docs/fase-5-alur.md) | ✔ |
| 6 | Data sintetis, uji F1–F10 dan P1–P5 | [fase-6-uji.md](docs/fase-6-uji.md) | ✔ |
| 7 | Benchmark (H1, RQ3): alat ukur | [fase-7-benchmark.md](docs/fase-7-benchmark.md) | ✔ alat; angka resmi dari laptop uji |
| 8 | Demonstrasi Sepolia (kode dan tes lokal; dijalankan di Sepolia oleh peneliti) | [fase-8-sepolia.md](docs/fase-8-sepolia.md) | ✔ kode; menunggu peneliti menjalankan di Sepolia |
| 9 | Analisis biaya dan privasi, laporan | — | belum |

## Mulai cepat

Prasyarat: Node.js ≥ 20 dan git. Langkah lengkap (Windows 11 + WSL2 Ubuntu) ada di [`docs/fase-0-fondasi.md`](docs/fase-0-fondasi.md) bagian 6.

```bash
npm ci
```

```bash
npm run fase0
```

```bash
npm test
```

## Perintah

| Perintah | Fungsi | Fase |
|---|---|---|
| `npm run fase0` | Peragaan fondasi di terminal | 0 |
| `npm run test:fase0` | 16 tes fondasi | 0 |
| `npm run fase1` | Peragaan sirkuit di terminal | 1 |
| `npm run test:fase1` | 16 tes sirkuit | 1 |
| `npm run circuit:compile` / `circuit:lint` | Membangun ulang sirkuit / Circomspect (butuh circom) | 1 |
| `npm run fase2` | Peragaan kunci, bukti sungguhan, dan kontrak Verifier | 2 |
| `npm run test:fase2` | 36 tes trusted setup dan Verifier | 2 |
| `npm run ptau:download` / `setup:groth16` | Mengunduh ptau / mengulang trusted setup (jarang diperlukan) | 2 |
| `npm run fase3` | Peragaan kontrak Registry di jaringan lokal | 3 |
| `npm run test:fase3` | 17 tes kontrak dan skenario Tabel 3.7 | 3 |
| `npm run fase4` | Peragaan issuer, holder, verifier (BPS-1 s.d. BPS-4) | 4 |
| `npm run test:fase4` | 31 tes aplikasi (F5, F6, F9, F10, P5 awal) | 4 |
| `npm run fase5` | Alur end-to-end interaktif (Enter per aksi; `LANGSUNG=1` tanpa jeda) | 5 |
| `npm run test:fase5` | 13 tes alur end-to-end | 5 |
| `npm run fase6` | Peragaan interaktif data sintetis, F1–F10, P1–P5 | 6 |
| `npm run test:fase6` | 22 tes (data, F1–F10, P1–P5, tambahan 6a); menulis `results/fase6-*` | 6 |
| `npm run fase7` | Peragaan interaktif benchmark ukuran kecil (tidak menulis `results/`) | 7 |
| `npm run test:fase7` | 18 tes alat benchmark | 7 |
| `npm run bench` | Benchmark resmi E0/E4/E6/E8 → `results/fase7/` (di laptop uji) | 7 |
| `npm run fase8:lokal` | Latihan demonstrasi Sepolia di jaringan lokal (tanpa wallet dan ETH) | 8 |
| `npm run sepolia:wallet` | Membuat tiga dompet uji ke `.env` (kunci tidak ditampilkan) | 8 |
| `npm run sepolia:cek` | Memeriksa kesiapan Sepolia (tanpa transaksi) | 8 |
| `npm run fase8` | Demonstrasi di Sepolia sungguhan → `results/fase8/sepolia.json` | 8 |
| `npm run test:fase8` | 19 tes demonstrasi (di Hardhat lokal, tanpa Sepolia) | 8 |
| `npm run data:generate` | Membangkitkan ulang data sintetis (seed 20261112) | 6 |
| `npm run contracts:compile` | Mengompilasi kontrak (otomatis di `npm test`) | 2–3 |
| `npm test` | Semua tes yang sudah ada (188) | semua |

## Struktur (sampai fase 8)

```
circuits/            sirkuit Circom (NonRevocation) + main per kedalaman + varian uji
contracts/           RevocationRegistry.sol (fase 3)
contracts/verifiers/ kontrak Verifier hasil snarkjs, satu per kedalaman (fase 2)
src/chain/           deploy kontrak, pemeriksa isi blockchain (fase 3), konfigurasi Sepolia (fase 8)
src/common/          field, poseidon, commitment, context, revocationTree, paths, zk, did, vc
src/issuer/          Issuer (penerbitan, pencabutan, lintasan) + server HTTP (fase 4)
src/holder/          HolderWallet (fase 4)
src/verifier/        Verifier, Algoritma 3.3 (fase 4)
src/app/             perakit sistem lokal (fase 4), dataset (fase 6), demonstrasi Sepolia (fase 8)
src/scenarios/       lingkungan uji, F1–F10, P1–P5 (fase 6)
data/synthetic/      data sintetis + manifest hash (fase 6)
scripts/             00-fondasi.js, fase1/2/3/4-peragaan.js, fase5-alur.js, fase6/7-peragaan.js, fase8-sepolia.js, fase8-lokal.js, 06-generate-data.js, 07-benchmark.js, 08-siapkan-wallet.js, 08-cek-sepolia.js · 01-04 (kompilasi, Circomspect, ptau, setup)
build/circuits/      hasil kompilasi sirkuit (.r1cs, .wasm)
build/keys/          proving key dan verification key per kedalaman (fase 2)
results/             hasil terukur (constraint, Circomspect) dan catatan setup
test/                fase0…fase8 (*.test.js) + helpers/fixtures.js
docs/                dokumen per fase
hardhat.config.js    penjalan tes dan kompilasi kontrak
```

Struktur ini bertambah di setiap fase.
