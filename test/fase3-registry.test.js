/**
 * fase3-registry.test.js — Tes FASE 3: kontrak RevocationRegistry + Verifier d = 32.
 *
 * Validasi lapis 2 dan 3 Bab III 3.9:
 *   - lapis 2: uji unit kontrak (hanya issuer pemilik yang mengubah root-nya,
 *              perilaku jendela W = 2, root 0 ditolak, isi storage);
 *   - lapis 3: setiap bukti diperiksa lewat jalur off-chain DAN jalur eth_call,
 *              dan kedua hasilnya harus sama.
 * Skenario F1, F2, F3, F5, F6, F8 dari Tabel 3.7 diuji pada tingkat kontrak.
 * Tambahan informatif: isi ledger tidak memuat C, ctx, atau bukti; gas updateRoot dari transaksi sungguhan.
 *
 * Jalankan:  npm run test:fase3
 */

const fs = require("fs"); // menulis catatan gas
const path = require("path"); // menyusun alamat berkas
const { expect } = require("chai"); // pernyataan tes
const hre = require("hardhat"); // lingkungan Hardhat: jaringan lokal dan konfigurasi kompilasi
const { ethers } = require("ethers"); // ethers.js: mendeploy dan memanggil kontrak
const { // fungsi yang dipakai, dari src/common
  ROOT, // folder utama proyek
  MAIN_DEPTH, // kedalaman konfigurasi utama (32)
  RevocationTree, // pohon pencabutan
  addressToField, // alamat → bilangan
  computeContext, // ctx = Poseidon(nonce, verifierId)
  generateNonce, // nonce acak
  generateProof, // pembuat bukti Groth16
  verifyProofOffChain, // pemeriksa bukti off-chain
  toSolidityProof, // pengubah format bukti untuk kontrak
} = require("../src/common"); // semua diambil dari pintu masuk src/common/index.js
const { deployRevocationSystem } = require("../src/chain/contracts"); // deploy Verifier + Registry
const { SLOT, slotMapping, bacaState, pindaiLedger, ringkasTransaksi, gasIntrinsik } = require("../src/chain/inspeksi"); // pemeriksa isi blockchain
const { makeCredential, makeSession, makeValidInput, makeRevokedCredential, VERIFIER_B } = require("./helpers/fixtures"); // pembantu tes

const DEPTH = MAIN_DEPTH; // 32, konfigurasi utama

