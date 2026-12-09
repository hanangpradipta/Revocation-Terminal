/**
 * HolderWallet.js — Wallet holder (Tabel 3.3 baris "Wallet holder").
 *
 * Tanggung jawab holder:
 *   - membangkitkan dan menyimpan rahasia s (satu per kredensial)   (BPS-1 langkah 1–2)
 *   - memeriksa dan menyimpan VC                                     (BPS-1 langkah 7–8)
 *   - mengambil lintasan Merkle sekali sehari dari layanan issuer   (BPS-2)
 *   - memeriksa permintaan verifier                                  (BPS-3 langkah 2)
 *   - membangkitkan bukti dan menyerahkan VC + bukti + root          (BPS-3 langkah 3–5)
 *
 * Rahasia s TIDAK PERNAH keluar dari wallet ini. Holder tidak punya wallet
 * Ethereum dan tidak pernah mengirim transaksi.
 */

const crypto = require("crypto"); // randomUUID(): nomor pengenal lokal
const { verifyMessage } = require("ethers"); // memeriksa tanda tangan permintaan verifier (EIP-191)
const { generateSecret, hashSecret, computeCommitment } = require("../common/commitment"); // s, h, C
const { computeContext } = require("../common/context"); // ctx = Poseidon(nonce, verifierId)
const { addressToField } = require("../common/field"); // alamat → bilangan
const { verifyCredential } = require("../common/vc"); // memeriksa tanda tangan VC
const { buildCircuitInput, generateProof } = require("../common/zk"); // menyusun input sirkuit & membuat bukti Groth16

/**
 * Teks yang ditandatangani verifier pada permintaannya (EIP-191 personal_sign).
 * Holder dan verifier harus menyusun teks yang sama persis.
 */
function requestMessage(nonce, verifierAddress) {
  return `revocation-terminal request\nnonce: ${nonce}\nverifier: ${verifierAddress}`; // \n = baris baru
}

class HolderWallet {
  /**
   * @param {object} p
   * @param {string} p.name nama holder (fiktif)
   * @param {number} [p.depth=32] kedalaman pohon yang dipakai sirkuit
   * @param {import("did-resolver").Resolver} p.resolver resolver did:ethr untuk memeriksa VC
   */
  constructor({ name, depth = 32, resolver }) {
    this.name = name; // nama pemilik wallet
    this.depth = depth; // menentukan sirkuit (wasm + zkey) yang dipakai
    this.resolver = resolver; // untuk memeriksa tanda tangan VC dari issuer
    this.pending = new Map(); // requestId → { s, h } selama penerbitan berlangsung
    this.credentials = new Map(); // id lokal → kredensial yang dipegang
    this.syncLog = []; // catatan pengambilan lintasan (waktu, issuer, hasil)
  }

  /**
   * BPS-1 langkah 1–2: buat rahasia s baru dan hitung h = Poseidon(s).
   * Hanya h yang dikembalikan untuk dikirim ke issuer.
   * @returns {Promise<{requestId: string, h: bigint}>}
   */
  async prepareIssuance() {
    const s = generateSecret(); // langkah 1: rahasia acak 248 bit
    const h = await hashSecret(s); // langkah 2: h = Poseidon(s)
    const requestId = crypto.randomUUID(); // pengenal permintaan penerbitan ini
    this.pending.set(requestId, { s, h }); // simpan s & h sampai VC diterima
    return { requestId, h }; // HANYA h yang keluar; s tetap di wallet
  }

