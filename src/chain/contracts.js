/**
 * contracts.js — Memuat artefak kontrak dan men-deploy kontrak modul (fase 3).
 *
 * Dipakai oleh tes (fase 3 dan seterusnya), peragaan, benchmark (fase 7), dan demonstrasi jaringan (fase 8).
 * Artefak dibaca dari hasil kompilasi Hardhat (folder build/hardhat-artifacts), yang dibuat otomatis oleh
 * `hardhat test`, `hardhat run`, atau `npm run contracts:compile`.
 *
 * Istilah:
 *   artefak = hasil kompilasi kontrak: ABI (daftar fungsi) + bytecode (program EVM)
 *   deploy  = mengirim bytecode ke blockchain sebagai transaksi, sehingga kontrak punya alamat
 */

const fs = require("fs"); // membaca berkas artefak JSON
const path = require("path"); // menyusun alamat berkas
const { ContractFactory, Contract, HDNodeWallet, Mnemonic } = require("ethers"); // alat deploy, objek kontrak, dan dompet dari mnemonic
const { ROOT } = require("../common/paths"); // folder utama proyek

/** Artefak registri ERC-1056 (did:ethr) dari paket ethr-did-registry; sudah terkompilasi di dalam paket npm (fase 4). */
const DID_REGISTRY_ARTIFACT = require("ethr-did-registry/artifacts/contracts/EthereumDIDRegistry.sol/EthereumDIDRegistry.json"); // ABI + bytecode registri DID

/**
 * Membaca artefak (ABI + bytecode) hasil kompilasi Hardhat.
 * @param {string} sourceFile path berkas .sol relatif terhadap contracts/
 * @param {string} contractName nama kontrak
 */
function loadArtifact(sourceFile, contractName) { // membaca satu artefak
  const file = path.join(ROOT, "build", "hardhat-artifacts", "contracts", sourceFile, `${contractName}.json`); // lokasi artefak hasil kompilasi
  if (!fs.existsSync(file)) { // belum dikompilasi
    throw new Error(`Artefak ${contractName} belum ada. Jalankan: npm run contracts:compile`); // petunjuk bagi pengguna
  }
  return JSON.parse(fs.readFileSync(file, "utf8")); // { abi, bytecode, deployedBytecode, ... }
}

/** ABI dan bytecode RevocationRegistry. */
const registryArtifact = () => loadArtifact("RevocationRegistry.sol", "RevocationRegistry"); // artefak Registry

/** ABI dan bytecode Groth16Verifier_d{depth}. */
const verifierArtifact = (depth) => loadArtifact(`verifiers/Verifier_d${depth}.sol`, `Groth16Verifier_d${depth}`); // artefak Verifier per kedalaman

/**
 * Men-deploy pasangan kontrak modul: Groth16Verifier_d{depth} lalu RevocationRegistry.
 * @param {import("ethers").Signer} deployer akun yang membayar deploy
 * @param {number} depth kedalaman pohon (default 32)
 * @returns {Promise<{registry: Contract, verifier: Contract, txHashes: string[]}>}
 */
async function deployRevocationSystem(deployer, depth = 32) { // memasang Verifier lalu Registry
  const va = verifierArtifact(depth); // artefak kontrak pemeriksa bukti untuk kedalaman ini
  const verifier = await new ContractFactory(va.abi, va.bytecode, deployer).deploy(); // TRANSAKSI 1: deploy Groth16Verifier
  await verifier.waitForDeployment(); // tunggu sampai masuk blok
  const ra = registryArtifact(); // artefak RevocationRegistry
  const registry = await new ContractFactory(ra.abi, ra.bytecode, deployer).deploy(await verifier.getAddress()); // TRANSAKSI 2: deploy Registry; alamat Verifier masuk ke konstruktor
  await registry.waitForDeployment(); // tunggu sampai masuk blok
  return { // objek kontrak dan hash transaksi
    registry, // objek kontrak Registry (tersambung ke deployer)
    verifier, // objek kontrak Verifier
    txHashes: [verifier.deploymentTransaction().hash, registry.deploymentTransaction().hash], // hash kedua transaksi deploy
  };
}

/**
 * Men-deploy registri ERC-1056 untuk did:ethr (fase 4). HANYA untuk jaringan lokal;
 * di Sepolia registri resmi sudah ada (SEPOLIA_DID_REGISTRY di did.js).
 * @param {import("ethers").Signer} deployer akun yang membayar deploy
 * @returns {Promise<Contract>}
 */
async function deployDidRegistry(deployer) { // memasang registri DID di jaringan lokal
  const c = await new ContractFactory(DID_REGISTRY_ARTIFACT.abi, DID_REGISTRY_ARTIFACT.bytecode, deployer).deploy(); // TRANSAKSI: deploy registri DID
  await c.waitForDeployment(); // tunggu sampai masuk blok
  return c; // objek kontrak registri DID
}

/**
 * Menghubungkan ke RevocationRegistry yang sudah di-deploy.
 * @param {string} address alamat kontrak
 * @param {import("ethers").ContractRunner} runner provider (baca) atau signer (tulis)
 */
function connectRegistry(address, runner) { // objek kontrak dari alamat yang sudah ada
  return new Contract(address, registryArtifact().abi, runner); // alamat + daftar fungsi + siapa yang memanggil
}

/**
 * Wallet akun bawaan jaringan lokal Hardhat (mnemonic standar "test test ... junk", fase 4).
 * Kunci privat akun ini DIKETAHUI SEMUA ORANG, jadi hanya untuk jaringan lokal: dibutuhkan untuk
 * membuat DID dan menandatangani VC dengan kunci yang sungguh ada. JANGAN dipakai di Sepolia.
 * @param {import("ethers").Provider} provider jaringan lokal
 * @param {number} count jumlah akun
 */
function localWallets(provider, count = 10) { // membuat wallet dengan kunci privat dari mnemonic publik
  const mnemonic = Mnemonic.fromPhrase("test test test test test test test test test test test junk"); // mnemonic PUBLIK bawaan Hardhat
  return Array.from({ length: count }, (_, i) => // buat `count` akun ...
    HDNodeWallet.fromMnemonic(mnemonic, `m/44'/60'/0'/0/${i}`).connect(provider) // ... akun ke-i menurut jalur standar Ethereum, tersambung ke jaringan
  );
}

module.exports = { // fungsi yang boleh dipakai file lain
  loadArtifact, // pembaca artefak
  registryArtifact, // artefak Registry
  verifierArtifact, // artefak Verifier
  deployRevocationSystem, // deploy Verifier + Registry
  deployDidRegistry, // deploy registri DID lokal (fase 4)
  localWallets, // wallet akun uji Hardhat (fase 4)
  connectRegistry, // sambung ke Registry yang sudah ada
};
