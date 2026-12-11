# Fase 1 — Sirkuit `NonRevocation(d)`

> **Ringkas:** Fase ini menulis sirkuit Circom yang menyatakan "commitment `C` saya dibentuk dari rahasia saya dan `C` **tidak** ada di pohon pencabutan dengan root ini", tanpa membuka rahasia holder. Sirkuit dikompilasi untuk 4 kedalaman, dianalisis dengan Circomspect, dan diuji dengan witness yang benar maupun yang sengaja salah.
> **Hasil:** constraint d = 32 = **20.499**; selisih per level konstan **534** (linear ✔); **16 tes lolos** (total 32 dengan fase 0); peragaan `npm run fase1`.
> **Perbaikan isOld0 (keputusan 1c diubah atas pilihan Anda):** sirkuit utama menambahkan satu constraint `isOld0 * (isOld0 - 1) === 0` di luar Algoritma 3.1. Celah tanpa constraint ini dibuktikan pada varian uji, dan **perlu satu baris tambahan di Algoritma 3.1** (bagian 8).
> **Belum ada di fase ini:** kunci Groth16, bukti sungguhan, kontrak. Fase 1 baru menghitung *witness*; bukti dibuat di fase 2.

---

## 0. Posisi fase ini

| Fase | Isi | Status |
|---|---|---|
| 0 | Fondasi: Poseidon, `s`, `h`, `C`, `ctx`, pohon pencabutan | ✔ |
| **1** | **Sirkuit `NonRevocation(d)`, constraint, Circomspect, serangan `isOld0`** | **✔ selesai, menunggu Anda** |
| 2 | Trusted setup Groth16, kunci, kontrak Verifier | belum |
| 3 | Kontrak `RevocationRegistry` | belum |
| 4 | Issuer, holder, verifier | belum |
| 5–9 | Alur terminal, uji F/P, benchmark, Sepolia, analisis | belum |

---

## 1. Apa yang dikerjakan dan untuk apa

| Pekerjaan | Untuk apa | Rujukan |
|---|---|---|
| Menulis `circuits/nonRevocation.circom` | Inti modul: bukti non-revocation untuk RQ2 | Bab III 3.3.3, Algoritma 3.1 |
| Kompilasi d = 8, 16, 24, 32 | Data jumlah constraint untuk H1 | Tabel 3.9 baris 1 |
| Menghitung selisih constraint per level | Kriteria linear H1: Δ₁ = Δ₂ = Δ₃ | Persamaan 3.5, Tabel 3.10 |
| Circomspect | Analisis statis sinyal yang kurang dibatasi | Bab III 3.9 lapis 1 |
| Tes witness benar dan salah | Memastikan sirkuit menolak yang tidak sah | Bab III 3.9 lapis 1 |
| Tes serangan `isOld0` | Membuktikan ada atau tidaknya celah *under-constrained* | Bab II 2.1.8 |
| `zk.js`, `circuitPaths()` | Pembungkus snarkjs dan lokasi berkas build | — |

**Mengapa sirkuit dikerjakan sebelum yang lain?** Ini bagian berisiko terbesar: menurut Bab II 2.1.8, mayoritas kerentanan SNARK bersifat *under-constrained* (sirkuit kurang membatasi sehingga menerima yang seharusnya ditolak). Urutan input publik `[C, root, ctx]` juga menentukan bentuk kontrak (fase 3) dan modul holder/verifier (fase 4).

---

## 2. Kesesuaian dengan Bab I–III