describe("FASE 3 — Kontrak RevocationRegistry (d = 32)", function () { // kelompok tes terbesar: seluruh fase 3
  const provider = new ethers.BrowserProvider(hre.network.provider, undefined, { cacheTimeout: -1 }); // jaringan lokal Hardhat; cache dimatikan karena ethers menyimpan permintaan baca identik 250 ms sehingga bisa basi setelah transaksi
  let registry; // kontrak yang diuji
  let deployer; // akun yang mendeploy kontrak
  let issuer1; // akun uji issuer 1
  let issuer2; // akun uji issuer 2
  let addr1; // alamat issuer 1
  let addr2; // alamat issuer 2
  let tree; // pohon pencabutan milik issuer1

  /** Jalur eth_call: memanggil Registry.check() sebagai fungsi view (BPS-3 langkah 10, jalur on-chain). */
  async function onChainCheck(issuerAddr, proof, C, root, ctx) { // pemeriksaan lewat kontrak
    const { a, b, c } = toSolidityProof(proof); // format bukti untuk Solidity
    return registry.check(issuerAddr, a, b, c, C, root, ctx); // fungsi view → eth_call
  }

  /** Jalur off-chain: isValidRoot lewat eth_call + groth16.verify lokal (BPS-3 langkah 10, jalur off-chain). */
  async function offChainCheck(issuerAddr, proof, C, root, ctx) { // pemeriksaan di komputer sendiri
    if (!(await registry.isValidRoot(issuerAddr, root))) return false; // root di luar jendela → tolak
    return verifyProofOffChain(DEPTH, proof, [C.toString(), root.toString(), ctx.toString()]); // periksa bukti di komputer sendiri
  }

  /** Menjalankan KEDUA jalur, memastikan hasilnya sama, lalu mengembalikan hasilnya. */
  async function bothPaths(issuerAddr, proof, C, root, ctx) { // dua jalur harus sama
    const on = await onChainCheck(issuerAddr, proof, C, root, ctx); // jalur eth_call
    const off = await offChainCheck(issuerAddr, proof, C, root, ctx); // jalur off-chain
    expect(on, "hasil jalur eth_call harus sama dengan jalur off-chain").to.equal(off); // validasi lapis 3
    return on; // hasil bersama
  }

  /** Simulasi pergantian hari: cabut satu kredensial acak lalu updateRoot. */
  async function nextDayWithRevocation() { // satu hari berlalu
    await makeRevokedCredential(tree); // root pohon berubah
    await (await registry.connect(issuer1).updateRoot(tree.root)).wait(); // TRANSAKSI updateRoot
    return tree.root; // root hari ini
  }

  beforeEach(async function () { // kontrak baru untuk SETIAP tes
    [deployer, issuer1, issuer2] = [await provider.getSigner(0), await provider.getSigner(1), await provider.getSigner(2)]; // akun ke-0 untuk deploy, ke-1 dan ke-2 issuer
    addr1 = await issuer1.getAddress(); // alamat issuer 1
    addr2 = await issuer2.getAddress(); // alamat issuer 2
    ({ registry } = await deployRevocationSystem(deployer, DEPTH)); // Verifier lalu Registry
    tree = await RevocationTree.create(DEPTH); // sudah berisi daun genesis
  });

  describe("updateRoot dan isValidRoot (Algoritma 3.2)", function () { // uji unit kontrak (lapis 2)
    it("issuer baru: root, prevRoot, epoch = 0 dan root 0 tidak pernah sah", async function () { // keadaan awal
      expect(await registry.epoch(addr1)).to.equal(0n); // epoch awal 0
      expect(await registry.root(addr1)).to.equal(0n); // root awal 0
      expect(await registry.prevRoot(addr1)).to.equal(0n); // prevRoot awal 0
      expect(await registry.isValidRoot(addr1, 0n)).to.equal(false); // root 0 selalu ditolak
    });

    it("updateRoot menggeser root ke prevRoot, menaikkan epoch, dan memancarkan RootUpdated", async function () { // perilaku inti Algoritma 3.2
      const r1 = tree.root; // root genesis
      const receipt = await (await registry.connect(issuer1).updateRoot(r1)).wait(); // hari 1
      const ev = receipt.logs.map((l) => registry.interface.parseLog(l)).find((e) => e && e.name === "RootUpdated"); // event dari log transaksi
      expect(ev.args.issuer).to.equal(addr1); // issuer = pengirim transaksi
      expect(ev.args.epoch).to.equal(1n); // epoch 1
      expect(ev.args.root).to.equal(r1); // root yang dipublikasikan
      const r2 = await nextDayWithRevocation(); // hari ke-2
      expect(await registry.root(addr1)).to.equal(r2); // root = terbaru
      expect(await registry.prevRoot(addr1)).to.equal(r1); // prevRoot = sebelumnya
      expect(await registry.epoch(addr1)).to.equal(2n); // epoch 2
    });

    it("keputusan 1a: root genesis diterima sejak hari pertama", async function () { // daun genesis
      await registry.connect(issuer1).updateRoot(tree.root); // hari 1
      expect(await registry.isValidRoot(addr1, tree.root)).to.equal(true); // root genesis sah
    });

    it("updateRoot tetap dipanggil walau tanpa pencabutan: epoch naik, root sama", async function () { // hari tanpa pencabutan
      await registry.connect(issuer1).updateRoot(tree.root); // hari 1
      await registry.connect(issuer1).updateRoot(tree.root); // hari tanpa pencabutan
      expect(await registry.epoch(addr1)).to.equal(2n); // epoch naik
      expect(await registry.root(addr1)).to.equal(await registry.prevRoot(addr1)); // root sama dengan prevRoot
    });

    it("issuer lain hanya mengubah root miliknya sendiri (identitas = msg.sender)", async function () { // isolasi antar issuer
      await registry.connect(issuer1).updateRoot(tree.root); // issuer 1
      await registry.connect(issuer2).updateRoot(12345n); // issuer 2 mengirim root sendiri
      expect(await registry.root(addr1)).to.equal(tree.root); // root issuer 1 tidak terganggu
      expect(await registry.epoch(addr1)).to.equal(1n); // epoch issuer 1 tidak terganggu
      expect(await registry.root(addr2)).to.equal(12345n); // root issuer 2
    });

    it("jendela W = 2: root e dan e-1 diterima, root e-2 ditolak", async function () { // jendela riwayat
      await registry.connect(issuer1).updateRoot(tree.root); // hari 1
      const rA = tree.root; // hari 1
      const rB = await nextDayWithRevocation(); // hari 2
      const rC = await nextDayWithRevocation(); // hari 3
      expect(await registry.isValidRoot(addr1, rC)).to.equal(true); // e
      expect(await registry.isValidRoot(addr1, rB)).to.equal(true); // e-1
      expect(await registry.isValidRoot(addr1, rA)).to.equal(false); // e-2
    });

    it("isi storage: tiga slot per issuer sama dengan getter, dan tidak ada penyimpanan lain", async function () { // storage mentah
      await registry.connect(issuer1).updateRoot(tree.root); // hari 1
      const r2 = await nextDayWithRevocation(); // hari 2
      const mentah = await bacaState(provider, await registry.getAddress(), addr1); // isi storage tanpa getter
      expect(mentah.root).to.equal(await registry.root(addr1)); // slot root = getter
      expect(mentah.prevRoot).to.equal(await registry.prevRoot(addr1)); // slot prevRoot = getter
      expect(mentah.epoch).to.equal(await registry.epoch(addr1)); // slot epoch = getter
      expect(mentah.root).to.equal(r2); // isinya memang root hari ke-2
      expect(mentah.slot.root).to.equal(slotMapping(addr1, SLOT.root)); // alamat slot mengikuti aturan mapping Solidity
      for (const n of [3n, 4n, 5n]) { // slot polos setelah ketiga mapping
        expect(BigInt(await provider.getStorage(await registry.getAddress(), n))).to.equal(0n); // tidak ada variabel penyimpanan lain
      }
    });
  });

  describe("check() lewat eth_call: skenario Tabel 3.7", function () { // uji skenario (lapis 3)
    let cred; // kredensial uji
    let session; // sesi verifikasi uji
    let proof; // bukti Groth16 untuk root hari 1
    let r1; // root hari 1

    beforeEach(async function () { // sebelum setiap tes skenario
      await registry.connect(issuer1).updateRoot(tree.root); // hari 1: root genesis dipublikasikan
      r1 = tree.root; // simpan root hari 1
      cred = await makeCredential(addr1, 1n); // issuerId = alamat issuer1
      session = await makeSession(); // verifier A
      ({ proof } = await generateProof(DEPTH, await makeValidInput(tree, cred, session.ctx))); // bukti sungguhan
    });

    it("F1: kredensial sah dengan root epoch terkini -> DITERIMA, tanpa transaksi", async function () { // F1
      const blokSebelum = await provider.getBlockNumber(); // nomor blok sebelum
      expect(await bothPaths(addr1, proof, cred.C, r1, session.ctx)).to.equal(true); // diterima
      expect(await provider.getBlockNumber()).to.equal(blokSebelum); // eth_call tidak membuat blok baru (kriteria P2)
    });

    it("F2: root epoch e-1 -> DITERIMA", async function () { // F2
      await nextDayWithRevocation(); // r1 kini e-1
      expect(await bothPaths(addr1, proof, cred.C, r1, session.ctx)).to.equal(true); // diterima
    });

    it("F3: root epoch e-2 (root berbeda tiap epoch) -> DITOLAK", async function () { // F3
      await nextDayWithRevocation(); // hari 2
      await nextDayWithRevocation(); // r1 kini e-2
      expect(await bothPaths(addr1, proof, cred.C, r1, session.ctx)).to.equal(false); // ditolak
    });

    it("F5: bukti dipresentasikan ke verifier lain (verifierId berbeda) -> DITOLAK", async function () { // F5
      const ctxB = await computeContext(session.nonce, addressToField(VERIFIER_B)); // ctx verifier B
      expect(await bothPaths(addr1, proof, cred.C, r1, ctxB)).to.equal(false); // ditolak
    });

    it("F6: bukti dipakai di sesi lain (nonce berbeda) -> DITOLAK", async function () { // F6
      const ctxNew = await computeContext(generateNonce(), session.verifierId); // ctx sesi baru
      expect(await bothPaths(addr1, proof, cred.C, r1, ctxNew)).to.equal(false); // ditolak
    });

    it("F8: commitment pada bukti berbeda dengan commitment pada VC -> DITOLAK", async function () { // F8
      const other = await makeCredential(addr1, 1n); // C kredensial lain
      expect(await bothPaths(addr1, proof, other.C, r1, session.ctx)).to.equal(false); // ditolak
    });

    it("issuer tidak sesuai (root diperiksa terhadap issuer lain) -> DITOLAK", async function () { // issuer lain
      await registry.connect(issuer2).updateRoot(999n); // issuer 2 punya root sendiri
      expect(await bothPaths(addr2, proof, cred.C, r1, session.ctx)).to.equal(false); // r1 bukan root issuer 2
    });

    it("pencabutan berlaku paling lama 2 epoch: bukti lama lolos di e-1, ditolak di e-2, bukti baru mustahil", async function () { // masa toleransi
      await tree.revoke(cred.C); // kredensial dicabut hari ini
      await registry.connect(issuer1).updateRoot(tree.root); // root baru dipublikasikan
      expect(await bothPaths(addr1, proof, cred.C, r1, session.ctx)).to.equal(true); // bukti lama (r1 = e-1) masih di masa toleransi
      await nextDayWithRevocation(); // hari berikutnya r1 menjadi e-2
      expect(await bothPaths(addr1, proof, cred.C, r1, session.ctx)).to.equal(false); // bukti lama ditolak
      let err = null; // menampung galat
      try { await tree.getNonInclusionWitness(cred.C); } catch (e) { err = e; } // bukti baru terhadap root terkini
      expect(err).to.not.equal(null); // tidak dapat dibuat (F4)
    });

    it("ledger tidak memuat C, ctx, maupun bukti; check() tidak pernah menjadi transaksi (P2)", async function () { // jejak di ledger
      await bothPaths(addr1, proof, cred.C, r1, session.ctx); // check() dipanggil
      await nextDayWithRevocation(); // satu transaksi updateRoot lagi
      const { a, b, c } = toSolidityProof(proof); // titik-titik bukti
      const cari = { C: cred.C, ctx: session.ctx, a0: a[0], a1: a[1], b00: b[0][0], c0: c[0], root1: r1 }; // nilai yang dicari di ledger
      const jumlah = await pindaiLedger(provider, cari); // hitung kemunculan di semua transaksi dan log
      expect(jumlah.C).to.equal(0); // commitment tidak ada di ledger
      expect(jumlah.ctx).to.equal(0); // ctx tidak ada di ledger
      expect(jumlah.a0 + jumlah.a1 + jumlah.b00 + jumlah.c0).to.equal(0); // bukti tidak ada di ledger
      expect(jumlah.root1).to.be.greaterThan(0); // pembanding: root yang dipublikasikan memang tercatat
      const { perFungsi } = await ringkasTransaksi(provider); // jumlah transaksi per fungsi
      expect(perFungsi.check ?? 0).to.equal(0); // tidak ada transaksi check()
      expect(perFungsi.updateRoot).to.be.greaterThan(0); // pembanding: updateRoot tercatat
    });
  });

  describe("Pengukuran gas awal (informatif; pengukuran resmi di fase 7)", function () { // gas dari transaksi sungguhan
    it("mencatat gas updateRoot dalam empat kondisi dan gas check()", async function () { // gas
      const kirim = async (r) => { // satu transaksi updateRoot; mengembalikan gas total dan gas eksekusi
        const tx = await registry.connect(issuer1).updateRoot(r); // kirim transaksi
        const rc = await tx.wait(); // tunggu masuk blok
        return { total: Number(rc.gasUsed), eksekusi: Number(rc.gasUsed) - gasIntrinsik(tx.data) }; // gas receipt dan bagian eksekusi kontrak
      };
      const rA = tree.root; // root hari 1
      const pertama = await kirim(rA); // kondisi 1: issuer baru (semua slot dari nol)
      await makeRevokedCredential(tree); // pohon berubah
      const rB = tree.root; // root baru
      const berubah = await kirim(rB); // kondisi 2: root berubah
      const tetapPertama = await kirim(rB); // kondisi 3: root tetap, pertama kali setelah perubahan (prevRoot ikut berubah)
      const tetapBerturut = await kirim(rB); // kondisi 4: root tetap berturut-turut (hanya epoch berubah)

      const cred = await makeCredential(addr1, 1n); // kredensial uji
      const session = await makeSession(); // sesi uji
      const { proof } = await generateProof(DEPTH, await makeValidInput(tree, cred, session.ctx)); // bukti sungguhan
      const { a, b, c } = toSolidityProof(proof); // format kontrak
      const gasCheck = await registry.check.estimateGas(addr1, a, b, c, cred.C, tree.root, session.ctx); // gas check() bila dijadikan transaksi

      const solc = hre.config.solidity.compilers[0]; // pengaturan compiler
      const gas = { // catatan hasil
        catatan: "gas dari receipt transaksi di Hardhat Network lokal; pengukuran resmi Tabel 3.9 dilakukan di fase 7",
        depth: DEPTH, // kedalaman pohon
        updateRoot: { pertama: pertama.total, berubah: berubah.total, tetapPertama: tetapPertama.total, tetapBerturut: tetapBerturut.total }, // gas total empat kondisi (bergantung sedikit pada byte nol di root)
        updateRootEksekusi: { pertama: pertama.eksekusi, berubah: berubah.eksekusi, tetapPertama: tetapPertama.eksekusi, tetapBerturut: tetapBerturut.eksekusi }, // gas eksekusi kontrak (gas total dikurangi gas intrinsik calldata)
        checkViaEstimateGas: Number(gasCheck), // check() bila dijadikan transaksi
        lingkungan: { solc: solc.version, optimizerRuns: solc.settings.optimizer.runs, hardfork: hre.network.config.hardfork ?? "(bawaan Hardhat)" }, // pengaturan yang memengaruhi gas
      };
      fs.mkdirSync(path.join(ROOT, "results"), { recursive: true }); // pastikan folder results ada
      fs.writeFileSync(path.join(ROOT, "results", "fase3-gas.json"), JSON.stringify(gas, null, 2) + "\n"); // simpan catatan gas
      expect(gas.updateRoot.tetapBerturut).to.be.lessThan(gas.updateRoot.tetapPertama); // kondisi 4 lebih murah daripada kondisi 3
      expect(gas.updateRoot.tetapBerturut).to.be.lessThan(gas.updateRoot.berubah); // kondisi 4 lebih murah daripada kondisi 2
      expect(gas.updateRoot.pertama).to.be.greaterThan(gas.updateRoot.tetapBerturut); // kondisi 1 lebih mahal daripada kondisi 4
      expect(gas.updateRootEksekusi.pertama).to.be.greaterThan(gas.updateRootEksekusi.berubah); // gas eksekusi: slot dari nol lebih mahal
    });
  });
});
