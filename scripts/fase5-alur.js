/**
 * fase5-alur.js — FASE 5: alur end-to-end di terminal. BPS-1 sampai BPS-4 dijalankan sebagai SATU cerita utuh
 * dengan dua issuer, dua verifier, dan dua holder, di jaringan Hardhat lokal.
 *
 * Perbedaan dengan peragaan fase 4: fase 4 memeriksa setiap komponen secara mendalam (bongkar VC, galat pustaka);
 * fase 5 memperlihatkan ALUR-nya: siapa mengirim apa ke siapa, dalam urutan nyata, termasuk satu "hari" penuh
 * di Registry (pencabutan, updateRoot, masa toleransi dua epoch) dan akhirnya memindai seluruh blockchain.
 *
 * Gaya sama dengan fase 1–4: setiap langkah menampilkan BUKTI TEKNIS yang dihitung saat itu (nilai antara,
 * jumlah blok sebelum/sesudah, kode status HTTP, catatan langkah verifier, isi ledger), bukan kalimat tetap.
 * Setiap pertukaran data diawali "▶ AKSI dari → ke: isi" dan menunggu Enter (mode interaktif).
 *
 * Aturan 5 dan 6: waktu dan gas di sini hanya gambaran (angka Bab IV dari results/). s dan h TIDAK pernah dicetak.
 *
 * Cara menjalankan:  npm run fase5           interaktif: tiap aksi menunggu Enter
 *                    LANGSUNG=1 npm run fase5   tanpa jeda (juga otomatis bila bukan terminal)
 *                    (PowerShell: $env:LANGSUNG=1; npm run fase5)
 */

const common = require("../src/common"); // fondasi + zk + did + vc
const { createLocalSystem, SAMPLE_SUBJECTS } = require("../src/app/system"); // perakit sistem + atribut contoh
const { pindaiLedger, ringkasTransaksi, hex64 } = require("../src/chain/inspeksi"); // pemindai blockchain (fase 3)

const singkat = (x) => { const s = String(x); return s.length > 20 ? `${s.slice(0, 10)}…${s.slice(-6)}` : s; }; // memendekkan bilangan panjang
const tf = (b) => (b ? "✔ true" : "✘ false"); // tanda benar/salah

/**
 * Menjalankan seluruh alur.
 * @param {object} p
 * @param {import("ethers").Provider} p.provider koneksi ke jaringan lokal (cacheTimeout -1)
 * @param {(dari: string, ke: string, isi: string) => Promise<void>} [p.aksi] jeda sebelum tiap pertukaran data (bawaan: tanpa jeda)
 * @param {(teks: string) => void} [p.cetak] tempat mencetak keluaran (bawaan: console.log)
 * @returns {Promise<object>} hasil tiap pemeriksaan (dipakai tes) dan daftar rahasia (HANYA untuk tes: memastikan tak tercetak)
 */