| Hal di fase ini | Rujukan | Status |
|---|---|---|
| Input publik `C`, `root`, `ctx` (urutan ini) | 3.3.3, Persamaan 3.3 | Sesuai |
| Constraint 1: `Poseidon(credId, issuerId, schemaId, Poseidon(s)) = C` | Algoritma 3.1 baris 1–3 | Sesuai |
| Constraint 2: `SMTVerifier` non-inklusi (`fnc = 1`, `key = C`) terhadap `root` | Algoritma 3.1 baris 4–6 | Sesuai |
| Constraint 3: `ctx` diikat ke sistem constraint (`ctxSquared <== ctx * ctx`) | Algoritma 3.1 baris 7 | Sesuai |
| Kedalaman 8, 16, 24, 32; konfigurasi utama 32 | 3.3.2, Tabel 3.9 | Sesuai |
| Template `Poseidon` dan `SMTVerifier` dari circomlib dipakai apa adanya | 3.3.3 | Sesuai |
| Circom 2.2.2, circomlib 2.0.5, snarkjs 0.7.6, Circomspect 0.9.0 | 3.8, Tabel 3.11 | Sesuai, terkunci |
| **Constraint tambahan `isOld0 * (isOld0 - 1) === 0`** | Tidak ada di Algoritma 3.1 | **Penambahan di luar Bab III, disetujui peneliti; Algoritma 3.1 perlu satu baris (bagian 8)** |
| Celah `isOld0` pada `SMTVerifier` circomlib 2.0.5 | **Tidak tertulis di Bab III** | **Temuan baru**, wajib dicatat di Bab IV (bagian 8) |

Bab I–III tidak saya ubah. Naskah Bab III perlu **Anda** ubah: Algoritma 3.1 mendapat satu baris, dan angka constraint (bila ditulis) menjadi 20.499.

---

## 3. Isi sirkuit — dibaca seperti kalimat

```
Public input  : C, root, ctx                            ← terlihat oleh verifier
Witness privat: credId, issuerId, schemaId, s,
                siblings[d], oldKey, oldValue, isOld0     ← hanya holder

Constraint 1  : Poseidon(credId, issuerId, schemaId, Poseidon(s)) === C
                → hanya pemilik s yang bisa membuat bukti untuk C ini           (F7)
Constraint 2  : SMTVerifier(d), mode non-inklusi (fnc = 1), key = C, terhadap root
                → C tidak ada di pohon                                          (F4)
Constraint 3  : ctxSquared <== ctx * ctx
                → ctx terikat ke bukti, tidak dapat diganti                     (F5, F6)
```

### Baris penting di `circuits/nonRevocation.circom`

| Baris | Isi | Fungsi |
|---|---|---|
| 25–26 | `include "circomlib/..."` | Memakai `Poseidon` dan `SMTVerifier` dari circomlib, tidak ditulis ulang |
| 28 | `template NonRevocation(nLevels)` | Sirkuit dengan parameter kedalaman pohon |
| 30–32 | `signal input C, root, ctx` | Tiga input publik (nanti dinyatakan publik di berkas `main`) |
| 35–38 | `credId, issuerId, schemaId, s` | Witness privat: atribut dan rahasia |
| 41–44 | `siblings, oldKey, oldValue, isOld0` | Witness privat: lintasan non-inklusi dari `getNonInclusionWitness` (fase 0) |
| 51–52 | `hashS = Poseidon(1)` | Menghitung `h = Poseidon(s)` di dalam sirkuit |
| 54–58 | `hashC = Poseidon(4)` | Menghitung `C' = Poseidon(credId, issuerId, schemaId, h)` |
| 60 | `hashC.out === C` | **Constraint 1:** `C'` harus sama dengan `C` publik |
| 67–78 | `SMTVerifier(nLevels)` | **Constraint 2:** `fnc = 1` berarti buktikan **non**-inklusi; `key = C` |
| 85–86 | `ctxSquared <== ctx * ctx` | **Constraint 3:** mengunci `ctx` |

Tanda `===` berarti **constraint**: kedua sisi harus sama, bila tidak pembangkit witness berhenti dengan galat. Tanda `<==` berarti memberi nilai sekaligus mengikatnya sebagai constraint.

**Mengapa constraint 3 ada?** Sinyal publik yang tidak muncul di constraint mana pun bisa diganti tanpa membuat bukti gagal. Mengkuadratkan `ctx` membuatnya ikut "terkunci". Inilah juga sebab Circomspect memberi satu peringatan (bagian 7).

### Berkas `main` per kedalaman

`circuits/main/nonRevocation_d32.circom` hanya berisi:

```circom
include "../nonRevocation.circom";
component main {public [C, root, ctx]} = NonRevocation(32);
```

Kurung `{public [C, root, ctx]}` menentukan **input publik dan urutannya**. Urutan ini harus sama persis dengan kontrak Verifier di fase 3.

---

## 4. Mini BPS — di mana sirkuit dipakai