  /**
   * BPS-1 langkah 7–8: periksa tanda tangan VC, hitung ulang C dari s, lalu simpan.
   * @param {string} requestId dari prepareIssuance
   * @param {object} p
   * @param {string} p.vcJwt VC bertanda tangan dari issuer
   * @param {bigint|string} p.credId nomor kredensial dari issuer
   * @param {string} p.issuerUrl alamat layanan issuer (untuk mengambil lintasan)
   * @returns {Promise<object>} kredensial yang disimpan
   */
  async receiveCredential(requestId, { vcJwt, credId, issuerUrl }) {
    const secret = this.pending.get(requestId); // ambil s & h milik permintaan ini
    if (!secret) throw new Error("Permintaan penerbitan tidak dikenal");

    const { vc, issuerAddress } = await verifyCredential(vcJwt, this.resolver); // langkah 7a: tanda tangan VC harus sah
    const status = vc.credentialStatus; // berisi C dan schemaId dari issuer
    const C = await computeCommitment({ // langkah 7b: hitung ulang C dengan h MILIK SENDIRI
      credId: BigInt(credId),
      issuerId: addressToField(issuerAddress),
      schemaId: BigInt(status.schemaId),
      h: secret.h,
    });
    if (C.toString() !== status.commitment) { // C di VC harus sama dengan hitungan sendiri ...
      throw new Error("Commitment C pada VC tidak sesuai dengan rahasia holder; VC ditolak"); // ... bila tidak, holder tidak akan bisa membuat bukti
    }
    this.pending.delete(requestId); // permintaan selesai

    const id = crypto.randomUUID(); // id lokal kredensial di wallet
    const cred = {
      id,
      vcJwt, // VC asli (untuk dipresentasikan)
      vc, // isi VC yang sudah dibaca
      s: secret.s, // RAHASIA (tidak pernah dikirim)
      h: secret.h, // dipakai saat meminta lintasan
      credId: BigInt(credId),
      C,
      schemaId: BigInt(status.schemaId),
      issuerAddress,
      issuerUrl, // alamat layanan lintasan issuer
      path: null, // lintasan non-inklusi terakhir
      pathEpoch: null, // epoch root lintasan tersebut
      revoked: false, // true bila issuer menyatakan sudah dicabut
    };
    this.credentials.set(id, cred); // langkah 8: simpan di wallet
    return cred;
  }