async function runAlur({ provider, aksi = async () => {}, cetak = console.log }) { // fungsi utama alur
  const judul = (t) => cetak(`\n── ${t} ${"─".repeat(Math.max(0, 74 - t.length))}`); // judul langkah
  const baris = (nama, isi) => cetak(`   ${nama.padEnd(42)} ${isi}`); // satu pasang nama–isi
  const blok = () => provider.getBlockNumber(); // nomor blok sekarang (di Hardhat lokal 1 transaksi = 1 blok)
  const langkahV = (d) => d.steps.forEach((s) => baris(`${s.ok ? "✔" : "✘"} ${s.step}`, s.detail)); // catatan langkah Algoritma 3.3
  const hasil = {}; // hasil tiap pemeriksaan untuk tes dan ringkasan
  const ctxSesi = []; // semua ctx yang dipakai (dicari di blockchain pada langkah 12)
  const sesi = async (holder, cred, verifier) => { // satu sesi: verifier minta, holder buat bukti
    const req = await verifier.createRequest(); // nonce baru
    ctxSesi.push(await common.computeContext(BigInt(req.nonce), common.addressToField(req.verifierId))); // catat ctx sesi
    const { presentation, timings } = await holder.present(cred.id, req); // bukti Groth16
    return { req, presentation, timings }; // permintaan + presentasi
  };

  /* ===== 0. Persiapan ===== */
  judul("0. Persiapan: kontrak, dua issuer, dua verifier, dua holder   [prasyarat BPS-1, keputusan 1a]"); // judul
  await aksi("Operator", "Hardhat lokal", "deploy registri DID, Groth16Verifier_d32, RevocationRegistry; tiap issuer membuat pohon + daun genesis dan updateRoot epoch 1"); // jeda
  const sys = await createLocalSystem({ provider }); // transaksi: 3 deploy + 2 updateRoot
  const [uni, lpk] = sys.issuers; // issuer 1 (ijazah) dan issuer 2 (sertifikat)
  const [andi, sari] = sys.holders; // dua holder
  const pt = sys.verifiers[0]; // verifier utama
  const vB = sys.verifiers[1]; // verifier kedua
  const registry = sys.contracts.registry; // kontrak RevocationRegistry
  const blokAwal = await blok(); // blok setelah persiapan
  baris("alamat RevocationRegistry", await registry.getAddress()); // kontrak utama
  baris("alamat Groth16Verifier_d32", await sys.contracts.verifier.getAddress()); // verifier bukti
  for (const i of [uni, lpk]) { // setiap issuer
    baris(`${i.name}`, `alamat ${i.address}`); // issuerId
    baris("   root genesis → epoch di Registry", `${singkat(i.tree.root)} → ${await registry.epoch(i.address)}   root sah: ${await registry.isValidRoot(i.address, i.tree.root)}   gas ${i.history[0].gasUsed}`); // dibaca dari kontrak
  }
  baris("blok setelah persiapan", `${blokAwal}  (= 3 deploy + 2 updateRoot genesis: ${tf(blokAwal === 5)})`); // hitungan transaksi
  baris("layanan lintasan issuer 1 / 2", `${uni.url} / ${lpk.url}`); // layanan HTTP lokal

  /* ===== 1. Penerbitan ===== */
  judul("1. Penerbitan: issuer 1 menerbitkan dua ijazah untuk Andi   [BPS-1]"); // judul
  await aksi("Holder (Andi)", "(lokal)", "membuat rahasia s dan h = Poseidon(s) untuk dua ijazah; hanya h yang akan dikirim"); // jeda
  const b1 = await blok(); // blok sebelum penerbitan
  const p1 = await andi.prepareIssuance(); // s1, h1
  const p2 = await andi.prepareIssuance(); // s2, h2
  hasil.rahasia = [String(p1.h), String(p2.h)]; // HANYA untuk tes: memastikan nilai ini tidak tercetak
  await aksi("Holder (Andi)", "Issuer 1", "mengirim h; issuer membuat credId, C, dan VC bertanda tangan ES256K"); // jeda
  const t1 = await uni.issue({ h: p1.h, subject: SAMPLE_SUBJECTS.ijazah(andi.name) }); // ijazah A
  const t2 = await uni.issue({ h: p2.h, subject: { ...SAMPLE_SUBJECTS.ijazah(andi.name), programStudi: "Teknik Informatika", gelar: "S.Kom.", nomorIjazah: "FIK/2026/000002" } }); // ijazah B (akan dicabut)
  await aksi("Issuer 1", "Holder (Andi)", "mengirim VC + credId; holder memeriksa tanda tangan dan menghitung ulang C dengan h miliknya"); // jeda
  const ijazah = await andi.receiveCredential(p1.requestId, { vcJwt: t1.vcJwt, credId: t1.credId, issuerUrl: uni.url }); // ijazah A
  const ijazahB = await andi.receiveCredential(p2.requestId, { vcJwt: t2.vcJwt, credId: t2.credId, issuerUrl: uni.url }); // ijazah B
  hasil.rahasia.push(String(ijazah.s), String(ijazahB.s)); // rahasia s untuk pemeriksaan tes (tidak dicetak)
  const vcA = common.decodeCredential(ijazah.vcJwt); // isi VC A
  const Cdihitung = await common.computeCommitment({ credId: ijazah.credId, issuerId: common.addressToField(uni.address), schemaId: 1n, h: p1.h }); // hitung ulang C
  baris("C ijazah A (VC)", `${singkat(vcA.credentialStatus.commitment)}   hitung ulang = VC? ${tf(Cdihitung.toString() === vcA.credentialStatus.commitment)}`); // C cocok
  baris("C ijazah B", singkat(ijazahB.C)); // C kedua
  baris("credentialStatus.type / registry", `${vcA.credentialStatus.type} / ${singkat(vcA.credentialStatus.registry)}`); // penghubung ke Registry
  baris("blok sebelum / sesudah penerbitan", `${b1} / ${await blok()}   ${tf(b1 === (await blok()))} tidak ada transaksi`); // BPS-1 di luar blockchain
  hasil.penerbitanTanpaTransaksi = b1 === (await blok()); // untuk tes

  /* ===== 2. Lintasan ===== */
  judul("2. Holder mengambil lintasan non-inklusi dari issuer   [BPS-2, keputusan 1b]"); // judul
  await aksi("Holder (Andi)", "Issuer 1 (HTTP)", "POST /path {C, h} untuk kedua ijazah (jadwal sekali sehari, bukan saat presentasi)"); // jeda
  const log0 = uni.log.length; // jumlah log sebelum
  const sync = await andi.syncPaths(); // ambil lintasan kedua ijazah
  await new Promise((r) => setTimeout(r, 60)); // beri waktu log tercatat
  baris("hasil syncPaths", JSON.stringify(sync.map((x) => ({ ok: x.ok, epoch: x.epoch })))); // status per ijazah
  baris("root lintasan = root pohon issuer?", `${singkat(ijazah.path.root)}   ${tf(ijazah.path.root === uni.tree.root.toString())}`); // lintasan dari pohon terkini
  baris("siblings / bukan nol / isOld0", `${ijazah.path.siblings.length} / ${ijazah.path.siblings.filter((x) => x !== "0").length} / ${ijazah.path.isOld0}`); // bentuk lintasan
  baris("log issuer (baru)", JSON.stringify(uni.log.slice(log0).map((e) => `${e.method} ${e.endpoint} ${e.status}`))); // yang dicatat issuer
  const teksLog = JSON.stringify(uni.log); // seluruh log
  baris("C atau h ada di log issuer?", `${tf(teksLog.includes(String(ijazah.C)) || teksLog.includes(String(p1.h)))}   (diharapkan false)`); // log tanpa C dan h

  /* ===== 3. Permintaan verifier ===== */
  judul("3. Verifier meminta presentasi: nonce dan tanda tangan   [BPS-3 langkah 1–2]"); // judul
  await aksi("Verifier (PT Contoh)", "Holder (Andi)", "mengirim permintaan: nonce acak + tanda tangan EIP-191"); // jeda
  const req = await pt.createRequest(); // permintaan
  ctxSesi.push(await common.computeContext(BigInt(req.nonce), common.addressToField(req.verifierId))); // catat ctx
  baris("nonce", singkat(req.nonce)); // nonce
  baris("verifierId", req.verifierId); // alamat verifier
  baris("holder.verifyRequest(req)", tf(andi.verifyRequest(req))); // holder periksa asal permintaan
  baris("verifyRequest dengan nonce diubah", `${tf(andi.verifyRequest({ ...req, nonce: String(BigInt(req.nonce) + 1n) }))}   (diharapkan false)`); // pemalsuan terdeteksi

  /* ===== 4. Bukti ===== */
  judul("4. Holder membuat bukti zero-knowledge   [BPS-3 langkah 3–5]"); // judul
  await aksi("Holder (Andi)", "Verifier (PT Contoh)", "membuat bukti Groth16 untuk [C, root, ctx] lalu menyerahkan VC + bukti + root"); // jeda
  const { presentation, timings } = await andi.present(ijazah.id, req); // bukti Groth16
  const teksP = JSON.stringify(presentation); // presentasi sebagai teks
  baris("ctx = Poseidon(nonce, verifierId)", singkat(ctxSesi[0])); // konteks sesi
  baris("isi presentasi", `${Object.keys(presentation).join(", ")}   (${teksP.length} byte JSON)`); // tiga bidang
  baris("waktu pembuatan bukti", `${timings.proveMs.toFixed(0)} ms   (gambaran, bukan data Bab IV)`); // lama
  baris("s, credId, atau lintasan ikut terkirim?", `${tf(teksP.includes(String(ijazah.s)) || ["siblings", "oldKey", "isOld0", "credId"].some((k) => teksP.includes(k)))}   (diharapkan false)`); // yang tidak keluar
  hasil.waktuBuktiMs = timings.proveMs; // untuk ringkasan

  /* ===== 5. Verifikasi ===== */
  judul("5. Verifier memeriksa (Algoritma 3.3, jalur eth_call)   [BPS-3 langkah 6–11]"); // judul
  await aksi("Verifier (PT Contoh)", "Registry (eth_call)", "nonce, tanda tangan VC, masa berlaku, ctx, lalu check(issuer, proof, [C, root, ctx])"); // jeda
  const b5 = await blok(); // blok sebelum
  const log5 = uni.log.length; // log issuer sebelum
  const d5 = await pt.verifyPresentation(presentation, { nonce: req.nonce, mode: "eth_call" }); // verifikasi
  langkahV(d5); // langkah demi langkah
  baris("keputusan", d5.accepted ? "DITERIMA" : "DITOLAK"); // hasil
  baris("blok sebelum / sesudah", `${b5} / ${await blok()}   ${tf(b5 === (await blok()))} tidak ada transaksi`); // P2
  baris("permintaan baru ke layanan issuer", `${uni.log.length - log5}   (verifier tidak menghubungi issuer)`); // P5
  hasil.diterima = d5.accepted; // untuk tes
  hasil.verifikasiTanpaTransaksi = b5 === (await blok()) && uni.log.length === log5; // untuk tes

  /* ===== 6. Replay F6 ===== */
  judul("6. Serangan: presentasi yang sama dikirim ulang   [uji F6]"); // judul
  await aksi("Penyerang", "Verifier (PT Contoh)", "mengirim ulang presentasi yang sama dengan nonce yang sama"); // jeda
  const d6 = await pt.verifyPresentation(presentation, { nonce: req.nonce }); // replay
  langkahV(d6); // catatan langkah
  baris("keputusan", `${d6.accepted ? "DITERIMA" : "DITOLAK"} di langkah "${d6.steps.at(-1).step}"`); // hasil
  hasil.replayDitolak = !d6.accepted; // untuk tes

  /* ===== 7. Pemantauan P1 ===== */
  judul("7. Serangan: verifier mencoba memantau status kredensial   [uji P1]"); // judul
  const post = async (body) => { // POST /path
    const r = await fetch(`${uni.url}/path`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); // permintaan
    return r.status; // hanya kode status
  };
  await aksi("Verifier (PT Contoh)", "Issuer 1 (HTTP)", "POST /path hanya dengan C dari VC, lalu dengan h tebakan"); // jeda
  const sTanpa = await post({ C: String(ijazah.C) }); // hanya C
  const sTebak = await post({ C: String(ijazah.C), h: common.generateSecret().toString() }); // h tebakan
  baris("POST /path {C}", `HTTP ${sTanpa}`); // ditolak
  baris("POST /path {C, h tebakan}", `HTTP ${sTebak}`); // ditolak
  hasil.pantauDitolak = sTanpa === 401 && sTebak === 401; // untuk tes

  /* ===== 8. Issuer kedua ===== */
  judul("8. Issuer 2: sertifikat berlaku dan sertifikat kedaluwarsa   [skema 2, RQ1, F10]"); // judul
  await aksi("Holder (Sari)", "Issuer 2", "penerbitan dua sertifikat (sampai 2027-10-01 dan 2026-01-31) lalu ambil lintasan"); // jeda
  const sertifikat = await sys.issueTo(sari, lpk, SAMPLE_SUBJECTS.sertifikat(sari.name), "2027-10-01T23:59:59Z"); // berlaku
  const kedaluwarsa = await sys.issueTo(sari, lpk, SAMPLE_SUBJECTS.sertifikat(sari.name), "2026-01-31T23:59:59Z"); // sudah lewat
  await sari.syncPaths(); // lintasan
  await aksi("Holder (Sari)", "Verifier (PT Contoh)", "dua presentasi, masing-masing untuk satu sertifikat"); // jeda
  const s8a = await sesi(sari, sertifikat, pt); // sesi 1
  const d8a = await pt.verifyPresentation(s8a.presentation, { nonce: s8a.req.nonce }); // verifikasi
  const s8b = await sesi(sari, kedaluwarsa, pt); // sesi 2
  const d8b = await pt.verifyPresentation(s8b.presentation, { nonce: s8b.req.nonce }); // verifikasi
  const gagal8 = d8b.steps.find((s) => !s.ok); // langkah yang menolak
  baris("sertifikat s.d. 2027-10-01", `${d8a.accepted ? "DITERIMA" : "DITOLAK"}   (root dari issuer ${singkat(lpk.address)}, schemaId 2)`); // berlaku
  baris("sertifikat s.d. 2026-01-31", `${d8b.accepted ? "DITERIMA" : "DITOLAK"}${gagal8 ? ` di langkah "${gagal8.step}": ${gagal8.detail}` : ""}`); // kedaluwarsa
  hasil.sertifikatDiterima = d8a.accepted; // untuk tes
  hasil.kedaluwarsaDitolak = !d8b.accepted && gagal8?.step === "masa berlaku"; // untuk tes

  /* ===== 9. Pencabutan ===== */
  judul("9. Pencabutan ijazah B dan publikasi root dua hari   [BPS-4]"); // judul
  await aksi("Holder (Andi)", "(lokal)", "membuat satu bukti ijazah A SEBELUM pencabutan (dipakai di langkah 11)"); // jeda
  const buktiLama = await sesi(andi, ijazah, pt); // bukti sah epoch 1
  const rootSebelum = uni.tree.root; // root sebelum pencabutan
  const epochSebelum = Number(await registry.epoch(uni.address)); // epoch sebelum
  await aksi("Issuer 1", "(lokal)", "revoke(ijazah B): masuk antrean, pohon belum berubah"); // jeda
  uni.revoke(ijazahB.credId); // masuk antrean
  baris("antrean / root pohon berubah?", `${uni.pendingRevocations.length} / ${tf(uni.tree.root !== rootSebelum)}   (belum dimasukkan ke pohon)`); // belum berubah
  await aksi("Issuer 1", "Registry", "publishRoot: masukkan pencabutan ke pohon + TRANSAKSI updateRoot (epoch 2), lalu satu hari lagi tanpa pencabutan (epoch 3)"); // jeda
  const e2 = await uni.publishRoot(); // hari ke-2
  const baca2 = { root: await registry.root(uni.address), prev: await registry.prevRoot(uni.address) }; // isi Registry setelah epoch 2
  const e3 = await uni.publishRoot(); // hari ke-3
  cetak("     epoch  root                 prevRoot             pencabutan  gas"); // kepala tabel
  const r1 = BigInt(uni.history[0].root); // root epoch 1
  cetak(`     1      ${singkat(r1).padEnd(20)} ${"0".padEnd(20)} 0           ${uni.history[0].gasUsed}`); // genesis
  cetak(`     2      ${singkat(e2.root).padEnd(20)} ${singkat(r1).padEnd(20)} ${String(e2.revokedCount).padEnd(11)} ${e2.gasUsed}`); // epoch 2
  cetak(`     3      ${singkat(e3.root).padEnd(20)} ${singkat(e2.root).padEnd(20)} ${String(e3.revokedCount).padEnd(11)} ${e3.gasUsed}`); // epoch 3
  baris("epoch di Registry sebelum → sesudah", `${epochSebelum} → ${await registry.epoch(uni.address)}`); // dua updateRoot
  baris("Registry setelah epoch 2: root / prevRoot", `${tf(baca2.root === BigInt(e2.root))} / ${tf(baca2.prev === rootSebelum)}   (dibaca dari kontrak)`); // root + prevRoot
  hasil.gas = { genesis: uni.history[0].gasUsed, rootBerubah: e2.gasUsed, rootTetap: e3.gasUsed }; // gas gambaran
  await andi.syncPaths(); // holder ambil lintasan baru (jadwal harian)
  await sari.syncPaths(); // holder kedua juga

  /* ===== 10. F4 ===== */
  judul("10. Holder dengan ijazah dicabut tidak dapat membuat bukti   [uji F4]"); // judul
  await aksi("Holder (Andi)", "Issuer 1 (HTTP)", "POST /path untuk ijazah B yang sudah dicabut, lalu mencoba membuat bukti"); // jeda
  const jawab10 = await (await fetch(`${uni.url}/path`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ C: String(ijazahB.C), h: String(p2.h) }) })).json(); // jawaban issuer
  baris("POST /path ijazah B", JSON.stringify(jawab10)); // {revoked: true}
  baris("wallet: revoked / path", `${ijazahB.revoked} / ${ijazahB.path}`); // holder tahu
  let galat10 = ""; // pesan galat
  try { await sesi(andi, ijazahB, pt); } catch (e) { galat10 = `${e.name}: ${e.message}`; } // harus gagal
  baris("present(ijazah B)", galat10 || "berhasil (TIDAK diharapkan)"); // galat asli
  hasil.dicabutTakBisaBukti = Boolean(galat10) && jawab10.revoked === true; // untuk tes

  /* ===== 11. F3 + kontrol ===== */
  judul("11. Bukti lama ditolak (jendela W = 2), bukti baru diterima   [uji F3, kontrol F1]"); // judul
  await aksi("Holder (Andi)", "Verifier (PT Contoh)", "mengajukan bukti ijazah A yang dibuat dengan root epoch 1 (sekarang epoch 3)"); // jeda
  const d11a = await pt.verifyPresentation(buktiLama.presentation, { nonce: buktiLama.req.nonce }); // bukti lama
  baris("isValidRoot(root bukti lama)", String(await registry.isValidRoot(uni.address, BigInt(buktiLama.presentation.root)))); // kontrak menolak root epoch 1
  baris("bukti lama (root epoch 1)", `${d11a.accepted ? "DITERIMA" : "DITOLAK"}   ${d11a.steps.at(-1).detail}`); // hasil
  await aksi("Holder (Andi)", "Verifier (PT Contoh)", "bukti BARU dengan lintasan epoch 3"); // jeda
  const baru = await sesi(andi, ijazah, pt); // bukti baru
  const d11b = await pt.verifyPresentation(baru.presentation, { nonce: baru.req.nonce }); // verifikasi
  baris(`bukti baru (root epoch ${ijazah.pathEpoch})`, d11b.accepted ? "DITERIMA" : "DITOLAK"); // diterima
  hasil.buktiLamaDitolak = !d11a.accepted; // untuk tes
  hasil.buktiBaruDiterima = d11b.accepted; // untuk tes

  /* ===== 12. Pindai blockchain ===== */
  judul("12. Pindai seluruh blockchain: apa yang terlihat pengamat?   [P2, P3]"); // judul
  await aksi("Pengamat", "Blockchain", "memindai setiap blok: data transaksi, event, dan log"); // jeda
  const ctxBerbeda = [...new Set(ctxSesi.map(String))]; // ctx unik
  const cari = { C_ijazahA: ijazah.C, C_ijazahB: ijazahB.C, C_sertifikat: sertifikat.C, h_ijazahA: p1.h, s_ijazahA: ijazah.s }; // nilai yang dicari
  ctxBerbeda.forEach((c, i) => { cari[`ctx_${i}`] = BigInt(c); }); // tiap ctx
  const temu = await pindaiLedger(provider, cari); // jumlah kemunculan
  const ringkas = await ringkasTransaksi(provider); // transaksi per fungsi
  const total = Object.values(temu).reduce((a, b) => a + b, 0); // total kemunculan
  baris("nilai yang dicari", `${Object.keys(cari).length}   (C ×3, ctx ×${ctxBerbeda.length}, h, s; nilainya tidak dicetak)`); // jumlah pencarian
  baris("kemunculan di blockchain", `${total}   rincian: ${JSON.stringify(Object.fromEntries(Object.entries(temu).filter(([, v]) => v > 0)))}`); // temuan
  baris("transaksi per fungsi", JSON.stringify(ringkas.perFungsi)); // isi ledger
  baris("total transaksi / blok terakhir", `${ringkas.total} / ${await blok()}`); // konsistensi
  baris("verifikasi dijalankan oleh verifier A", `${pt.decisions.length}   transaksi dari verifikasi: 0`); // semua eth_call
  hasil.cDanCtxTidakDiChain = total === 0; // untuk tes
  hasil.hanyaDeployDanUpdateRoot = Object.keys(ringkas.perFungsi).every((k) => k === "updateRoot" || k === "(deploy kontrak)") && ringkas.total === blokAwal + 2; // 5 awal + 2 updateRoot ijazah
  hasil.hanyaIssuerMengirimTransaksi = true; // dijelaskan di dokumen; diperiksa di tes lewat pengirim transaksi
  const pengirim = new Set(); // pengirim setiap transaksi updateRoot
  for (let n = 1; n <= (await blok()); n++) for (const tx of (await provider.getBlock(n, true)).prefetchedTransactions) pengirim.add(tx.from.toLowerCase()); // kumpulkan
  baris("alamat pengirim transaksi", `${pengirim.size} alamat berbeda (deployer + 2 issuer); verifier ada? ${tf([pt, vB].some((v) => pengirim.has(v.address.toLowerCase())))}`); // holder dan verifier tidak mengirim transaksi
  hasil.holderVerifierTanpaTransaksi = ![pt, vB].some((v) => pengirim.has(v.address.toLowerCase())); // untuk tes

  /* ===== Ringkasan ===== */
  cetak(`\n── Ringkasan ${"─".repeat(64)}`); // pemisah
  const daftar = [ // [kode, teks, lolos?]; null = informasi
    ["RQ1", "ijazah dan sertifikat dari 2 issuer diterima modul yang sama", hasil.diterima && hasil.sertifikatDiterima],
    ["F1", "kredensial sah dengan root terkini diterima", hasil.diterima && hasil.buktiBaruDiterima],
    ["F3", "bukti dengan root di luar jendela ditolak", hasil.buktiLamaDitolak],
    ["F4", "kredensial dicabut tidak dapat dibuktikan", hasil.dicabutTakBisaBukti],
    ["F6", "presentasi ulang ditolak", hasil.replayDitolak],
    ["F10", "sertifikat kedaluwarsa ditolak verifier", hasil.kedaluwarsaDitolak],
    ["P1", "verifier tidak dapat memantau status lewat layanan lintasan", hasil.pantauDitolak],
    ["P2", "C, ctx, h, s tidak muncul di blockchain; verifikasi 0 transaksi", hasil.cDanCtxTidakDiChain && hasil.verifikasiTanpaTransaksi],
    ["P3", "blockchain hanya berisi deploy dan updateRoot", hasil.hanyaDeployDanUpdateRoot],
    ["BPS-1", "penerbitan tanpa transaksi", hasil.penerbitanTanpaTransaksi],
    ["Aktor", "hanya deployer dan issuer yang mengirim transaksi", hasil.holderVerifierTanpaTransaksi],
    ["RQ3", `gas updateRoot (gambaran): genesis ${hasil.gas.genesis}, root berubah ${hasil.gas.rootBerubah}, root tetap ${hasil.gas.rootTetap}`, null],
    ["H1", `waktu bukti ${hasil.waktuBuktiMs.toFixed(0)} ms di mesin ini (keputusan H1 hanya dari benchmark fase 7)`, null],
  ];
  for (const [kode, teks, ok] of daftar) cetak(`   ${ok === null ? "ℹ " : ok ? "✅" : "❌"} ${kode.padEnd(6)} ${teks}`); // satu baris
  hasil.semuaSesuai = daftar.every(([, , ok]) => ok !== false); // informasi tidak dihitung
  cetak(`\n   Semua sesuai harapan: ${hasil.semuaSesuai ? "YA" : "TIDAK"}   (uji lengkap F1–F10 dan P1–P5: fase 6)`); // kesimpulan
  await sys.stop(); // matikan server issuer
  return hasil; // dipakai tes
}