```
BPS-2: Issuer memberi holder lintasan non-inklusi (siblings, oldKey, oldValue, isOld0)
          │
BPS-3: Holder menyusun input = C, root, ctx + credId, issuerId, schemaId, s + lintasan
          │
          ├─► pembangkit witness (.wasm) menghitung semua sinyal dan memeriksa "==="
          │       ✗ gagal bila s salah, C bukan milik holder, root salah, atau C sudah dicabut
          │
          └─► witness + proving key (fase 2) → bukti Groth16 → dikirim ke verifier
```

---

## 5. Berkas yang dibuat dan urutan membacanya

| No | Berkas | Isi |
|---|---|---|
| 1 | `circuits/nonRevocation.circom` | Sirkuit utama (Algoritma 3.1), setiap baris berkomentar |
| 2 | `circuits/main/nonRevocation_d{8,16,24,32}.circom` | Berkas `main` per kedalaman, dibuat otomatis oleh skrip 01 |
| 3 | `src/common/zk.js` | `buildCircuitInput`, `calculateWitness` |
| 4 | `src/common/paths.js` | Ditambah `circuitPaths(depth)` |
| 5 | `scripts/01-compile-circuits.js` | Kompilasi 4 kedalaman, hitung constraint dan selisih |
| 6 | `scripts/02-lint-circuit.js` | Menjalankan Circomspect |
| 7 | `scripts/fase1-peragaan.js` | Peragaan 7 langkah di terminal (`npm run fase1`) yang menampilkan **nilai antara, pesan galat asli, dan baris kode sumber** setiap langkah |
| 8 | `scripts/lib/replika-sirkuit.js` | Replika JavaScript tiga aturan sirkuit; dipakai peragaan untuk menghitung ulang C′, root′, dan ctx × ctx, serta memetakan pesan galat ke baris `.circom` |
| 9 | `test/fase1-circuit.test.js`, `test/helpers/fixtures.js` | 16 tes dan pembantu |
| 10 | `circuits/test/nonRevocationAlgoritma31.circom` | **Varian uji**: sirkuit lama (Algoritma 3.1 tanpa constraint isOld0), hanya sebagai pembanding yang membuktikan celah |

Hasil: `build/circuits/d{8,16,24,32}/` (`.r1cs`, `.wasm`), `build/circuits/test/` (varian uji), `results/fase1-constraints.json`, `results/fase1-circomspect.txt`.

### Pustaka yang ditambahkan

| Pustaka | Versi | Fungsi |
|---|---|---|
| circomlib | 2.0.5 | Template sirkuit `Poseidon` dan `SMTVerifier` |
| snarkjs | 0.7.6 | Menghitung witness (fase 1); bukti dan trusted setup (fase 2) |
| circom (biner) | 2.2.2 | Compiler sirkuit, dipasang terpisah (bagian 9) |
| circomspect (biner) | 0.9.0 | Analisis statis sirkuit, dipasang terpisah (bagian 9) |

---

## 6. Penjelasan setiap fungsi

### `src/common/zk.js`

| Fungsi | Baris | Penjelasan |
|---|---|---|
| `buildCircuitInput({...})` | 32 | Menyusun objek input sirkuit. Semua nilai menjadi string desimal, format yang diminta pembangkit witness. Memisahkan bagian publik (`C`, `root`, `ctx`) dan privat |
| `calculateWitness(depth, input, wasmPath?)` | 61 | Menjalankan program WASM sirkuit. **Melempar galat** bila ada constraint `===` yang dilanggar. `wasmPath` opsional untuk memakai varian uji |

### `src/common/paths.js`

| Fungsi | Baris | Penjelasan |
|---|---|---|
| `circuitPaths(depth)` | 29 | Mengembalikan lokasi `.circom` main, `.r1cs`, `.sym`, dan `.wasm` untuk satu kedalaman |

### Skrip

| Skrip | Yang dilakukan | Keluaran |
|---|---|---|
| `01-compile-circuits.js` | Menulis berkas `main` per d, memanggil `circom --r1cs --wasm --sym`, membaca jumlah constraint (`snarkjs.r1cs.info`), menghitung selisih per level, mengompilasi varian uji Algoritma 3.1 | `build/circuits/`, `results/fase1-constraints.json` |
| `02-lint-circuit.js` | Menjalankan `circomspect` pada sirkuit, menyimpan laporan, gagal hanya bila ada `error` | `results/fase1-circomspect.txt` |
| `fase1-peragaan.js` | Untuk tiap skenario: menghitung ulang aturan di JavaScript, menjalankan sirkuit sungguhan, mencetak pesan galat asli beserta baris sumbernya, lalu mencocokkan keduanya | Terminal |

