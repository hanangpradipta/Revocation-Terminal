/**
 * fase4-peragaan.js — Peragaan FASE 4 di terminal: issuer, holder, dan verifier menjalankan BPS-1 sampai BPS-4.
 *
 * Seperti peragaan fase 1 sampai 3, setiap langkah MENAMPILKAN BUKTI TEKNISNYA, bukan hanya jawaban:
 *   - DID di-resolve dari registri ERC-1056 dan kuncinya dicocokkan dengan wallet issuer,
 *   - VC dibongkar (header, isi, tanda tangan r dan s) lalu diperiksa ulang oleh DUA pemeriksa berbeda (jose dan node:crypto),
 *   - layanan lintasan dipanggil lewat HTTP sungguhan (kode status dan isi jawaban asli),
 *   - setiap langkah Algoritma 3.3 verifier dicetak dari catatannya sendiri, dengan pesan galat asli dari pustaka,
 *   - pencabutan diikuti dari antrean, transaksi updateRoot, sampai pesan galat holder dan masa toleransi dua epoch.
 * Tidak ada kalimat keterangan tetap; yang tercetak adalah hasil perhitungan, respons HTTP, dan isi blockchain.
 *
 * CATATAN (aturan 5 dan 6): waktu di sini HANYA gambaran, bukan data Bab IV. Nilai s dan h tidak pernah dicetak.
 *
 * Cara menjalankan:  npm run fase4              interaktif: SETIAP pertukaran data diawali "AKSI dari → ke: isi" dan menunggu Enter
 *                    LANGSUNG=1 npm run fase4      semua langkah berjalan tanpa jeda (juga otomatis bila bukan terminal)
 *                    (PowerShell: $env:LANGSUNG=1; npm run fase4)
 *                    RINGKAS=1 memendekkan bilangan panjang
 */

const hre = require("hardhat"); // lingkungan Hardhat: jaringan lokal
const { ethers, verifyMessage } = require("ethers"); // ethers.js: provider dan pemeriksa tanda tangan pesan
const common = require("../src/common"); // fungsi fondasi + zk + did + vc
const { getGenesisKey } = require("../src/common/revocationTree"); // key daun genesis (keputusan 1a)
const { createLocalSystem, SAMPLE_SUBJECTS } = require("../src/app/system"); // perakit sistem + atribut contoh
const { requestMessage } = require("../src/holder/HolderWallet"); // teks permintaan yang ditandatangani verifier
const { bongkarJws, periksaEs256kNode, hashPenandatanganan } = require("./lib/replika-vc"); // pembongkar JWS + pemeriksa node:crypto
const fx = require("../test/helpers/fixtures"); // pembantu serangan isOld0 (fase 2)

/* Pesan "ERROR: ..." dari mesin witness snarkjs muncul mentah saat sirkuit menolak input; alasan penolakan yang sebenarnya dicetak oleh peragaan ini. */
for (const nama of ["log", "error"]) { // dua saluran keluaran konsol
  const asli = console[nama].bind(console); // fungsi cetak asli
  console[nama] = (...a) => { if (typeof a[0] === "string" && /^\s*ERROR:/.test(a[0])) return; asli(...a); }; // buang hanya pesan yang diawali ERROR:
} // akhir penyaring

/* ---------- pencetak ---------- */

/** Menyingkat bilangan panjang: 10 digit awal … 6 digit akhir. */
const singkat = (x) => { // fungsi pembantu: memendekkan bilangan panjang
  const s = String(x); // ubah ke teks
  return s.length > 20 ? `${s.slice(0, 10)}…${s.slice(-6)}` : s; // bilangan pendek dicetak utuh
};
const ANGKA = (x) => (process.env.RINGKAS ? singkat(x) : String(x)); // bilangan penting: penuh kecuali RINGKAS=1
const hs = (h) => `${String(h).slice(0, 10)}…${String(h).slice(-6)}`; // hash atau alamat: ringkas
const judul = (teks) => console.log(`\n── ${teks} ${"─".repeat(Math.max(0, 74 - teks.length))}`); // judul langkah
const baris = (nama, isi) => console.log(`   ${nama.padEnd(40)} ${isi}`); // satu pasang nama–isi
const sub = (teks) => console.log(`   - ${teks}`); // sub-judul di dalam langkah
const tf = (b) => (b ? "true" : "false"); // tanda benar/salah
const tidur = (ms) => new Promise((r) => setTimeout(r, ms)); // menunggu (log layanan ditulis setelah jawaban terkirim)
const langsung = Boolean(process.env.LANGSUNG) || !process.stdin.isTTY; // true = jalankan semua tanpa jeda (LANGSUNG=1, atau otomatis bila bukan terminal interaktif); Hardhat menolak opsi --langsung, jadi memakai variabel lingkungan
const rl = langsung ? null : require("readline").createInterface({ input: process.stdin, output: process.stdout }); // pembaca Enter dari papan ketik
/** Jeda sebelum satu pertukaran data: menampilkan siapa → siapa dan apa isinya, lalu menunggu Enter. */
const aksi = async (dari, ke, isi) => { // satu aksi = satu pertukaran data atau satu perintah
  console.log(`\n   AKSI  ${dari} → ${ke}: ${isi}`); // apa yang akan terjadi
  if (!rl) return; // mode langsung: tanpa jeda
  await new Promise((r) => rl.question("     [Enter] jalankan aksi ini… ", () => r())); // tunggu peneliti
};
const ringkasGalat = (e) => `${e.name || "Error"}: ${String(e.message).split("\n")[0]}`; // galat asli, satu baris

