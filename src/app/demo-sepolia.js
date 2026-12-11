/**
 * demo-sepolia.js — Demonstrasi di jaringan uji (fase 8): isi dan urutan sesuai Bab III 3.6.3.
 *
 * Satu fungsi, runSepolia(), menjalankan seluruh demonstrasi pada jaringan APA PUN yang diberikan lewat `provider`:
 *   - di Sepolia sungguhan (dipanggil oleh scripts/fase8-sepolia.js dengan dompet dari .env),
 *   - di Hardhat lokal (dipanggil oleh test/fase8-sepolia.test.js dengan dompet acak), supaya kode yang sama
 *     teruji penuh tanpa menyentuh Sepolia.
 *
 * Urutan demonstrasi (konfigurasi kedalaman 32):
 *   0. periksa jaringan dan saldo; deployer mendanai dua issuer
 *   1. pasang Groth16Verifier_d32 dan RevocationRegistry
 *   2. dua issuer membuat pohon dan memublikasikan root genesis (updateRoot epoch 1)
 *   3. penerbitan: dua ijazah (issuer 1) dan satu sertifikat (issuer 2); lintasan diambil
 *   4. verifikasi eth_call untuk kredensial sah; dua bukti lama disimpan untuk langkah 7
 *   5. pencabutan ijazah B: updateRoot epoch 2 (masa toleransi: root epoch 1 masih sah)
 *   6. hari ketiga tanpa pencabutan: updateRoot epoch 3 (root epoch 1 keluar dari jendela W = 2)
 *   7. verifikasi eth_call: bukti root kedaluwarsa ditolak, ijazah dicabut tidak dapat dibuktikan, kredensial sah diterima
 *   8. periksa isi transaksi sendiri: C, h, s, ctx, dan bukti tidak ada di blockchain
 *
 * Latensi jaringan sengaja TIDAK dicatat sebagai metrik (Bab III 3.6.3): sangat dipengaruhi kondisi jaringan.
 * s dan h TIDAK pernah dicetak. Kunci privat tidak pernah masuk ke berkas ini.
 */

const { Wallet, formatEther } = require("ethers"); // dompet acak untuk verifier dan pemformat jumlah ETH
const common = require("../common"); // fondasi: ctx, alamat→bilangan, DID, VC, bukti
const { toSolidityProof, verifyProofOffChain } = require("../common/zk"); // format bukti untuk kontrak dan verifikasi lokal
const { Issuer } = require("../issuer/Issuer"); // aktor issuer
const { startIssuerServer } = require("../issuer/server"); // layanan lintasan HTTP issuer
const { HolderWallet } = require("../holder/HolderWallet"); // aktor holder
const { Verifier } = require("../verifier/Verifier"); // aktor verifier
const { deployRevocationSystem } = require("../chain/contracts"); // pemasangan Verifier + Registry
const { gasIntrinsik } = require("../chain/inspeksi"); // gas dasar transaksi (untuk gas eksekusi)
const { tungguBlok, ambilReceipt, cariDiTransaksi } = require("../chain/sepolia"); // alat jaringan
const { SAMPLE_SUBJECTS } = require("./system"); // atribut contoh ijazah dan sertifikat (fiktif)

const singkat = (x) => { const s = String(x); return s.length > 20 ? `${s.slice(0, 10)}…${s.slice(-6)}` : s; }; // memendekkan bilangan panjang
const tf = (b) => (b ? "true" : "false"); // tanda benar/salah

/**
 * Menjalankan demonstrasi.
 * @param {object} p
 * @param {import("ethers").Provider} p.provider koneksi ke jaringan (Sepolia atau Hardhat lokal)
 * @param {{deployer: import("ethers").Wallet, universitas: import("ethers").Wallet, lpk: import("ethers").Wallet}} p.dompet tiga dompet yang sudah tersambung ke provider
 * @param {string} p.alamatRegistriDid alamat registri did:ethr (Sepolia: alamat resmi; lokal: hasil deploy)
 * @param {bigint} p.danaIssuerWei saldo minimum tiap issuer; kekurangannya dikirim deployer
 * @param {number} [p.depth=32] kedalaman pohon
 * @param {(dari: string, ke: string, isi: string) => Promise<void>} [p.aksi] jeda sebelum tiap pertukaran data
 * @param {(teks: string) => void} [p.cetak] tempat mencetak keluaran
 * @param {((hash: string) => string)|null} [p.tautanTx] pembuat tautan penjelajah blok (null = tidak dicetak)
 * @returns {Promise<object>} hasil lengkap (dicatat ke results/fase8 oleh skrip; `rahasia` HANYA untuk tes)
 */