### `scripts/fase1-peragaan.js`

| Bagian | Baris | Penjelasan |
|---|---|---|
| `kodeBaris(berkas, nomor)` | 49 | Membaca teks satu baris dari berkas `.circom`; dipakai agar baris sumber yang dicetak **tidak ditulis tangan** |
| `jalankan(depth, input, wasm)` | 80 | Menjalankan `calculateWitness`, mengembalikan jawaban, witness, waktu, dan **pesan galat asli** |
| `cetakGalat(galat)` | 91 | Mencetak pesan galat dan setiap bingkai tumpukannya beserta teks barisnya |
| `cetakAturan(ev, input, opsi)` | 101 | Mencetak nilai antara aturan 1, 2, 3 dari replika |
| `skenario(depth, input, opsi)` | 130 | Satu skenario: replika → sirkuit sungguhan → pencocokan jawaban |
| Langkah 1 | 147 | Membaca `.r1cs` langsung (`snarkjs.r1cs.info`), menghitung Δ, mencocokkan dengan `results/fase1-constraints.json` |
| Langkah 2 | 182 | Input sah: aturan 1, 2, 3, jejak naik ke akar, jumlah nilai di witness, lokasi nilai replika di witness, `wtns.check` |
| Langkah 3–5 | 218, 223, 229 | `s` salah, `C` orang lain, root palsu |
| Langkah 6 | 234 | Kredensial dicabut: `smt.find`, galat pohon, dua pemalsuan |
| Langkah 7 | 253 | Serangan `isOld0`: aritmetika `t`, varian Algoritma 3.1 (diterima), dan sirkuit utama (ditolak) |

### `scripts/lib/replika-sirkuit.js`

| Fungsi | Baris | Penjelasan | Sumber aturan |
|---|---|---|---|
| `hashDaun(key, value)` | 26 | `Poseidon(key, value, 1)` | `smthash_poseidon.circom` |
| `hashSimpul(kiri, kanan)` | 29 | `Poseidon(kiri, kanan)` | `smthash_poseidon.circom` |
| `bitKunci(key, i)` | 32 | Bit ke-i kunci: 0 = kiri, 1 = kanan | `smtverifier.circom` baris 108 |
| `panjangLintasan(siblings)` | 38 | Tingkat ujung = indeks sibling bukan nol terdalam + 1 | `smtlevins.circom` |
| `hitungCPrime(...)` | 48 | Aturan 1; `h` dihitung di dalam dan **tidak dikembalikan** | `nonRevocation.circom` baris 51–60 |
| `nilaiUjung(...)` | 54 | `(1 − isOld0) × Hash1(oldKey, oldValue)` | `smtverifierlevel.circom` baris 68–70 |
| `naikKeAkar(key, ujung, siblings)` | 64 | Menghitung root′ tingkat demi tingkat dan mengembalikan jejaknya | `smtverifierlevel.circom` baris 58–70 |
| `keysOk(...)` | 79 | `(1 − isOld0) × [oldKey = key]`, harus 0 | `smtverifier.circom` baris 117–128 |
| `ctxKuadrat(ctx)` | 84 | `ctx × ctx` | `nonRevocation.circom` baris 86 |
| `evaluasi(input)` | 90 | Menjalankan semuanya untuk satu input | — |
| `petaTemplate()` | 126 | Peta nama template → berkas `.circom` (folder `circuits/` didahulukan, lalu circomlib) | — |
| `lacakGalat(pesan)` | 145 | Mengubah pesan galat sirkuit menjadi daftar `{template, berkas, baris, kode}` | — |

Replika ini **bukan** bagian sistem. Ia hanya alat peragaan untuk memperlihatkan dari mana hasil sirkuit berasal. Kebenarannya diuji setiap peragaan dijalankan: bila replika dan sirkuit berbeda jawaban, ringkasan menandai ❌.
### Pembantu di tes