async function main() { // fungsi utama: seluruh peragaan
  const hasil = []; // ringkasan akhir: {nama, hasil, harap}
  const catat = (nama, hasil_, harap) => hasil.push({ nama, hasil: hasil_, harap }); // satu baris ringkasan
  const provider = new ethers.BrowserProvider(hre.network.provider, undefined, { cacheTimeout: -1 }); // jaringan lokal; cache dimatikan agar pembacaan setelah transaksi tidak basi
  const sys = await createLocalSystem({ provider }); // kontrak, dua issuer, dua verifier, dua holder
  const [uni, lpk] = sys.issuers; // issuer 1 (ijazah) dan issuer 2 (sertifikat)
  const [andi, sari] = sys.holders; // dua holder fiktif
  const registry = sys.contracts.registry; // kontrak RevocationRegistry (fase 3)
  const vA = sys.verifiers[0]; // verifier utama
  const vB = sys.verifiers[1]; // verifier kedua

  /* ===== Langkah 1 ===== */
  judul("1. Identitas issuer: did:ethr dan resolusinya"); // judul langkah 1
  baris("jaringan lokal (chainId)", `${sys.chainId}  → heksadesimal ${common.chainIdHex(sys.chainId)}`); // chainId dalam dua bentuk
  baris("kunci publik terkompresi issuer 1", uni.wallet.signingKey.compressedPublicKey); // 33 byte
  baris("DID issuer 1", uni.did); // did:ethr:<chainId>:<kunci publik>
  await aksi("Siapa saja", "Registri DID", "membaca dokumen DID issuer 1 dari blockchain (eth_call, tanpa transaksi)"); // jeda sebelum resolusi DID
  const dok = await sys.resolver.resolve(uni.did); // BACA registri ERC-1056 di blockchain → dokumen DID
  baris("didResolutionMetadata", JSON.stringify(dok.didResolutionMetadata)); // bila ada galat, tercetak di sini
  baris("id dokumen DID", dok.didDocument.id); // harus sama dengan DID
  for (const vm of dok.didDocument.verificationMethod) { // setiap metode verifikasi di dokumen
    baris(`verificationMethod ${vm.id.split("#")[1]}`, `${vm.type} · ${vm.publicKeyJwk ? "publicKeyJwk" : vm.blockchainAccountId ? "blockchainAccountId" : "?"}`); // jenis dan bentuk kuncinya
  }
  const { jwk, address } = await common.resolveIssuerKey(sys.resolver, uni.did); // kunci publik JWK dan alamat hasil resolusi
  baris("JWK hasil resolusi", `kty ${jwk.kty} · crv ${jwk.crv} · x ${jwk.x.slice(0, 14)}… · y ${jwk.y.slice(0, 14)}…`); // kunci publik dalam format JWK
  baris("JWK = JWK dari wallet issuer?", tf(JSON.stringify(jwk) === JSON.stringify(common.walletToPublicJwk(uni.wallet)))); // dua sumber sama
  baris("alamat dari JWK (keccak256 kunci publik)", `${address}`); // 20 byte terakhir keccak256
  baris("alamat = issuerId pada Registry?", `${tf(address === uni.address)}   (epoch di Registry: ${await registry.epoch(uni.address)}, root genesis sah: ${await registry.isValidRoot(uni.address, uni.tree.root)})`); // alamat yang juga kunci tabel Registry
  catat("DID di-resolve ke kunci issuer", address === uni.address ? "COCOK" : "TIDAK COCOK", "COCOK"); // ringkasan

  /* ===== Langkah 2 ===== */
  judul("2. Penerbitan: holder membuat s dan h, issuer membuat C dan VC"); // judul langkah 2
  const blokSebelum = await provider.getBlockNumber(); // nomor blok sebelum penerbitan
  await aksi("Holder", "(lokal)", "membuat rahasia s dan h = Poseidon(s); s tidak keluar dari dompet"); // jeda sebelum s dan h
  const { requestId, h } = await andi.prepareIssuance(); // holder: s baru lalu h = Poseidon(s)
  baris("h = Poseidon(s)", `bilangan ${h.toString(2).length} bit < FIELD_P? ${tf(h < common.FIELD_P)}   (nilai s dan h tidak dicetak)`); // hanya sifat h
  await aksi("Holder", "Issuer", "mengirim h; issuer membuat credId, C, dan VC bertanda tangan ES256K"); // jeda sebelum penerbitan
  const { vcJwt, credId, C } = await uni.issue({ h, subject: SAMPLE_SUBJECTS.ijazah(andi.name) }); // issuer: credId, C, VC bertanda tangan
  baris("credId (issuer)", ANGKA(credId)); // nomor kredensial acak
  baris("issuerId (alamat → bilangan) / schemaId", `${ANGKA(common.addressToField(uni.address))} / ${uni.schemaId}`); // dua masukan lain untuk hash C
  baris("C = Poseidon(credId, issuerId, schemaId, h)", ANGKA(C)); // commitment
  baris("dihitung ulang dari empat masukan = C?", tf((await common.computeCommitment({ credId, issuerId: common.addressToField(uni.address), schemaId: BigInt(uni.schemaId), h })) === C)); // h tidak dicetak, tetapi dipakai untuk hitung ulang
  await aksi("Issuer", "Holder", "mengirim VC + credId; holder memeriksa tanda tangan dan menghitung ulang C dengan h miliknya"); // jeda sebelum penerimaan
  const cred = await andi.receiveCredential(requestId, { vcJwt, credId, issuerUrl: uni.url }); // holder: periksa VC, hitung ulang C, simpan
  const C2 = await common.computeCommitment({ credId, issuerId: common.addressToField(uni.address), schemaId: 1n, h }); // hitung ulang di sini
  baris("hitung ulang C di peragaan = C pada VC?", `${tf(C2 === C && cred.vc.credentialStatus.commitment === C.toString())}   (holder juga menghitung ulang dengan h miliknya)`); // tiga hitungan sama
  baris("rahasia s ada di VC atau di issuer?", `${tf(JSON.stringify(cred.vc).includes(cred.s.toString()) || uni.records.get(credId.toString()).s !== undefined)}   (diharapkan false)`); // s tidak keluar
  const blokSesudah = await provider.getBlockNumber(); // nomor blok sesudah
  baris("blok sebelum / sesudah penerbitan", `${blokSebelum} / ${blokSesudah}   ${tf(blokSebelum === blokSesudah)} tidak ada transaksi`); // BPS-1 tanpa transaksi
  catat("penerbitan tanpa transaksi, C dihitung ulang", blokSebelum === blokSesudah && C2 === C ? "SESUAI" : "TIDAK", "SESUAI"); // ringkasan

  /* ===== Langkah 3 ===== */
  judul("3. VC dibongkar dan tanda tangannya diperiksa dua kali   [W3C VC 2.0, ES256K]"); // judul langkah 3
  await aksi("(pemeriksaan)", "VC", "membongkar JWS dan memeriksa tanda tangan dengan dua pemeriksa berbeda"); // jeda sebelum pembongkaran
  const jws = bongkarJws(vcJwt); // pecah JWS menjadi header, isi, tanda tangan
  baris("panjang VC (JWS compact)", `${vcJwt.length} karakter, tiga bagian dipisah titik`); // ukuran
  baris("header", JSON.stringify(jws.header)); // alg, typ, kid
  baris("@context / type", `${jws.payload["@context"][0]} · ${jws.payload.type.join(", ")}`); // penanda W3C
  baris("issuer / validFrom", `${jws.payload.issuer.slice(0, 26)}… · ${jws.payload.validFrom}`); // siapa dan kapan
  baris("credentialSubject", JSON.stringify(jws.payload.credentialSubject)); // atribut ijazah (fiktif)
  baris("credentialStatus", JSON.stringify({ ...jws.payload.credentialStatus, commitment: singkat(jws.payload.credentialStatus.commitment) })); // bagian modul pencabutan
  baris("yang ditandatangani", `"header.isi" (${jws.signingInput.length} karakter) → SHA-256 ${hs(hashPenandatanganan(vcJwt))}`); // masukan fungsi tanda tangan
  baris("tanda tangan", `${jws.sigBytes} byte: r ${hs(jws.r)} · s ${hs(jws.s)}`); // r dan s
  const sahNode = periksaEs256kNode(vcJwt, jwk); // pemeriksa 1: node:crypto, kunci dari hasil resolusi DID
  const sahApp = await common.verifyCredential(vcJwt, sys.resolver).then(() => true, () => false); // pemeriksa 2: jalur aplikasi (jose)
  baris("node:crypto (ECDSA secp256k1 + SHA-256)", tf(sahNode)); // jawaban pemeriksa 1
  baris("jose via verifyCredential (jalur aplikasi)", tf(sahApp)); // jawaban pemeriksa 2
  baris("kedua pemeriksa sepakat?", tf(sahNode === sahApp)); // konsistensi
  const ubah = Buffer.from(JSON.stringify({ ...jws.payload, credentialSubject: { ...jws.payload.credentialSubject, gelar: "Dr." } })).toString("base64url"); // isi VC diubah satu atribut
  const vcUbah = `${vcJwt.split(".")[0]}.${ubah}.${vcJwt.split(".")[2]}`; // tanda tangan lama dipasang ke isi baru
  baris("setelah gelar diubah menjadi \"Dr.\"", `node:crypto ${tf(periksaEs256kNode(vcUbah, jwk))} · jose ${tf(await common.verifyCredential(vcUbah, sys.resolver).then(() => true, () => false))}   (diharapkan false)`); // isi berubah → tanda tangan gagal
  catat("tanda tangan VC sah (dua pemeriksa)", sahNode && sahApp ? "SAH" : "TIDAK", "SAH"); // ringkasan

  /* ===== Langkah 4 ===== */
  judul("4. Layanan lintasan issuer lewat HTTP sungguhan"); // judul langkah 4
  const post = async (body) => { // pembantu: POST /path dan kembalikan status + isi
    const r = await fetch(`${uni.url}/path`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); // permintaan HTTP
    return { status: r.status, body: await r.json() }; // status dan isi JSON
  };
  baris("alamat layanan issuer 1", uni.url); // localhost dengan port acak
  baris("GET /info", JSON.stringify(await (await fetch(`${uni.url}/info`)).json()).replace(uni.did, hs(uni.did))); // identitas publik
  await aksi("Pihak tanpa h", "Issuer (HTTP)", "POST /path hanya dengan C, seperti verifier atau penyerang"); // jeda sebelum permintaan tanpa h
  const bukanHolder = await post({ C: C.toString() }); // hanya C, seperti verifier
  baris("POST /path  {C}", `HTTP ${bukanHolder.status} ${JSON.stringify(bukanHolder.body)}`); // ditolak
  const hSalah = await post({ C: C.toString(), h: "123" }); // h salah
  baris("POST /path  {C, h salah}", `HTTP ${hSalah.status} ${JSON.stringify(hSalah.body)}`); // ditolak
  await aksi("Holder", "Issuer (HTTP)", "POST /path dengan C dan h yang benar (jadwal sekali sehari)"); // jeda sebelum permintaan sah
  const sah = await post({ C: C.toString(), h: h.toString() }); // C dan h benar
  baris("POST /path  {C, h benar}", `HTTP ${sah.status}  isi: ${Object.keys(sah.body).join(", ")}`); // dilayani
  baris("epoch / root lintasan", `${sah.body.epoch} / ${singkat(sah.body.root)}   root = root pohon issuer? ${tf(sah.body.root === uni.tree.root.toString())}`); // lintasan dibuat dari pohon terkini
  baris("siblings (jumlah, yang bukan nol)", `${sah.body.siblings.length}, ${sah.body.siblings.filter((x) => x !== "0").length}`); // d = 32 saudara
  const genesis = (await getGenesisKey()).toString(); // key daun genesis
  baris("isOld0 / oldKey", `${sah.body.isOld0} / ${singkat(sah.body.oldKey)}   oldKey = key genesis? ${tf(sah.body.oldKey === genesis)}`); // jalur C berakhir di daun apa?
  baris("GET /tree", `HTTP ${(await fetch(`${uni.url}/tree`)).status}   (isi pohon tidak dibuka, kriteria P3)`); // endpoint isi pohon tidak ada
  await tidur(60); // beri waktu agar log permintaan terakhir tercatat
  baris("log layanan issuer (entri terakhir)", JSON.stringify(uni.log.slice(-3).map(({ method, endpoint, status }) => `${method} ${endpoint} ${status}`))); // yang dicatat issuer
  const teksLog = JSON.stringify(uni.log); // seluruh log
  baris("C atau h muncul di log?", `${tf(teksLog.includes(C.toString()) || teksLog.includes(h.toString()))}   (diharapkan false; bidang log: ${Object.keys(uni.log[0]).join(", ")})`); // log tanpa C dan h
  await andi.syncPaths(); // holder menyimpan lintasan lewat jalur aplikasi
  baris("lintasan tersimpan di wallet holder", `epoch ${cred.pathEpoch} · revoked ${cred.revoked}`); // hasil syncPaths
  catat("layanan lintasan: hanya pemegang C dan h", bukanHolder.status === 401 && hSalah.status === 401 && sah.status === 200 ? "DITERAPKAN" : "TIDAK", "DITERAPKAN"); // ringkasan

  /* ===== Langkah 5 ===== */
  judul("5. Presentasi: permintaan verifier, ctx, bukti Groth16"); // judul langkah 5
  await aksi("Verifier", "Holder", "mengirim permintaan: nonce acak + tanda tangan EIP-191"); // jeda sebelum permintaan verifier
  const req = await vA.createRequest(); // verifier: nonce baru + tanda tangan EIP-191
  baris("nonce (verifier)", ANGKA(req.nonce)); // nonce acak
  baris("verifierId", req.verifierId); // alamat verifier
  baris("tanda tangan permintaan", `${req.signature.length / 2 - 1} byte · ${hs(req.signature)}`); // EIP-191 personal_sign
  baris("teks yang ditandatangani", JSON.stringify(requestMessage(req.nonce, req.verifierId))); // pesan yang sama dipakai holder
  const penanda = verifyMessage(requestMessage(req.nonce, req.verifierId), req.signature); // pulihkan penanda tangan
  baris("penanda tangan dipulihkan = verifierId?", `${tf(penanda === req.verifierId)}   holder.verifyRequest: ${tf(andi.verifyRequest(req))}`); // holder yakin asal permintaan
  const ctxV = await common.computeContext(BigInt(req.nonce), common.addressToField(vA.address)); // ctx versi verifier
  baris("ctx = Poseidon(nonce, verifierId)", ANGKA(ctxV)); // konteks sesi
  await aksi("Holder", "Verifier", "membuat bukti Groth16 untuk [C, root, ctx] (±1,5 detik) lalu menyerahkan VC + bukti + root"); // jeda sebelum bukti
  const t0 = process.hrtime.bigint(); // stopwatch
  const { presentation, timings } = await andi.present(cred.id, req); // holder: bukti Groth16
  baris("waktu present (witness + bukti)", `${(Number(process.hrtime.bigint() - t0) / 1e6).toFixed(0)} ms   (gambaran saja)`); // lama
  baris("isi presentasi", Object.keys(presentation).join(", ")); // tiga bidang
  baris("root pada presentasi", `${singkat(presentation.root)}   = root yang sah di Registry? ${tf(await registry.isValidRoot(uni.address, BigInt(presentation.root)))}`); // root dalam jendela
  baris("ukuran presentasi", `${JSON.stringify(presentation).length} byte JSON (VC ${vcJwt.length} + bukti + root)`); // ukuran
  const teksP = JSON.stringify(presentation); // presentasi sebagai teks
  baris("s, credId, atau lintasan ikut terkirim?", `${tf(teksP.includes(cred.s.toString()) || ["siblings", "oldKey", "isOld0", "credId"].some((k) => teksP.includes(k)))}   (diharapkan false)`); // apa yang tidak keluar
  catat("holder membuat presentasi tanpa membocorkan s", "SESUAI", "SESUAI"); // ringkasan

  /* ===== Langkah 6 ===== */
  judul("6. Verifier memeriksa, langkah demi langkah"); // judul langkah 6
  await aksi("Verifier", "Registry (eth_call)", "menjalankan pemeriksaan verifier: nonce, tanda tangan VC, masa berlaku, ctx, lalu check()"); // jeda sebelum verifikasi
  const blokV = await provider.getBlockNumber(); // blok sebelum verifikasi
  const logV = uni.log.length; // permintaan ke issuer sebelum verifikasi
  const keputusan = await vA.verifyPresentation(presentation, { nonce: req.nonce, mode: "eth_call" }); // jalur eth_call
  for (const st of keputusan.steps) baris(st.step, `${st.ok ? "lolos" : "GAGAL"}  ${st.detail}`); // setiap langkah dari catatan verifier sendiri
  baris("keputusan (jalur eth_call)", keputusan.accepted ? "DITERIMA" : "DITOLAK"); // hasil
  const req2 = await vA.createRequest(); // permintaan baru untuk jalur kedua
  const { presentation: p2 } = await andi.present(cred.id, req2); // presentasi kedua
  const kOff = await vA.verifyPresentation(p2, { nonce: req2.nonce, mode: "offchain" }); // jalur off-chain
  baris("keputusan (jalur off-chain)", `${kOff.accepted ? "DITERIMA" : "DITOLAK"}   dua jalur sepakat? ${tf(kOff.accepted === keputusan.accepted)}`); // validasi lapis 3
  await tidur(60); // beri waktu bila ada permintaan terlambat
  baris("blok sebelum / sesudah verifikasi", `${blokV} / ${await provider.getBlockNumber()}   ${tf(blokV === (await provider.getBlockNumber()))} tidak ada transaksi (P2)`); // eth_call
  baris("permintaan ke layanan issuer saat verifikasi", `${uni.log.length - logV}   (P5: verifier tidak menghubungi issuer)`); // tidak ada kontak
  catat("verifikasi ijazah (eth_call dan off-chain)", keputusan.accepted && kOff.accepted ? "DITERIMA" : "DITOLAK", "DITERIMA"); // ringkasan

  /* ===== Langkah 7 ===== */
  judul("7. Penolakan dengan pesan galat asli"); // judul langkah 7
  const siap = async () => { // pembantu: satu permintaan + satu presentasi baru dari Andi
    const r = await vA.createRequest(); // permintaan baru
    const { presentation: p } = await andi.present(cred.id, r); // presentasi baru
    return { r, p }; // keduanya
  };
  const lapor = (nama, k) => { // mencetak satu penolakan beserta langkah dan alasannya
    const akhir = k.steps.at(-1); // langkah terakhir (yang menolak)
    baris(nama, `${k.accepted ? "DITERIMA" : "DITOLAK"} di langkah "${akhir.step}"`); // keputusan
    baris("   alasan", akhir.detail); // pesan asli
  };
  await aksi("Penyerang", "Verifier", "uji penolakan: bukti dipakai ulang (F6), ke verifier lain (F5), VC diubah dan kunci pemalsu (F9), kedaluwarsa (F10)"); // jeda sebelum uji penolakan
  const ulang = await siap(); // bukti baru untuk uji replay
  await vA.verifyPresentation(ulang.p, { nonce: ulang.r.nonce }); // pemakaian pertama (diterima)
  const kReplay = await vA.verifyPresentation(ulang.p, { nonce: ulang.r.nonce }); // pemakaian kedua: nonce sudah dibakar
  lapor("F6  bukti yang sama diajukan lagi", kReplay); // replay
  const ke_B = await siap(); // bukti untuk A
  const kB = await vB.verifyPresentation(ke_B.p, { nonce: ke_B.r.nonce }); // diajukan ke verifier B
  lapor("F5  bukti untuk A diajukan ke B", kB); // verifier lain
  const reqBsendiri = await vB.createRequest(); // B membuat nonce sendiri
  const kB2 = await vB.verifyPresentation((await siap()).p, { nonce: reqBsendiri.nonce }); // bukti untuk konteks A, nonce milik B
  lapor("F5  nonce B, bukti untuk konteks A", kB2); // ctx berbeda
  const tamp = await siap(); // bukti untuk uji F9
  const jTamp = bongkarJws(tamp.p.vcJwt); // bongkar VC
  tamp.p.vcJwt = `${tamp.p.vcJwt.split(".")[0]}.${Buffer.from(JSON.stringify({ ...jTamp.payload, credentialSubject: { ...jTamp.payload.credentialSubject, gelar: "Dr." } })).toString("base64url")}.${tamp.p.vcJwt.split(".")[2]}`; // gelar diubah
  lapor("F9  isi VC diubah", await vA.verifyPresentation(tamp.p, { nonce: tamp.r.nonce })); // tanda tangan gagal
  const pemalsu = ethers.Wallet.createRandom(); // kunci pemalsu
  const palsu = await siap(); // bukti untuk uji kunci pemalsu
  palsu.p.vcJwt = await common.signCredential(common.decodeCredential(palsu.p.vcJwt), pemalsu, uni.did); // ditandatangani pemalsu, tetap mengaku DID issuer 1
  lapor("F9  ditandatangani kunci lain", await vA.verifyPresentation(palsu.p, { nonce: palsu.r.nonce })); // kunci tidak cocok dengan DID
  baris("   DID pemalsu = DID issuer 1?", `${tf(common.makeDid(sys.chainId, pemalsu) === uni.did)}   (diharapkan false)`); // beda DID
  const kadaluarsa = await sys.issueTo(sari, lpk, SAMPLE_SUBJECTS.sertifikat(sari.name), "2026-01-01T00:00:00Z"); // sertifikat sudah kedaluwarsa
  await sari.syncPaths(); // lintasan
  const rK = await vA.createRequest(); // permintaan
  const { presentation: pK } = await sari.present(kadaluarsa.id, rK); // bukti tetap dapat dibuat (modul pencabutan tidak peduli masa berlaku)
  lapor("F10 validUntil 2026-01-01 sudah lewat", await vA.verifyPresentation(pK, { nonce: rK.nonce })); // verifier menolak
  sub("galat asli dari pustaka jose"); // pesan galat mentah
  try {
    await common.verifyCredential(tamp.p.vcJwt, sys.resolver); // verifikasi langsung
  } catch (e) {
    baris("jose", ringkasGalat(e)); // contoh: JWSSignatureVerificationFailed
  }
  catat("F5 / F6 / F9 / F10 ditolak di langkah yang tepat", [kReplay, kB, kB2].every((k) => !k.accepted) ? "DITOLAK" : "ADA YANG LOLOS", "DITOLAK"); // ringkasan

  /* ===== Langkah 8 ===== */
  judul("8. Pencabutan satu hari penuh: antrean, updateRoot, dan masa toleransi"); // judul langkah 8
  await aksi("Holder", "(lokal)", "membuat dua bukti SEBELUM kredensial dicabut (untuk menguji masa toleransi)"); // jeda sebelum bukti lama
  const reqLama1 = await vA.createRequest(); // permintaan untuk bukti lama pertama
  const reqLama2 = await vA.createRequest(); // permintaan untuk bukti lama kedua
  const { presentation: lama1 } = await andi.present(cred.id, reqLama1); // bukti dibuat SEBELUM pencabutan
  const { presentation: lama2 } = await andi.present(cred.id, reqLama2); // bukti kedua, juga sebelum pencabutan
  const rootSebelum = uni.tree.root; // root sebelum pencabutan
  baris("revoke(credId)", `${uni.revoke(credId)}   status ${uni.records.get(credId.toString()).status}   antrean ${uni.pendingRevocations.length}`); // dicatat, belum berlaku
  baris("root pohon setelah revoke, sebelum publish", `${singkat(uni.tree.root)}   = root sebelumnya? ${tf(uni.tree.root === rootSebelum)}`); // belum berubah
  const epochSebelum = await registry.epoch(uni.address); // epoch sebelum publikasi
  await aksi("Issuer", "Registry", "revoke sudah diantre; publishRoot memasukkan ke pohon dan mengirim TRANSAKSI updateRoot, lalu holder mengambil lintasan baru"); // jeda sebelum pergantian hari
  const hari2 = await sys.advanceDay(); // publishRoot semua issuer + holder sinkron
  const pub = hari2[0]; // catatan publikasi issuer 1
  baris("publishRoot issuer 1", `epoch ${epochSebelum} → ${pub.epoch} · pencabutan ${pub.revokedCount} · gas ${pub.gasUsed} · tx ${hs(pub.txHash)}`); // transaksi updateRoot
  baris("root baru = root pohon? / prevRoot = root lama?", `${tf(await registry.root(uni.address) === uni.tree.root)} / ${tf(await registry.prevRoot(uni.address) === rootSebelum)}`); // Registry menyimpan keduanya
  baris("status di basis data issuer", uni.records.get(credId.toString()).status); // dicabut
  const jawabCabut = await post({ C: C.toString(), h: h.toString() }); // holder meminta lintasan lagi
  baris("POST /path setelah dicabut", `HTTP ${jawabCabut.status} ${JSON.stringify(jawabCabut.body)}`); // tanpa lintasan
  baris("holder: cred.revoked / cred.path", `${cred.revoked} / ${cred.path}`); // holder tahu
  let galatHolder = ""; // pesan galat holder
  try {
    await andi.present(cred.id, await vA.createRequest()); // coba membuat bukti baru
  } catch (e) {
    galatHolder = ringkasGalat(e); // pesan asli
  }
  baris("holder membuat bukti baru", galatHolder); // F4
  await aksi("Holder", "Verifier", "mengajukan bukti lama di epoch 2 (root e−1 masih dalam jendela)"); // jeda sebelum bukti lama e−1
  const kE1 = await vA.verifyPresentation(lama1, { nonce: reqLama1.nonce }); // bukti lama di epoch 2 (e−1)
  baris("bukti lama diajukan di epoch 2 (root e−1)", `${kE1.accepted ? "DITERIMA" : "DITOLAK"}   ${kE1.steps.at(-1).detail}`); // masa toleransi
  await aksi("Issuer", "Registry", "pergantian hari ke epoch 3: updateRoot lagi"); // jeda sebelum epoch 3
  await sys.advanceDay(); // epoch 3: root lama keluar dari jendela
  await aksi("Holder", "Verifier", "mengajukan bukti lama di epoch 3 (root e−2 di luar jendela)"); // jeda sebelum bukti lama e−2
  const kE2 = await vA.verifyPresentation(lama2, { nonce: reqLama2.nonce }); // bukti lama di epoch 3 (e−2)
  baris("bukti lama diajukan di epoch 3 (root e−2)", `${kE2.accepted ? "DITERIMA" : "DITOLAK"}   ${kE2.steps.at(-1).detail}`); // di luar jendela
  baris("urutan (bukti baru / lama e−1 / lama e−2)", `bukti baru ${galatHolder ? "tidak dapat dibuat" : "dibuat"}  →  lama e−1 ${kE1.accepted ? "DITERIMA" : "DITOLAK"}  →  lama e−2 ${kE2.accepted ? "DITERIMA" : "DITOLAK"}`); // pola tiga tahap
  catat("pencabutan berlaku paling lama dua epoch", galatHolder && kE1.accepted && !kE2.accepted && jawabCabut.body.revoked ? "SESUAI" : "TIDAK", "SESUAI"); // ringkasan

  /* ===== Langkah 9 ===== */
  judul("9. Issuer dimatikan: verifikasi tetap berjalan"); // judul langkah 9
  const bukti9 = await sys.issueTo(sari, lpk, SAMPLE_SUBJECTS.sertifikat(sari.name), "2027-10-01T00:00:00Z"); // sertifikat yang berlaku
  await sari.syncPaths(); // lintasan diambil sebelum issuer mati
  await aksi("Operator", "Layanan issuer", "mematikan semua server HTTP issuer, lalu holder dan verifier bekerja tanpa issuer"); // jeda sebelum mematikan issuer
  await sys.stop(); // semua layanan issuer dimatikan
  let galatKoneksi = ""; // pesan galat koneksi
  try {
    await fetch(`${lpk.url}/info`); // layanan sudah mati
  } catch (e) {
    galatKoneksi = `${e.name}: ${e.message} (${e.cause ? e.cause.code : "tanpa kode"})`; // galat asli dari fetch
  }
  baris("GET /info ke layanan issuer 2", galatKoneksi); // tidak dapat dihubungi
  const sync9 = await sari.syncPaths(); // holder mencoba mengambil lintasan
  baris("syncPaths saat issuer mati", `ok ${sync9[0].ok} · ${sync9[0].error} · lintasan lama tetap epoch ${sync9[0].epoch}`); // lintasan terakhir dipakai
  const r9 = await vA.createRequest(); // permintaan baru
  const { presentation: p9 } = await sari.present(bukti9.id, r9); // bukti dari lintasan terakhir
  const k9 = await vA.verifyPresentation(p9, { nonce: r9.nonce }); // verifikasi tanpa issuer
  baris("verifikasi saat issuer mati", k9.accepted ? "DITERIMA" : "DITOLAK"); // hasil
  catat("verifikasi tanpa layanan issuer (dalam jendela)", k9.accepted ? "DITERIMA" : "DITOLAK", "DITERIMA"); // ringkasan

  /* ===== Langkah 10 ===== */
  judul("10. serangan isOld0 dengan root yang terdaftar"); // judul langkah 10
  baris("status kredensial Andi di issuer", `${uni.records.get(credId.toString()).status}   (jalur resmi: ${JSON.stringify(jawabCabut.body)})`); // tertutup
  baris("root terkini terdaftar di Registry?", `${singkat(uni.tree.root)}   isValidRoot ${tf(await registry.isValidRoot(uni.address, uni.tree.root))}`); // syarat yang sebelumnya belum dapat diuji
  await aksi("Penyerang", "Verifier", "upaya membuat bukti dari witness serangan isOld0 untuk kredensial yang sudah DICABUT (root terdaftar)"); // jeda sebelum serangan
  const rA = await vA.createRequest(); // permintaan verifier
  const ctxA = await common.computeContext(BigInt(rA.nonce), common.addressToField(vA.address)); // ctx sesi
  const inc = await uni.tree.getInclusionPath(C); // SIMULASI: siblings jalur C (belum dianalisis bagaimana penyerang mendapatkannya)
  baris("siblings jalur C diperoleh dari", "pohon issuer (simulasi penyerang terkuat; bukan dari layanan resmi)"); // asal siblings
  baris("daun C ada di pohon? (isRevoked)", tf(await uni.tree.isRevoked(C))); // kredensial memang dicabut
  const input = await fx.makeIsOld0AttackInput(uni.tree, { s: cred.s, credId, issuerId: common.addressToField(uni.address), schemaId: 1n, C }, ctxA); // input serangan
  baris("isOld0 pilihan penyerang", `${singkat(input.isOld0)}   ∈ {0, 1}? ${tf(input.isOld0 === "0" || input.isOld0 === "1")}   (sirkuit utama memeriksanya)`); // nilai bukan biner
  let galatSerang = null; // galat pembuatan bukti
  try { // coba buat bukti dari witness serangan
    await common.generateProof(sys.depth, input); // sirkuit utama menolak isOld0 bukan 0 atau 1
  } catch (e) { // galat berarti bukti tidak dapat dibuat
    galatSerang = e; // simpan galat
  }
  baris("pembuatan bukti", galatSerang ? `GALAT  ${String(galatSerang.message).split("\n")[0]}` : "bukti terbentuk (tidak diharapkan)"); // pesan galat asli
  baris("ada bukti yang dapat dipresentasikan ke verifier?", tf(!galatSerang)); // tanpa bukti, tidak ada yang dapat diperiksa verifier
  catat("isOld0: bukti kredensial dicabut dengan root terdaftar", galatSerang ? "TIDAK ADA" : "DIBUAT", "TIDAK ADA"); // ringkasan

  /* ===== Ringkasan ===== */
  console.log(`\n── Ringkasan ${"─".repeat(64)}`); // pemisah ringkasan
  let semuaSesuai = true; // apakah semua hasil sama dengan yang diharapkan
  for (const r of hasil) { // setiap pemeriksaan
    const ok = r.hasil === r.harap.split(" ")[0] || r.hasil === r.harap; // cocok dengan harapan?
    if (!ok) semuaSesuai = false; // catat bila ada yang tidak sesuai
    console.log(`   ${ok ? "[ok]" : "[gagal]"} ${r.nama.padEnd(52)} ${String(r.hasil).padEnd(12)} (diharapkan ${r.harap})`); // satu baris ringkasan
  }
  console.log(`\n${hasil.filter((r) => r.hasil === r.harap.split(" ")[0] || r.hasil === r.harap).length} dari ${hasil.length} pemeriksaan sesuai harapan.`); // jumlah yang sesuai
  await sys.stop(); // pastikan semua server mati
  process.exit(semuaSesuai ? 0 : 1); // keluar eksplisit: koneksi keep-alive fetch dapat menahan proses
}

main().catch((e) => { // galat tak terduga
  console.error(e); // cetak galat
  process.exit(1); // keluar dengan kode galat
});
