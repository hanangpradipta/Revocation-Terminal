/**
 * fase3-peragaan.js — Peragaan FASE 3 di terminal: kontrak RevocationRegistry dan Verifier di EVM lokal.
 *
 * Seperti peragaan fase 1 dan 2, setiap langkah MENAMPILKAN BUKTI TEKNISNYA, bukan hanya jawaban:
 *   - transaksi dibongkar (calldata, fungsi, argumen, gas, blok, event) dan isi storage dibaca MENTAH
 *     lewat eth_getStorageAt, lalu dicocokkan dengan jawaban getter kontrak,
 *   - jawaban check() diuraikan menjadi isValidRoot, verifyProof langsung, dan jalur off-chain,
 *   - jejak ledger dipindai: berapa kali C, ctx, bukti, dan root muncul di seluruh transaksi dan log,
 *   - gas diukur dari receipt transaksi sungguhan beserta slot storage yang berubah.
 * Tidak ada kalimat keterangan tetap; yang tercetak adalah hasil perhitungan dan pembacaan blockchain.
 *
 * CATATAN (aturan 5): gas di sini HANYA gambaran; catatan resmi ada di results/fase3-gas.json (dari tes)
 * dan pengukuran resmi Tabel 3.9 di fase 7. Nilai s dan h tidak pernah dicetak.
 *
 * Cara menjalankan:  npm run fase3   (memakai `hardhat run` agar EVM lokal tersedia)
 *                    RINGKAS=1 memendekkan bilangan panjang
 */

const { tungguEnter } = require("./lib/jeda"); // jeda Enter per langkah
const fs = require("fs"); // membaca results/fase3-gas.json
const path = require("path"); // menyusun alamat berkas
const hre = require("hardhat"); // lingkungan Hardhat: jaringan lokal dan konfigurasi kompilasi
const { ethers } = require("ethers"); // ethers.js: memanggil kontrak dan membaca blockchain
const common = require("../src/common"); // semua fungsi fondasi + zk fase 1 dan 2
const { deployRevocationSystem } = require("../src/chain/contracts"); // deploy Verifier + Registry
const I = require("../src/chain/inspeksi"); // pembaca storage dan pemindai ledger
const fx = require("../test/helpers/fixtures"); // pembantu: kredensial, sesi, input sah

const DEPTH = common.MAIN_DEPTH; // 32, konfigurasi utama

/* ---------- pencetak ---------- */

/** Menyingkat bilangan panjang: 10 digit awal … 6 digit akhir. */
const singkat = (x) => { // fungsi pembantu: memendekkan bilangan panjang
  const s = String(x); // ubah ke teks
  return s.length > 20 ? `${s.slice(0, 10)}…${s.slice(-6)}` : s; // bilangan pendek dicetak utuh
};
const ANGKA = (x) => (process.env.RINGKAS ? singkat(x) : String(x)); // bilangan penting: penuh kecuali RINGKAS=1
const hs = (h) => `${String(h).slice(0, 10)}…${String(h).slice(-6)}`; // hash atau alamat: ringkas
const judul = async (teks) => { // judul langkah, lalu menunggu Enter sebelum langkah dijalankan
  console.log(`\n── ${teks} ${"─".repeat(Math.max(0, 74 - teks.length))}`); // mencetak judul langkah beserta garis pemisah
  await tungguEnter(); // jeda: langkah baru berjalan setelah Enter (tanpa jeda bila LANGSUNG=1 atau bukan terminal)
}; // akhir judul
const baris = (nama, isi) => console.log(`   ${nama.padEnd(40)} ${isi}`); // satu pasang nama–isi
const sub = (teks) => console.log(`   - ${teks}`); // sub-judul di dalam langkah
const tf = (b) => (b ? "true" : "false"); // tanda benar/salah
const sepakat = (...v) => v.every((x) => x === v[0]); // apakah semua jalur memberi jawaban yang sama?

