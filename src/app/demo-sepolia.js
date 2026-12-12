/**
 * demo-sepolia.js — Demonstrasi di jaringan uji (fase 8): isi dan urutan sesuai Bab III 3.6.3.
 *
 * Satu fungsi, runSepolia(), menjalankan seluruh demonstrasi pada jaringan APA PUN yang diberikan lewat `provider`:
 *   - di Sepolia sungguhan (dipanggil oleh scripts/fase8-sepolia.js dengan dompet dari .env),
 *   - di Hardhat lokal (dipanggil oleh test/fase8-sepolia.test.js dan scripts/fase8-lokal.js), supaya kode
 *     yang sama teruji penuh tanpa menyentuh Sepolia.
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
 * PRINSIP PEMBUKTIAN: setiap langkah menampilkan data MENTAH yang dapat diperiksa siapa saja (isi storage,
 * data transaksi, log, tanda tangan) dan hasil HITUNG ULANG yang independen (hash transaksi, alamat kontrak,
 * hash kode, root dari lintasan, C dari atributnya), lalu membandingkannya. Baris yang menjorok adalah bukti;
 * baris yang tidak menjorok adalah ringkasan. Nilai "sama: true/false" selalu hasil perbandingan nyata.
 *
 * Latensi jaringan sengaja TIDAK dicatat sebagai metrik (Bab III 3.6.3): sangat dipengaruhi kondisi jaringan.
 * s dan h TIDAK pernah dicetak. Kunci privat tidak pernah masuk ke berkas ini.
 */