  /**
   * BPS-2: ambil lintasan non-inklusi terbaru untuk setiap kredensial.
   * Dipanggil SEKALI SEHARI setelah event RootUpdated (jadwal tetap),
   * BUKAN pada saat presentasi. Holder menyertakan C dan h (keputusan 1b).
   * @param {string} [issuerAddress] bila diisi, hanya kredensial dari issuer ini
   * @returns {Promise<object[]>} ringkasan hasil per kredensial
   */
  async syncPaths(issuerAddress) {
    const results = [];
    for (const cred of this.credentials.values()) { // untuk setiap kredensial di wallet ...
      if (issuerAddress && cred.issuerAddress.toLowerCase() !== issuerAddress.toLowerCase()) continue; // ... (lewati issuer lain bila disaring)
      try {
        const res = await fetch(`${cred.issuerUrl}/path`, { // permintaan HTTP ke layanan issuer
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ C: cred.C.toString(), h: cred.h.toString() }), // kirim C + h sebagai bukti identitas
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`); // mis. 401 bila h salah
        const body = await res.json(); // jawaban issuer
        if (body.revoked) { // issuer menyatakan kredensial sudah dicabut
          cred.revoked = true;
          cred.path = null; // tidak ada lintasan → tidak bisa membuat bukti
        } else {
          cred.path = body; // simpan lintasan terbaru
          cred.pathEpoch = body.epoch; // epoch root lintasan ini
        }
        results.push({ id: cred.id, ok: true, revoked: cred.revoked, epoch: cred.pathEpoch });
      } catch (e) {
        // Issuer tidak tersedia: lintasan terakhir tetap dipakai (Bab III asumsi 2.5).
        results.push({ id: cred.id, ok: false, error: e.message, epoch: cred.pathEpoch });
      }
    }
    this.syncLog.push({ time: new Date().toISOString(), issuerAddress: issuerAddress || "semua", results }); // catat sinkronisasi ini
    return results;
  }

  /**
   * BPS-3 langkah 2: periksa bahwa permintaan benar-benar ditandatangani verifier
   * yang mengaku (verifierId).
   * @param {{nonce: string, verifierId: string, signature: string}} request
   * @returns {boolean}
   */
  verifyRequest(request) {
    try {
      const signer = verifyMessage(requestMessage(request.nonce, request.verifierId), request.signature); // pulihkan alamat penanda tangan dari tanda tangan
      return signer.toLowerCase() === request.verifierId.toLowerCase(); // sah bila sama dengan verifierId yang diaku
    } catch {
      return false; // tanda tangan rusak
    }
  }

  /**
   * BPS-3 langkah 2–5: periksa permintaan, hitung ctx, buat bukti, lalu kembalikan
   * presentasi berisi VC + bukti + root.
   * @param {string} credentialId id kredensial di wallet
   * @param {{nonce: string, verifierId: string, signature: string}} request permintaan verifier
   * @returns {Promise<{presentation: object, timings: object}>}
   */
  async present(credentialId, request) {
    const cred = this.credentials.get(credentialId); // kredensial yang akan dipresentasikan
    if (!cred) throw new Error("Kredensial tidak ditemukan di wallet");
    if (!this.verifyRequest(request)) throw new Error("Tanda tangan permintaan verifier tidak sah"); // langkah 2
    if (cred.revoked) throw new Error("Kredensial sudah dicabut: bukti non-revocation tidak dapat dibuat"); // F4
    if (!cred.path) throw new Error("Lintasan belum diambil; jalankan sinkronisasi lintasan dulu");

    // Langkah 3: ctx = Poseidon(nonce, verifierId).
    const ctx = await computeContext(BigInt(request.nonce), addressToField(request.verifierId));
    // Langkah 4: bukti Groth16 dengan public input [C, root, ctx].
    const input = buildCircuitInput({
      C: cred.C, // publik
      root: BigInt(cred.path.root), // publik
      ctx, // publik
      credId: cred.credId, // privat
      issuerId: addressToField(cred.issuerAddress), // privat
      schemaId: cred.schemaId, // privat
      s: cred.s, // privat (rahasia)
      path: { // privat (lintasan non-inklusi)
        siblings: cred.path.siblings.map(BigInt),
        oldKey: BigInt(cred.path.oldKey),
        oldValue: BigInt(cred.path.oldValue),
        isOld0: BigInt(cred.path.isOld0),
      },
    });
    const t0 = process.hrtime.bigint(); // mulai stopwatch (nanodetik)
    let proof;
    try {
      ({ proof } = await generateProof(this.depth, input)); // hitung witness + buat bukti Groth16
    } catch (e) {
      throw new Error("Bukti tidak dapat dibangkitkan: constraint sirkuit tidak terpenuhi (misalnya rahasia s salah)"); // F7
    }
    const proveMs = Number(process.hrtime.bigint() - t0) / 1e6; // lama pembuatan bukti dalam milidetik (indikasi H1)

    // Langkah 5: VC + bukti + root dikirim LANGSUNG ke verifier (bukan lewat issuer).
    return {
      presentation: { vcJwt: cred.vcJwt, proof, root: cred.path.root }, // s, credId, dan lintasan TIDAK ikut dikirim
      timings: { proveMs },
    };
  }

  /** Ringkasan isi wallet (tanpa s dan tanpa h). */
  summary() {
    return {
      name: this.name,
      credentials: [...this.credentials.values()].map((c) => ({
        id: c.id,
        type: c.vc.type[1],
        issuer: c.vc.issuer,
        subject: c.vc.credentialSubject,
        validUntil: c.vc.validUntil || null,
        commitment: c.C.toString(),
        pathEpoch: c.pathEpoch,
        revoked: c.revoked,
      })),
    };
  }
}

module.exports = { HolderWallet, requestMessage }; // kelas & fungsi yang boleh dipakai file lain
