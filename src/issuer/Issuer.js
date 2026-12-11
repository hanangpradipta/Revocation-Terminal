/**
 * Issuer.js — Logika layanan issuer (Tabel 3.3 baris "Layanan issuer").
 *
 * Tanggung jawab issuer:
 *   - menerbitkan VC                                   (BPS-1 langkah 3–6)
 *   - menyimpan pohon pencabutan secara PRIVAT          (BPS-4)
 *   - memublikasikan root setiap hari lewat updateRoot  (BPS-4 langkah 3–6)
 *   - melayani lintasan Merkle untuk holder terautentikasi (BPS-2 langkah 3)
 *
 * Keputusan yang diterapkan:
 *   1a  pohon dibuat dengan daun genesis, lalu root genesis dipublikasikan (epoch 1)
 *   1b  holder diautentikasi dengan h = Poseidon(s) yang hanya diketahui issuer & holder
 *
 * Pencabutan dikumpulkan dulu (pendingRevocations) dan baru dimasukkan ke pohon saat
 * publishRoot() dipanggil. Dengan begitu root yang dipakai melayani lintasan SELALU
 * sama dengan root yang sudah dipublikasikan di Registry.
 *
 * Satu-satunya fungsi issuer yang mengirim TRANSAKSI blockchain adalah publishRoot().
 */

const { generateCredId, computeCommitment } = require("../common/commitment"); // credId acak dan rumus C
const { addressToField } = require("../common/field"); // alamat issuer → bilangan (issuerId)
const { RevocationTree } = require("../common/revocationTree"); // pohon pencabutan privat
const { makeDid } = require("../common/did"); // membuat DID did:ethr dari wallet
const { buildCredential, signCredential, SCHEMAS } = require("../common/vc"); // menyusun & menandatangani VC

/** Galat autentikasi (dipetakan ke HTTP 401 oleh server). */
class AuthError extends Error {}

class Issuer {
  /**
   * Jangan dipanggil langsung; gunakan Issuer.create().
   */
  constructor({ name, schemaId, wallet, registry, depth, chainId }) {
    this.name = name; // nama lembaga, mis. "Universitas Contoh"
    this.schemaId = schemaId; // jenis kredensial yang diterbitkan
    this.wallet = wallet; // wallet issuer (kunci privat secp256k1)
    this.address = wallet.address; // issuerId (Bab III 3.2.1)
    this.did = makeDid(chainId, wallet); // did:ethr:<chainId>:<kunci publik>
    this.registry = registry.connect(wallet); // kontrak RevocationRegistry, ditandatangani issuer
    this.depth = depth; // kedalaman pohon pencabutan
    this.tree = null; // pohon pencabutan privat (diisi di initialize)
    this.records = new Map(); // credId(string) → catatan kredensial (basis data issuer)
    this.byCommitment = new Map(); // C(string) → credId(string)
    this.pendingRevocations = []; // C yang dicabut hari ini, menunggu publishRoot
    this.history = []; // riwayat publikasi root: {epoch, root, txHash, gasUsed, revokedCount}
    this.log = []; // log permintaan layanan lintasan (bukti uji P4)
  }

  /**
   * Membuat issuer baru beserta pohon pencabutan dan root genesis-nya.
   * Ini prasyarat BPS-1 (inisialisasi issuer).
   *
   * @param {object} p
   * @param {string} p.name nama lembaga
   * @param {number} p.schemaId 1 = ijazah, 2 = sertifikat pelatihan
   * @param {import("ethers").Wallet} p.wallet wallet issuer yang terhubung ke provider
   * @param {import("ethers").Contract} p.registry kontrak RevocationRegistry
   * @param {number} [p.depth=32] kedalaman pohon
   * @param {bigint} p.chainId chainId jaringan (untuk DID)
   * @param {boolean} [p.publishGenesis=true] langsung memublikasikan root genesis
   */
  static async create({ name, schemaId, wallet, registry, depth = 32, chainId, publishGenesis = true }) {
    if (!SCHEMAS[schemaId]) throw new Error(`schemaId ${schemaId} tidak dikenal`); // hanya skema 1 dan 2
    const issuer = new Issuer({ name, schemaId, wallet, registry, depth, chainId }); // isi data dasar issuer
    issuer.tree = await RevocationTree.create(depth); // keputusan 1a: pohon + daun genesis
    if (publishGenesis) await issuer.publishRoot(); // epoch 1 = root genesis (TRANSAKSI pertama issuer)
    return issuer;
  }

