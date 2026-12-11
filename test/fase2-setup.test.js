/**
 * fase2-setup.test.js — Tes FASE 2: hasil trusted setup Groth16.
 *
 * Memastikan untuk SETIAP kedalaman (8, 16, 24, 32):
 *   - berkas proving key, verification key, dan kontrak Verifier utuh (hash sama dengan
 *     catatan results/fase2-setup.json) dan dibuat untuk sirkuit (R1CS) yang sekarang,
 *   - bukti dapat dibuat dan diverifikasi off-chain (groth16.verify),
 *   - urutan public signal adalah [C, root, ctx],
 *   - mengubah satu saja public input (C, root, atau ctx) membuat bukti DITOLAK,
 *   - kontrak Verifier dikompilasi Hardhat dan menerima bukti sah di EVM lokal.
 * Ditambah: bukti kedalaman 8 tidak berlaku untuk kunci kedalaman 32, dan rahasia s yang salah
 * tidak dapat menghasilkan bukti (F7).
 *
 * Ada satu kelompok tes TAMBAHAN di luar Bab III (keputusan 2d): serangan isOld0 pada tingkat
 * BUKTI sungguhan. Sejak perbaikan isOld0, sirkuit utama menolak serangan itu: bukti tidak dapat dibuat. Kelompok itu ditandai jelas dan dapat dihapus tanpa memengaruhi tes lain.
 *
 * Jalankan:  npm run test:fase2   (kunci hasil setup sudah ada di build/keys/)
 */

const fs = require("fs"); // membaca berkas
const path = require("path"); // menyusun alamat berkas
const { expect } = require("chai"); // pernyataan tes
const hre = require("hardhat"); // lingkungan Hardhat: jaringan lokal dan hasil kompilasi kontrak
const { ethers } = require("ethers"); // ethers.js: mendeploy dan memanggil kontrak
const { // fungsi yang dipakai, dari src/common
  DEPTHS, // empat kedalaman pohon
  ROOT, // folder utama proyek
  RevocationTree, // pohon pencabutan
  circuitPaths, // lokasi berkas build
  generateProof, // pembuat bukti Groth16
  verifyProofOffChain, // pemeriksa bukti off-chain
  loadVerificationKey, // pembaca verification key
  toSolidityProof, // pengubah format bukti untuk kontrak
  sha256Berkas, // hash berkas yang tahan perbedaan CRLF/LF
} = require("../src/common"); // semua diambil dari pintu masuk src/common/index.js
const { // pembantu tes
  makeCredential, // membuat kredensial
  makeSession, // membuat sesi (nonce + ctx)
  makeValidInput, // input sirkuit yang sah
  revokeRandom, // mengisi pohon dengan pencabutan acak
  makeRevokedCredential, // kredensial yang sudah dicabut
  makeIsOld0AttackInput, // input serangan isOld0 (tambahan, keputusan 1c)
} = require("./helpers/fixtures"); // semua diambil dari test/helpers/fixtures.js

const setupRecord = JSON.parse(fs.readFileSync(path.join(ROOT, "results", "fase2-setup.json"), "utf8")); // catatan resmi trusted setup

/** Hash SHA-256 berkas (alamat relatif terhadap folder utama), untuk dicocokkan dengan catatan setup. */
const sha256 = (file) => sha256Berkas(path.join(ROOT, file)); // hash heksadesimal; berkas teks dinormalkan ke LF agar tahan CRLF Windows

/**
 * Mendeploy kontrak Verifier hasil kompilasi Hardhat ke jaringan lokal (di dalam proses ini).
 * @param {number} depth kedalaman pohon
 * @returns {Promise<ethers.Contract>} kontrak yang sudah terpasang
 */
async function deployVerifier(depth) { // memasang kontrak Verifier di EVM lokal
  const artifact = await hre.artifacts.readArtifact(circuitPaths(depth).verifierContractName); // ABI + bytecode hasil kompilasi
  const provider = new ethers.BrowserProvider(hre.network.provider); // menyambungkan ethers ke jaringan lokal Hardhat
  const signer = await provider.getSigner(0); // akun pertama (sudah berisi ETH uji)
  const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, signer); // pabrik kontrak
  const contract = await factory.deploy(); // pasang kontrak
  await contract.waitForDeployment(); // tunggu sampai terpasang
  return contract; // kontrak siap dipanggil
}

