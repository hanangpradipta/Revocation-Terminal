/**
 * fase4-app.test.js — Tes FASE 4: issuer, holder, dan verifier menjalankan BPS-1 sampai BPS-4.
 *
 * Yang diuji (lihat docs/fase-4-aplikasi.md):
 *   - identitas: did:ethr, resolusi DID ke kunci publik, VC W3C 2.0 dengan tanda tangan ES256K
 *   - BPS-1 penerbitan: tanpa transaksi, holder memeriksa C dengan rahasianya sendiri
 *   - BPS-2 lintasan: hanya pemegang C dan h yang dilayani (keputusan 1b); isi pohon tidak dibuka
 *   - BPS-3 presentasi dan verifikasi (Algoritma 3.3): kedua skema, kedua jalur pemeriksaan
 *   - F9 (tanda tangan VC) dan F10 (masa berlaku), yang belum tercakup fase 1 sampai 3
 *   - BPS-4 pencabutan: batch harian, masa toleransi dua epoch pada sistem utuh
 *   - P5: verifikasi tetap berhasil ketika layanan issuer dimatikan
 *   - TAMBAHAN (keputusan 4d, menunggu persetujuan): serangan isOld0 dengan root yang terdaftar di Registry
 *
 * Jalankan:  npm run test:fase4
 */

const crypto = require("crypto"); // pemeriksa tanda tangan ES256K yang INDEPENDEN dari jose
const { expect } = require("chai"); // pernyataan tes
const hre = require("hardhat"); // jaringan lokal Hardhat
const { ethers, Wallet } = require("ethers"); // ethers.js: provider, wallet pemalsu
const { createLocalSystem, SAMPLE_SUBJECTS } = require("../src/app/system"); // perakit sistem + atribut contoh
const common = require("../src/common"); // fungsi bersama (did, vc, zk, ...)
const { makeIsOld0AttackInput } = require("./helpers/fixtures"); // penyusun input serangan isOld0 (fase 2)

const { decodeCredential, signCredential, makeDid, walletToPublicJwk, jwkToAddress, resolveIssuerKey } = common; // fungsi did dan vc