  /**
   * Menerbitkan kredensial (BPS-1 langkah 3–6). Tidak ada transaksi blockchain.
   *
   * @param {object} p
   * @param {bigint} p.h Poseidon(s) yang dikirim holder
   * @param {object} p.subject atribut kredensial sesuai skema
   * @param {string} [p.validUntil] masa berlaku (ISO 8601), untuk sertifikat pelatihan
   * @returns {Promise<{vcJwt: string, credId: bigint, C: bigint}>}
   */
  async issue({ h, subject, validUntil }) {
    const credId = generateCredId(); // langkah 3: nomor kredensial acak
    const C = await computeCommitment({
      credId,
      issuerId: addressToField(this.address), // alamat issuer sebagai bilangan
      schemaId: BigInt(this.schemaId), // jenis kredensial
      h, // dari holder; issuer TIDAK tahu s
    }); // langkah 4: C = Poseidon(credId, issuerId, schemaId, h)
    const vc = buildCredential({
      issuerDid: this.did,
      schemaId: this.schemaId,
      subject,
      registryAddress: await this.registry.getAddress(), // alamat Registry dicantumkan di credentialStatus
      C,
      validUntil,
    }); // langkah 5: susun VC W3C
    const vcJwt = await signCredential(vc, this.wallet, this.did); // langkah 6: tanda tangan ES256K

    // Simpan di basis data issuer: credId, h, C (Tabel 3.4: Poseidon(s) di basis data issuer).
    this.records.set(credId.toString(), {
      credId: credId.toString(),
      C: C.toString(),
      h: h.toString(), // disimpan untuk mengautentikasi holder saat meminta lintasan (keputusan 1b)
      holderName: subject.nama,
      issuedAt: new Date().toISOString(),
      status: "aktif", // aktif | menunggu publikasi | dicabut
    });
    this.byCommitment.set(C.toString(), credId.toString()); // indeks balik: dari C cari credId
    return { vcJwt, credId, C }; // dikirim ke holder
  }

  /**
   * Mencatat keputusan pencabutan (BPS-4 langkah 1). Pencabutan baru berlaku di
   * pohon saat publishRoot() dijalankan (batch harian, langkah 3).
   * @param {string|bigint} credId nomor kredensial yang dicabut
   * @returns {boolean} true bila baru dicatat
   */
  revoke(credId) {
    const rec = this.records.get(credId.toString()); // cari di basis data issuer
    if (!rec) throw new Error("Kredensial tidak ditemukan di basis data issuer");
    if (rec.status !== "aktif") return false; // sudah dicabut / sudah menunggu: abaikan
    rec.status = "menunggu publikasi"; // belum berlaku sampai root dipublikasikan
    this.pendingRevocations.push(BigInt(rec.C)); // masuk antrean hari ini
    return true;
  }

