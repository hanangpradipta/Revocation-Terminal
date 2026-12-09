/**
 * Verifier.js — Verifier (Tabel 3.3 baris "Verifier"), mengikuti Algoritma 3.3.
 *
 *   1: nonce ← bilangan acak baru; kirim (nonce, verifierId, tanda tangan verifier)
 *   2: terima (VC, proof, root)
 *   3: resolusi DID issuer → kunci publik JWK; verifikasi JWS VC; tolak jika gagal
 *   4: periksa masa berlaku pada VC bila ada; tolak jika kedaluwarsa
 *   5: ambil C dan registry dari credentialStatus; i ← alamat issuer
 *   6: ctx ← Poseidon(nonce, verifierId)
 *   7: hasil ← Registry.check(i, proof, C, root, ctx) melalui eth_call
 *      (atau: isValidRoot melalui eth_call dan groth16.verify secara lokal)
 *   8: tandai nonce sebagai terpakai; return hasil
 *
 * Verifier TIDAK PERNAH menghubungi layanan issuer (kriteria P5) dan TIDAK PERNAH
 * mengirim transaksi (kriteria P2).
 */

const { computeContext, generateNonce } = require("../common/context"); // nonce dan ctx
const { addressToField } = require("../common/field"); // alamat verifier → bilangan
const { verifyCredential, STATUS_TYPE } = require("../common/vc"); // memeriksa tanda tangan VC + nama tipe status
const { toSolidityProof, verifyProofOffChain } = require("../common/zk"); // format bukti untuk kontrak + verifikasi lokal
const { requestMessage } = require("../holder/HolderWallet"); // teks permintaan yang ditandatangani (harus sama dengan holder)

class Verifier {
  /**
   * @param {object} p
   * @param {string} p.name nama verifier (fiktif), mis. "PT Contoh"
   * @param {import("ethers").Wallet} p.wallet wallet verifier (untuk menandatangani permintaan)
   * @param {import("ethers").Contract} p.registry kontrak RevocationRegistry tepercaya (baca saja)
   * @param {import("did-resolver").Resolver} p.resolver resolver did:ethr
   * @param {number} [p.depth=32] kedalaman pohon / verification key yang dipakai
   */
  constructor({ name, wallet, registry, resolver, depth = 32 }) {
    this.name = name; // nama verifier
    this.wallet = wallet; // hanya untuk MENANDATANGANI permintaan, bukan transaksi
    this.address = wallet.address; // verifierId
    this.registry = registry; // dipakai hanya untuk eth_call (view)
    this.resolver = resolver; // untuk memeriksa tanda tangan VC
    this.depth = depth; // menentukan verification key (jalur off-chain)
    this.nonces = new Map(); // nonce(string) → { used: boolean, createdAt }
    this.decisions = []; // riwayat keputusan verifikasi
  }

  /**
   * Algoritma 3.3 baris 1 (BPS-3 langkah 1): buat permintaan bertanda tangan.
   * @returns {Promise<{nonce: string, verifierId: string, signature: string}>}
   */
  async createRequest() {
    const nonce = generateNonce().toString(); // nonce acak baru
    this.nonces.set(nonce, { used: false, createdAt: new Date().toISOString() }); // ingat: nonce ini milik verifier ini dan belum dipakai
    const signature = await this.wallet.signMessage(requestMessage(nonce, this.address)); // tanda tangani (nonce, verifierId) agar holder yakin asal permintaan
    return { nonce, verifierId: this.address, signature }; // dikirim ke holder
  }