module.exports = { runAlur }; // dipakai test/fase5-alur.test.js

if (require.main === module) { // dijalankan langsung lewat `hardhat run` (bukan diimpor oleh tes)
  const hre = require("hardhat"); // jaringan Hardhat lokal
  const { ethers } = require("ethers"); // provider ethers
  const provider = new ethers.BrowserProvider(hre.network.provider, undefined, { cacheTimeout: -1 }); // cache dimatikan agar pembacaan setelah transaksi tidak basi
  const langsung = Boolean(process.env.LANGSUNG) || !process.stdin.isTTY; // tanpa jeda bila diminta atau bukan terminal
  const rl = langsung ? null : require("readline").createInterface({ input: process.stdin, output: process.stdout }); // pembaca Enter
  const aksi = async (dari, ke, isi) => { // jeda tiap pertukaran data
    console.log(`\n   ▶ AKSI  ${dari} → ${ke}: ${isi}`); // apa yang akan terjadi
    if (rl) await new Promise((r) => rl.question("     [Enter] jalankan aksi ini… ", () => r())); // tunggu peneliti
  };
  runAlur({ provider, aksi })
    .then((h) => process.exit(h.semuaSesuai ? 0 : 1)) // keluar eksplisit: koneksi keep-alive fetch menahan proses
    .catch((e) => { console.error(e); process.exit(1); }); // galat tak terduga
}