| Fungsi | Penjelasan |
|---|---|
| `rejects(fn)` | `true` bila pembangkit witness menolak input |
| `checkAllConstraints(r1cs, wtns)` | `snarkjs.wtns.check`: memeriksa **semua** constraint R1CS terhadap witness |
| `buildAttackInput(tree, cred, ctx)` | Menyusun input serangan `isOld0` (bagian 8) |
| `makeValidInput`, `revokeRandom`, `makeRevokedCredential` | Pembantu di `fixtures.js`: input sah, mengisi pohon, membuat kredensial yang sudah dicabut |

---

## 7. Hasil

### Jumlah constraint (Tabel 3.9 baris 1)

| d | Constraint | Wire | Input publik | Input privat |
|---|---|---|---|---|
| 8 | 7.683 | 7.692 | 3 | 15 |
| 16 | 11.955 | 11.972 | 3 | 23 |
| 24 | 16.227 | 16.252 | 3 | 31 |
| 32 | **20.499** | 20.532 | 3 | 39 |

Selisih per level: 534 / 534 / 534, jadi **pertumbuhan linear** (syarat kedua H1 terpenuhi). Sirkuit d = 32 muat di ptau 2¹⁶ (kapasitas ≈ 65 ribu, dipakai di fase 2).

> **Catatan angka.** Versi sebelum perbaikan isOld0 menghasilkan 7.682 / 11.954 / 16.226 / **20.498**. Constraint tambahan menambah tepat satu, sehingga Δ tetap 534 per level. Bila ada angka 20.498 di naskah Anda, gantilah menjadi 20.499.

### Circomspect

| Tingkat | Jumlah | Keterangan |
|---|---|---|
| error | 0 | — |
| warning | 1 | `ctxSquared` hanya muncul di satu constraint. **Disengaja**: tugasnya hanya mengikat `ctx` (Algoritma 3.1 baris 7) |
| note | 4 | Peringatan umum aritmetika lapangan (termasuk pada constraint `isOld0` biner) dan perbandingan pada perulangan; tidak berisiko |

> Circomspect **tidak** menganalisis isi pustaka circomlib, sehingga celah `isOld0` (bagian 8) pada varian lama tidak terdeteksi olehnya. Analisis statis saja tidak cukup; tes serangan tetap diperlukan.

### Tes (16 lolos)

| Tes | d | Hasil yang diharapkan | Skenario |
|---|---|---|---|
| Witness sah memenuhi seluruh constraint R1CS | 8, 32 | Lolos | Kontrol |
| Rahasia `s` salah | 8, 32 | Ditolak | F7 |
| `C` publik milik kredensial lain | 8, 32 | Ditolak | Constraint 1 |
| Root berbeda | 8, 32 | Ditolak | Constraint 2 |
| Kredensial dicabut tidak punya lintasan non-inklusi | 8, 32 | Tidak ada lintasan | F4 |
| Lintasan inklusi dipakai sebagai non-inklusi (`isOld0 = 1`) | 8, 32 | Ditolak | F4 |
| Lintasan inklusi + `oldKey = C` (`isOld0 = 0`) | 8, 32 | Ditolak | F4 |
| Serangan `isOld0` pada **varian Algoritma 3.1** (tanpa constraint) | 8 | **Lolos** (celah terbukti) | Keputusan 1c |
| Serangan `isOld0` pada **sirkuit utama** (+ constraint biner) | 8 | Ditolak | Perbaikan isOld0 |

Baris `ERROR: … Error in template …` yang tampil di terminal saat tes negatif adalah keluaran sirkuit ketika menolak input salah. Itu **diharapkan**, bukan kegagalan tes.

---

## 8. Celah `isOld0` dan perbaikannya (keputusan 1c diubah)

### Apa yang terjadi

Template `SMTVerifier` milik circomlib 2.0.5 menerima sinyal `isOld0` tanpa membatasinya hanya 0 atau 1. Di dalamnya, nilai simpul di ujung lintasan dihitung sebagai `(1 − isOld0) · Hash1(oldKey, oldValue)`. Bila `isOld0` boleh bernilai sembarang `t`, pemegang kredensial yang **sudah dicabut** bisa memilih `t` sehingga hasil perhitungan **sama persis** dengan daun C yang asli:

```
(1 − t) · Hash1(oldKey, oldValue) = Hash1(C, 1)
            ⇒  t = 1 − Hash1(C, 1) / Hash1(oldKey, oldValue)
```

Root yang dihitung sirkuit pun sama dengan root asli, padahal `C` **ada** di pohon. Sirkuit menyimpulkan "C tidak ada", padahal sebaliknya. Ini kerentanan jenis *under-constrained* yang diperingatkan Bab II 2.1.8.

### Yang Anda putuskan

| Pilihan | Dipilih |
|---|---|
| Ikuti Algoritma 3.1 persis, tanpa constraint (keputusan 1c semula; celah dicatat sebagai keterbatasan) | Diganti |
| **Tambahkan `isOld0 * (isOld0 - 1) === 0` (+1 constraint)**, Algoritma 3.1 mendapat satu baris | **✔ pilihan Anda sekarang** |

Alasan perubahan: tanpa constraint ini F4 ("kredensial dicabut tidak dapat dibuktikan belum dicabut") hanya terjamin oleh protokol (penyerang tidak punya siblings), bukan oleh sirkuit. Dengan constraint ini F4 terjamin secara kriptografis, sejalan dengan H3.

### Yang dibuktikan tes dan peragaan

| Sirkuit | Serangan `isOld0` non-biner | Arti |
|---|---|---|
| Varian uji **Algoritma 3.1 apa adanya** (`circuits/test/nonRevocationAlgoritma31.circom`) | **DITERIMA** | Celah nyata pada rancangan tanpa constraint |
| **Sirkuit utama** (+ `isOld0 * (isOld0 - 1) === 0`) | **DITOLAK** | Satu baris menutupnya (`nonRevocation.circom:86`) |

Pemalsuan sederhana (`isOld0 = 1` atau `isOld0 = 0` dengan lintasan inklusi asli) tetap ditolak oleh kedua sirkuit. Yang lolos pada varian lama hanya `isOld0` **non-biner** yang dipilih khusus.

### Dampak perubahan

| Hal | Sebelum | Sesudah |
|---|---|---|
| Constraint d = 8 / 16 / 24 / 32 | 7.682 / 11.954 / 16.226 / 20.498 | **7.683 / 11.955 / 16.227 / 20.499** |
| Selisih per level | 534 | **534** (constraint tambahan hanya satu, tidak bergantung level) |
| Kunci, kontrak Verifier | dari sirkuit lama | dibuat ulang (fase 2) |
| Serangan `isOld0` di fase 2, 4 | bukti diterima verifier | bukti **tidak dapat dibuat** |

### Yang perlu Anda ubah di naskah Bab III

Algoritma 3.1 perlu satu baris tambahan setelah baris 6 (misalnya: `6b: constrain isOld0 · (isOld0 − 1) = 0 // isOld0 biner`). Jumlah constraint di Bab III/IV (bila disebut) menjadi 20.499 pada d = 32, dan Δ tetap 534 per level. Celah tanpa constraint ini dapat diceritakan sebagai **temuan dan perbaikan** (varian lama dibuktikan rentan oleh tes), bukan keterbatasan yang tersisa.

### Kalimat usulan untuk Bab IV

> Pengujian terhadap sirkuit yang mengikuti rancangan awal (Algoritma 3.1 tanpa pembatas) menemukan bahwa template `SMTVerifier` pada circomlib 2.0.5 tidak membatasi sinyal `isOld0` pada nilai 0 atau 1, sehingga pemegang kredensial yang telah dicabut dapat memilih `isOld0` non-biner dan memenuhi constraint non-inklusi (diperagakan pada tes fase 1). Penambahan satu constraint `isOld0 · (isOld0 − 1) = 0` menutup celah ini dengan tambahan satu constraint (20.499 pada d = 32) tanpa mengubah selisih 534 constraint per level; setelah perbaikan, serangan yang sama ditolak pada tingkat witness maupun pembuatan bukti.

### Seberapa penting kebocoran lain: lintasan non-inklusi ke holder