const { Wallet, formatEther, verifyMessage, id } = require("ethers"); // dompet acak verifier, pemformat ETH, pemulih penanda tangan pesan, keccak256 teks
const common = require("../common"); // fondasi: ctx, alamat→bilangan, DID, VC, bukti, pohon
const { toSolidityProof, verifyProofOffChain } = require("../common/zk"); // format bukti untuk kontrak dan verifikasi lokal
const { Issuer } = require("../issuer/Issuer"); // aktor issuer
const { startIssuerServer } = require("../issuer/server"); // layanan lintasan HTTP issuer
const { HolderWallet, requestMessage } = require("../holder/HolderWallet"); // aktor holder dan teks permintaan yang ditandatangani verifier
const { Verifier } = require("../verifier/Verifier"); // aktor verifier
const { deployRevocationSystem, verifierArtifact, registryArtifact } = require("../chain/contracts"); // pemasangan Verifier + Registry dan hasil kompilasinya
const { gasIntrinsik, bacaState, hex64 } = require("../chain/inspeksi"); // gas dasar transaksi, pembaca storage mentah, format 64 heksa
const { tungguBlok, ambilReceipt, cariDiTransaksi } = require("../chain/sepolia"); // alat jaringan
const { pendek, periksaTransaksi, alamatDeployHitung, bandingkanKode, periksaEthCall, dekodeRootUpdated } = require("../chain/bukti"); // pemeriksa asal-usul data
const { bongkarJws, periksaEs256kNode, hashPenandatanganan } = require("../../scripts/lib/replika-vc"); // pembongkar VC dan pemeriksa tanda tangan independen (node:crypto)
const { evaluasi } = require("../../scripts/lib/replika-sirkuit"); // penghitung ulang lintasan menuju root (aturan sirkuit)
const { circuitPaths } = require("../common/paths"); // lokasi verification key
const fs = require("fs"); // membaca verification key
const { SAMPLE_SUBJECTS } = require("./system"); // atribut contoh ijazah dan sertifikat (fiktif)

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
  const baris = (nama, isi) => cetak(`   ${nama.padEnd(44)} ${isi}`); // satu pasang nama–isi (ringkasan)
  const rinci = (nama, isi) => cetak(`      ${nama.padEnd(41)} ${isi}`); // satu BUKTI (menjorok): data mentah atau hasil hitung ulang
  const langkahV = (d) => d.steps.forEach((s) => baris(s.step, `${s.ok ? "lolos" : "GAGAL"}  ${s.detail}`)); // catatan langkah verifier
  const { deployer, universitas: w1, lpk: w2 } = dompet; // tiga dompet
  const { chainId } = await provider.getNetwork(); // nomor jaringan
  const hasil = { rahasia: [], verifikasi: [] }; // hasil; `rahasia` hanya untuk tes
  const cek = []; // semua perbandingan bukti: { nama, cocok } (dirangkum di akhir)
  const bandingkan = (nama, cocok) => { cek.push({ nama, cocok: Boolean(cocok) }); return Boolean(cocok); }; // mencatat satu perbandingan
  const transaksi = []; // semua transaksi demonstrasi (label, hash, blok, gas, biaya)
  let blokTerakhir = 0; // blok terbaru milik demonstrasi (pembacaan menunggu sampai blok ini)

  /** Mencatat satu transaksi dan MENAMPILKAN bukti mentahnya (hash dihitung ulang, pengirim dipulihkan dari tanda tangan). */
  const catat = async (label, hash) => { // mencatat satu transaksi
    const t = await periksaTransaksi(provider, hash, ambilReceipt); // data mentah + hitung ulang
    blokTerakhir = Math.max(blokTerakhir, t.blok); // majukan penanda blok
    const rec = { // catatan satu transaksi (disimpan di hasil)
      label, // nama transaksi
      hash: t.hash, // hash (dicari di penjelajah blok)
      blok: t.blok, // nomor blok
      dari: t.pengirim, // pengirim
      status: t.status, // 1 = berhasil
      gasUsed: t.gasUsed, // gas terpakai
      gasEksekusi: t.gasUsed - gasIntrinsik(t.data), // gas terpakai dikurangi gas dasar calldata (tidak bergantung byte nol)
      hargaGasWei: t.hargaGasWei, // harga gas efektif (wei)
      biayaWei: (BigInt(t.gasUsed) * BigInt(t.hargaGasWei)).toString(), // gasUsed × harga gas efektif (wei)
      selector: t.data.length >= 10 ? t.data.slice(0, 10) : "(kosong)", // 4 byte pertama data masukan
      panjangData: t.panjangData, // ukuran data masukan (byte)
      mentah: t, // seluruh data mentah (dipakai langkah pembuktian; tidak dicatat ke berkas hasil)
    };
    transaksi.push(rec); // simpan
    rinci("hash menurut node", t.hash); // hash dari node
    rinci("hash dihitung ulang dari isi bertanda tangan", `${t.hashHitung}   sama: ${tf(bandingkan(`hash transaksi ${label}`, t.hashHitung === t.hash))}`); // keccak256 serialisasi
    rinci("pengirim dipulihkan dari tanda tangan", `${t.pengirimPulih}   sama dengan pengirim: ${tf(bandingkan(`pengirim ${label}`, t.cocok))}`); // ECDSA recover
    rinci("nonce / tujuan / nilai (wei)", `${t.nonce} / ${t.kepada ?? "(buat kontrak)"} / ${t.nilaiWei}`); // isi transaksi
    rinci("data masukan", t.panjangData <= 40 ? `${t.panjangData} byte: ${t.data}` : `${t.panjangData} byte, diawali ${t.data.slice(0, 18)}…`); // data mentah (penuh bila pendek)
    rinci("blok / hash blok / status", `${t.blok} / ${pendek(t.hashBlok, 12, 8)} / ${t.status}   dibaca ulang sama: ${tf(bandingkan(`hash blok ${label}`, t.hashBlokSama))}`); // lokasi di blockchain
    rinci("gas terpakai / harga gas (wei)", `${t.gasUsed} / ${t.hargaGasWei}`); // biaya
    return rec; // kembalikan
  };
  const tautan = (rec) => (tautanTx ? `\n${" ".repeat(48)}${tautanTx(rec.hash)}` : ""); // tautan opsional di akhir baris
  const sinkron = () => tungguBlok(provider, blokTerakhir); // pastikan node sudah melaporkan blok terbaru sebelum membaca
  const nonceAktor = async (verifier) => Promise.all([deployer, w1, w2].map((w) => w.address).concat(verifier.address).map((a) => provider.getTransactionCount(a, "latest"))); // jumlah transaksi terkirim tiap aktor (jaringan publik punya blok dari pihak lain, jadi nomor blok tidak boleh dipakai)
  const sama = (x, y) => x.length === y.length && x.every((v, i) => v === y[i]); // dua daftar nonce sama?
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

  /** Membaca mentah storage Registry milik satu issuer (eth_getStorageAt) dan membandingkannya dengan nilai yang diharapkan. */
  const bukaStorage = async (registry, issuer, diharapkan, nama) => { // membaca root, prevRoot, epoch tanpa fungsi getter kontrak
    const s = await bacaState(provider, await registry.getAddress(), issuer.address); // tiga slot mentah
    rinci(`storage slot root[issuer] (${nama})`, `${pendek(s.slot.root, 12, 8)} → 0x${hex64(s.root)}`); // alamat slot dan isi 32 byte
    rinci(`storage slot prevRoot[issuer]`, `${pendek(s.slot.prevRoot, 12, 8)} → 0x${hex64(s.prevRoot)}`); // slot kedua
    rinci(`storage slot epoch[issuer]`, `${pendek(s.slot.epoch, 12, 8)} → ${s.epoch}`); // slot ketiga
    if (diharapkan) { // bandingkan dengan nilai yang dihitung issuer di komputernya
      rinci("root di storage = root hitungan issuer", `${tf(bandingkan(`root storage ${nama}`, s.root === BigInt(diharapkan.root)))}   prevRoot = 0x${pendek(hex64(diharapkan.prev), 10, 6)}: ${tf(bandingkan(`prevRoot storage ${nama}`, s.prevRoot === BigInt(diharapkan.prev)))}   epoch = ${diharapkan.epoch}: ${tf(bandingkan(`epoch storage ${nama}`, s.epoch === BigInt(diharapkan.epoch)))}`); // tiga perbandingan
    }
    return s; // nilai mentah
  };

  /** Menampilkan bukti satu transaksi updateRoot: selector, argumen, event, dan isi storage setelahnya. */
  const buktiUpdateRoot = async (rec, issuer, registry, epochDiharapkan, prevDiharapkan, nama) => { // bukti satu updateRoot
    const data = rec.mentah.data; // data masukan mentah
    const selectorHitung = id("updateRoot(uint256)").slice(0, 10); // keccak256 tanda tangan fungsi, 4 byte pertama
    rinci("selector di data / dihitung dari 'updateRoot(uint256)'", `${data.slice(0, 10)} / ${selectorHitung}   sama: ${tf(bandingkan(`selector ${nama}`, data.slice(0, 10) === selectorHitung))}`); // fungsi yang dipanggil
    rinci("argumen (root) di data / root hitungan issuer", `0x${data.slice(10)} / 0x${hex64(issuer.tree.root)}   sama: ${tf(bandingkan(`argumen ${nama}`, data.slice(10) === hex64(issuer.tree.root)))}`); // 32 byte argumen = root
    const log = rec.mentah.logs[0]; // event pertama (RootUpdated)
    const ev = dekodeRootUpdated(log, issuer.address); // dekode mentah
    rinci("event: topik0 / dihitung dari 'RootUpdated(...)'", `${pendek(log.topik[0], 12, 8)} / ${pendek(ev.topik0Hitung, 12, 8)}   sama: ${tf(bandingkan(`topik event ${nama}`, ev.topik0Cocok))}`); // jenis event
    rinci("event: issuer (topik1) / pemancar", `${ev.issuer} sama dengan issuer: ${tf(bandingkan(`issuer event ${nama}`, ev.issuerCocok))} / ${ev.alamatPemancar === (await registry.getAddress()) ? "Registry" : "BUKAN Registry"}`); // siapa dan dari kontrak mana
    rinci("event: data (epoch, root)", `${ev.epoch}, 0x${hex64(ev.root)}   root sama dengan argumen: ${tf(bandingkan(`root event ${nama}`, ev.root === BigInt(issuer.tree.root)))}`); // isi event
    await bukaStorage(registry, issuer, { root: issuer.tree.root, prev: prevDiharapkan, epoch: epochDiharapkan }, nama); // storage mentah
  };

  /* ===== 0. Jaringan dan dana ===== */
  judul("0. Jaringan dan dana"); // judul
  const saldo = async (w) => provider.getBalance(w.address); // saldo satu dompet
  const chainIdMentah = await provider.send("eth_chainId", []); // jawaban mentah node
  const blokAkhir = await provider.getBlock("latest"); // blok terbaru
  const blokInduk = await provider.getBlock(blokAkhir.number - 1 >= 0 ? blokAkhir.number - 1 : 0); // blok sebelumnya
  baris("chainId", `${chainId}   jawaban mentah eth_chainId: ${chainIdMentah}`); // identitas jaringan
  rinci("blok terbaru / hash", `${blokAkhir.number} / ${blokAkhir.hash}`); // blok terbaru
  rinci("parentHash blok terbaru = hash blok sebelumnya", blokAkhir.number === 0 ? "(blok pertama)" : `${pendek(blokAkhir.parentHash, 12, 8)} = ${pendek(blokInduk.hash, 12, 8)}   sama: ${tf(bandingkan("rantai blok", blokAkhir.parentHash === blokInduk.hash))}`); // blok saling terkait
  baris("deployer", `${deployer.address}   ${await saldo(deployer)} wei (${formatEther(await saldo(deployer))} ETH)`); // pemasang kontrak
  baris("issuer 1 (ijazah)", `${w1.address}   ${await saldo(w1)} wei`); // issuer 1
  baris("issuer 2 (sertifikat)", `${w2.address}   ${await saldo(w2)} wei`); // issuer 2
  const kodeDid = await provider.getCode(alamatRegistriDid); // kode di alamat registri did:ethr
  baris("registri did:ethr", `${alamatRegistriDid}   kode ${(kodeDid.length - 2) / 2} byte, hash ${pendek(id(kodeDid), 12, 8)}`); // ada kodenya?
  await aksi("Deployer", "Issuer 1 dan 2", `mengirim ETH uji agar saldo tiap issuer minimal ${formatEther(danaIssuerWei)} ETH (issuer membayar gas updateRoot sendiri)`); // jeda
  hasil.pendanaan = []; // catatan pendanaan
  for (const [nama, w] of [["issuer 1", w1], ["issuer 2", w2]]) { // tiap issuer
    const ada = await saldo(w); // saldo sekarang
    if (ada >= danaIssuerWei) { baris(`pendanaan ${nama}`, `saldo ${ada} wei sudah cukup, tidak ada transfer`); continue; } // tidak perlu
    const tx = await deployer.sendTransaction({ to: w.address, value: danaIssuerWei - ada }); // TRANSAKSI: kirim kekurangan saldo
    const rec = await catat(`pendanaan ${nama}`, (await tx.wait()).hash); // tunggu masuk blok lalu catat
    hasil.pendanaan.push(rec.hash); // simpan hash
    await sinkron(); // tunggu node menyusul
    const sesudah = await saldo(w); // saldo setelah transfer
    baris(`pendanaan ${nama}`, `saldo ${ada} → ${sesudah} wei   selisih ${sesudah - ada} = nilai transaksi ${danaIssuerWei - ada}: ${tf(bandingkan(`saldo ${nama}`, sesudah - ada === danaIssuerWei - ada))}${tautan(rec)}`); // saldo benar-benar bertambah sebesar nilai transaksi
  }
  await sinkron(); // tunggu node menyusul

  /* ===== 1. Pemasangan kontrak ===== */
  judul("1. Pemasangan Groth16Verifier dan RevocationRegistry"); // judul
  await aksi("Deployer", "Jaringan", `mengirim dua transaksi pembuatan kontrak: Groth16Verifier_d${depth}, lalu RevocationRegistry(alamat Verifier)`); // jeda
  const { registry, verifier: kontrakVerifier, txHashes } = await deployRevocationSystem(deployer, depth); // dua transaksi deploy
  baris("transaksi deploy Groth16Verifier", `gas dan data mentah di bawah`); // judul bukti
  const recV = await catat(`deploy Groth16Verifier_d${depth}`, txHashes[0]); // catat Verifier
  baris("transaksi deploy RevocationRegistry", `data masukan = kode pembuat kontrak + alamat Verifier sebagai argumen konstruktor`); // judul bukti
  const recR = await catat("deploy RevocationRegistry", txHashes[1]); // catat Registry
  const alamatRegistry = await registry.getAddress(); // alamat Registry
  const alamatVerifier = await kontrakVerifier.getAddress(); // alamat Verifier
  await sinkron(); // tunggu node menyusul
  for (const [nama, rec, alamat] of [["Groth16Verifier", recV, alamatVerifier], ["RevocationRegistry", recR, alamatRegistry]]) { // alamat dihitung ulang
    const a = alamatDeployHitung(rec.mentah.pengirim, rec.mentah.nonce, rec.mentah.alamatKontrak); // hitung alamat dari (pengirim, nonce)
    baris(`${nama}`, `${alamat}   blok ${rec.blok}   gas ${rec.gasUsed}${tautan(rec)}`); // alamat dan lokasi
    rinci("alamat dihitung dari keccak256(rlp[pengirim, nonce])", `${a.hitung}   sama dengan receipt: ${tf(bandingkan(`alamat ${nama}`, a.cocok && a.hitung.toLowerCase() === alamat.toLowerCase()))}`); // aturan CREATE
  }
  const vkey = JSON.parse(fs.readFileSync(circuitPaths(depth).vkey, "utf8")); // verification key hasil trusted setup
  const alphaX = BigInt(vkey.vk_alpha_1[0]).toString(16).padStart(64, "0"); // koordinat x titik alpha pada verification key
  const kV = bandingkanKode(await provider.getCode(alamatVerifier), verifierArtifact(depth).deployedBytecode, { "alpha_x dari verification_key.json": alphaX }); // kode Verifier di jaringan vs hasil kompilasi
  rinci("kode Verifier: hash di jaringan / hasil kompilasi", `${pendek(kV.hashJaringan, 14, 8)} / ${pendek(kV.hashArtefak, 14, 8)}   ${kV.panjangJaringan} byte   sama: ${tf(bandingkan("kode Verifier", kV.samaPersis))}`); // kode yang berjalan = kode yang dikompilasi
  rinci("kode Verifier memuat alpha_x dari verification_key.json", `0x${alphaX.slice(0, 16)}…   ${tf(bandingkan("vkey tertanam di Verifier", kV.memuat["alpha_x dari verification_key.json"]))}   (kunci verifikasi hasil trusted setup tertanam di kontrak)`); // hubungan ke trusted setup
  const kR = bandingkanKode(await provider.getCode(alamatRegistry), registryArtifact().deployedBytecode, { "alamat Verifier (immutable)": alamatVerifier.slice(2) }); // kode Registry
  rinci("kode Registry: panjang di jaringan / hasil kompilasi", `${kR.panjangJaringan} / ${kR.panjangArtefak} byte   sama: ${tf(bandingkan("panjang kode Registry", kR.panjangJaringan === kR.panjangArtefak))}   (hash berbeda karena alamat Verifier disisipkan)`); // panjang sama
  rinci("kode Registry memuat alamat Verifier", `${alamatVerifier}   ${tf(bandingkan("Registry memuat alamat Verifier", kR.memuat["alamat Verifier (immutable)"]))}`); // nilai immutable tertanam
  const verifierDiKontrak = await periksaEthCall(provider, registry, "verifier", []); // eth_call verifier() secara mentah
  rinci("eth_call verifier(): jawaban mentah", `${verifierDiKontrak.kembali}   = alamat Verifier: ${tf(bandingkan("verifier() = Verifier", `0x${verifierDiKontrak.kembali.slice(26)}`.toLowerCase() === alamatVerifier.toLowerCase()))}`); // 32 byte berisi alamat
  hasil.alamat = { deployer: deployer.address, universitas: w1.address, lpk: w2.address, registry: alamatRegistry, verifier: alamatVerifier, registriDid: alamatRegistriDid }; // alamat publik

  /* ===== 2. Issuer dan root genesis ===== */
  judul("2. Dua issuer membuat pohon dan memublikasikan root genesis"); // judul
  await aksi("Issuer 1 dan 2", "Registry", "membuat pohon pencabutan (dengan daun genesis) lalu TRANSAKSI updateRoot(root genesis) → epoch 1"); // jeda
  const resolver = common.createDidResolver({ provider, chainId, registryAddress: alamatRegistriDid }); // resolver did:ethr (membaca registri ERC-1056)
  const uni = await Issuer.create({ name: "Universitas Nusantara (fiktif)", schemaId: 1, wallet: w1, registry, depth, chainId }); // issuer 1 + updateRoot
  const lpk = await Issuer.create({ name: "Lembaga Pelatihan Digital (fiktif)", schemaId: 2, wallet: w2, registry, depth, chainId }); // issuer 2 + updateRoot
  const pohonBaru = await common.RevocationTree.create(depth); // pohon kosong baru, dibuat terpisah untuk menghitung ulang root genesis
  for (const [nama, i, hash] of [["issuer 1", uni, uni.history[0].txHash], ["issuer 2", lpk, lpk.history[0].txHash]]) { // tiap issuer
    baris(`${nama}: ${i.name.split(" (")[0]}`, `${i.address}`); // issuer
    const rec = await catat(`updateRoot ${nama}, epoch 1 (genesis)`, hash); // catat transaksi dan tampilkan bukti transaksi
    await sinkron(); // tunggu node menyusul
    baris("   root genesis", `0x${hex64(i.tree.root)}   gas ${rec.gasUsed}   blok ${rec.blok}${tautan(rec)}`); // root yang dipublikasikan
    rinci("root genesis dihitung ulang dari pohon kosong baru", `0x${hex64(pohonBaru.root)}   sama: ${tf(bandingkan(`root genesis ${nama}`, pohonBaru.root === i.tree.root))}`); // penghitungan independen
    await buktiUpdateRoot(rec, i, registry, 1, 0n, `${nama} epoch 1`); // selector, argumen, event, storage
    const kunci = await common.resolveIssuerKey(resolver, i.did); // resolusi DID lewat registri did:ethr di jaringan
    rinci("DID → kunci publik → alamat (resolusi di jaringan)", `${kunci.address}   sama dengan alamat issuer: ${tf(bandingkan(`DID ${nama}`, kunci.address.toLowerCase() === i.address.toLowerCase()))}`); // DID menunjuk issuer yang sama
  }
  const rootEpoch1 = uni.tree.root; // root issuer 1 pada epoch 1 (dipakai langkah 5 dan 6)
  const servers = [await startIssuerServer(uni), await startIssuerServer(lpk)]; // layanan lintasan HTTP (lokal di komputer peneliti)
  uni.url = servers[0].url; // alamat layanan issuer 1
  lpk.url = servers[1].url; // alamat layanan issuer 2
  baris("layanan lintasan issuer 1 / 2 (lokal)", `${uni.url} / ${lpk.url}   (berjalan di komputer ini, bukan di Sepolia)`); // layanan berjalan di komputer sendiri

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
    const nonceSebelum = await nonceAktor(verifier); // nonce deployer, issuer 1, issuer 2, verifier sebelum penerbitan
    const ijazahA = await issueTo(andi, uni, SAMPLE_SUBJECTS.ijazah(andi.name)); // ijazah A (tetap sah)
    const ijazahB = await issueTo(andi, uni, { ...SAMPLE_SUBJECTS.ijazah(andi.name), programStudi: "Teknik Informatika", gelar: "S.Kom.", nomorIjazah: "FIK/2026/000002" }); // ijazah B (akan dicabut)
    await aksi("Holder → Issuer 2 → Holder", "(di luar blockchain)", "Sari mengirim h; issuer 2 menerbitkan satu sertifikat pelatihan (berlaku s.d. 2027-10-01)"); // jeda
    const sertifikat = await issueTo(sari, lpk, SAMPLE_SUBJECTS.sertifikat(sari.name), "2027-10-01T23:59:59Z"); // sertifikat

    /** Bukti satu VC: isi JWS, tanda tangan diperiksa independen dengan kunci dari DID, dan C dihitung ulang dari atributnya. */
    const buktiVC = async (nama, cred, issuer) => { // membongkar dan memeriksa satu VC
      const jws = bongkarJws(cred.vcJwt); // pecah header, isi, tanda tangan
      const kunci = await common.resolveIssuerKey(resolver, jws.payload.issuer); // resolusi DID penanda tangan di jaringan
      const sahIndependen = periksaEs256kNode(cred.vcJwt, kunci.jwk); // ECDSA secp256k1 atas SHA-256, dengan node:crypto (bukan pustaka jose)
      const Cdihitung = await common.computeCommitment({ credId: cred.credId, issuerId: common.addressToField(issuer.address), schemaId: BigInt(cred.vc.credentialStatus.schemaId), h: cred.h }); // C dihitung ulang dari credId, issuerId, schemaId, h
      baris(nama, `VC ${cred.vcJwt.length} karakter, jenis ${cred.vc.type[1]}`); // ringkasan
      rinci("header JWS", JSON.stringify(jws.header)); // alg, typ, kid
      rinci("issuer di VC", jws.payload.issuer); // DID penerbit
      rinci("SHA-256 atas 'header.isi' (yang ditandatangani)", hashPenandatanganan(cred.vcJwt)); // ringkasan pesan
      rinci("tanda tangan: r (32 byte) / s (32 byte)", `${pendek("0x" + jws.r, 12, 8)} / ${pendek("0x" + jws.s, 12, 8)}   panjang ${jws.sigBytes} byte`); // ECDSA
      rinci("kunci publik dari DID → alamat", `${kunci.address}   sama dengan alamat issuer: ${tf(bandingkan(`kunci DID ${nama}`, kunci.address.toLowerCase() === issuer.address.toLowerCase()))}`); // DID → issuer
      rinci("tanda tangan diperiksa ulang (node:crypto)", `${tf(bandingkan(`tanda tangan ${nama}`, sahIndependen))}`); // pemeriksaan independen
      rinci("C di VC", cred.vc.credentialStatus.commitment); // C penuh
      rinci("C dihitung ulang (credId, issuerId, schemaId, h)", `${Cdihitung}   sama: ${tf(bandingkan(`C ${nama}`, Cdihitung.toString() === cred.vc.credentialStatus.commitment))}`); // C dari atribut
      rinci("credentialStatus.registry = Registry yang dipasang", `${cred.vc.credentialStatus.registry}   sama: ${tf(bandingkan(`registry di VC ${nama}`, cred.vc.credentialStatus.registry.toLowerCase() === alamatRegistry.toLowerCase()))}`); // VC menunjuk Registry yang baru dipasang
    };
    await buktiVC("ijazah A", ijazahA, uni); // bukti VC A
    await buktiVC("ijazah B", ijazahB, uni); // bukti VC B
    await buktiVC("sertifikat", sertifikat, lpk); // bukti VC sertifikat
    const nonceSesudah = await nonceAktor(verifier); // nonce setelah penerbitan
    hasil.penerbitanTanpaTransaksi = sama(nonceSebelum, nonceSesudah); // untuk tes
    baris("nonce [deployer, issuer 1, issuer 2, verifier] sebelum / sesudah penerbitan", `[${nonceSebelum}] / [${nonceSesudah}]   tidak ada transaksi dari aktor: ${tf(hasil.penerbitanTanpaTransaksi)}`); // penerbitan di luar blockchain
    await aksi("Holder", "Issuer 1 dan 2 (HTTP lokal)", "POST /path {C, h} untuk tiap kredensial (lintasan non-inklusi epoch 1)"); // jeda
    await andi.syncPaths(); // lintasan ijazah A dan B
    await sari.syncPaths(); // lintasan sertifikat

    /** Bukti satu lintasan: root dihitung ulang dari siblings lalu dibandingkan dengan root yang tersimpan di Registry. */
    const buktiLintasan = async (nama, cred, issuer) => { // menghitung ulang root dari lintasan
      const ev = await evaluasi({ C: cred.C, root: BigInt(cred.path.root), ctx: 0n, credId: cred.credId, issuerId: common.addressToField(issuer.address), schemaId: cred.schemaId, s: cred.s, siblings: cred.path.siblings.map(BigInt), oldKey: BigInt(cred.path.oldKey), oldValue: BigInt(cred.path.oldValue), isOld0: BigInt(cred.path.isOld0) }); // hitung ulang aturan sirkuit
      const st = await bacaState(provider, alamatRegistry, issuer.address); // root di storage Registry (mentah)
      rinci(`lintasan ${nama}: sibling bukan nol / tingkat ujung / isOld0`, `${cred.path.siblings.filter((x) => x !== "0").length} dari ${cred.path.siblings.length} / ${ev.panjang} / ${cred.path.isOld0}`); // bentuk lintasan
      rinci("nilai ujung = Poseidon(oldKey, oldValue, 1)", `0x${hex64(ev.ujung)}   (daun lain di ujung lintasan; isOld0 = ${cred.path.isOld0})`); // hash daun ujung
      rinci("naik ke akar: jumlah tingkat / root dihitung ulang", `${ev.langkah.length} / 0x${hex64(ev.rootPrime)}${ev.langkah.length === 0 ? "   (pohon baru berisi satu daun, jadi root = nilai ujung)" : ""}`); // root′
      rinci("root di storage Registry (eth_getStorageAt)", `0x${hex64(st.root)}   sama: ${tf(bandingkan(`lintasan ${nama} → root storage`, ev.rootPrime === st.root))}`); // root′ = root on-chain
      rinci("C dihitung ulang dari rahasia = C", `${tf(bandingkan(`aturan C ${nama}`, ev.aturan1))}   (nilai h dan s tidak ditampilkan)`); // aturan 1
    };
    await buktiLintasan("ijazah A", ijazahA, uni); // bukti lintasan A
    await buktiLintasan("sertifikat", sertifikat, lpk); // bukti lintasan sertifikat
    const logU = uni.log.slice(-2); // dua catatan terakhir layanan issuer 1
    rinci("log layanan issuer 1 (dua terakhir; tanpa C dan h)", JSON.stringify(logU.map((e) => `${e.method} ${e.endpoint} ${e.status}`))); // catatan asli server

    /* ===== 4. Verifikasi kredensial sah (epoch 1) ===== */
    judul("4. Verifikasi kredensial sah melalui eth_call (epoch 1)"); // judul
    await aksi("Holder (Andi)", "(lokal)", "membuat dua bukti ijazah (A dan B) dengan root epoch 1, DISIMPAN dulu untuk langkah 7"); // jeda
    const buktiALama = await sesi(andi, ijazahA, verifier); // bukti sah epoch 1, belum diperiksa
    const buktiBLama = await sesi(andi, ijazahB, verifier); // bukti sah epoch 1, belum diperiksa
    baris("root kedua bukti lama", `0x${hex64(buktiALama.presentation.root)}   = root epoch 1 issuer 1: ${tf(BigInt(buktiALama.presentation.root) === rootEpoch1 && BigInt(buktiBLama.presentation.root) === rootEpoch1)}`); // root yang dipakai
    await aksi("Holder (Sari)", "Verifier", "bukti sertifikat dengan root epoch 1 issuer 2; verifier memanggil Registry.check() lewat eth_call"); // jeda
    await sinkron(); // tunggu node menyusul
    const nonceSblV = await nonceAktor(verifier); // nonce semua aktor sebelum verifikasi
    const sS = await sesi(sari, sertifikat, verifier); // sesi sertifikat

    /** Bukti satu sesi: tanda tangan permintaan, ctx dihitung ulang, public signal, dan eth_call mentah. */
    const buktiSesiVerifikasi = async (nama, s, cred, issuer) => { // bukti asal-usul satu sesi verifikasi
      const pulih = verifyMessage(requestMessage(s.req.nonce, s.req.verifierId), s.req.signature); // pemulihan penanda tangan permintaan
      const ctxHitung = await common.poseidonHash([BigInt(s.req.nonce), common.addressToField(s.req.verifierId)]); // ctx dihitung ulang: Poseidon(nonce, verifierId)
      const C = BigInt(cred.vc.credentialStatus.commitment); // C dari VC
      const root = BigInt(s.presentation.root); // root dari presentasi
      const { a, b, c } = toSolidityProof(s.presentation.proof); // bukti dalam format kontrak
      const ec = await periksaEthCall(provider, registry, "check", [issuer.address, a, b, c, C, root, s.ctx], { C, root, ctx: s.ctx }); // eth_call mentah
      baris(`bukti sesi: ${nama}`, `permintaan verifier ${verifier.address}`); // ringkasan
      rinci("tanda tangan permintaan → penanda tangan", `${pulih}   sama dengan verifier: ${tf(bandingkan(`permintaan ${nama}`, pulih.toLowerCase() === verifier.address.toLowerCase()))}`); // permintaan asli dari verifier
      rinci("ctx = Poseidon(nonce, verifierId) dihitung ulang", `${ctxHitung}   sama dengan ctx sesi: ${tf(bandingkan(`ctx ${nama}`, ctxHitung === s.ctx))}`); // ctx independen
      rinci("public signal [C, root, ctx]", `[${pendek(C, 10, 6)}, ${pendek(root, 10, 6)}, ${pendek(s.ctx, 10, 6)}]`); // tiga masukan publik
      rinci("bukti Groth16: titik A / B / C", `${a.length} / ${b.length}×${b[0].length} / ${c.length} bilangan 256-bit   (256 byte)`); // bentuk bukti
      rinci("fungsi check: selector di data / dihitung", `${ec.selector} / ${ec.selectorHitung}   ${ec.tandaTangan.slice(0, 18)}…   sama: ${tf(bandingkan(`selector check ${nama}`, ec.selector === ec.selectorHitung))}`); // fungsi yang dipanggil
      rinci("data eth_call / C, root, ctx tampak di data", `${ec.panjangByte} byte / ${tf(ec.memuat.C)}, ${tf(ec.memuat.root)}, ${tf(ec.memuat.ctx)}`); // masukan sungguh dikirim
      rinci("jawaban mentah eth_call", `${ec.kembali}   (${ec.hasil ? "benar" : "salah"})`); // 32 byte
      return ec; // hasil eth_call
    };
    const dS = await verifier.verifyPresentation(sS.presentation, { nonce: sS.req.nonce, mode: "eth_call" }); // verifikasi lewat eth_call
    langkahV(dS); // catatan langkah
    const ecS = await buktiSesiVerifikasi("sertifikat", sS, sertifikat, lpk); // bukti sesi
    const { a, b, c } = toSolidityProof(sS.presentation.proof); // bukti dalam format kontrak
    const Cs = BigInt(sertifikat.vc.credentialStatus.commitment); // commitment sertifikat
    const offS = await verifyProofOffChain(depth, sS.presentation.proof, [Cs.toString(), sS.presentation.root, sS.ctx.toString()]); // jalur off-chain untuk bukti yang sama
    const gasCheck = Number(await registry.check.estimateGas(lpk.address, a, b, c, Cs, BigInt(sS.presentation.root), sS.ctx)); // estimateGas check() di jaringan ini
    baris("keputusan sertifikat (eth_call)", dS.accepted ? "DITERIMA" : "DITOLAK"); // hasil
    rinci("verifikasi off-chain (snarkjs, verification_key.json)", `${offS ? "sah" : "tidak sah"}   sama dengan eth_call: ${tf(bandingkan("dua jalur verifikasi", offS === dS.accepted && offS === ecS.hasil))}`); // dua jalur sama
    rinci("estimateGas check()", `${gasCheck}   (Hardhat lokal fase 7: 235979; tidak dibayar)`); // gas verifikasi on-chain
    const nonceVerifier = await provider.getTransactionCount(verifier.address); // jumlah transaksi yang pernah dikirim verifier
    rinci("verifier: nonce / saldo (wei)", `${nonceVerifier} / ${await provider.getBalance(verifier.address)}   (tidak pernah mengirim transaksi: ${tf(bandingkan("verifier tanpa transaksi", nonceVerifier === 0))})`); // bukti verifier tidak punya jejak
    const nonceSslV = await nonceAktor(verifier); // nonce setelah verifikasi
    hasil.verifikasiTanpaTransaksi = sama(nonceSblV, nonceSslV); // untuk tes
    baris("nonce [deployer, issuer 1, issuer 2, verifier] sebelum / sesudah verifikasi", `[${nonceSblV}] / [${nonceSslV}]   tidak ada transaksi dari aktor: ${tf(hasil.verifikasiTanpaTransaksi)}`); // eth_call tidak membuat transaksi
    hasil.verifikasi.push({ nama: "sertifikat, epoch 1", jalur: "eth_call", diterima: dS.accepted, langkahGagal: dS.steps.find((s) => !s.ok)?.step ?? null }); // catat
    hasil.sertifikatEpoch1 = dS.accepted; // untuk tes
    hasil.duaJalurSama = offS === dS.accepted && offS === ecS.hasil; // untuk tes
    hasil.gasCheck = gasCheck; // untuk catatan
    const sA = await sesi(andi, ijazahA, verifier); // sesi ijazah A
    const dA = await verifier.verifyPresentation(sA.presentation, { nonce: sA.req.nonce, mode: "eth_call" }); // verifikasi
    langkahV(dA); // catatan langkah
    await buktiSesiVerifikasi("ijazah A", sA, ijazahA, uni); // bukti sesi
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
    baris("pencabutan di transaksi", `${e2.revokedCount}   gas ${rec2.gasUsed}   blok ${rec2.blok}${tautan(rec2)}`); // satu pencabutan, satu transaksi
    await buktiUpdateRoot(rec2, uni, registry, 2, rootEpoch1, "issuer 1 epoch 2"); // selector, argumen, event, storage
    rinci("root epoch 1 → epoch 2", `0x${hex64(rootEpoch1)} → 0x${hex64(rootE2)}   berubah: ${tf(bandingkan("root berubah karena pencabutan", rootEpoch1 !== rootE2))}`); // pohon memang berubah
    const adaB = await uni.tree.isRevoked(ijazahB.C); // apakah C ijazah B ada di pohon
    const adaA = await uni.tree.isRevoked(ijazahA.C); // apakah C ijazah A ada di pohon
    rinci("pohon issuer: C ijazah B ada? / C ijazah A ada?", `${tf(adaB)} / ${tf(adaA)}   sesuai harapan (true / false): ${tf(bandingkan("isi pohon setelah pencabutan", adaB && !adaA))}`); // B ada di pohon, A tidak
    const vE2 = await periksaEthCall(provider, registry, "isValidRoot", [uni.address, rootEpoch1]); // eth_call isValidRoot(root epoch 1)
    rinci("eth_call isValidRoot(issuer, root epoch 1)", `${vE2.selector} + 64 byte argumen → jawaban mentah ${vE2.kembali}   (masa toleransi W = 2: root epoch 1 masih sah)`); // jawaban mentah
    await aksi("Holder (Andi)", "Issuer 1 (HTTP lokal)", "POST /path untuk ijazah A dan B setelah root epoch 2"); // jeda
    await andi.syncPaths(); // sinkron lintasan
    const respB = await fetch(`${uni.url}/path`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ C: String(ijazahB.C), h: String(ijazahB.h) }) }); // permintaan mentah untuk ijazah B (h tidak dicetak)
    const bodyB = await respB.text(); // isi jawaban mentah
    rinci("POST /path ijazah B: status / isi jawaban mentah", `${respB.status} / ${bodyB}`); // jawaban asli issuer
    rinci("POST /path ijazah A: epoch lintasan di wallet", `${ijazahA.pathEpoch}   revoked: ${ijazahA.revoked}`); // A tetap sah
    rinci("wallet Andi untuk ijazah B: revoked / lintasan", `${ijazahB.revoked} / ${ijazahB.path}`); // B dicabut
    hasil.toleransiEpoch2 = vE2.hasil; // untuk tes

    /* ===== 6. Hari ketiga ===== */
    judul("6. Hari ketiga tanpa pencabutan: updateRoot epoch 3"); // judul
    await aksi("Issuer 1", "Registry", "publishRoot tanpa pencabutan (batch harian tetap dikirim): TRANSAKSI updateRoot → epoch 3"); // jeda
    const e3 = await uni.publishRoot(); // TRANSAKSI updateRoot
    const rec3 = await catat("updateRoot issuer 1, epoch 3 (tanpa pencabutan)", e3.txHash); // catat
    await sinkron(); // tunggu node menyusul
    baris("gas / blok", `gas ${rec3.gasUsed}   blok ${rec3.blok}${tautan(rec3)}`); // gas dan lokasi
    await buktiUpdateRoot(rec3, uni, registry, 3, rootE2, "issuer 1 epoch 3"); // selector, argumen, event, storage
    const v1 = await periksaEthCall(provider, registry, "isValidRoot", [uni.address, rootEpoch1]); // root epoch 1
    const v2 = await periksaEthCall(provider, registry, "isValidRoot", [uni.address, rootE2]); // root epoch 2
    rinci("eth_call isValidRoot(root epoch 1): jawaban mentah", `${v1.kembali}   (root epoch 1 keluar dari jendela)`); // kedaluwarsa
    rinci("eth_call isValidRoot(root epoch 2): jawaban mentah", `${v2.kembali}   (masih dalam jendela)`); // epoch 2 masih sah
    hasil.kedaluwarsaEpoch3 = !v1.hasil && v2.hasil; // untuk tes
    await andi.syncPaths(); // lintasan epoch 3
    await buktiLintasan("ijazah A (epoch 3, pohon berisi daun B)", ijazahA, uni); // lintasan sungguhan: sekarang ada sibling bukan nol

    /* ===== 7. Verifikasi setelah pencabutan ===== */
    judul("7. Verifikasi melalui eth_call setelah epoch 3"); // judul
    const bukaAlasan = async (nama, presentation, issuer) => { // menunjukkan MENGAPA root ditolak: perbandingan dengan isi storage
      const st = await bacaState(provider, alamatRegistry, issuer.address); // root dan prevRoot di storage
      const r = BigInt(presentation.root); // root yang dipakai bukti
      rinci(`root bukti ${nama}`, `0x${hex64(r)}`); // root bukti
      rinci("root di storage / prevRoot di storage", `0x${hex64(st.root)} / 0x${hex64(st.prevRoot)}`); // dua root yang sah
      rinci("root bukti = root? / = prevRoot?", `${tf(r === st.root)} / ${tf(r === st.prevRoot)}   → di dalam jendela: ${tf(r === st.root || r === st.prevRoot)}`); // perbandingan nyata
      return r === st.root || r === st.prevRoot; // di dalam jendela?
    };
    await aksi("Holder (Andi)", "Verifier", "mengajukan bukti ijazah A yang dibuat di epoch 1 (root kedaluwarsa)"); // jeda
    const dAl = await verifier.verifyPresentation(buktiALama.presentation, { nonce: buktiALama.req.nonce, mode: "eth_call" }); // bukti lama
    langkahV(dAl); // catatan langkah
    const dalamA = await bukaAlasan("ijazah A (epoch 1)", buktiALama.presentation, uni); // alasan penolakan dari isi storage
    const { a: aA, b: bA, c: cA } = toSolidityProof(buktiALama.presentation.proof); // bukti dalam format kontrak
    const ecAl = await periksaEthCall(provider, registry, "check", [uni.address, aA, bA, cA, BigInt(ijazahA.vc.credentialStatus.commitment), BigInt(buktiALama.presentation.root), buktiALama.ctx]); // eth_call langsung ke Registry
    rinci("eth_call check() langsung: jawaban mentah", `${ecAl.kembali}   (salah karena root di luar jendela, bukan karena buktinya rusak)`); // jawaban mentah
    const offAl = await verifyProofOffChain(depth, buktiALama.presentation.proof, [ijazahA.vc.credentialStatus.commitment, buktiALama.presentation.root, buktiALama.ctx.toString()]); // buktinya sendiri sah?
    rinci("bukti itu sendiri diperiksa off-chain", `${offAl ? "sah" : "tidak sah"}   (buktinya benar; yang kedaluwarsa hanya rootnya)`); // bukti sah, root basi
    baris("keputusan bukti ijazah A (root epoch 1)", dAl.accepted ? "DITERIMA" : "DITOLAK"); // hasil
    hasil.verifikasi.push({ nama: "ijazah A, bukti dibuat epoch 1, diperiksa epoch 3", jalur: "eth_call", diterima: dAl.accepted, langkahGagal: dAl.steps.find((s) => !s.ok)?.step ?? null, alasan: dAl.steps.find((s) => !s.ok)?.detail ?? null }); // catat
    hasil.rootKedaluwarsaDitolak = !dAl.accepted && /di luar jendela/i.test(dAl.steps.at(-1).detail) && !dalamA && offAl && !ecAl.hasil; // untuk tes: root di luar jendela, bukti sendiri sah, kontrak menolak
    await aksi("Holder (Andi)", "Verifier", "mengajukan bukti ijazah B yang dibuat di epoch 1 SEBELUM dicabut"); // jeda
    const dBl = await verifier.verifyPresentation(buktiBLama.presentation, { nonce: buktiBLama.req.nonce, mode: "eth_call" }); // bukti lama ijazah dicabut
    langkahV(dBl); // catatan langkah
    await bukaAlasan("ijazah B (epoch 1)", buktiBLama.presentation, uni); // alasan penolakan
    baris("keputusan bukti ijazah B (root epoch 1)", dBl.accepted ? "DITERIMA" : "DITOLAK"); // hasil
    hasil.verifikasi.push({ nama: "ijazah B (dicabut), bukti dibuat epoch 1, diperiksa epoch 3", jalur: "eth_call", diterima: dBl.accepted, langkahGagal: dBl.steps.find((s) => !s.ok)?.step ?? null, alasan: dBl.steps.find((s) => !s.ok)?.detail ?? null }); // catat
    hasil.dicabutBuktiLamaDitolak = !dBl.accepted; // untuk tes
    await aksi("Holder (Andi)", "(lokal)", "mencoba membuat bukti BARU untuk ijazah B yang sudah dicabut"); // jeda
    let galatB = ""; // pesan galat
    try { await sesi(andi, ijazahB, verifier); } catch (e) { galatB = `${e.name}: ${e.message}`; } // harus gagal
    rinci("jawaban issuer untuk C ijazah B (HTTP)", `${respB.status} ${bodyB}   (tidak ada lintasan non-inklusi untuk C yang ada di pohon)`); // sumber penolakan
    rinci("pohon issuer: C ijazah B ada di pohon", `${tf(await uni.tree.isRevoked(ijazahB.C))}   → getNonInclusionWitness melempar galat:`); // alasan
    let galatPohon = ""; // galat dari pohon
    try { await uni.tree.getNonInclusionWitness(ijazahB.C); } catch (e) { galatPohon = e.message; } // pohon menolak membuat lintasan
    rinci("galat asli dari pohon", galatPohon || "(tidak ada galat: TIDAK diharapkan)"); // pesan galat asli
    baris("present(ijazah B)", galatB || "berhasil (TIDAK diharapkan)"); // galat asli wallet
    hasil.verifikasi.push({ nama: "ijazah B (dicabut), bukti baru", jalur: "tidak ada bukti", diterima: false, langkahGagal: "pembuatan bukti", alasan: galatB }); // catat
    hasil.dicabutTakBisaBukti = Boolean(galatB) && Boolean(galatPohon) && bodyB.includes("true"); // untuk tes
    await aksi("Holder", "Verifier", "bukti BARU (root epoch 3 issuer 1) untuk ijazah A dan bukti sertifikat; keduanya lewat eth_call"); // jeda
    await sinkron(); // tunggu node menyusul
    const sA3 = await sesi(andi, ijazahA, verifier); // bukti baru ijazah A
    const dA3 = await verifier.verifyPresentation(sA3.presentation, { nonce: sA3.req.nonce, mode: "eth_call" }); // verifikasi
    langkahV(dA3); // catatan langkah
    const ec3 = await buktiSesiVerifikasi("ijazah A, epoch 3", sA3, ijazahA, uni); // bukti sesi
    const dalam3 = await bukaAlasan("ijazah A (epoch 3)", sA3.presentation, uni); // root baru di dalam jendela
    const sS3 = await sesi(sari, sertifikat, verifier); // bukti baru sertifikat
    const dS3 = await verifier.verifyPresentation(sS3.presentation, { nonce: sS3.req.nonce, mode: "eth_call" }); // verifikasi
    baris("ijazah A, root epoch 3", dA3.accepted ? "DITERIMA" : "DITOLAK"); // hasil
    baris("sertifikat (issuer 2, root epoch 1)", dS3.accepted ? "DITERIMA" : "DITOLAK"); // hasil
    hasil.verifikasi.push({ nama: "ijazah A, bukti baru epoch 3", jalur: "eth_call", diterima: dA3.accepted, langkahGagal: dA3.steps.find((s) => !s.ok)?.step ?? null }); // catat
    hasil.verifikasi.push({ nama: "sertifikat, bukti baru", jalur: "eth_call", diterima: dS3.accepted, langkahGagal: dS3.steps.find((s) => !s.ok)?.step ?? null }); // catat
    hasil.sahEpoch3 = dA3.accepted && dS3.accepted && ec3.hasil && dalam3; // untuk tes: verifier, eth_call langsung, dan isi storage sepakat

    /* ===== 8. Isi blockchain ===== */
    judul("8. Isi transaksi demonstrasi: apa yang terlihat pengamat?"); // judul
    await aksi("Pengamat", "Blockchain", "membaca data masukan dan log setiap transaksi demonstrasi, mencari C, h, s, ctx, dan bukti"); // jeda
    await sinkron(); // tunggu node menyusul
    baris("daftar transaksi", `${transaksi.length} transaksi`); // judul tabel
    for (const t of transaksi) rinci(`${t.label}`, `data ${String(t.panjangData).padStart(5)} byte   selector ${t.selector}   blok ${t.blok}`); // ukuran data tiap transaksi
    const upd = transaksi.find((t) => t.label.startsWith("updateRoot")); // satu transaksi updateRoot sebagai contoh
    rinci(`seluruh data ${upd.label}`, upd.mentah.data); // 4 byte selector + 32 byte root, TIDAK ADA lagi
    const daftarCari = {}; // peta nama → nilai yang dicari
    [["C_ijazahA", ijazahA.C], ["C_ijazahB", ijazahB.C], ["C_sertifikat", sertifikat.C], ["h_ijazahA", ijazahA.h], ["h_ijazahB", ijazahB.h], ["h_sertifikat", sertifikat.h], ["s_ijazahA", ijazahA.s], ["s_ijazahB", ijazahB.s], ["s_sertifikat", sertifikat.s]].forEach(([k, v]) => { daftarCari[k] = BigInt(v); }); // C, h, s
    ctxSesi.forEach((v, i) => { daftarCari[`ctx_${i}`] = BigInt(v); }); // setiap ctx sesi
    buktiSesi.forEach((p, i) => { daftarCari[`bukti_${i}_pi_a`] = BigInt(p.pi_a[0]); daftarCari[`bukti_${i}_pi_c`] = BigInt(p.pi_c[0]); }); // titik-titik bukti
    const temu = await cariDiTransaksi(provider, transaksi.map((t) => t.hash), daftarCari); // jumlah kemunculan
    const total = Object.values(temu).reduce((x, y) => x + y, 0); // total kemunculan
    const kelompok = (awal) => Object.entries(temu).filter(([k]) => k.startsWith(awal)).reduce((x, [, v]) => x + v, 0); // jumlah kemunculan per kelompok
    baris("pola yang dicari di data dan log", `${Object.keys(daftarCari).length} nilai (nilai h dan s tidak ditampilkan)`); // cakupan
    for (const k of ["C_ijazahA", "C_ijazahB", "C_sertifikat"]) rinci(`mencari ${k} (64 heksa)`, `${hex64(daftarCari[k])}   ${temu[k]} kali`); // C dicari dengan bentuk heksadesimal penuh
    rinci(`mencari ctx_0 (64 heksa)`, `${hex64(daftarCari.ctx_0)}   ${temu.ctx_0} kali`); // contoh ctx
    rinci("jumlah kemunculan per kelompok", `C ${kelompok("C_")}, h ${kelompok("h_")}, s ${kelompok("s_")}, ctx ${kelompok("ctx_")}, bukti ${kelompok("bukti_")}   total ${total}`); // rangkuman
    const pengirim = [...new Set(transaksi.map((t) => t.dari.toLowerCase()))]; // pengirim unik
    const sah = new Set([deployer.address, w1.address, w2.address].map((x) => x.toLowerCase())); // pengirim yang diharapkan
    baris("pengirim transaksi", `${pengirim.length} alamat (pengirim pada tiap transaksi dipulihkan dari tanda tangannya di langkah sebelumnya)`); // pengirim terbukti
    for (const p of pengirim) rinci(`pengirim ${p}`, p === deployer.address.toLowerCase() ? "deployer" : p === w1.address.toLowerCase() ? "issuer 1" : p === w2.address.toLowerCase() ? "issuer 2" : "TIDAK DIKENAL"); // siapa
    rinci(`verifier ${verifier.address} mengirim transaksi?`, tf(pengirim.includes(verifier.address.toLowerCase()))); // verifier bukan pengirim
    const fungsi = {}; // jumlah per jenis transaksi
    for (const t of transaksi) { const k = t.label.startsWith("updateRoot") ? "updateRoot" : t.label.startsWith("deploy") ? "deploy" : "transfer ETH"; fungsi[k] = (fungsi[k] ?? 0) + 1; } // kelompokkan
    baris("transaksi per jenis", JSON.stringify(fungsi)); // isi
    baris("semua transaksi berhasil (status 1)?", tf(transaksi.every((t) => t.status === 1))); // tidak ada yang gagal
    const biayaTotal = transaksi.reduce((x, t) => x + BigInt(t.biayaWei), 0n); // jumlah biaya gas
    baris("biaya gas seluruh demonstrasi", `${biayaTotal} wei = ${formatEther(biayaTotal)} ETH   (hanya gambaran; harga gas jaringan berubah-ubah)`); // total biaya
    hasil.ledger = { kemunculan: total, pengirim, semuaPengirimSah: pengirim.every((x) => sah.has(x)), verifierMengirim: pengirim.includes(verifier.address.toLowerCase()), perJenis: fungsi }; // catat
    hasil.cDanCtxTidakDiChain = total === 0; // untuk tes
    hasil.holderVerifierTanpaTransaksi = hasil.ledger.semuaPengirimSah && !hasil.ledger.verifierMengirim; // untuk tes

    /* ===== Ringkasan ===== */
    cetak(`\n── Ringkasan ${"─".repeat(64)}`); // pemisah
    const updateRoot = transaksi.filter((t) => t.label.startsWith("updateRoot")); // empat transaksi updateRoot
    const gagalCek = cek.filter((x) => !x.cocok); // perbandingan bukti yang tidak cocok
    hasil.cekAsalUsul = { jumlah: cek.length, gagal: gagalCek.map((x) => x.nama) }; // catat
    const daftar = [ // [kode, teks, lolos?]; null = informasi
      ["Pasang", "Groth16Verifier dan Registry terpasang, Registry menunjuk Verifier", (await registry.verifier()).toLowerCase() === alamatVerifier.toLowerCase()],
      ["Terbit", "penerbitan satu ijazah dari issuer 1 dan satu sertifikat dari issuer 2 tanpa transaksi", hasil.penerbitanTanpaTransaksi],
      ["Sah", "kredensial sah diterima lewat eth_call (ijazah dan sertifikat)", hasil.ijazahEpoch1 && hasil.sertifikatEpoch1 && hasil.sahEpoch3],
      ["Jalur", "eth_call dan off-chain memberi hasil sama", hasil.duaJalurSama],
      ["Cabut", "ijazah dicabut: bukti baru tidak dapat dibuat, bukti lama ditolak", hasil.dicabutTakBisaBukti && hasil.dicabutBuktiLamaDitolak],
      ["Jendela", "root epoch 1 sah di epoch 2, kedaluwarsa di epoch 3; bukti root kedaluwarsa ditolak", hasil.toleransiEpoch2 && hasil.kedaluwarsaEpoch3 && hasil.rootKedaluwarsaDitolak],
      ["Ledger", "C, h, s, ctx, bukti tidak ada di transaksi; verifikasi tanpa transaksi", hasil.cDanCtxTidakDiChain && hasil.verifikasiTanpaTransaksi],
      ["Aktor", "hanya deployer dan issuer yang mengirim transaksi", hasil.holderVerifierTanpaTransaksi],
      ["Asal", `${cek.length} perbandingan data mentah dengan hitung ulang independen (hash transaksi, pengirim, alamat kontrak, kode, storage, event, tanda tangan VC, lintasan)${gagalCek.length ? `; GAGAL: ${gagalCek.map((x) => x.nama).join(", ")}` : ""}`, gagalCek.length === 0],
      ["Gas", `updateRoot (eksekusi): ${updateRoot.map((t) => t.gasEksekusi).join(" / ")}; check() estimateGas ${hasil.gasCheck}`, null],
    ];
    for (const [kode, teks, ok] of daftar) cetak(`   ${ok === null ? "[info]" : ok ? "[ok]" : "[gagal]"} ${kode.padEnd(7)} ${teks}`); // satu baris
    hasil.semuaSesuai = daftar.every(([, , ok]) => ok !== false); // informasi tidak dihitung
    cetak(`\n   Semua sesuai harapan: ${hasil.semuaSesuai ? "YA" : "TIDAK"}`); // kesimpulan
    hasil.transaksi = transaksi.map(({ mentah, ...tanpaMentah }) => tanpaMentah); // transaksi untuk dicatat (tanpa data mentah yang besar)
    hasil.chainId = chainId.toString(); // jaringan
    hasil.updateRootJumlah = updateRoot.length; // jumlah updateRoot (Bab III: tiga untuk skenario pencabutan; ditambah genesis issuer 2)
    hasil.ringkasanIssuer = [uni, lpk].map((i) => ({ nama: i.name, alamat: i.address, epoch: i.history.at(-1).epoch, riwayat: i.history.map((h) => ({ epoch: h.epoch, txHash: h.txHash, gasUsed: h.gasUsed, pencabutan: h.revokedCount })) })); // riwayat issuer
    return hasil; // dipakai skrip dan tes
  } finally { // selalu dijalankan, berhasil maupun gagal
    for (const s of servers) await s.close(); // matikan layanan lintasan HTTP issuer
  }
}

module.exports = { runSepolia }; // dipakai scripts/fase8-sepolia.js dan test/fase8-sepolia.test.js
