/**
 * did.js — Identitas issuer dengan metode did:ethr (Bab III 3.2.1).
 *
 * Bentuk identifier:  did:ethr:<chainId hex>:<kunci publik secp256k1 terkompresi>
 *   - Sepolia  : did:ethr:0xaa36a7:0x02ab...
 *   - Hardhat  : did:ethr:0x7a69:0x02ab...   (chainId 31337, untuk pengujian lokal)
 *
 * Karena identifier berisi kunci publik, dokumen DID hasil resolusi langsung
 * memuat kunci publik dalam format JWK (#controllerKey → publicKeyJwk). Verifier
 * memakai JWK itu untuk memeriksa tanda tangan ES256K pada VC, TANPA menghubungi
 * issuer (kriteria P5). Resolusi membaca registri ERC-1056 (Tabel 3.3).
 *
 * Istilah:
 *   DID      = Decentralized Identifier, "nama" issuer yang dapat diperiksa siapa saja
 *   JWK      = JSON Web Key, format standar untuk menulis kunci kriptografi
 *   resolver = program yang mengubah DID menjadi "dokumen DID" berisi kunci publik
 */

const { Resolver } = require("did-resolver"); // kerangka resolver DID umum
const { getResolver } = require("ethr-did-resolver"); // "pengaya" resolver khusus metode did:ethr
const { computeAddress } = require("ethers"); // mengubah kunci publik menjadi alamat Ethereum

/** Alamat registri ERC-1056 resmi di Sepolia (konfigurasi bawaan ethr-did-resolver). */
const SEPOLIA_DID_REGISTRY = "0x03d5003bf0e79C5F5223588F347ebA39AfbC3818";

/**
 * Mengubah chainId (bigint/number) menjadi string hex, misalnya 11155111 → "0xaa36a7".
 * @param {bigint|number} chainId
 */
function chainIdHex(chainId) {
  return "0x" + BigInt(chainId).toString(16); // basis 16 = heksadesimal
}

/**
 * Membuat DID issuer dari wallet ethers.
 * @param {bigint|number} chainId jaringan tempat registri DID berada
 * @param {import("ethers").Wallet} wallet wallet issuer
 * @returns {string} did:ethr:<chainId>:<kunci publik terkompresi>
 */
function makeDid(chainId, wallet) {
  return `did:ethr:${chainIdHex(chainId)}:${wallet.signingKey.compressedPublicKey}`; // kunci publik terkompresi = 33 byte (awalan 02/03 + koordinat x)
}

/** Mengubah hex (tanpa 0x) menjadi base64url, format koordinat di JWK. */
function hexToB64url(hex) {
  return Buffer.from(hex, "hex").toString("base64url"); // hex → byte → base64url (base64 yang aman untuk URL)
}

/**
 * Kunci publik wallet dalam format JWK secp256k1 (x, y).
 * @param {import("ethers").Wallet} wallet
 */
function walletToPublicJwk(wallet) {
  const uncompressed = wallet.signingKey.publicKey; // "0x04" + x(64 hex) + y(64 hex)
  return {
    kty: "EC", // jenis kunci: Elliptic Curve
    crv: "secp256k1", // kurva yang sama dengan wallet Ethereum
    x: hexToB64url(uncompressed.slice(4, 68)), // koordinat x (lewati "0x04")
    y: hexToB64url(uncompressed.slice(68)), // koordinat y
  };
}

/**
 * Kunci privat wallet dalam format JWK (dipakai jose untuk menandatangani VC).
 * Hanya dipakai di dalam layanan issuer; tidak pernah dikirim ke mana pun.
 * @param {import("ethers").Wallet} wallet
 */
function walletToPrivateJwk(wallet) {
  return { ...walletToPublicJwk(wallet), d: hexToB64url(wallet.privateKey.slice(2)) }; // JWK publik + "d" (kunci privat)
}

/**
 * Mengubah JWK publik secp256k1 menjadi alamat Ethereum.
 * Alamat inilah yang menjadi issuerId (kunci tabel Registry dan masukan C).
 * @param {{x: string, y: string}} jwk
 */
function jwkToAddress(jwk) {
  const x = Buffer.from(jwk.x, "base64url").toString("hex"); // koordinat x kembali ke hex
  const y = Buffer.from(jwk.y, "base64url").toString("hex"); // koordinat y kembali ke hex
  return computeAddress("0x04" + x + y); // alamat = 20 byte terakhir keccak256(kunci publik)
}

/**
 * Membuat resolver did:ethr untuk satu jaringan.
 * @param {object} p
 * @param {import("ethers").Provider} p.provider penyedia koneksi blockchain
 * @param {bigint|number} p.chainId chainId jaringan
 * @param {string} p.registryAddress alamat registri ERC-1056 di jaringan tersebut
 * @returns {Resolver}
 */
function createDidResolver({ provider, chainId, registryAddress }) {
  return new Resolver( // resolver umum ...
    getResolver({ // ... diisi kemampuan membaca did:ethr
      networks: [{ name: chainIdHex(chainId), chainId: BigInt(chainId), provider, registry: registryAddress }], // jaringan mana dan di alamat mana registri ERC-1056 berada
    })
  );
}

/**
 * Me-resolve DID issuer dan mengambil kunci publik JWK serta alamatnya
 * (BPS-3 langkah 6, Algoritma 3.3 baris 3).
 * @param {Resolver} resolver
 * @param {string} did
 * @returns {Promise<{jwk: object, address: string, kid: string}>}
 */
async function resolveIssuerKey(resolver, did) {
  const result = await resolver.resolve(did); // baca registri ERC-1056 di blockchain → dokumen DID
  if (!result.didDocument) { // DID tidak dikenal / jaringan salah
    throw new Error(`DID tidak dapat di-resolve: ${result.didResolutionMetadata?.error || "tidak diketahui"}`);
  }
  const vm = (result.didDocument.verificationMethod || []).find((m) => m.publicKeyJwk); // cari "verification method" yang memuat kunci publik JWK
  if (!vm) throw new Error("Dokumen DID tidak memuat publicKeyJwk"); // tanpa kunci publik, tanda tangan tidak bisa diperiksa
  return { jwk: vm.publicKeyJwk, address: jwkToAddress(vm.publicKeyJwk), kid: vm.id }; // kunci publik + alamat issuer (issuerId) + id kunci
}

module.exports = { // fungsi yang boleh dipakai file lain
  SEPOLIA_DID_REGISTRY,
  chainIdHex,
  makeDid,
  walletToPublicJwk,
  walletToPrivateJwk,
  jwkToAddress,
  createDidResolver,
  resolveIssuerKey,
};
