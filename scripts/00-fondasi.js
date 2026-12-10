/**
 * 00-fondasi.js — PERAGAAN FASE 0 di terminal.
 *
 * Menjalankan fungsi-fungsi fondasi satu per satu dan mencetak apa yang dihitung,
 * supaya Anda bisa melihat dengan mata sendiri:
 *   1. rahasia s dan h = Poseidon(s)            (BPS-1 langkah 1–2)
 *   2. credId dan commitment C                  (BPS-1 langkah 3–4, Persamaan 3.1)
 *   3. holder menghitung ulang C                (BPS-1 langkah 7)
 *   4. mengubah satu masukan mengubah C
 *   5. nonce dan ctx                            (BPS-3, Persamaan 3.3)
 *   6. pohon pencabutan + daun genesis          (BPS-4, keputusan 1a)
 *   7. lintasan non-inklusi                     (BPS-2)
 *
 * Cara menjalankan:  npm run fase0
 * Semua data fiktif dan acak; hasil angkanya berbeda setiap dijalankan.
 * Catatan: pada aplikasi sebenarnya (fase 4 dst.) rahasia s TIDAK PERNAH dicetak.
 * Di sini ia dicetak (disingkat) hanya karena ini peragaan belajar dengan data fiktif.
 */

const { tungguEnter } = require("./lib/jeda"); // jeda Enter per langkah
const R = require("./lib/replika-sirkuit"); // penghitung ulang naik-ke-akar yang sama dengan peragaan fase 1
const common = require("../src/common"); // semua fungsi fondasi dari src/common/index.js
const { newMemEmptyTrie } = require("circomlibjs"); // pohon kosong asli circomlib, untuk membandingkan dengan keputusan 1a

/** Menyingkat bilangan panjang: 10 digit awal … 6 digit akhir. */
const singkat = (x) => {  // fungsi pembantu: memendekkan bilangan panjang agar mudah dibaca
  const s = String(x); // ubah ke teks
  return s.length > 20 ? `${s.slice(0, 10)}…${s.slice(-6)}` : s; // bilangan pendek dicetak utuh
};

/** Mencetak judul langkah dengan garis pemisah. */
const judul = async (teks) => { // judul langkah, lalu menunggu Enter sebelum langkah dijalankan
  console.log(`\n── ${teks} ${"─".repeat(Math.max(0, 70 - teks.length))}`); // mencetak judul langkah beserta garis pemisah
  await tungguEnter(); // jeda: langkah baru berjalan setelah Enter (tanpa jeda bila LANGSUNG=1 atau bukan terminal)
}; // akhir judul

/** Mencetak satu nilai: nama rata kiri, lalu isinya. */
const nilai = (nama, isi) => console.log(`   ${nama.padEnd(24)} ${isi}`);  // mencetak satu pasang nama dan isi dengan rata kiri