Perbaikan ini **tidak** menutup kebocoran terbatas yang berbeda: lintasan non-inklusi yang berujung di daun lain memuat `oldKey` daun itu (genesis atau C kredensial dicabut), dan itu terlihat oleh holder sah (diukur di fase 6, keputusan 6a). Itu tetap menjadi keterbatasan.

---

## 9. User guide

### 9.1 Yang dibutuhkan

| Keperluan | Perlu pasang? |
|---|---|
| Menjalankan **tes dan peragaan** (`npm test`, `npm run fase1`) | **Tidak.** Hasil kompilasi sudah ada di `build/circuits/` |
| **Membangun ulang sirkuit** (`npm run circuit:compile`, `npm run circuit:lint`) | Ya: Rust, circom 2.2.2, circomspect 0.9.0 |

Jadi Anda **boleh melewati 9.2** bila hanya ingin menjalankan tes dan peragaan.

### 9.2 Memasang circom dan circomspect (opsional, ±45 menit karena kompilasi Rust)

Di terminal Ubuntu:

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
```

```bash
source "$HOME/.cargo/env"
```

```bash
cd ~ && git clone --branch v2.2.2 --depth 1 https://github.com/iden3/circom.git circom-src
```

```bash
cd ~/circom-src && cargo install --path circom
```

Periksa; harus `circom compiler 2.2.2`:

```bash
circom --version
```

```bash
cargo install circomspect --version 0.9.0
```

### 9.3 Mengambil pembaruan dan menjalankan

```bash
cd ~/Revocation-Terminal && git pull
```

```bash
npm ci
```

Peragaan (disarankan dijalankan lebih dulu, sambil membuka dokumen ini):

```bash
npm run fase1
```

Tes fase 1, lalu semua tes:

```bash
npm run test:fase1
```

```bash
npm test
```

Bila Anda memasang circom, membangun ulang:

```bash
npm run circuit:compile
```

```bash
npm run circuit:lint
```

### 9.4 Cara membaca keluaran `npm run fase1`

Setiap langkah mencetak **bukti teknisnya**, bukan hanya jawaban. Bacalah menurut pola berikut.

| Bagian di layar | Dari mana | Cara membacanya |
|---|---|---|
| `▸ Aturan 1 · circuits/nonRevocation.circom:60 · hashC.out === C;` | Baris itu dibaca dari berkas `.circom` saat dijalankan | Nomor baris dan teks aturan yang sedang diperiksa |
| `C′ (dihitung ulang)` dan `C (input publik)` | Replika JavaScript (`hitungCPrime`) | Bila berbeda (`✘ false`), aturan 1 gagal |
| `root′ (naik dari ujung)` dan `root (input publik)` | Replika (`naikKeAkar`) | Bila berbeda, aturan 2 gagal |
| `keysOk (harus 0)` | Replika (`keysOk`) | `1` berarti `oldKey` sama dengan `C` pada `isOld0 = 0`: ditolak |
| `jawaban sirkuit  DITOLAK` | `calculateWitness` pada `.wasm` sungguhan | Jawaban mesin yang sebenarnya |
| `pesan galat sirkuit` dan baris `↳` | Pesan galat asli `.wasm`, dipetakan ke baris sumber `.circom` | Tumpukan panggilan dari yang terdalam; baris terdalam adalah aturan yang melanggar |
| `replika ⇄ sirkuit  ✔ true` | Perbandingan keputusan replika dengan jawaban sirkuit | Menunjukkan hitungan JavaScript sama dengan perilaku sirkuit |

Per langkah:

| Langkah | Yang perlu Anda lihat |
|---|---|
| 1 | Jumlah constraint, sinyal, dan input **dibaca langsung dari `.r1cs`**; tiga selisih dihitung di layar (`(11955 − 7683) / (16 − 8) = 534`) dan dicocokkan dengan `results/fase1-constraints.json` |
| 2 | Tiga aturan dengan nilainya; tabel **naik ke akar** (tingkat, bit kunci, sibling, hasil); `w[1], w[2], w[3]` = `C, root, ctx`; `root′` dan `ctx × ctx` hitungan JavaScript **ditemukan di witness** milik `.wasm`; `wtns.check` |
| 3 | Hanya aturan 1 yang `✘`; baris galat menunjuk `nonRevocation.circom:60` |
| 4 | Aturan 1 `✘` karena `C′` dihitung dari `s` milik sendiri, sedangkan `C` publik milik orang lain |
| 5 | Hanya aturan 2 yang `✘`; galat menelusuri tiga bingkai sampai `smtverifier.circom:134` |
| 6 | `smt.find(C).found = true`, galat pohon, pemalsuan A gagal di root′, pemalsuan B lolos root′ tetapi gagal di `keysOk` (`smtverifier.circom:128`) |
| 7 | `t` dihitung dari dua hash daun; `(1 − t) × palsu = asli`; `st_iold + st_i0 = 1`; varian Algoritma 3.1 menerima dan `wtns.check` true; sirkuit utama gagal di `nonRevocation.circom:86` |
| Ringkasan | ✅ bila hasil sesuai harapan **dan** replika sama dengan sirkuit |

Pilihan tampilan: `RINGKAS=1 npm run fase1` memendekkan bilangan panjang, `PENUH=1 npm run fase1` mencetak sel tabel tanpa dipendekkan. Nilai `s` dan `h` **tidak pernah dicetak**. Angka acak (C, root, ctx, `isOld0` penyerang) berbeda setiap kali.

### 9.5 Keluaran `npm run test:fase1` yang diharapkan

```
  FASE 1 — Sirkuit NonRevocation(d)
    kedalaman d = 8
      ✔ witness SAH …   ✔ F7 …   ✔ C publik milik kredensial lain …   ✔ root yang berbeda …
      ✔ F4 (3 tes)
    kedalaman d = 32
      ✔ … (7 tes)
    Perbaikan isOld0: serangan isOld0 non-biner pada SMTVerifier circomlib
      ✔ VARIAN ALGORITMA 3.1 …: kredensial dicabut LOLOS seluruh constraint → celah TERBUKTI
      ✔ SIRKUIT UTAMA …: serangan yang sama ditolak

  16 passing