async function runSepolia({ provider, dompet, alamatRegistriDid, danaIssuerWei, depth = 32, aksi = async () => {}, cetak = console.log, tautanTx = null }) { // fungsi utama
  const judul = (t) => cetak(`\n── ${t} ${"─".repeat(Math.max(0, 74 - t.length))}`); // judul langkah
  const baris = (nama, isi) => cetak(`   ${nama.padEnd(44)} ${isi}`); // satu pasang nama–isi
  const langkahV = (d) => d.steps.forEach((s) => baris(s.step, `${s.ok ? "lolos" : "GAGAL"}  ${s.detail}`)); // catatan langkah verifier
  const { deployer, universitas: w1, lpk: w2 } = dompet; // tiga dompet
  const { chainId } = await provider.getNetwork(); // nomor jaringan
  const hasil = { rahasia: [], verifikasi: [] }; // hasil; `rahasia` hanya untuk tes
  const transaksi = []; // semua transaksi demonstrasi (label, hash, blok, gas, biaya)
  let blokTerakhir = 0; // blok terbaru milik demonstrasi (pembacaan menunggu sampai blok ini)
  const catat = async (label, hash) => { // mencatat satu transaksi dari receipt-nya
    const r = await ambilReceipt(provider, hash); // receipt (diulang bila node belum tahu)
    const tx = await provider.getTransaction(hash); // isi transaksi untuk gas intrinsik
    blokTerakhir = Math.max(blokTerakhir, r.blockNumber); // majukan penanda blok
    const rec = { // catatan satu transaksi
      label, // nama transaksi
      hash: r.hash, // hash (dicari di penjelajah blok)
      blok: r.blockNumber, // nomor blok
      dari: r.from, // pengirim
      status: r.status, // 1 = berhasil
      gasUsed: Number(r.gasUsed), // gas terpakai
      gasEksekusi: Number(r.gasUsed) - gasIntrinsik(tx.data), // gas terpakai dikurangi gas dasar calldata (tidak bergantung byte nol)
      hargaGasWei: r.gasPrice.toString(), // harga gas efektif (wei)
      biayaWei: r.fee.toString(), // gasUsed × harga gas efektif (wei)
    };
    transaksi.push(rec); // simpan
    return rec; // kembalikan
  };
  const tautan = (rec) => (tautanTx ? `\n${" ".repeat(48)}${tautanTx(rec.hash)}` : ""); // tautan opsional di akhir baris
  const sinkron = () => tungguBlok(provider, blokTerakhir); // pastikan node sudah melaporkan blok terbaru sebelum membaca
  const ctxSesi = []; // semua ctx yang dipakai (dicari di blockchain pada langkah 8)
  const buktiSesi = []; // semua bukti yang dibuat (dicari di blockchain pada langkah 8)
  const sesi = async (holder, cred, verifier) => { // satu sesi: verifier minta, holder buat bukti
    const req = await verifier.createRequest(); // nonce baru
    const ctx = await common.computeContext(BigInt(req.nonce), common.addressToField(req.verifierId)); // ctx sesi
    ctxSesi.push(ctx); // catat untuk pemeriksaan ledger
    const { presentation, timings } = await holder.present(cred.id, req); // bukti Groth16
    buktiSesi.push(presentation.proof); // catat untuk pemeriksaan ledger
    return { req, ctx, presentation, timings }; // permintaan + presentasi
  };

  /* ===== 0. Jaringan dan dana ===== */
  judul("0. Jaringan dan dana"); // judul
  const saldo = async (w) => provider.getBalance(w.address); // saldo satu dompet
  baris("chainId / blok terakhir", `${chainId} / ${await provider.getBlockNumber()}`); // identitas jaringan
  baris("deployer", `${deployer.address}   ${formatEther(await saldo(deployer))} ETH`); // pemasang kontrak
  baris("issuer 1 (ijazah)", `${w1.address}   ${formatEther(await saldo(w1))} ETH`); // issuer 1
  baris("issuer 2 (sertifikat)", `${w2.address}   ${formatEther(await saldo(w2))} ETH`); // issuer 2
  baris("alamat registri did:ethr", alamatRegistriDid); // registri DID yang dibaca resolver
  await aksi("Deployer", "Issuer 1 dan 2", `mengirim ETH uji agar saldo tiap issuer minimal ${formatEther(danaIssuerWei)} ETH (issuer membayar gas updateRoot sendiri)`); // jeda
  hasil.pendanaan = []; // catatan pendanaan
  for (const [nama, w] of [["issuer 1", w1], ["issuer 2", w2]]) { // tiap issuer
    const ada = await saldo(w); // saldo sekarang
    if (ada >= danaIssuerWei) { baris(`pendanaan ${nama}`, "saldo sudah cukup, tidak ada transfer"); continue; } // tidak perlu
    const tx = await deployer.sendTransaction({ to: w.address, value: danaIssuerWei - ada }); // TRANSAKSI: kirim kekurangan saldo
    const rec = await catat(`pendanaan ${nama}`, (await tx.wait()).hash); // tunggu masuk blok lalu catat
    hasil.pendanaan.push(rec.hash); // simpan hash
    baris(`pendanaan ${nama}`, `${formatEther(danaIssuerWei - ada)} ETH   blok ${rec.blok}   gas ${rec.gasUsed}${tautan(rec)}`); // bukti
  }
  await sinkron(); // tunggu node menyusul

  /* ===== 1. Pemasangan kontrak ===== */
  judul("1. Pemasangan Groth16Verifier dan RevocationRegistry"); // judul
  await aksi("Deployer", "Jaringan", `mengirim dua transaksi pembuatan kontrak: Groth16Verifier_d${depth}, lalu RevocationRegistry(alamat Verifier)`); // jeda
  const { registry, verifier: kontrakVerifier, txHashes } = await deployRevocationSystem(deployer, depth); // dua transaksi deploy
  const recV = await catat(`deploy Groth16Verifier_d${depth}`, txHashes[0]); // catat Verifier
  const recR = await catat("deploy RevocationRegistry", txHashes[1]); // catat Registry
  const alamatRegistry = await registry.getAddress(); // alamat Registry
  const alamatVerifier = await kontrakVerifier.getAddress(); // alamat Verifier
  await sinkron(); // tunggu node menyusul
  const kodeV = await provider.getCode(alamatVerifier); // kode yang tersimpan di jaringan
  baris("Groth16Verifier", `${alamatVerifier}   blok ${recV.blok}   gas ${recV.gasUsed}   kode ${(kodeV.length - 2) / 2} byte${tautan(recV)}`); // bukti Verifier
  baris("RevocationRegistry", `${alamatRegistry}   blok ${recR.blok}   gas ${recR.gasUsed}${tautan(recR)}`); // bukti Registry
  baris("Registry.verifier() = alamat Verifier?", tf((await registry.verifier()).toLowerCase() === alamatVerifier.toLowerCase())); // sambungan benar
  hasil.alamat = { deployer: deployer.address, universitas: w1.address, lpk: w2.address, registry: alamatRegistry, verifier: alamatVerifier, registriDid: alamatRegistriDid }; // alamat publik

  /* ===== 2. Issuer dan root genesis ===== */
  judul("2. Dua issuer membuat pohon dan memublikasikan root genesis"); // judul
  await aksi("Issuer 1 dan 2", "Registry", "membuat pohon pencabutan (dengan daun genesis) lalu TRANSAKSI updateRoot(root genesis) → epoch 1"); // jeda
  const resolver = common.createDidResolver({ provider, chainId, registryAddress: alamatRegistriDid }); // resolver did:ethr (membaca registri ERC-1056)
  const uni = await Issuer.create({ name: "Universitas Nusantara (fiktif)", schemaId: 1, wallet: w1, registry, depth, chainId }); // issuer 1 + updateRoot
  const lpk = await Issuer.create({ name: "Lembaga Pelatihan Digital (fiktif)", schemaId: 2, wallet: w2, registry, depth, chainId }); // issuer 2 + updateRoot
  const rec1u = await catat("updateRoot issuer 1, epoch 1 (genesis)", uni.history[0].txHash); // catat transaksi issuer 1
  const rec1l = await catat("updateRoot issuer 2, epoch 1 (genesis)", lpk.history[0].txHash); // catat transaksi issuer 2
  await sinkron(); // tunggu node menyusul
  for (const [i, rec] of [[uni, rec1u], [lpk, rec1l]]) { // tiap issuer
    baris(`${i.name.split(" (")[0]}: DID`, singkat(i.did)); // DID issuer
    baris("   root genesis → epoch di Registry", `${singkat(i.tree.root)} → ${await registry.epoch(i.address)}   sah: ${await registry.isValidRoot(i.address, i.tree.root)}   gas ${rec.gasUsed}   blok ${rec.blok}${tautan(rec)}`); // dibaca dari kontrak
  }
  const rootEpoch1 = uni.tree.root; // root issuer 1 pada epoch 1 (dipakai langkah 5 dan 6)
  const servers = [await startIssuerServer(uni), await startIssuerServer(lpk)]; // layanan lintasan HTTP (lokal di komputer peneliti)
  uni.url = servers[0].url; // alamat layanan issuer 1
  lpk.url = servers[1].url; // alamat layanan issuer 2
  baris("layanan lintasan issuer 1 / 2 (lokal)", `${uni.url} / ${lpk.url}`); // layanan berjalan di komputer sendiri, bukan di Sepolia

  try { // seluruh sisa demonstrasi; layanan HTTP selalu dimatikan di akhir
    /* ===== 3. Penerbitan ===== */
    judul("3. Penerbitan: dua ijazah (issuer 1) dan satu sertifikat (issuer 2)"); // judul
    const verifier = new Verifier({ name: "PT Contoh Rekrutmen (fiktif)", wallet: Wallet.createRandom(), registry: registry.connect(provider), resolver, depth }); // verifier: kunci acak, TANPA saldo (hanya eth_call)
    const andi = new HolderWallet({ name: "Andi Pratama (fiktif)", depth, resolver }); // holder 1
    const sari = new HolderWallet({ name: "Sari Wulandari (fiktif)", depth, resolver }); // holder 2
    const issueTo = async (holder, issuer, subject, validUntil) => { // BPS-1 lengkap
      const { requestId, h } = await holder.prepareIssuance(); // holder: s baru, kirim h
      const { vcJwt, credId } = await issuer.issue({ h, subject, validUntil }); // issuer: C + VC bertanda tangan
      const cred = await holder.receiveCredential(requestId, { vcJwt, credId, issuerUrl: issuer.url }); // holder: periksa dan simpan
      hasil.rahasia.push(String(cred.s), String(cred.h)); // HANYA untuk tes: memastikan s dan h tidak tercetak
      return cred; // kredensial di wallet holder
    };
    await aksi("Holder → Issuer 1 → Holder", "(di luar blockchain)", "Andi mengirim h; issuer 1 menerbitkan dua ijazah (A dan B) bertanda tangan ES256K; holder memeriksa dan menghitung ulang C"); // jeda
    const blokSebelum = await provider.getBlockNumber(); // blok sebelum penerbitan
    const ijazahA = await issueTo(andi, uni, SAMPLE_SUBJECTS.ijazah(andi.name)); // ijazah A (tetap sah)
    const ijazahB = await issueTo(andi, uni, { ...SAMPLE_SUBJECTS.ijazah(andi.name), programStudi: "Teknik Informatika", gelar: "S.Kom.", nomorIjazah: "FIK/2026/000002" }); // ijazah B (akan dicabut)
    await aksi("Holder → Issuer 2 → Holder", "(di luar blockchain)", "Sari mengirim h; issuer 2 menerbitkan satu sertifikat pelatihan (berlaku s.d. 2027-10-01)"); // jeda
    const sertifikat = await issueTo(sari, lpk, SAMPLE_SUBJECTS.sertifikat(sari.name), "2027-10-01T23:59:59Z"); // sertifikat
    for (const [nama, c] of [["ijazah A", ijazahA], ["ijazah B", ijazahB], ["sertifikat", sertifikat]]) { // ringkasan
      baris(`${nama}: C (di VC) / schemaId`, `${singkat(c.vc.credentialStatus.commitment)} / ${c.vc.credentialStatus.schemaId}`); // C dan jenis
    }
    baris("credentialStatus.registry = Registry di jaringan?", tf(ijazahA.vc.credentialStatus.registry.toLowerCase() === alamatRegistry.toLowerCase())); // VC menunjuk Registry yang baru dipasang
    baris("blok sebelum / sesudah penerbitan", `${blokSebelum} / ${await provider.getBlockNumber()}   tidak ada transaksi: ${tf(blokSebelum === (await provider.getBlockNumber()))}`); // penerbitan di luar blockchain
    hasil.penerbitanTanpaTransaksi = blokSebelum === (await provider.getBlockNumber()); // untuk tes
    await aksi("Holder", "Issuer 1 dan 2 (HTTP lokal)", "POST /path {C, h} untuk tiap kredensial (lintasan non-inklusi epoch 1)"); // jeda
    await andi.syncPaths(); // lintasan ijazah A dan B
    await sari.syncPaths(); // lintasan sertifikat
    baris("root lintasan = root yang dipublikasikan?", `ijazah A ${tf(ijazahA.path.root === String(rootEpoch1))}, sertifikat ${tf(sertifikat.path.root === String(lpk.tree.root))}`); // lintasan cocok dengan root di Registry

    /* ===== 4. Verifikasi kredensial sah (epoch 1) ===== */
    judul("4. Verifikasi kredensial sah melalui eth_call (epoch 1)"); // judul
    await aksi("Holder (Andi)", "(lokal)", "membuat dua bukti ijazah (A dan B) dengan root epoch 1, DISIMPAN dulu untuk langkah 7"); // jeda
    const buktiALama = await sesi(andi, ijazahA, verifier); // bukti sah epoch 1, belum diperiksa
    const buktiBLama = await sesi(andi, ijazahB, verifier); // bukti sah epoch 1, belum diperiksa
    baris("root kedua bukti lama", `${singkat(buktiALama.presentation.root)} (epoch 1 issuer 1)`); // root yang dipakai
    await aksi("Holder (Sari)", "Verifier", "bukti sertifikat dengan root epoch 1 issuer 2; verifier memanggil Registry.check() lewat eth_call"); // jeda
    await sinkron(); // tunggu node menyusul
    const blokSblV = await provider.getBlockNumber(); // blok sebelum verifikasi
    const sS = await sesi(sari, sertifikat, verifier); // sesi sertifikat
    const dS = await verifier.verifyPresentation(sS.presentation, { nonce: sS.req.nonce, mode: "eth_call" }); // verifikasi lewat eth_call
    langkahV(dS); // catatan langkah
    const { a, b, c } = toSolidityProof(sS.presentation.proof); // bukti dalam format kontrak
    const Cs = BigInt(sertifikat.vc.credentialStatus.commitment); // commitment sertifikat
    const offS = await verifyProofOffChain(depth, sS.presentation.proof, [Cs.toString(), sS.presentation.root, sS.ctx.toString()]); // jalur off-chain untuk bukti yang sama
    const gasCheck = Number(await registry.check.estimateGas(lpk.address, a, b, c, Cs, BigInt(sS.presentation.root), sS.ctx)); // estimateGas check() di jaringan ini
    baris("keputusan sertifikat (eth_call)", dS.accepted ? "DITERIMA" : "DITOLAK"); // hasil
    baris("jalur off-chain untuk bukti yang sama", `${offS ? "sah" : "tidak sah"}   sama dengan eth_call: ${tf(offS === dS.accepted)}`); // dua jalur sama
    baris("estimateGas check()", `${gasCheck}   (Hardhat lokal fase 7: 235979; tidak dibayar, hanya perkiraan)`); // gas verifikasi on-chain
    baris("blok sebelum / sesudah verifikasi", `${blokSblV} / ${await provider.getBlockNumber()}   tidak ada transaksi: ${tf(blokSblV === (await provider.getBlockNumber()))}`); // eth_call tidak membuat transaksi
    hasil.verifikasi.push({ nama: "sertifikat, epoch 1", jalur: "eth_call", diterima: dS.accepted, langkahGagal: dS.steps.find((s) => !s.ok)?.step ?? null }); // catat
    hasil.sertifikatEpoch1 = dS.accepted; // untuk tes
    hasil.duaJalurSama = offS === dS.accepted; // untuk tes
    hasil.gasCheck = gasCheck; // untuk catatan
    hasil.verifikasiTanpaTransaksi = blokSblV === (await provider.getBlockNumber()); // untuk tes
    const sA = await sesi(andi, ijazahA, verifier); // sesi ijazah A
    const dA = await verifier.verifyPresentation(sA.presentation, { nonce: sA.req.nonce, mode: "eth_call" }); // verifikasi
    baris("keputusan ijazah A (eth_call)", dA.accepted ? "DITERIMA" : "DITOLAK"); // hasil
    hasil.verifikasi.push({ nama: "ijazah A, epoch 1", jalur: "eth_call", diterima: dA.accepted, langkahGagal: dA.steps.find((s) => !s.ok)?.step ?? null }); // catat
    hasil.ijazahEpoch1 = dA.accepted; // untuk tes

    /* ===== 5. Pencabutan ijazah B ===== */
    judul("5. Pencabutan ijazah B: updateRoot epoch 2"); // judul
    await aksi("Issuer 1", "Registry", "revoke(ijazah B) lalu publishRoot: pohon diubah, TRANSAKSI updateRoot(root baru) → epoch 2"); // jeda
    uni.revoke(ijazahB.credId); // masuk antrean pencabutan
    const e2 = await uni.publishRoot(); // TRANSAKSI updateRoot
    const rec2 = await catat("updateRoot issuer 1, epoch 2 (ijazah B dicabut)", e2.txHash); // catat
    await sinkron(); // tunggu node menyusul
    const rootE2 = BigInt(e2.root); // root epoch 2
    baris("epoch / root / prevRoot di Registry", `${await registry.epoch(uni.address)} / root benar ${tf((await registry.root(uni.address)) === rootE2)} / prevRoot = root epoch 1 ${tf((await registry.prevRoot(uni.address)) === rootEpoch1)}`); // isi kontrak
    baris("pencabutan di transaksi", `${e2.revokedCount}   gas ${rec2.gasUsed}   blok ${rec2.blok}${tautan(rec2)}`); // satu pencabutan, satu transaksi
    baris("isValidRoot(root epoch 1) di epoch 2", `${await registry.isValidRoot(uni.address, rootEpoch1)}   (masa toleransi W = 2: root epoch 1 masih sah)`); // jendela
    await aksi("Holder (Andi)", "Issuer 1 (HTTP lokal)", "POST /path untuk ijazah A dan B setelah root epoch 2"); // jeda
    await andi.syncPaths(); // sinkron lintasan
    baris("ijazah A: revoked / epoch lintasan", `${ijazahA.revoked} / ${ijazahA.pathEpoch}`); // A tetap sah
    baris("ijazah B: revoked / lintasan", `${ijazahB.revoked} / ${ijazahB.path}`); // B dicabut
    hasil.toleransiEpoch2 = await registry.isValidRoot(uni.address, rootEpoch1); // untuk tes

    /* ===== 6. Hari ketiga ===== */
    judul("6. Hari ketiga tanpa pencabutan: updateRoot epoch 3"); // judul
    await aksi("Issuer 1", "Registry", "publishRoot tanpa pencabutan (batch harian tetap dikirim): TRANSAKSI updateRoot → epoch 3"); // jeda
    const e3 = await uni.publishRoot(); // TRANSAKSI updateRoot
    const rec3 = await catat("updateRoot issuer 1, epoch 3 (tanpa pencabutan)", e3.txHash); // catat
    await sinkron(); // tunggu node menyusul
    baris("epoch / prevRoot = root epoch 2?", `${await registry.epoch(uni.address)} / ${tf((await registry.prevRoot(uni.address)) === rootE2)}   gas ${rec3.gasUsed}   blok ${rec3.blok}${tautan(rec3)}`); // isi kontrak
    baris("isValidRoot(root epoch 1) di epoch 3", `${await registry.isValidRoot(uni.address, rootEpoch1)}   (root epoch 1 keluar dari jendela)`); // kedaluwarsa
    baris("isValidRoot(root epoch 2) di epoch 3", `${await registry.isValidRoot(uni.address, rootE2)}   (masih dalam jendela)`); // epoch 2 masih sah
    hasil.kedaluwarsaEpoch3 = !(await registry.isValidRoot(uni.address, rootEpoch1)); // untuk tes
    await andi.syncPaths(); // lintasan epoch 3

    /* ===== 7. Verifikasi setelah pencabutan ===== */
    judul("7. Verifikasi melalui eth_call setelah epoch 3"); // judul
    await aksi("Holder (Andi)", "Verifier", "mengajukan bukti ijazah A yang dibuat di epoch 1 (root kedaluwarsa)"); // jeda
    const dAl = await verifier.verifyPresentation(buktiALama.presentation, { nonce: buktiALama.req.nonce, mode: "eth_call" }); // bukti lama
    langkahV(dAl); // catatan langkah
    baris("keputusan bukti ijazah A (root epoch 1)", dAl.accepted ? "DITERIMA" : "DITOLAK"); // hasil
    hasil.verifikasi.push({ nama: "ijazah A, bukti dibuat epoch 1, diperiksa epoch 3", jalur: "eth_call", diterima: dAl.accepted, langkahGagal: dAl.steps.find((s) => !s.ok)?.step ?? null, alasan: dAl.steps.find((s) => !s.ok)?.detail ?? null }); // catat
    hasil.rootKedaluwarsaDitolak = !dAl.accepted && /di luar jendela/i.test(dAl.steps.at(-1).detail); // untuk tes
    await aksi("Holder (Andi)", "Verifier", "mengajukan bukti ijazah B yang dibuat di epoch 1 SEBELUM dicabut"); // jeda
    const dBl = await verifier.verifyPresentation(buktiBLama.presentation, { nonce: buktiBLama.req.nonce, mode: "eth_call" }); // bukti lama ijazah dicabut
    langkahV(dBl); // catatan langkah
    baris("keputusan bukti ijazah B (root epoch 1)", dBl.accepted ? "DITERIMA" : "DITOLAK"); // hasil
    hasil.verifikasi.push({ nama: "ijazah B (dicabut), bukti dibuat epoch 1, diperiksa epoch 3", jalur: "eth_call", diterima: dBl.accepted, langkahGagal: dBl.steps.find((s) => !s.ok)?.step ?? null, alasan: dBl.steps.find((s) => !s.ok)?.detail ?? null }); // catat
    hasil.dicabutBuktiLamaDitolak = !dBl.accepted; // untuk tes
    await aksi("Holder (Andi)", "(lokal)", "mencoba membuat bukti BARU untuk ijazah B yang sudah dicabut"); // jeda
    let galatB = ""; // pesan galat
    try { await sesi(andi, ijazahB, verifier); } catch (e) { galatB = `${e.name}: ${e.message}`; } // harus gagal
    baris("present(ijazah B)", galatB || "berhasil (TIDAK diharapkan)"); // galat asli
    hasil.verifikasi.push({ nama: "ijazah B (dicabut), bukti baru", jalur: "tidak ada bukti", diterima: false, langkahGagal: "pembuatan bukti", alasan: galatB }); // catat
    hasil.dicabutTakBisaBukti = Boolean(galatB); // untuk tes
    await aksi("Holder", "Verifier", "bukti BARU (root epoch 3 issuer 1) untuk ijazah A dan bukti sertifikat; keduanya lewat eth_call"); // jeda
    await sinkron(); // tunggu node menyusul
    const sA3 = await sesi(andi, ijazahA, verifier); // bukti baru ijazah A
    const dA3 = await verifier.verifyPresentation(sA3.presentation, { nonce: sA3.req.nonce, mode: "eth_call" }); // verifikasi
    const sS3 = await sesi(sari, sertifikat, verifier); // bukti baru sertifikat
    const dS3 = await verifier.verifyPresentation(sS3.presentation, { nonce: sS3.req.nonce, mode: "eth_call" }); // verifikasi
    baris("ijazah A, root epoch 3", dA3.accepted ? "DITERIMA" : "DITOLAK"); // hasil
    baris("sertifikat (issuer 2, root epoch 1)", dS3.accepted ? "DITERIMA" : "DITOLAK"); // hasil
    hasil.verifikasi.push({ nama: "ijazah A, bukti baru epoch 3", jalur: "eth_call", diterima: dA3.accepted, langkahGagal: dA3.steps.find((s) => !s.ok)?.step ?? null }); // catat
    hasil.verifikasi.push({ nama: "sertifikat, bukti baru", jalur: "eth_call", diterima: dS3.accepted, langkahGagal: dS3.steps.find((s) => !s.ok)?.step ?? null }); // catat
    hasil.sahEpoch3 = dA3.accepted && dS3.accepted; // untuk tes

    /* ===== 8. Isi blockchain ===== */
    judul("8. Isi transaksi demonstrasi: apa yang terlihat pengamat?"); // judul
    await aksi("Pengamat", "Blockchain", "membaca data masukan dan log setiap transaksi demonstrasi, mencari C, h, s, ctx, dan bukti"); // jeda
    await sinkron(); // tunggu node menyusul
    const daftarCari = {}; // peta nama → nilai yang dicari
    [["C_ijazahA", ijazahA.C], ["C_ijazahB", ijazahB.C], ["C_sertifikat", sertifikat.C], ["h_ijazahA", ijazahA.h], ["h_ijazahB", ijazahB.h], ["h_sertifikat", sertifikat.h], ["s_ijazahA", ijazahA.s], ["s_ijazahB", ijazahB.s], ["s_sertifikat", sertifikat.s]].forEach(([k, v]) => { daftarCari[k] = BigInt(v); }); // C, h, s
    ctxSesi.forEach((v, i) => { daftarCari[`ctx_${i}`] = BigInt(v); }); // setiap ctx sesi
    buktiSesi.forEach((p, i) => { daftarCari[`bukti_${i}_pi_a`] = BigInt(p.pi_a[0]); daftarCari[`bukti_${i}_pi_c`] = BigInt(p.pi_c[0]); }); // titik-titik bukti
    const temu = await cariDiTransaksi(provider, transaksi.map((t) => t.hash), daftarCari); // jumlah kemunculan
    const total = Object.values(temu).reduce((x, y) => x + y, 0); // total kemunculan
    baris("transaksi diperiksa / nilai yang dicari", `${transaksi.length} / ${Object.keys(daftarCari).length}   (C ×3, h ×3, s ×3, ctx ×${ctxSesi.length}, bukti ×${buktiSesi.length}; nilainya tidak dicetak)`); // cakupan
    baris("kemunculan di data transaksi dan log", `${total}   (diharapkan 0)`); // temuan
    const pengirim = [...new Set(transaksi.map((t) => t.dari.toLowerCase()))]; // pengirim unik
    const sah = new Set([deployer.address, w1.address, w2.address].map((x) => x.toLowerCase())); // pengirim yang diharapkan
    baris("pengirim transaksi", `${pengirim.length} alamat; semuanya deployer atau issuer: ${tf(pengirim.every((x) => sah.has(x)))}; verifier ${verifier.address} ada: ${tf(pengirim.includes(verifier.address.toLowerCase()))}`); // holder dan verifier tidak mengirim
    const fungsi = {}; // jumlah per jenis transaksi
    for (const t of transaksi) { const k = t.label.startsWith("updateRoot") ? "updateRoot" : t.label.startsWith("deploy") ? "deploy" : "transfer ETH"; fungsi[k] = (fungsi[k] ?? 0) + 1; } // kelompokkan
    baris("transaksi per jenis", JSON.stringify(fungsi)); // isi
    baris("semua transaksi berhasil (status 1)?", tf(transaksi.every((t) => t.status === 1))); // tidak ada yang gagal
    const biayaTotal = transaksi.reduce((x, t) => x + BigInt(t.biayaWei), 0n); // jumlah biaya gas
    baris("biaya gas seluruh demonstrasi", `${formatEther(biayaTotal)} ETH   (hanya gambaran; harga gas jaringan berubah-ubah)`); // total biaya
    hasil.ledger = { kemunculan: total, pengirim, semuaPengirimSah: pengirim.every((x) => sah.has(x)), verifierMengirim: pengirim.includes(verifier.address.toLowerCase()), perJenis: fungsi }; // catat
    hasil.cDanCtxTidakDiChain = total === 0; // untuk tes
    hasil.holderVerifierTanpaTransaksi = hasil.ledger.semuaPengirimSah && !hasil.ledger.verifierMengirim; // untuk tes

    /* ===== Ringkasan ===== */
    cetak(`\n── Ringkasan ${"─".repeat(64)}`); // pemisah
    const updateRoot = transaksi.filter((t) => t.label.startsWith("updateRoot")); // empat transaksi updateRoot
    const daftar = [ // [kode, teks, lolos?]; null = informasi
      ["Pasang", "Groth16Verifier dan Registry terpasang, Registry menunjuk Verifier", (await registry.verifier()).toLowerCase() === alamatVerifier.toLowerCase()],
      ["Terbit", "penerbitan satu ijazah dari issuer 1 dan satu sertifikat dari issuer 2 tanpa transaksi", hasil.penerbitanTanpaTransaksi],
      ["Sah", "kredensial sah diterima lewat eth_call (ijazah dan sertifikat)", hasil.ijazahEpoch1 && hasil.sertifikatEpoch1 && hasil.sahEpoch3],
      ["Jalur", "eth_call dan off-chain memberi hasil sama", hasil.duaJalurSama],
      ["Cabut", "ijazah dicabut: bukti baru tidak dapat dibuat, bukti lama ditolak", hasil.dicabutTakBisaBukti && hasil.dicabutBuktiLamaDitolak],
      ["Jendela", "root epoch 1 sah di epoch 2, kedaluwarsa di epoch 3; bukti root kedaluwarsa ditolak", hasil.toleransiEpoch2 && hasil.kedaluwarsaEpoch3 && hasil.rootKedaluwarsaDitolak],
      ["Ledger", "C, h, s, ctx, bukti tidak ada di transaksi; verifikasi tanpa transaksi", hasil.cDanCtxTidakDiChain && hasil.verifikasiTanpaTransaksi],
      ["Aktor", "hanya deployer dan issuer yang mengirim transaksi", hasil.holderVerifierTanpaTransaksi],
      ["Gas", `updateRoot (eksekusi): ${updateRoot.map((t) => t.gasEksekusi).join(" / ")}; check() estimateGas ${hasil.gasCheck}`, null],
    ];
    for (const [kode, teks, ok] of daftar) cetak(`   ${ok === null ? "[info]" : ok ? "[ok]" : "[gagal]"} ${kode.padEnd(7)} ${teks}`); // satu baris
    hasil.semuaSesuai = daftar.every(([, , ok]) => ok !== false); // informasi tidak dihitung
    cetak(`\n   Semua sesuai harapan: ${hasil.semuaSesuai ? "YA" : "TIDAK"}`); // kesimpulan
    hasil.transaksi = transaksi; // semua transaksi untuk dicatat
    hasil.chainId = chainId.toString(); // jaringan
    hasil.updateRootJumlah = updateRoot.length; // jumlah updateRoot (Bab III: tiga untuk skenario pencabutan; ditambah genesis issuer 2)
    hasil.ringkasanIssuer = [uni, lpk].map((i) => ({ nama: i.name, alamat: i.address, epoch: i.history.at(-1).epoch, riwayat: i.history.map((h) => ({ epoch: h.epoch, txHash: h.txHash, gasUsed: h.gasUsed, pencabutan: h.revokedCount })) })); // riwayat issuer
    return hasil; // dipakai skrip dan tes
  } finally { // selalu dijalankan, berhasil maupun gagal
    for (const s of servers) await s.close(); // matikan layanan lintasan HTTP issuer
  }
}

module.exports = { runSepolia }; // dipakai scripts/fase8-sepolia.js dan test/fase8-sepolia.test.js