  /**
   * Publikasi root harian (BPS-4 langkah 2–6): masukkan semua pencabutan yang
   * menunggu ke pohon, lalu kirim transaksi updateRoot(root). Dipanggil SETIAP HARI,
   * ada maupun tidak ada pencabutan.
   * @returns {Promise<{epoch: number, root: string, txHash: string, gasUsed: number, revokedCount: number}>}
   */
  async publishRoot() {
    const batch = this.pendingRevocations.splice(0); // ambil SEMUA antrean dan kosongkan antrean
    for (const C of batch) {
      await this.tree.revoke(C); // langkah 2: sisipkan daun key = C, value = 1
      this.records.get(this.byCommitment.get(C.toString())).status = "dicabut"; // perbarui status di basis data
    }
    const tx = await this.registry.updateRoot(this.tree.root); // langkah 4: TRANSAKSI updateRoot(root baru)
    const receipt = await tx.wait(); // tunggu sampai transaksi masuk blok
    const epoch = Number(await this.registry.epoch(this.address, { blockTag: receipt.blockNumber })); // langkah 5: baca epoch baru dari kontrak PADA blok transaksi ini (node publik bisa tertinggal; hasil di jaringan lokal sama)
    const entry = {
      epoch, // nomor hari
      root: this.tree.root.toString(), // root yang dipublikasikan
      txHash: receipt.hash, // hash transaksi (bisa dicari di Etherscan bila Sepolia)
      gasUsed: Number(receipt.gasUsed), // biaya transaksi dalam gas (data RQ3)
      revokedCount: batch.length, // jumlah pencabutan pada publikasi ini
    };
    this.history.push(entry); // simpan riwayat
    return entry;
  }

  /**
   * Melayani permintaan lintasan non-inklusi (BPS-2 langkah 3, keputusan 1b).
   * Holder harus menyertakan C DAN h. Verifier yang hanya memegang C ditolak (P1).
   *
   * @param {object} p
   * @param {string} p.C commitment (desimal)
   * @param {string} p.h Poseidon(s) (desimal)
   * @returns {Promise<object>} lintasan + root + epoch
   * @throws {AuthError} bila C tidak dikenal atau h tidak cocok
   */
  async servePath({ C, h }) {
    const credId = C === undefined ? undefined : this.byCommitment.get(String(C)); // C dikenal?
    const rec = credId && this.records.get(credId); // ambil catatannya
    if (!rec || h === undefined || rec.h !== String(h)) { // C tak dikenal, h kosong, atau h salah ...
      throw new AuthError("Holder tidak terautentikasi"); // ... tolak → server menjawab HTTP 401
    }
    if (rec.status === "dicabut") {
      // Tidak ada lintasan non-inklusi untuk kredensial yang sudah dicabut (F4).
      return { revoked: true };
    }
    const w = await this.tree.getNonInclusionWitness(BigInt(C)); // susun lintasan dari pohon privat
    return {
      revoked: false,
      epoch: this.history.length ? this.history[this.history.length - 1].epoch : 0, // epoch root yang berlaku sekarang
      root: w.root.toString(), // root pohon = root yang sudah dipublikasikan
      siblings: w.siblings.map(String), // d simpul saudara
      oldKey: w.oldKey.toString(),
      oldValue: w.oldValue.toString(),
      isOld0: w.isOld0.toString(),
    };
  }

  /**
   * Mencatat satu permintaan ke layanan issuer. Yang dicatat hanya waktu, endpoint,
   * dan status, tanpa C atau h. Log ini diperiksa pada uji P4 (Tabel 3.8).
   */
  recordRequest(entry) {
    this.log.push({ time: new Date().toISOString(), ...entry }); // { time, method, endpoint, status }
  }

  /** Ringkasan keadaan issuer (dipakai tes dan alur terminal). */
  summary() {
    const last = this.history[this.history.length - 1]; // publikasi root terakhir
    return {
      name: this.name,
      schemaId: this.schemaId,
      schemaLabel: SCHEMAS[this.schemaId].label,
      did: this.did,
      address: this.address,
      epoch: last ? last.epoch : 0,
      root: last ? last.root : "0",
      pendingRevocations: this.pendingRevocations.length, // jumlah pencabutan yang menunggu publikasi
      credentials: [...this.records.values()].map((r) => ({ // daftar kredensial (tanpa h)
        credId: r.credId,
        holderName: r.holderName,
        status: r.status,
        C: r.C,
      })),
      history: this.history,
    };
  }
}

module.exports = { Issuer, AuthError }; // kelas yang boleh dipakai file lain