describe("FASE 2 — Trusted setup Groth16", function () { // kelompok tes terbesar: seluruh fase 2
  it("berkas ptau fase 1 yang dipakai adalah powersOfTau28_hez_final_16.ptau, 1 kontribusi + beacon", function () { // tes catatan ptau
    expect(setupRecord.ptau.file).to.match(/powersOfTau28_hez_final_16\.ptau$/); // berkas yang dirujuk Bab III 3.3.6
    expect(setupRecord.contributions).to.equal(1); // satu kontribusi + satu beacon
    expect(setupRecord.beacon.hex).to.match(/^[0-9a-f]{64}$/); // beacon tercatat (SHA-256 berupa 64 karakter heksadesimal)
  });

  for (const depth of DEPTHS) { // ulangi untuk d = 8, 16, 24, 32
    describe(`kedalaman d = ${depth}`, function () { // kelompok tes untuk satu kedalaman
      const record = setupRecord.results.find((r) => r.depth === depth); // catatan hash kedalaman ini
      let proof; // bukti sah yang dipakai beberapa tes
      let publicSignals; // public signal bukti itu
      let expected; // urutan public signal yang diharapkan
      let verifier; // kontrak Verifier terpasang di EVM lokal

      before(async function () { // dijalankan SEKALI sebelum tes-tes di kelompok ini
        const tree = await RevocationTree.create(depth); // pohon baru berisi daun genesis
        await revokeRandom(tree, 3); // beberapa pencabutan lain agar lintasan realistis
        const cred = await makeCredential(); // kredensial aktif
        const session = await makeSession(); // nonce + ctx
        const input = await makeValidInput(tree, cred, session.ctx); // input sirkuit yang sah
        expected = [input.C, input.root, input.ctx]; // urutan public signal yang diharapkan
        ({ proof, publicSignals } = await generateProof(depth, input)); // bukti Groth16 sungguhan
        verifier = await deployVerifier(depth); // pasang kontrak Verifier di EVM lokal
      });

      it("zkey, verification key, dan Verifier.sol utuh (hash sama dengan catatan setup)", function () { // tes integritas berkas
        expect(sha256(record.zkey.file)).to.equal(record.zkey.sha256); // proving key tidak berubah
        expect(sha256(record.vkey.file)).to.equal(record.vkey.sha256); // verification key tidak berubah
        expect(sha256(record.verifierSol.file)).to.equal(record.verifierSol.sha256); // kontrak Verifier tidak berubah
      });

      it("kunci dibuat untuk sirkuit (R1CS) yang sekarang, bukan sirkuit lama", function () { // tes kunci tidak basi
        expect(sha256(record.r1cs.file)).to.equal(record.r1cs.sha256); // R1CS sekarang = R1CS saat setup dijalankan
      });

      it("verification key: protokol groth16, kurva bn128, 3 public input", function () { // tes format verification key
        const vkey = loadVerificationKey(depth); // baca verification key
        expect(vkey.protocol).to.equal("groth16"); // protokol Groth16
        expect(vkey.curve).to.equal("bn128"); // bn128 = BN254
        expect(vkey.nPublic).to.equal(3); // C, root, ctx
      });

      it("kontrak Verifier bernama Groth16Verifier_d" + depth, function () { // tes nama kontrak
        const sol = fs.readFileSync(circuitPaths(depth).verifierSol, "utf8"); // baca kode Solidity
        expect(sol).to.include(`contract Groth16Verifier_d${depth}`); // nama unik per kedalaman
      });

      it("bukti sah diterima off-chain dan public signal berurutan [C, root, ctx]", async function () { // tes bukti sah
        expect(publicSignals).to.deep.equal(expected); // urutan public signal
        expect(await verifyProofOffChain(depth, proof, publicSignals)).to.equal(true); // groth16.verify
      });

      it("mengganti C, root, atau ctx pada public signal membuat bukti DITOLAK", async function () { // tes pengikatan public input
        for (let idx = 0; idx < 3; idx++) { // ubah satu per satu: C, lalu root, lalu ctx
          const tampered = [...publicSignals]; // salin public signal
          tampered[idx] = (BigInt(tampered[idx]) + 1n).toString(); // tambah 1 pada satu nilai
          expect(await verifyProofOffChain(depth, proof, tampered)).to.equal(false); // bukti tidak lagi cocok
        }
      });

      it("Verifier dikompilasi Hardhat: ada fungsi verifyProof(a, b, c, uint256[3])", async function () { // tes hasil kompilasi
        const artifact = await hre.artifacts.readArtifact(circuitPaths(depth).verifierContractName); // hasil kompilasi
        expect(artifact.bytecode.length).to.be.greaterThan(2); // ada bytecode ("0x" saja berarti kosong)
        const fn = artifact.abi.find((x) => x.type === "function" && x.name === "verifyProof"); // cari fungsi verifyProof
        expect(fn).to.not.equal(undefined); // fungsi ada
        expect(fn.inputs.length).to.equal(4); // a, b, c, pubSignals
        expect(fn.inputs[3].internalType).to.equal("uint256[3]"); // tiga public input
      });

      it("Verifier on-chain (EVM lokal) menerima bukti sah dan menolak public input yang diubah", async function () { // tes kontrak sungguhan
        const sp = toSolidityProof(proof); // format argumen kontrak
        expect(await verifier.verifyProof(sp.a, sp.b, sp.c, publicSignals)).to.equal(true); // bukti sah diterima kontrak
        for (let idx = 0; idx < 3; idx++) { // ubah satu per satu: C, root, ctx
          const tampered = [...publicSignals]; // salin public signal
          tampered[idx] = (BigInt(tampered[idx]) + 1n).toString(); // tambah 1 pada satu nilai
          expect(await verifier.verifyProof(sp.a, sp.b, sp.c, tampered)).to.equal(false); // kontrak menolak
        }
      });
    });
  }

  it("bukti kedalaman 8 tidak berlaku untuk verification key kedalaman 32", async function () { // tes kunci tidak tertukar
    const tree = await RevocationTree.create(8); // pohon d = 8
    const cred = await makeCredential(); // kredensial aktif
    const session = await makeSession(); // sesi baru
    const input = await makeValidInput(tree, cred, session.ctx); // input sah
    const { proof, publicSignals } = await generateProof(8, input); // bukti d = 8
    expect(await verifyProofOffChain(32, proof, publicSignals)).to.equal(false); // diperiksa dengan kunci d = 32 → ditolak
  });

  it("F7: rahasia s yang salah tidak dapat menghasilkan bukti", async function () { // tes F7 pada tingkat bukti
    const tree = await RevocationTree.create(8); // pohon d = 8
    const cred = await makeCredential(); // kredensial aktif
    const session = await makeSession(); // sesi baru
    const input = await makeValidInput(tree, cred, session.ctx); // input sah
    input.s = (cred.s + 1n).toString(); // ganti s dengan tebakan salah
    let galat = null; // menampung galat bila ada
    try { // coba buat bukti
      await generateProof(8, input); // seharusnya gagal
    } catch (e) { // galat berarti bukti tidak dapat dibuat
      galat = e; // simpan galat
    }
    expect(galat).to.not.equal(null); // tidak ada bukti yang dihasilkan
  });

  describe("TAMBAHAN di luar Bab III (keputusan 2d): serangan isOld0 pada tingkat bukti", function () { // dapat dihapus tanpa memengaruhi tes lain
    it("sirkuit utama (dengan constraint isOld0 biner): kredensial yang SUDAH DICABUT tidak dapat menghasilkan bukti", async function () { // serangan gagal pada pembuatan bukti sungguhan
      const tree = await RevocationTree.create(8); // pohon d = 8
      const cred = await makeRevokedCredential(tree); // kredensial ini SUDAH DICABUT
      const session = await makeSession(); // sesi baru
      const input = await makeIsOld0AttackInput(tree, cred, session.ctx); // input serangan isOld0 (isOld0 bukan 0 atau 1)
      let galat = null; // galat yang ditangkap
      try { // coba buat bukti dari witness serangan
        await generateProof(8, input); // witness melanggar constraint isOld0 biner
      } catch (e) { // galat berarti bukti tidak dapat dibuat
        galat = e; // simpan galat
      }
      expect(galat, "bukti serangan seharusnya tidak dapat dibuat").to.not.equal(null); // tidak ada bukti yang dihasilkan
    });
  });
});