async function main() { // fungsi utama: seluruh peragaan
  const hasil = []; // ringkasan akhir: {nama, hasil, harap, sepakat}
  const catat = (nama, hs_, harap, sp) => hasil.push({ nama, hasil: hs_, harap, sepakat: sp }); // satu baris ringkasan
  const provider = new ethers.BrowserProvider(hre.network.provider, undefined, { cacheTimeout: -1 }); // jaringan lokal Hardhat; cache dimatikan agar pembacaan setelah transaksi tidak basi
  const [deployer, issuer1, issuer2, pemeriksa] = [0, 1, 2, 3].map((i) => provider.getSigner(i)); // empat akun: deploy, issuer 1, issuer 2, verifier
  const [addrD, addr1, addr2, addrV] = await Promise.all([deployer, issuer1, issuer2, pemeriksa].map((s) => s.then((x) => x.getAddress()))); // alamat keempat akun
  const [sD, s1, s2] = await Promise.all([deployer, issuer1, issuer2]); // objek signer yang sudah siap

  // ── Langkah 1 ──────────────────────────────────────────────────────────────
  await judul("1. Kompilasi dan pemasangan kontrak"); // mencetak judul langkah 1
  const solc = hre.config.solidity.compilers[0]; // pengaturan compiler
  baris("solc / optimizer runs / hardfork", `${solc.version} / ${solc.settings.optimizer.runs} / ${hre.network.config.hardfork ?? "(bawaan Hardhat)"}`); // pengaturan yang memengaruhi gas
  const { registry, verifier, txHashes } = await deployRevocationSystem(sD, DEPTH); // Verifier lalu Registry
  const alamatReg = await registry.getAddress(); // alamat Registry
  const alamatVer = await verifier.getAddress(); // alamat Verifier
  for (const [nama, hash, alamat] of [["Groth16Verifier_d32", txHashes[0], alamatVer], ["RevocationRegistry", txHashes[1], alamatReg]]) { // dua transaksi deploy
    const rc = await provider.getTransactionReceipt(hash); // receipt transaksi deploy
    const kode = (await provider.getCode(alamat)).length / 2 - 1; // ukuran kode terpasang (byte)
    baris(`deploy ${nama}`, `blok ${rc.blockNumber} · tx ${hs(hash)} · gas ${rc.gasUsed} · kode ${kode} byte · ${hs(alamat)}`); // rincian deploy
  }
  const verRegistry = await registry.verifier(); // alamat Verifier yang tersimpan di Registry
  baris("registry.verifier() = alamat Verifier?", `${tf(verRegistry === alamatVer)}   (immutable, tertanam di kode, bukan di storage)`); // keterkaitan kontrak
  const awal = await I.bacaState(provider, alamatReg, addr1); // isi storage mentah issuer 1
  baris("state awal issuer 1 (getter)", `root ${await registry.root(addr1)} · prevRoot ${await registry.prevRoot(addr1)} · epoch ${await registry.epoch(addr1)}`); // lewat fungsi kontrak
  baris("state awal issuer 1 (storage mentah)", `root ${awal.root} · prevRoot ${awal.prevRoot} · epoch ${awal.epoch}`); // lewat eth_getStorageAt
  catat("kontrak terpasang, state awal nol", verRegistry === alamatVer && awal.root === 0n && awal.epoch === 0n ? "SIAP" : "SALAH", "SIAP", true); // catat untuk ringkasan

  // ── Langkah 2 ──────────────────────────────────────────────────────────────
  await judul("2. Hari 1: issuer memublikasikan root"); // mencetak judul langkah 2
  const tree = await common.RevocationTree.create(DEPTH); // pohon d = 32 (sudah berisi daun genesis)
  await fx.revokeRandom(tree, 40); // 40 pencabutan acak
  const r1 = tree.root; // root hari 1
  baris("root hari 1 (RevocationTree.root)", ANGKA(r1)); // root yang dipublikasikan
  const tx2 = await registry.connect(s1).updateRoot(r1); // TRANSAKSI updateRoot
  const rc2 = await tx2.wait(); // tunggu masuk blok
  const dekode = registry.interface.parseTransaction({ data: tx2.data }); // membongkar calldata
  baris("transaksi", `blok ${rc2.blockNumber} · tx ${hs(tx2.hash)} · gas ${rc2.gasUsed}`); // rincian transaksi
  baris("dari → ke", `${hs(tx2.from)} (issuer 1) → ${hs(tx2.to)} (Registry)`); // pengirim dan tujuan
  baris("calldata", `${(tx2.data.length - 2) / 2} byte = 4 (selector ${tx2.data.slice(0, 10)}) + 32 (argumen)`); // ukuran dan selector
  baris("dibongkar", `${dekode.signature}  argumen = ${singkat(dekode.args[0])}   ${tf(dekode.args[0] === r1)} sama dengan root hari 1`); // fungsi dan argumen
  const ev = registry.interface.parseLog(rc2.logs[0]); // event RootUpdated
  baris("event", `${ev.name}(issuer ${hs(ev.args.issuer)}, epoch ${ev.args.epoch}, root ${singkat(ev.args.root)})   ${rc2.logs[0].topics.length} topik`); // isi event
  baris("event = (issuer 1, epoch 1, root hari 1)?", tf(ev.args.issuer === addr1 && ev.args.epoch === 1n && ev.args.root === r1)); // pencocokan
  const s2a = await I.bacaState(provider, alamatReg, addr1); // storage sesudah transaksi
  baris("slot root[issuer1]", `${hs(s2a.slot.root)} → ${singkat(s2a.root)}`); // alamat slot dan isinya
  baris("slot prevRoot[issuer1]", `${hs(s2a.slot.prevRoot)} → ${singkat(s2a.prevRoot)}`); // alamat slot dan isinya
  baris("slot epoch[issuer1]", `${hs(s2a.slot.epoch)} → ${s2a.epoch}`); // alamat slot dan isinya
  baris("storage mentah = getter?", tf(s2a.root === await registry.root(addr1) && s2a.prevRoot === await registry.prevRoot(addr1) && s2a.epoch === await registry.epoch(addr1))); // dua cara membaca sama
  baris("isValidRoot(issuer1, 0)", tf(await registry.isValidRoot(addr1, 0n))); // root 0 ditolak
  catat("updateRoot hari 1", s2a.root === r1 && s2a.epoch === 1n ? "TERSIMPAN" : "SALAH", "TERSIMPAN", ev.args.root === r1); // catat untuk ringkasan

  // ── Langkah 3 ──────────────────────────────────────────────────────────────
  await judul("3. Tiga hari berturut-turut: jendela riwayat W = 2"); // mencetak judul langkah 3
  const cred = await fx.makeCredential(addr1, 1n); // kredensial AKTIF milik issuer 1 (s tidak dicetak)
  const sesi = await fx.makeSession(); // nonce + ctx verifier A
  const bukti = {}; // bukti per hari
  const roots = [r1]; // riwayat root yang dipublikasikan (model JavaScript)
  bukti[1] = (await common.generateProof(DEPTH, await fx.makeValidInput(tree, cred, sesi.ctx))).proof; // bukti hari 1 untuk root r1
  for (const hari of [2, 3]) { // hari 2 dan 3
    await fx.makeRevokedCredential(tree); // satu pencabutan baru
    await (await registry.connect(s1).updateRoot(tree.root)).wait(); // TRANSAKSI updateRoot
    roots.push(tree.root); // riwayat bertambah
    bukti[hari] = (await common.generateProof(DEPTH, await fx.makeValidInput(tree, cred, sesi.ctx))).proof; // bukti untuk root hari ini
  }
  let modelSama = true; // apakah kontrak sama dengan model JavaScript?
  const st3 = await I.bacaState(provider, alamatReg, addr1); // storage mentah setelah hari 3
  baris("setelah hari 3: storage mentah", `epoch ${st3.epoch} · root ${singkat(st3.root)} · prevRoot ${singkat(st3.prevRoot)}`); // keadaan akhir
  baris("  root = hari 3 dan prevRoot = hari 2?", tf(st3.root === roots[2] && st3.prevRoot === roots[1])); // pergeseran root
  modelSama = st3.root === roots[2] && st3.prevRoot === roots[1] && st3.epoch === 3n; // keadaan sesuai model
  for (const [nama, r] of [["root hari 1", roots[0]], ["root hari 2", roots[1]], ["root hari 3", roots[2]], ["root 0", 0n]]) { // semua root yang diperiksa
    const kontrak = await registry.isValidRoot(addr1, r); // jawaban kontrak
    const model = r !== 0n && roots.slice(-2).includes(r); // model JavaScript: dua root terakhir, bukan 0
    modelSama = modelSama && kontrak === model; // cocokkan
    baris(`isValidRoot(${nama})`, `${tf(kontrak)}   model JavaScript (dua root terakhir, bukan 0): ${tf(model)}`); // dua jawaban
  }
  catat("jendela W = 2 (kontrak = model)", modelSama ? "SESUAI" : "BEDA", "SESUAI", modelSama); // catat untuk ringkasan

  // ── Langkah 4 ──────────────────────────────────────────────────────────────
  await judul("4. check() lewat eth_call, dibongkar"); // mencetak judul langkah 4
  const r3 = roots[2]; // root hari 3 (epoch terkini)
  const { a, b, c } = common.toSolidityProof(bukti[3]); // format argumen kontrak
  const argumen = [addr1, a, b, c, cred.C, r3, sesi.ctx]; // argumen check()
  const calldata = registry.interface.encodeFunctionData("check", argumen); // calldata yang dikirim
  baris("calldata check()", `${(calldata.length - 2) / 2} byte = 4 (selector ${calldata.slice(0, 10)}) + ${((calldata.length - 2) / 2 - 4) / 32} kata × 32 B`); // 12 kata: i, a(2), b(4), c(2), C, r, ctx
  const blokSebelum = await provider.getBlockNumber(); // nomor blok sebelum
  const nonceSebelum = await provider.getTransactionCount(addrV); // jumlah transaksi akun verifier sebelum
  const mentah = await provider.call({ to: alamatReg, data: calldata }); // eth_call mentah
  baris("eth_call → keluaran mentah", `${hs(mentah)}  (${(mentah.length - 2) / 2} byte) → ${BigInt(mentah) === 1n ? "true" : "false"}`); // satu kata 32 byte
  baris("blok sebelum / sesudah", `${blokSebelum} / ${await provider.getBlockNumber()}   ${tf(blokSebelum === await provider.getBlockNumber())} tidak ada blok baru`); // tidak ada transaksi
  baris("transaksi akun verifier sebelum / sesudah", `${nonceSebelum} / ${await provider.getTransactionCount(addrV)}`); // tidak ada transaksi dari verifier
  sub("Uraian: check() = isValidRoot(i, r) DAN verifier.verifyProof(a, b, c, [C, r, ctx])"); // rumus
  const bagianRoot = await registry.isValidRoot(addr1, r3); // bagian 1: root di jendela
  const bagianBukti = await verifier.verifyProof(a, b, c, [cred.C, r3, sesi.ctx]); // bagian 2: bukti sah
  const jawabCheck = await registry.check(...argumen); // jawaban check()
  const offChain = bagianRoot && await common.verifyProofOffChain(DEPTH, bukti[3], [cred.C.toString(), r3.toString(), sesi.ctx.toString()]); // jalur off-chain
  baris("  isValidRoot(issuer1, root hari 3)", tf(bagianRoot)); // bagian 1
  baris("  Groth16Verifier_d32.verifyProof(...)", tf(bagianBukti)); // bagian 2, dipanggil langsung
  baris("  check()  /  jalur off-chain", `${tf(jawabCheck)}  /  ${tf(offChain)}`); // dua jalur
  baris("  check() = bagian 1 DAN bagian 2?", tf(jawabCheck === (bagianRoot && bagianBukti))); // pencocokan rumus
  baris("  perkiraan gas check() bila jadi transaksi", `${await registry.check.estimateGas(...argumen)}   (tidak dibayar siapa pun lewat eth_call)`); // gas informatif
  catat("check() lewat eth_call", jawabCheck ? "DITERIMA" : "DITOLAK", "DITERIMA", sepakat(jawabCheck, bagianRoot && bagianBukti, offChain, BigInt(mentah) === 1n)); // catat untuk ringkasan

  // ── Langkah 5 ──────────────────────────────────────────────────────────────
  await judul("5. Skenario uji pada tingkat kontrak"); // mencetak judul langkah 5
  const ctxB = await common.computeContext(sesi.nonce, common.addressToField(fx.VERIFIER_B)); // ctx verifier lain (F5)
  const ctxBaru = await common.computeContext(common.generateNonce(), sesi.verifierId); // ctx sesi lain (F6)
  const lain = await fx.makeCredential(addr1, 1n); // C kredensial lain (F8)
  const skenario = [ // [nama, bukti, C, root, ctx, harapan]
    ["F1  root epoch e (hari 3)", bukti[3], cred.C, roots[2], sesi.ctx, true],
    ["F2  root epoch e−1 (hari 2)", bukti[2], cred.C, roots[1], sesi.ctx, true],
    ["F3  root epoch e−2 (hari 1)", bukti[1], cred.C, roots[0], sesi.ctx, false],
    ["F5  verifier lain (ctx berbeda)", bukti[3], cred.C, roots[2], ctxB, false],
    ["F6  sesi lain (nonce berbeda)", bukti[3], cred.C, roots[2], ctxBaru, false],
    ["F8  C berbeda dengan VC", bukti[3], lain.C, roots[2], sesi.ctx, false],
  ];
  console.log(`   ${"skenario".padEnd(34)} ${"isValidRoot".padEnd(12)} ${"verifyProof".padEnd(12)} ${"check()".padEnd(10)} ${"off-chain".padEnd(10)} sepakat`); // kepala tabel
  for (const [nama, bk, C, r, ctx, harap] of skenario) { // setiap skenario
    const sp = common.toSolidityProof(bk); // format kontrak
    const vr = await registry.isValidRoot(addr1, r); // bagian 1
    const vp = await verifier.verifyProof(sp.a, sp.b, sp.c, [C, r, ctx]); // bagian 2
    const ck = await registry.check(addr1, sp.a, sp.b, sp.c, C, r, ctx); // jawaban check()
    const of = vr && await common.verifyProofOffChain(DEPTH, bk, [C.toString(), r.toString(), ctx.toString()]); // jalur off-chain
    const sp_ = ck === (vr && vp) && ck === of; // rumus dan dua jalur sepakat
    console.log(`   ${nama.padEnd(34)} ${String(vr).padEnd(12)} ${String(vp).padEnd(12)} ${String(ck).padEnd(10)} ${String(of).padEnd(10)} ${tf(sp_)}`); // satu baris tabel
    catat(nama.split("  ")[0].trim(), ck ? "DITERIMA" : "DITOLAK", harap ? "DITERIMA" : "DITOLAK", sp_); // catat untuk ringkasan
  }

  // ── Langkah 6 ──────────────────────────────────────────────────────────────
  await judul("6. Pencabutan berlaku paling lama dua epoch"); // mencetak judul langkah 6
  const credX = await fx.makeCredential(addr1, 1n); // kredensial yang akan dicabut
  const buktiX = (await common.generateProof(DEPTH, await fx.makeValidInput(tree, credX, sesi.ctx))).proof; // bukti X terhadap root hari 3
  const spX = common.toSolidityProof(buktiX); // format kontrak
  const periksaX = async () => registry.check(addr1, spX.a, spX.b, spX.c, credX.C, r3, sesi.ctx); // check() untuk bukti X (root r3)
  const mungkinBaru = async () => { // apakah bukti non-inklusi baru masih bisa disusun?
    try { await tree.getNonInclusionWitness(credX.C); return { ok: true, pesan: "lintasan tersedia" }; } catch (e) { return { ok: false, pesan: e.message }; } // hasil dan pesan galat
  };
  const aturanHari = []; // [hari, epoch, check bukti X, bukti baru mungkin?]
  const catatHari = async (nama) => { // satu baris keadaan
    const ck = await periksaX(); // check bukti lama
    const bm = await mungkinBaru(); // bukti baru
    const st = await I.bacaState(provider, alamatReg, addr1); // storage
    baris(nama, `epoch ${st.epoch} · root X = ${st.root === r3 ? "e" : st.prevRoot === r3 ? "e−1" : "di luar jendela"} · check(bukti lama) ${tf(ck)} · bukti baru ${tf(bm.ok)}`); // keadaan hari ini
    if (!bm.ok) baris("  pesan galat pohon", bm.pesan); // alasan bukti baru tidak ada
    aturanHari.push({ ck, bm: bm.ok }); // simpan untuk ringkasan
  };
  await catatHari("hari 3 (X aktif)"); // hari 3: X belum dicabut
  await tree.revoke(credX.C); // X dicabut
  await (await registry.connect(s1).updateRoot(tree.root)).wait(); // hari 4: root baru dipublikasikan
  await catatHari("hari 4 (X dicabut, root dipublikasikan)"); // hari 4
  await fx.makeRevokedCredential(tree); // pencabutan lain
  await (await registry.connect(s1).updateRoot(tree.root)).wait(); // hari 5
  await catatHari("hari 5"); // hari 5
  const urut = aturanHari.map((x) => `${x.ck}/${x.bm}`).join(" → "); // urutan hasil (check bukti lama / bukti baru)
  baris("urutan (check lama / bukti baru)", urut); // ringkasan urutan
  catat("pencabutan berlaku ≤ 2 epoch", aturanHari[1].ck && !aturanHari[1].bm && !aturanHari[2].ck ? "SESUAI" : "BEDA", "SESUAI", true); // catat untuk ringkasan

  // ── Langkah 7 ──────────────────────────────────────────────────────────────
  await judul("7. Jejak di ledger: apa yang tercatat dan apa yang tidak"); // mencetak judul langkah 7
  const cari = { "C (commitment)": credX.C, "ctx": sesi.ctx, "bukti: pi_a.x": spX.a[0], "bukti: pi_a.y": spX.a[1], "bukti: pi_b[0][0]": spX.b[0][0], "bukti: pi_c.x": spX.c[0], "root hari 1": r1, "root hari 3": r3 }; // nilai yang dicari
  const jumlah = await I.pindaiLedger(provider, cari); // hitung kemunculan di semua transaksi dan log
  const blokAkhir = await provider.getBlockNumber(); // jumlah blok
  const ringkas = await I.ringkasTransaksi(provider); // transaksi per fungsi
  const logs = await provider.getLogs({ fromBlock: 0, toBlock: "latest" }); // semua event
  baris("blok / transaksi / event", `${blokAkhir + 1} blok · ${ringkas.total} transaksi · ${logs.length} event`); // ukuran ledger
  baris("transaksi per fungsi", Object.entries(ringkas.perFungsi).map(([k, v]) => `${k} × ${v}`).join(" · ")); // jenis transaksi
  for (const [nama, n] of Object.entries(jumlah)) baris(`  kemunculan ${nama}`, `${n}`); // jumlah kemunculan tiap nilai
  baris("check() sebagai transaksi", `${ringkas.perFungsi.check ?? 0}   (semua pemeriksaan di atas memakai eth_call)`); // tidak ada transaksi check
  const bersih = jumlah["C (commitment)"] === 0 && jumlah.ctx === 0 && jumlah["bukti: pi_a.x"] + jumlah["bukti: pi_a.y"] + jumlah["bukti: pi_b[0][0]"] + jumlah["bukti: pi_c.x"] === 0; // tidak ada C, ctx, bukti
  catat("ledger tanpa C, ctx, bukti", bersih && jumlah["root hari 1"] > 0 ? "BERSIH" : "ADA JEJAK", "BERSIH", true); // catat untuk ringkasan

  // ── Langkah 8 ──────────────────────────────────────────────────────────────
  await judul("8. Gas updateRoot dari transaksi sungguhan, dengan slot storage yang berubah"); // mencetak judul langkah 8
  const pohon2 = await common.RevocationTree.create(DEPTH); // pohon terpisah untuk issuer 2
  const rA = pohon2.root; // root awal
  await fx.makeRevokedCredential(pohon2); // satu pencabutan
  const rB = pohon2.root; // root sesudahnya
  const kondisi = [["1 issuer baru (semua dari nol)", rA, "pertama"], ["2 root berubah", rB, "berubah"], ["3 root tetap, pertama kali", rB, "tetapPertama"], ["4 root tetap, berturut-turut", rB, "tetapBerturut"]]; // empat kondisi
  const jenis = (x, y) => (x === y ? "tetap" : x === 0n ? "nol→isi" : "isi→lain"); // jenis perubahan slot
  const gas = {}; // gas total per kondisi
  const eksekusi = {}; // gas eksekusi kontrak per kondisi
  console.log(`   ${"kondisi".padEnd(34)} ${"total".padEnd(7)} ${"intrinsik".padEnd(10)} ${"eksekusi".padEnd(9)} ${"root".padEnd(9)} ${"prevRoot".padEnd(9)} epoch`); // kepala tabel
  for (const [nama, r, kunci] of kondisi) { // setiap kondisi
    const sebelum = await I.bacaState(provider, alamatReg, addr2); // storage sebelum
    const tx = await registry.connect(s2).updateRoot(r); // TRANSAKSI updateRoot
    const rc = await tx.wait(); // tunggu masuk blok
    const sesudah = await I.bacaState(provider, alamatReg, addr2); // storage sesudah
    const intr = I.gasIntrinsik(tx.data); // 21.000 + biaya byte calldata
    gas[kunci] = Number(rc.gasUsed); // simpan gas total
    eksekusi[kunci] = Number(rc.gasUsed) - intr; // simpan gas eksekusi
    console.log(`   ${nama.padEnd(34)} ${String(rc.gasUsed).padEnd(7)} ${String(intr).padEnd(10)} ${String(eksekusi[kunci]).padEnd(9)} ${jenis(sebelum.root, sesudah.root).padEnd(9)} ${jenis(sebelum.prevRoot, sesudah.prevRoot).padEnd(9)} ${jenis(sebelum.epoch, sesudah.epoch)}`); // gas dan jenis perubahan tiap slot
  }
  const tercatat = fs.existsSync(path.join(common.ROOT, "results", "fase3-gas.json")) ? JSON.parse(fs.readFileSync(path.join(common.ROOT, "results", "fase3-gas.json"), "utf8")) : null; // catatan dari tes
  const kunciGas = ["pertama", "berubah", "tetapPertama", "tetapBerturut"]; // empat kondisi
  const samaEksekusi = tercatat?.updateRootEksekusi ? kunciGas.every((k) => tercatat.updateRootEksekusi[k] === eksekusi[k]) : null; // gas eksekusi harus tepat sama dengan catatan
  if (tercatat) baris("gas eksekusi = results/fase3-gas.json?", `${tf(samaEksekusi)}   (selisih gas total terhadap catatan: ${kunciGas.map((k) => gas[k] - tercatat.updateRoot[k]).join(" / ")}; selisih gas intrinsik: ${kunciGas.map((k) => (gas[k] - eksekusi[k]) - (tercatat.updateRoot[k] - tercatat.updateRootEksekusi[k])).join(" / ")})`); // eksekusi deterministik, total bergantung calldata
  else baris("results/fase3-gas.json", "belum ada (dibuat oleh npm run test:fase3)"); // petunjuk
  catat("gas updateRoot terukur (4 kondisi)", eksekusi.tetapBerturut < eksekusi.tetapPertama && eksekusi.tetapPertama < eksekusi.berubah && eksekusi.berubah < eksekusi.pertama ? "TERURUT" : "TIDAK TERURUT", "TERURUT", samaEksekusi ?? true); // catat untuk ringkasan

  // ── Ringkasan ──────────────────────────────────────────────────────────────
  await judul("Ringkasan"); // mencetak judul ringkasan
  const sesuai = (h) => h.harap.startsWith(h.hasil); // hasil sesuai harapan?
  for (const h of hasil) console.log(`   ${sesuai(h) && h.sepakat ? "[ok]" : "[gagal]"} ${h.nama.padEnd(38)} ${h.hasil.padEnd(10)} (diharapkan ${h.harap}; semua jalur ${h.sepakat ? "sepakat" : "TIDAK sepakat"})`); // ✅ bila sesuai harapan dan semua jalur sepakat
  const baik = hasil.filter((h) => sesuai(h) && h.sepakat).length; // skenario yang lolos
  console.log(`\n${baik} dari ${hasil.length} pemeriksaan sesuai harapan dan semua jalur sepakat.\n`); // penutup berdasarkan hitungan
  process.exit(baik === hasil.length ? 0 : 1); // kode keluar 0 bila semua sesuai
}

main().catch((e) => { // galat tak terduga → tampilkan dan keluar dengan kode 1
  console.error(e); // tampilkan galat
  process.exit(1); // keluar dengan kode gagal
});