  /**
   * Algoritma 3.3 baris 2–8 (BPS-3 langkah 6–11): periksa presentasi.
   * Setiap langkah dicatat di `steps` agar alasan diterima/ditolak dapat dilihat.
   *
   * @param {{vcJwt: string, proof: object, root: string}} presentation dari holder
   * @param {object} opts
   * @param {string} opts.nonce nonce sesi yang diharapkan (milik verifier ini)
   * @param {"eth_call"|"offchain"} [opts.mode="eth_call"] jalur pemeriksaan bukti
   * @param {Date} [opts.now] waktu pemeriksaan (untuk uji masa berlaku)
   * @returns {Promise<{accepted: boolean, steps: object[], mode: string}>}
   */
  async verifyPresentation(presentation, { nonce, mode = "eth_call", now = new Date() } = {}) {
    const steps = []; // catatan setiap langkah: { step, ok, detail }
    const reject = (step, detail) => { // fungsi pembantu: catat langkah yang gagal lalu selesai dengan DITOLAK
      steps.push({ step, ok: false, detail });
      return this.finish(nonce, false, steps, mode);
    };

    // Nonce harus dibuat oleh verifier ini dan belum pernah dipakai (F6).
    const n = this.nonces.get(String(nonce)); // cari nonce di catatan verifier
    if (!n) return reject("nonce", "Nonce tidak dikenal verifier ini"); // bukan nonce verifier ini
    if (n.used) return reject("nonce", "Nonce sudah pernah dipakai (presentasi ulang)"); // replay (F6)
    steps.push({ step: "nonce", ok: true, detail: "Nonce baru dan belum dipakai" });

    // Baris 3: tanda tangan VC lewat resolusi did:ethr (F9).
    let vc;
    let issuerAddress;
    try {
      ({ vc, issuerAddress } = await verifyCredential(presentation.vcJwt, this.resolver)); // DID → kunci publik → periksa ES256K
      steps.push({ step: "tanda tangan VC", ok: true, detail: `Ditandatangani ${vc.issuer.slice(0, 30)}…` });
    } catch (e) {
      return reject("tanda tangan VC", e.message); // VC diubah / kunci salah (F9)
    }

    // Baris 4: masa berlaku, bila ada (F10). Ini fungsi verifier, BUKAN modul pencabutan.
    if (vc.validUntil && new Date(vc.validUntil) < now) { // ada validUntil dan sudah lewat
      return reject("masa berlaku", `Kedaluwarsa sejak ${vc.validUntil}`);
    }
    steps.push({ step: "masa berlaku", ok: true, detail: vc.validUntil ? `Berlaku s.d. ${vc.validUntil}` : "Tidak ada batas" });

    // Baris 5: ambil C dan registry dari credentialStatus; i = alamat penanda tangan VC.
    const status = vc.credentialStatus || {}; // bagian status pencabutan di VC
    const registryAddress = await this.registry.getAddress(); // Registry yang DIPERCAYA verifier
    if (status.type !== STATUS_TYPE) return reject("credentialStatus", "Tipe status bukan SMTNonRevocationStatus");
    if (String(status.registry).toLowerCase() !== registryAddress.toLowerCase()) { // VC menunjuk Registry lain
      return reject("credentialStatus", "Registry pada VC bukan Registry yang dipercaya verifier");
    }
    const C = BigInt(status.commitment); // C diambil dari VC (bukan dari kiriman holder di luar VC)
    const i = issuerAddress; // diambil dari DID penanda tangan, bukan dari kiriman holder
    steps.push({ step: "credentialStatus", ok: true, detail: `C dan Registry diambil dari VC; issuer ${i}` });

    // Baris 6: ctx dihitung SENDIRI oleh verifier dari nonce dan alamatnya (F5, F6).
    const ctx = await computeContext(BigInt(nonce), addressToField(this.address));
    steps.push({ step: "konteks sesi", ok: true, detail: "ctx = Poseidon(nonce, verifierId)" });

    // Baris 7: periksa root dalam jendela + bukti ZK.
    const root = BigInt(presentation.root); // root yang dipakai holder
    let ok;
    if (mode === "eth_call") {
      const { a, b, c } = toSolidityProof(presentation.proof); // ubah bukti ke format kontrak
      ok = await this.registry.check(i, a, b, c, C, root, ctx); // fungsi view ⇒ eth_call (TANPA transaksi)
    } else {
      ok =
        (await this.registry.isValidRoot(i, root)) && // root dalam jendela? (eth_call)
        (await verifyProofOffChain(this.depth, presentation.proof, [C.toString(), root.toString(), ctx.toString()])); // bukti sah? (di komputer verifier)
    }
    if (!ok) { // gagal: cari tahu penyebabnya untuk catatan
      const inWindow = await this.registry.isValidRoot(i, root); // root masih dalam jendela?
      return reject(
        "bukti non-revocation",
        inWindow ? "Bukti ZK tidak sah untuk C, root, dan ctx ini" : "Root di luar jendela riwayat (W = 2)" // F5/F8 atau F3
      );
    }
    steps.push({ step: "bukti non-revocation", ok: true, detail: `Bukti sah; root dalam jendela (jalur ${mode})` });

    return this.finish(nonce, true, steps, mode); // semua langkah lolos → DITERIMA
  }

  /** Baris 8: tandai nonce terpakai (diterima maupun ditolak) lalu catat keputusan. */
  finish(nonce, accepted, steps, mode) {
    const n = this.nonces.get(String(nonce));
    if (n) n.used = true; // nonce "dibakar": presentasi yang sama tidak bisa diverifikasi lagi
    const decision = { time: new Date().toISOString(), accepted, mode, steps }; // keputusan lengkap dengan alasan per langkah
    this.decisions.push(decision); // simpan di riwayat verifier
    return decision;
  }
}

module.exports = { Verifier }; // kelas yang boleh dipakai file lain