async function main() {  // fungsi utama: seluruh peragaan ada di sini
  const ISSUER = "0x1000000000000000000000000000000000000001"; // alamat issuer contoh (fiktif)
  const VERIFIER_A = "0x00000000000000000000000000000000000000aa"; // verifier A (fiktif)
  const VERIFIER_B = "0x00000000000000000000000000000000000000bb"; // verifier B (fiktif)

  // ── Langkah 1 ──────────────────────────────────────────────────────────────
  await judul("1. Rahasia holder s dan h = Poseidon(s)   [field.js, commitment.js, poseidon.js]");  // mencetak judul langkah 1
  const s = common.generateSecret(); // holder membuat rahasia acak 248 bit
  const h = await common.hashSecret(s); // holder menghitung h = Poseidon(s)
  nilai("s (rahasia holder) = ", `${s}   < 2^248 ? ${s < 2n ** 248n}`);  // s harus < 2^248 (pasti di dalam field BN254)
  nilai("h = Poseidon(s) = ", h);  // h hasil hash Poseidon dari s
  nilai("batas field BN254 = ", `${common.FIELD_P}   h < batas ? ${h < common.FIELD_P}`);  // h juga harus < batas field
  nilai("Poseidon([s]) dihitung lagi", `${await common.poseidonHash([s])}   sama dengan h ? ${(await common.poseidonHash([s])) === h}`);  // hash dihitung ulang dari satu masukan [s]: hasilnya harus sama dengan h
  // console.log("   ✔ hanya h yang nanti dikirim ke issuer; dari h tidak bisa kembali ke s (hash satu arah).");  // penjelasan arti langkah 1

  // ── Langkah 2 ──────────────────────────────────────────────────────────────
  await judul("2. credId dan commitment C = Poseidon(credId, issuerId, schemaId, h) schemaId 1 = Ijazah, 2 = Sertifikat ");  // mencetak judul langkah 2
  const credId = common.generateCredId(); // issuer membuat nomor kredensial acak
  const issuerId = common.addressToField(ISSUER); // alamat issuer dijadikan bilangan
  const schemaId = 1n; // 1 = ijazah
  const C = await common.computeCommitment({ credId, issuerId, schemaId, h }); // issuer menghitung C
  nilai("credId = ", credId);  // credId yang dipakai
  nilai("issuerId = ", `${ISSUER}  →  ${issuerId}`);  // alamat issuer dan bentuk bilangannya
  nilai("schemaId = ", String(schemaId));  // jenis kredensial (1 = ijazah)
  nilai("C", C);  // commitment C hasil Persamaan 3.1
  nilai("Poseidon([credId, issuerId, schemaId, h])", `${await common.poseidonHash([credId, issuerId, schemaId, h])}   sama dengan C ? ${(await common.poseidonHash([credId, issuerId, schemaId, h])) === C}`);  // C dihitung ulang langsung dari empat masukan berurutan

  // ── Langkah 3 ──────────────────────────────────────────────────────────────
  await judul("3. Holder menghitung ulang C dari s miliknya sendiri");  // mencetak judul langkah 3 [BPS-1 langkah 7]
  const C2 = await common.computeCommitment({ credId, issuerId, schemaId, h: await common.hashSecret(s) }); // holder hitung ulang
  nilai("C dari issuer = ", C);  // C yang dibuat issuer
  nilai("C holder = ", C2);  // C yang dihitung ulang holder
  nilai("C == C Holder : ", String(C === C2));  // harus true bila rahasia holder cocok
  // console.log("   ✔ bila tidak sama, holder menolak VC (rahasianya tidak cocok).");  // penjelasan arti langkah 3

  // ── Langkah 4 ──────────────────────────────────────────────────────────────
  await judul("4. Pembuktian merubah 1 angka saja pada komponen C akan merubah nilai C");  // mencetak judul langkah 4
  const Cberbeda = await common.computeCommitment({ credId: credId + 1n, issuerId, schemaId, h }); // credId + 1
  nilai("C yang diubah (credId + 1) = ", Cberbeda);  // C bila credId diganti
  nilai("C Asli = ", C);  // C bila credId diganti
  nilai("C yang diubah == C Asli : ", String(Cberbeda === C));  // harus false: C berubah total
  // console.log("   ✔ C mengikat keempat masukannya sekaligus.");  // penjelasan arti langkah 4

  // ── Langkah 5 ──────────────────────────────────────────────────────────────
  await judul("5. nonce dan ctx = Poseidon(nonce, verifierId)   [context.js]");  // mencetak judul langkah 5 Persamaan 3.3
  const nonce = common.generateNonce(); // verifier membuat nonce sesi
  const ctxA = await common.computeContext(nonce, common.addressToField(VERIFIER_A)); // ctx untuk verifier A
  const ctxB = await common.computeContext(nonce, common.addressToField(VERIFIER_B)); // ctx untuk verifier B, nonce sama
  const ctxBaru = await common.computeContext(common.generateNonce(), common.addressToField(VERIFIER_A)); // ctx sesi lain di verifier A
  nilai("nonce sesi", nonce);  // masukan pertama hash ctx
  nilai("verifierId A / B (bilangan)", `${common.addressToField(VERIFIER_A)} / ${common.addressToField(VERIFIER_B)}`);  // masukan kedua hash ctx untuk dua verifier
  nilai("Poseidon([nonce, verifierId A])", `${await common.poseidonHash([nonce, common.addressToField(VERIFIER_A)])}   sama dengan ctx A ? ${(await common.poseidonHash([nonce, common.addressToField(VERIFIER_A)])) === ctxA}`);  // ctx dihitung ulang dari dua masukan
  nilai("ctx A (verifier A)", ctxA);  // ctx untuk verifier A
  nilai("ctx B (verifier B)", `${ctxB}   Ctx A == Ctx B : ${ctxB === ctxA}`);  // ctx untuk verifier B harus berbeda
  nilai("ctx A (di session berbeda)", `${ctxBaru}   Ctx A di session berbeda == ctx A sebelumnya : ${ctxBaru === ctxA}`);  // ctx untuk sesi baru harus berbeda
  // console.log("   ✔ bukti yang terikat ke ctx tidak bisa dipakai di verifier lain (F5) atau sesi lain (F6).");  // penjelasan arti langkah 5

  // ── Langkah 6 ──────────────────────────────────────────────────────────────
  await judul("6. Pohon pencabutan dan daun genesis   [revocationTree.js]");  // mencetak judul langkah 6 keputusan 1a
  const kosong = await newMemEmptyTrie(); // pohon kosong asli circomlib
  nilai("root pohon kosong circomlib", String(kosong.F.toObject(kosong.root)));  // root pohon kosong circomlib adalah 0
  const tree = await common.RevocationTree.create(32); // pohon kita: sudah berisi daun genesis
  const rootAwal = tree.root; // root sebelum ada pencabutan
  const kunciGenesis = await common.getGenesisKey(); // key daun genesis = Poseidon(teks tetap)
  nilai("key genesis = Poseidon(teks)", kunciGenesis);  // key daun genesis
  nilai("hash daun = Poseidon(key, value, 1)", await R.hashDaun(kunciGenesis, 1n));  // satu daun saja di pohon: hash daun inilah root
  nilai("root + daun genesis", `${rootAwal}   sama dengan hash daun genesis ? ${rootAwal === (await R.hashDaun(kunciGenesis, 1n))}`);  // root pohon kita tidak 0 karena ada daun genesis; dengan satu daun, root = hash daun itu
  // console.log("   ✔ root 0 akan ditolak kontrak (fase 3), maka pohon diberi daun genesis agar root ≠ 0.");  // penjelasan alasan keputusan 1a
  nilai("isRevoked(c) = ", String(await tree.isRevoked(C)));  // sebelum dicabut: false
  await tree.revoke(C); // issuer mencabut kredensial ini
  nilai("tree.revoke(C)", `isRevoked(c) = ${tree.root !== rootAwal}   dicabut? ${await tree.isRevoked(C)}`);  // setelah dicabut: root berubah dan isRevoked true
  nilai("root sebelum / sesudah dicabut", `${rootAwal}  →  ${tree.root}`);  // dua nilai root berdampingan
  nilai("tree.revoke(C) 2 : ", ` ${await tree.revoke(C)}`);  // mencabut dua kali: kedua kalinya mengembalikan false

  // ── Langkah 7 ──────────────────────────────────────────────────────────────
  await judul("7. Lintasan non-inklusi");  // mencetak judul langkah 7
  const lain = await common.computeCommitment({ credId: common.generateCredId(), issuerId, schemaId, h }); // C kredensial lain yang belum dicabut
  const w = await tree.getNonInclusionWitness(lain); // lintasan untuk C yang BELUM dicabut
  nilai("jumlah siblings", `${w.siblings.length} (= kedalaman pohon)`);  // jumlah siblings = kedalaman pohon (32)
  nilai("siblings bukan nol", String(w.siblings.filter((x) => x !== 0n).length));  // hanya sedikit sibling yang bukan nol karena pohon hampir kosong
  nilai("isOld0", `${w.isOld0}  (1 = ujung lintasan kosong, 0 = ujung lintasan daun lain)`);  // jenis ujung lintasan
  nilai("root lintasan = root pohon", String(w.root === tree.root));  // lintasan dibuat untuk root pohon saat ini
  const ujungW = await R.nilaiUjung({ oldKey: w.oldKey, oldValue: w.oldValue, isOld0: w.isOld0 }); // nilai simpul di ujung lintasan
  nilai("oldKey (daun di ujung)", `${w.oldKey}   = key genesis ? ${w.oldKey === kunciGenesis}   = C yang dicabut ? ${w.oldKey === C}`);  // daun yang ditemui lintasan: genesis atau C yang sudah dicabut
  nilai("ujung = Poseidon(oldKey, oldValue, 1)", `${ujungW}   (tingkat ujung ${R.panjangLintasan(w.siblings)})`);  // hash daun di ujung dan kedalamannya
  const naik = await R.naikKeAkar(lain, ujungW, w.siblings); // naik dari ujung ke akar memakai siblings
  for (const l of naik.langkah) nilai(`  tingkat ${l.tingkat}  bit ${l.bit}`, `Poseidon(${l.bit === 0 ? "simpul, sibling" : "sibling, simpul"})  sibling ${String(l.sibling).slice(0, 10)}…  →  ${String(l.hasil).slice(0, 10)}…`);  // setiap tingkat yang berisi sibling bukan nol
  nilai("root′ dihitung naik dari ujung", `${naik.root}   sama dengan root pohon ? ${naik.root === tree.root}`);  // hitung ulang root dari lintasan
  try {  // coba minta lintasan untuk C yang SUDAH dicabut
    await tree.getNonInclusionWitness(C); // C yang SUDAH dicabut
    nilai("lintasan untuk C dicabut", "ADA (tidak diharapkan!)");  // jika sampai di sini, ada yang salah
  } catch (e) {  // galat adalah hasil yang diharapkan
    nilai("lintasan untuk C dicabut", `TIDAK ADA → "${e.message}"`);  // tampilkan pesan galatnya (nilai() butuh dua argumen: nama dan isi)
  }
  // console.log("   ✔ inilah dasar uji F4: kredensial yang dicabut tidak bisa membuktikan non-inklusi.");  // penjelasan arti langkah 7

  // console.log("\nSelesai. Semua langkah di atas dijalankan oleh fungsi di src/common/.\n");  // penutup peragaan
  process.exit(0); // keluar eksplisit agar proses tidak menunggu sisa pekerjaan latar belakang
}

main().catch((e) => { // galat tak terduga → tampilkan dan keluar dengan kode 1
  console.error(e);  // tampilkan galat
  process.exit(1);  // keluar dengan kode gagal
});