describe("FASE 4 — Aplikasi issuer, holder, verifier", function () { // kelompok tes terbesar fase 4
  const provider = new ethers.BrowserProvider(hre.network.provider, undefined, { cacheTimeout: -1 }); // jaringan lokal; cache dimatikan agar pembacaan setelah transaksi tidak basi
  let sys; // sistem lengkap (kontrak + aktor)
  let uni; // issuer 1: ijazah
  let lpk; // issuer 2: sertifikat pelatihan
  let andi; // holder 1
  let sari; // holder 2

  beforeEach(async function () { // sistem baru untuk SETIAP tes
    sys = await createLocalSystem({ provider }); // kontrak, dua issuer, dua verifier, dua holder
    [uni, lpk] = sys.issuers; // dua issuer
    [andi, sari] = sys.holders; // dua holder
  });

  afterEach(async function () { // setelah setiap tes
    await sys.stop(); // matikan server issuer
  });

  /** Holder membuat presentasi untuk permintaan baru verifier, lalu verifier memeriksanya. */
  async function presentAndVerify(holder, cred, mode = "eth_call", now) { // alur BPS-3 lengkap
    const request = await sys.verifier.createRequest(); // nonce baru
    const { presentation } = await holder.present(cred.id, request); // bukti ZK
    return sys.verifier.verifyPresentation(presentation, { nonce: request.nonce, mode, now }); // Algoritma 3.3
  }

  describe("Identitas issuer: did:ethr dan resolusi DID (Bab III 3.2.1)", function () { // DID dan kunci publik
    it("setiap issuer punya DID did:ethr dan root genesis sudah dipublikasikan (epoch 1, keputusan 1a)", async function () { // inisialisasi
      for (const issuer of sys.issuers) { // kedua issuer
        expect(issuer.did).to.match(/^did:ethr:0x7a69:0x0[23][0-9a-f]{64}$/); // bentuk DID: chainId Hardhat + kunci publik terkompresi
        expect(await sys.contracts.registry.epoch(issuer.address)).to.equal(1n); // root genesis = epoch 1
        expect(await sys.contracts.registry.isValidRoot(issuer.address, issuer.tree.root)).to.equal(true); // root genesis sah
      }
    });

    it("resolusi DID memberi kunci publik JWK secp256k1 yang sama dengan wallet issuer, dan alamatnya = issuerId", async function () { // DID → kunci
      const { jwk, address } = await resolveIssuerKey(sys.resolver, uni.did); // baca registri ERC-1056
      expect(jwk).to.deep.equal(walletToPublicJwk(uni.wallet)); // kunci publik hasil resolusi = kunci wallet
      expect(jwk.crv).to.equal("secp256k1"); // kurva yang sama dengan Ethereum
      expect(address).to.equal(uni.address); // alamat dari JWK = alamat issuer
      expect(jwkToAddress(jwk)).to.equal(uni.wallet.address); // jalan balik juga sama
    });

    it("DID yang tidak ada di jaringan ini tidak dapat di-resolve", async function () { // DID jaringan lain
      const asing = makeDid(11155111n, Wallet.createRandom()); // DID di jaringan Sepolia, bukan jaringan lokal
      let err = null; // galat yang diharapkan
      try {
        await resolveIssuerKey(sys.resolver, asing); // resolver lokal tidak mengenal jaringan 0xaa36a7
      } catch (e) {
        err = e; // tangkap galat
      }
      expect(err, "harus melempar galat").to.not.equal(null); // pasti gagal
    });
  });

  describe("BPS-1 Penerbitan", function () { // issuer menerbitkan VC
    it("VC W3C 2.0 dengan credentialStatus SMTNonRevocationStatus; JWS ES256K, typ vc+jwt, tanda tangan 64 byte", async function () { // bentuk VC
      const cred = await sys.issueTo(andi, uni, SAMPLE_SUBJECTS.ijazah(andi.name)); // penerbitan lengkap
      const [hdr, , sig] = cred.vcJwt.split("."); // tiga bagian JWS
      const header = JSON.parse(Buffer.from(hdr, "base64url").toString()); // baca header JWS
      const vc = decodeCredential(cred.vcJwt); // baca isi VC
      expect(header).to.include({ alg: "ES256K", typ: "vc+jwt" }); // algoritma dan tipe
      expect(header.kid).to.equal(`${uni.did}#controllerKey`); // id kunci menunjuk DID issuer
      expect(Buffer.from(sig, "base64url").length).to.equal(64); // r (32 B) || s (32 B)
      expect(vc["@context"][0]).to.equal("https://www.w3.org/ns/credentials/v2"); // W3C VC Data Model 2.0
      expect(vc.issuer).to.equal(uni.did); // penerbit = DID issuer
      expect(vc.credentialStatus).to.deep.equal({ // persis seperti Gambar 3.3
        type: "SMTNonRevocationStatus",
        registry: await sys.contracts.registry.getAddress(),
        commitment: cred.C.toString(),
        schemaId: 1,
      });
    });

    it("tanda tangan ES256K sama-sama sah menurut jose dan menurut node:crypto (pemeriksa independen)", async function () { // dua pemeriksa
      const cred = await sys.issueTo(andi, uni, SAMPLE_SUBJECTS.ijazah(andi.name)); // VC bertanda tangan
      const [h, p, s] = cred.vcJwt.split("."); // header, isi, tanda tangan
      const publicKey = crypto.createPublicKey({ key: walletToPublicJwk(uni.wallet), format: "jwk" }); // kunci publik dari JWK
      const sahNode = crypto.verify("sha256", Buffer.from(`${h}.${p}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url")); // ECDSA atas SHA-256 dari "header.isi"
      expect(sahNode).to.equal(true); // sah menurut node:crypto
      const sahJose = await common.verifyCredential(cred.vcJwt, sys.resolver).then(() => true, () => false); // sah menurut jalur aplikasi (jose + resolusi DID)
      expect(sahJose).to.equal(true); // dua jalur sepakat
    });

    it("penerbitan TIDAK membuat transaksi blockchain", async function () { // BPS-1 tanpa transaksi
      const before = await provider.getBlockNumber(); // nomor blok sebelum
      await sys.issueTo(andi, uni, SAMPLE_SUBJECTS.ijazah(andi.name)); // ijazah
      await sys.issueTo(sari, lpk, SAMPLE_SUBJECTS.sertifikat(sari.name), "2027-10-01T00:00:00Z"); // sertifikat dengan masa berlaku
      expect(await provider.getBlockNumber()).to.equal(before); // tidak ada blok baru
    });

    it("hanya h yang keluar dari holder: VC tidak memuat s, dan issuer tidak menyimpan s", async function () { // pembagian rahasia (Tabel 3.4)
      const cred = await sys.issueTo(andi, uni, SAMPLE_SUBJECTS.ijazah(andi.name)); // penerbitan
      expect(cred.vcJwt).to.not.include(cred.s.toString(16)); // tidak ada s heksadesimal di VC
      expect(JSON.stringify(decodeCredential(cred.vcJwt))).to.not.include(cred.s.toString()); // tidak ada s desimal di isi VC
      const rec = uni.records.get(cred.credId.toString()); // catatan issuer
      expect(Object.keys(rec)).to.not.include("s"); // issuer tidak punya s
      expect(rec.h).to.equal(cred.h.toString()); // issuer hanya tahu h
    });

    it("holder menolak VC bila C tidak cocok dengan rahasianya (BPS-1 langkah 7)", async function () { // pemeriksaan C oleh holder
      const a = await andi.prepareIssuance(); // permintaan A (rahasia s_A)
      const b = await andi.prepareIssuance(); // permintaan B (rahasia s_B)
      const { vcJwt, credId } = await uni.issue({ h: b.h, subject: SAMPLE_SUBJECTS.ijazah(andi.name) }); // VC dibuat untuk h_B
      let err = null; // galat yang diharapkan
      try {
        await andi.receiveCredential(a.requestId, { vcJwt, credId, issuerUrl: uni.url }); // rahasia salah
      } catch (e) {
        err = e; // tangkap galat
      }
      expect(err && err.message).to.match(/tidak sesuai/); // VC ditolak holder
    });

    it("atribut wajib skema harus lengkap; skema tidak dikenal ditolak", async function () { // validasi penerbitan
      const { h } = await andi.prepareIssuance(); // h baru
      let e1 = null; // galat atribut kurang
      try {
        await uni.issue({ h, subject: { nama: "X" } }); // ijazah tanpa atribut lain
      } catch (e) {
        e1 = e; // tangkap galat
      }
      expect(e1 && e1.message).to.match(/wajib diisi/); // atribut wajib
      expect(() => common.buildCredential({ issuerDid: uni.did, schemaId: 9, subject: {}, registryAddress: "0x0", C: 1n })).to.throw(/tidak dikenal/); // skema 9 tidak ada
    });
  });

  describe("BPS-2 Pengambilan lintasan (keputusan 1b)", function () { // layanan lintasan issuer
    it("holder dengan C + h dilayani; tanpa h atau h salah ditolak 401; isi pohon tidak tersedia (404)", async function () { // otentikasi dengan h
      const cred = await sys.issueTo(andi, uni, SAMPLE_SUBJECTS.ijazah(andi.name)); // penerbitan
      const post = (body) => fetch(`${uni.url}/path`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); // permintaan HTTP ke layanan lintasan
      expect((await post({ C: cred.C.toString(), h: cred.h.toString() })).status).to.equal(200); // holder sah
      expect((await post({ C: cred.C.toString() })).status).to.equal(401); // hanya C (seperti verifier)
      expect((await post({ C: cred.C.toString(), h: "123" })).status).to.equal(401); // h salah
      expect((await post({ C: "123", h: cred.h.toString() })).status).to.equal(401); // C tidak dikenal
      expect((await fetch(`${uni.url}/tree`)).status).to.equal(404); // tidak ada endpoint isi pohon
    });

    it("syncPaths menyimpan lintasan dengan epoch dan root terkini", async function () { // sinkronisasi
      const cred = await sys.issueTo(andi, uni, SAMPLE_SUBJECTS.ijazah(andi.name)); // penerbitan
      await andi.syncPaths(); // ambil lintasan
      expect(cred.pathEpoch).to.equal(1); // epoch root genesis
      expect(cred.path.root).to.equal(uni.tree.root.toString()); // root lintasan = root pohon issuer
      expect(cred.path.siblings.length).to.equal(32); // d = 32 simpul saudara
    });

    it("log layanan issuer hanya memuat waktu, metode, endpoint, dan status: tanpa C maupun h", async function () { // dasar uji P4
      const cred = await sys.issueTo(andi, uni, SAMPLE_SUBJECTS.ijazah(andi.name)); // penerbitan
      await andi.syncPaths(); // satu pengambilan terjadwal
      await new Promise((r) => setTimeout(r, 50)); // beri waktu agar log "finish" tercatat
      expect(uni.log.length).to.be.greaterThan(0); // ada catatan
      for (const e of uni.log) expect(Object.keys(e).sort()).to.deep.equal(["endpoint", "method", "status", "time"]); // bidang yang dicatat
      const teks = JSON.stringify(uni.log); // seluruh log sebagai teks
      expect(teks).to.not.include(cred.C.toString()); // tanpa C
      expect(teks).to.not.include(cred.h.toString()); // tanpa h
    });

    it("issuer mati: syncPaths gagal tanpa merusak, lintasan terakhir tetap dipakai", async function () { // asumsi Bab III 2.5
      const cred = await sys.issueTo(andi, uni, SAMPLE_SUBJECTS.ijazah(andi.name)); // penerbitan
      await andi.syncPaths(); // lintasan pertama
      const lama = cred.path; // lintasan yang tersimpan
      await sys.stop(); // layanan issuer dimatikan
      const hasil = await andi.syncPaths(); // coba ambil lagi
      expect(hasil[0].ok).to.equal(false); // gagal
      expect(cred.path).to.equal(lama); // lintasan lama tetap
    });
  });

  describe("BPS-3 Presentasi dan verifikasi (Algoritma 3.3)", function () { // alur presentasi
    it("ijazah (issuer 1) dan sertifikat (issuer 2) diterima, lewat eth_call maupun off-chain (RQ1)", async function () { // dua skema, dua jalur
      const ij = await sys.issueTo(andi, uni, SAMPLE_SUBJECTS.ijazah(andi.name)); // ijazah
      const sk = await sys.issueTo(sari, lpk, SAMPLE_SUBJECTS.sertifikat(sari.name), "2027-10-01T00:00:00Z"); // sertifikat
      await andi.syncPaths(); // lintasan holder 1
      await sari.syncPaths(); // lintasan holder 2
      for (const mode of ["eth_call", "offchain"]) { // dua jalur pemeriksaan bukti
        expect((await presentAndVerify(andi, ij, mode)).accepted, `ijazah ${mode}`).to.equal(true); // ijazah diterima
        expect((await presentAndVerify(sari, sk, mode)).accepted, `sertifikat ${mode}`).to.equal(true); // sertifikat diterima
      }
    });

    it("verifikasi tidak membuat transaksi (eth_call) dan tidak menghubungi layanan issuer", async function () { // P2 dan P5 pada tingkat aplikasi
      const cred = await sys.issueTo(andi, uni, SAMPLE_SUBJECTS.ijazah(andi.name)); // penerbitan
      await andi.syncPaths(); // lintasan
      const request = await sys.verifier.createRequest(); // permintaan
      const { presentation } = await andi.present(cred.id, request); // presentasi
      await new Promise((r) => setTimeout(r, 50)); // pastikan log sinkronisasi sudah tercatat
      const blokSebelum = await provider.getBlockNumber(); // nomor blok sebelum verifikasi
      const logSebelum = uni.log.length; // jumlah permintaan ke issuer sebelum verifikasi
      const hasil = await sys.verifier.verifyPresentation(presentation, { nonce: request.nonce }); // verifikasi
      await new Promise((r) => setTimeout(r, 50)); // beri waktu bila ada permintaan terlambat
      expect(hasil.accepted).to.equal(true); // diterima
      expect(await provider.getBlockNumber()).to.equal(blokSebelum); // tidak ada blok baru
      expect(uni.log.length).to.equal(logSebelum); // tidak ada permintaan ke issuer
    });

    it("presentasi hanya berisi VC, bukti, dan root: tanpa s, credId, dan lintasan", async function () { // apa yang meninggalkan holder
      const cred = await sys.issueTo(andi, uni, SAMPLE_SUBJECTS.ijazah(andi.name)); // penerbitan
      await andi.syncPaths(); // lintasan
      const { presentation } = await andi.present(cred.id, await sys.verifier.createRequest()); // presentasi
      expect(Object.keys(presentation).sort()).to.deep.equal(["proof", "root", "vcJwt"]); // tiga bidang
      const teks = JSON.stringify(presentation); // seluruh presentasi sebagai teks
      expect(teks).to.not.include(cred.s.toString()); // tanpa s
      for (const nama of ["siblings", "oldKey", "oldValue", "isOld0", "credId"]) expect(teks, `bidang ${nama}`).to.not.include(nama); // tanpa lintasan dan credId (input privat sirkuit)
    });

    it("holder menolak permintaan yang tanda tangannya bukan milik verifier", async function () { // BPS-3 langkah 2
      const request = await sys.verifier.createRequest(); // permintaan sah
      request.verifierId = Wallet.createRandom().address; // mengaku sebagai verifier lain
      expect(andi.verifyRequest(request)).to.equal(false); // holder menolak
    });

    it("F6: presentasi yang sama diajukan dua kali -> kedua DITOLAK (nonce sudah dibakar)", async function () { // replay pada verifier yang sama
      const cred = await sys.issueTo(andi, uni, SAMPLE_SUBJECTS.ijazah(andi.name)); // penerbitan
      await andi.syncPaths(); // lintasan
      const request = await sys.verifier.createRequest(); // permintaan
      const { presentation } = await andi.present(cred.id, request); // presentasi
      expect((await sys.verifier.verifyPresentation(presentation, { nonce: request.nonce })).accepted).to.equal(true); // pertama diterima
      const ulang = await sys.verifier.verifyPresentation(presentation, { nonce: request.nonce }); // diajukan lagi
      expect(ulang.accepted).to.equal(false); // ditolak
      expect(ulang.steps.at(-1).step).to.equal("nonce"); // ditolak tepat di langkah nonce
    });

    it("F5: presentasi untuk verifier A diajukan ke verifier B -> DITOLAK (nonce tidak dikenal B)", async function () { // replay ke verifier lain
      const cred = await sys.issueTo(andi, uni, SAMPLE_SUBJECTS.ijazah(andi.name)); // penerbitan
      await andi.syncPaths(); // lintasan
      const [vA, vB] = sys.verifiers; // dua verifier
      const request = await vA.createRequest(); // permintaan dari A
      const { presentation } = await andi.present(cred.id, request); // presentasi untuk A
      const ke_B = await vB.verifyPresentation(presentation, { nonce: request.nonce }); // diajukan ke B dengan nonce A
      expect(ke_B.accepted).to.equal(false); // ditolak
      expect(ke_B.steps.at(-1).step).to.equal("nonce"); // B tidak pernah membuat nonce itu
    });

    it("F5 (ctx): B membuat nonce sendiri, tetapi bukti dibuat untuk permintaan A -> DITOLAK di bukti", async function () { // ctx mengikat verifier
      const cred = await sys.issueTo(andi, uni, SAMPLE_SUBJECTS.ijazah(andi.name)); // penerbitan
      await andi.syncPaths(); // lintasan
      const [vA, vB] = sys.verifiers; // dua verifier
      const reqA = await vA.createRequest(); // permintaan A
      const reqB = await vB.createRequest(); // permintaan B (nonce B terdaftar di B)
      const { presentation } = await andi.present(cred.id, reqA); // bukti untuk konteks A
      const hasil = await vB.verifyPresentation(presentation, { nonce: reqB.nonce }); // B memeriksa dengan nonce miliknya
      expect(hasil.accepted).to.equal(false); // ditolak
      expect(hasil.steps.at(-1).step).to.equal("bukti non-revocation"); // ctx B ≠ ctx di bukti
    });

    it("F9: isi VC diubah setelah ditandatangani -> DITOLAK di langkah tanda tangan", async function () { // VC dimanipulasi
      const cred = await sys.issueTo(andi, uni, SAMPLE_SUBJECTS.ijazah(andi.name)); // penerbitan
      await andi.syncPaths(); // lintasan
      const request = await sys.verifier.createRequest(); // permintaan
      const { presentation } = await andi.present(cred.id, request); // presentasi
      const [h, p, s] = presentation.vcJwt.split("."); // header, isi, tanda tangan
      const vc = JSON.parse(Buffer.from(p, "base64url").toString()); // baca isi
      vc.credentialSubject.gelar = "Dr."; // pemalsuan gelar
      presentation.vcJwt = [h, Buffer.from(JSON.stringify(vc)).toString("base64url"), s].join("."); // tanda tangan lama dipasang ke isi baru
      const hasil = await sys.verifier.verifyPresentation(presentation, { nonce: request.nonce }); // verifikasi
      expect(hasil.accepted).to.equal(false); // ditolak
      expect(hasil.steps.at(-1).step).to.equal("tanda tangan VC"); // ditolak tepat di langkah ini
    });

    it("F9: VC mengaku dari issuer 1 tetapi ditandatangani kunci lain -> DITOLAK", async function () { // kunci pemalsu
      const cred = await sys.issueTo(andi, uni, SAMPLE_SUBJECTS.ijazah(andi.name)); // penerbitan
      await andi.syncPaths(); // lintasan
      const request = await sys.verifier.createRequest(); // permintaan
      const { presentation } = await andi.present(cred.id, request); // presentasi
      const pemalsu = Wallet.createRandom(); // kunci pemalsu
      presentation.vcJwt = await signCredential(decodeCredential(presentation.vcJwt), pemalsu, uni.did); // tanda tangan ulang dengan kunci pemalsu, tetap mengaku DID issuer 1
      const hasil = await sys.verifier.verifyPresentation(presentation, { nonce: request.nonce }); // verifikasi
      expect(hasil.accepted).to.equal(false); // ditolak
      expect(hasil.steps.at(-1).step).to.equal("tanda tangan VC"); // tepat di langkah tanda tangan
      expect(makeDid(sys.chainId, pemalsu)).to.not.equal(uni.did); // DID pemalsu memang berbeda
    });

    it("VC menunjuk Registry lain -> DITOLAK di credentialStatus", async function () { // Registry yang dipercaya verifier
      const cred = await sys.issueTo(andi, uni, SAMPLE_SUBJECTS.ijazah(andi.name)); // penerbitan
      await andi.syncPaths(); // lintasan
      const request = await sys.verifier.createRequest(); // permintaan
      const { presentation } = await andi.present(cred.id, request); // presentasi
      const vc = decodeCredential(presentation.vcJwt); // isi VC asli
      vc.credentialStatus.registry = Wallet.createRandom().address; // Registry lain
      presentation.vcJwt = await signCredential(vc, uni.wallet, uni.did); // ditandatangani issuer sungguhan (VC sah, tetapi Registry-nya asing)
      const hasil = await sys.verifier.verifyPresentation(presentation, { nonce: request.nonce }); // verifikasi
      expect(hasil.accepted).to.equal(false); // ditolak
      expect(hasil.steps.at(-1).step).to.equal("credentialStatus"); // ditolak di langkah status
    });

    it("F10: sertifikat yang masa berlakunya lewat -> DITOLAK oleh verifier (bukan oleh modul pencabutan)", async function () { // masa berlaku
      const sk = await sys.issueTo(sari, lpk, SAMPLE_SUBJECTS.sertifikat(sari.name), "2026-01-01T00:00:00Z"); // validUntil sudah lewat
      await sari.syncPaths(); // lintasan
      const hasil = await presentAndVerify(sari, sk); // verifikasi
      expect(hasil.accepted).to.equal(false); // ditolak
      expect(hasil.steps.at(-1).step).to.equal("masa berlaku"); // di langkah masa berlaku
    });

    it("F10: sertifikat yang masih berlaku diterima; waktu pemeriksaan dapat diatur untuk uji", async function () { // sisi sebaliknya
      const sk = await sys.issueTo(sari, lpk, SAMPLE_SUBJECTS.sertifikat(sari.name), "2027-10-01T00:00:00Z"); // berlaku sampai 2027-10-01
      await sari.syncPaths(); // lintasan
      expect((await presentAndVerify(sari, sk, "eth_call", new Date("2027-09-30T00:00:00Z"))).accepted).to.equal(true); // sehari sebelum habis
      expect((await presentAndVerify(sari, sk, "eth_call", new Date("2027-10-02T00:00:00Z"))).accepted).to.equal(false); // sehari sesudah habis
    });

    it("P5: layanan issuer dimatikan -> verifikasi tetap berhasil selama root dalam jendela", async function () { // verifikasi tanpa issuer
      const cred = await sys.issueTo(andi, uni, SAMPLE_SUBJECTS.ijazah(andi.name)); // penerbitan
      await andi.syncPaths(); // lintasan diambil sebelum issuer mati
      await sys.stop(); // semua layanan issuer mati
      expect((await presentAndVerify(andi, cred)).accepted).to.equal(true); // tetap diterima
    });
  });

  describe("BPS-4 Pencabutan dan publikasi root harian", function () { // pencabutan pada sistem utuh
    it("pencabutan menunggu batch harian; setelah publikasi holder mendapati kredensialnya dicabut", async function () { // alur pencabutan
      const cred = await sys.issueTo(andi, uni, SAMPLE_SUBJECTS.ijazah(andi.name)); // penerbitan
      await andi.syncPaths(); // lintasan awal
      const rootSebelum = uni.tree.root; // root sebelum pencabutan

      expect(uni.revoke(cred.credId)).to.equal(true); // keputusan cabut dicatat
      expect(uni.tree.root).to.equal(rootSebelum); // belum masuk pohon sebelum batch harian

      await sys.advanceDay(); // publishRoot semua issuer + holder sinkron
      expect(uni.tree.root).to.not.equal(rootSebelum); // root berubah
      expect(await sys.contracts.registry.epoch(uni.address)).to.equal(2n); // epoch naik
      expect(cred.revoked).to.equal(true); // holder sudah tahu

      let err = null; // galat yang diharapkan
      try {
        await andi.present(cred.id, await sys.verifier.createRequest()); // coba membuat bukti
      } catch (e) {
        err = e; // tangkap galat
      }
      expect(err && err.message).to.match(/dicabut/); // F4: bukti tidak dapat dibuat
    });

    it("masa toleransi: bukti lama diterima di e−1 dan ditolak di e−2 karena root keluar jendela (sistem utuh)", async function () { // W = 2 pada aplikasi
      const cred = await sys.issueTo(andi, uni, SAMPLE_SUBJECTS.ijazah(andi.name)); // penerbitan
      await andi.syncPaths(); // lintasan epoch 1
      const reqA = await sys.verifier.createRequest(); // permintaan pertama
      const reqB = await sys.verifier.createRequest(); // permintaan kedua
      const { presentation: bukti1 } = await andi.present(cred.id, reqA); // bukti pertama, dibuat SEBELUM pencabutan
      const { presentation: bukti2 } = await andi.present(cred.id, reqB); // bukti kedua, juga sebelum pencabutan
      uni.revoke(cred.credId); // issuer mencabut
      await sys.advanceDay(); // epoch 2: root lama menjadi prevRoot
      const e1 = await sys.verifier.verifyPresentation(bukti1, { nonce: reqA.nonce }); // bukti pertama diajukan di epoch 2
      expect(e1.accepted, "epoch e−1 masih dalam jendela").to.equal(true); // masa toleransi
      await sys.advanceDay(); // epoch 3: root lama keluar jendela
      const e2 = await sys.verifier.verifyPresentation(bukti2, { nonce: reqB.nonce }); // bukti kedua diajukan di epoch 3
      expect(e2.accepted).to.equal(false); // ditolak
      expect(e2.steps.at(-1).step).to.equal("bukti non-revocation"); // di langkah bukti
      expect(e2.steps.at(-1).detail).to.match(/di luar jendela/); // penyebab: root di luar jendela, bukan bukti rusak
    });

    it("issuer 2 tidak terpengaruh pencabutan issuer 1", async function () { // isolasi antar issuer
      const ij = await sys.issueTo(andi, uni, SAMPLE_SUBJECTS.ijazah(andi.name)); // ijazah issuer 1
      const sk = await sys.issueTo(sari, lpk, SAMPLE_SUBJECTS.sertifikat(sari.name), "2027-10-01T00:00:00Z"); // sertifikat issuer 2
      uni.revoke(ij.credId); // cabut ijazah issuer 1
      await sys.advanceDay(); // publikasi harian
      expect((await presentAndVerify(sari, sk)).accepted).to.equal(true); // sertifikat issuer 2 tetap diterima
    });

    it("layanan lintasan tidak melayani kredensial yang sudah dicabut (keputusan 1b)", async function () { // jawaban untuk kredensial dicabut
      const cred = await sys.issueTo(andi, uni, SAMPLE_SUBJECTS.ijazah(andi.name)); // penerbitan
      uni.revoke(cred.credId); // dicabut
      await sys.advanceDay(); // dipublikasikan
      const jawab = await uni.servePath({ C: cred.C.toString(), h: cred.h.toString() }); // permintaan holder yang sah
      expect(jawab).to.deep.equal({ revoked: true }); // tanpa lintasan sama sekali
    });
  });

  describe("TAMBAHAN keputusan 4d: celah isOld0 dengan root yang terdaftar di Registry", function () { // menunggu persetujuan peneliti
    it("bukti serangan (kredensial DICABUT) diterima check() karena rootnya terdaftar; layanan issuer sendiri menolak melayani", async function () { // celah 1c pada sistem utuh
      const cred = await sys.issueTo(andi, uni, SAMPLE_SUBJECTS.ijazah(andi.name)); // penerbitan
      uni.revoke(cred.credId); // dicabut
      await sys.advanceDay(); // root dengan daun C dipublikasikan di Registry
      expect(await uni.servePath({ C: cred.C.toString(), h: cred.h.toString() })).to.deep.equal({ revoked: true }); // jalur resmi tertutup
      const request = await sys.verifier.createRequest(); // permintaan verifier
      const ctx = await common.computeContext(BigInt(request.nonce), common.addressToField(sys.verifier.address)); // ctx sesi
      const kredensial = { s: cred.s, credId: cred.credId, issuerId: common.addressToField(cred.issuerAddress), schemaId: cred.schemaId, C: cred.C }; // nilai penyusun C
      const input = await makeIsOld0AttackInput(uni.tree, kredensial, ctx); // SIMULASI: siblings jalur C diperoleh dari luar layanan (belum dianalisis kemudahannya)
      const { proof } = await common.generateProof(sys.depth, input); // bukti dari witness serangan
      const presentation = { vcJwt: cred.vcJwt, proof, root: uni.tree.root.toString() }; // presentasi dengan root TERDAFTAR
      expect(await sys.contracts.registry.isValidRoot(uni.address, uni.tree.root)).to.equal(true); // root memang terdaftar
      const hasil = await sys.verifier.verifyPresentation(presentation, { nonce: request.nonce }); // verifikasi lengkap
      expect(hasil.accepted, "celah 1c: bukti kredensial dicabut diterima").to.equal(true); // keterbatasan Bab IV, bukan kegagalan tes
    });
  });
});