```

---

## 10. Uji pemahaman (jawab sebelum lanjut ke fase 2)

1. Apa bedanya **input publik** dan **witness privat**? Mana yang dilihat verifier? *(bagian 3)*
2. Mengapa Constraint 1 membuat bukti gagal bila `s` salah? *(bagian 3, langkah 3 peragaan; kaitkan dengan langkah 4 fase 0)*
3. Apa arti `===` dan `<==` di Circom? *(bagian 3)*
4. Mengapa `ctxSquared <== ctx * ctx` ada, dan mengapa Circomspect memberi peringatan tentangnya? *(bagian 3 dan 7)*
5. Mengapa jumlah constraint naik **linear** (534 per level), bukan eksponensial? Apa hubungannya dengan H1? *(bagian 7)*
6. Apa itu celah `isOld0`, mengapa pemalsuan sederhana ditolak tetapi `isOld0` non-biner lolos pada varian lama, dan mengapa Anda memutuskan menambah constraint? *(bagian 8)*
7. Mengapa Circomspect tidak menemukan celah `isOld0`? *(bagian 7)*

Bila sudah paham, katakan **lanjut ke fase 2**. Fase 2 membuat kunci Groth16 (trusted setup) agar sirkuit ini menghasilkan **bukti sungguhan** dan kontrak Verifier.

---

## 11. Masalah yang sering terjadi

| Gejala | Penyebab | Solusi |
|---|---|---|
| `ERROR: … Error in template …` saat tes | Keluaran sirkuit ketika menolak input salah | Normal pada tes negatif; abaikan bila tes berstatus ✔ |
| `circom: command not found` | Rust/cargo belum ada di PATH | `source "$HOME/.cargo/env"` (hanya perlu bila membangun ulang) |
| `Cannot find module '…/build/circuits/…'` | Hasil kompilasi belum ada | `git pull`, atau `npm run circuit:compile` |
| `circomspect tidak ditemukan` | Belum dipasang | `cargo install circomspect --version 0.9.0` |
| Kompilasi Rust sangat lama | Normal, ±45 menit | Tunggu; tidak perlu bila hanya menjalankan tes |
| Jumlah constraint 20.498, bukan 20.499 | Memakai sirkuit lama tanpa constraint `isOld0` | Pastikan `circuits/nonRevocation.circom` berisi `isOld0 * (isOld0 - 1) === 0`, lalu `npm run circuit:compile` |
