/**
 * gas.js — Pengukuran biaya gas on-chain di jaringan Hardhat lokal (Excel E8, Bab III 3.6.3 dan 3.7).
 *
 *   E8-01 gas deploy Registry dan Verifier + ukuran bytecode        E8-02 updateRoot PERTAMA (issuer baru) untuk dua issuer
 *   E8-03 updateRoot pertama dan keadaan tunak, 2 issuer × 30 epoch E8-04 updateRoot konstan terhadap n = 1/10/50/100 pencabutan per epoch
 *   E8-05 check() lewat estimateGas, 30 panggilan                   E8-06 komponen analitik (EIP-1108)
 *   E8-07 verifyProof sebagai transaksi: gas dan ukuran calldata    E8-08 pembanding status eksplisit (kontrak ExplicitStatus)
 *   E8-09 Bitstring Status List (ANALITIK + kompresi GZIP nyata)    E8-10 biaya tahunan per issuer (tunak × 365)
 *   E8-11 pengulangan: gas identik pada 3 pengulangan (determinisme)
 * Catatan fase 3: gas TOTAL updateRoot sedikit bergantung pada byte nol di root; perbandingan dilakukan pada gas EKSEKUSI
 * (gas total dikurangi gas intrinsik calldata). Kedua angka dilaporkan.
 *
 * Dipakai oleh: scripts/07-benchmark.js, scripts/fase7-peragaan.js, tes fase 7.
 */

const zlib = require("zlib"); // kompresi GZIP nyata untuk Bitstring
const { ContractFactory } = require("ethers"); // deploy kontrak pembanding
const common = require("../common"); // pohon, C
const { deployRevocationSystem, localWallets } = require("../chain/contracts"); // deploy modul + akun uji
const { gasIntrinsik } = require("../chain/inspeksi"); // gas dasar transaksi dari calldata
const { toSolidityProof } = require("../common/zk"); // format bukti untuk kontrak
const { buatCommitments } = require("./pohonIssuer"); // C acak untuk skenario n pencabutan

const fs = require("fs"); // membaca artefak kontrak pembanding
const path = require("path"); // menyusun alamat artefak
const { ROOT } = require("../common/paths"); // folder utama proyek

/** Memuat artefak kontrak pembanding hasil kompilasi Hardhat. */
function artefakPembanding() { // ABI + bytecode ExplicitStatus
  const file = path.join(ROOT, "build", "hardhat-artifacts", "contracts", "baseline", "ExplicitStatus.sol", "ExplicitStatus.json"); // lokasi artefak
  if (!fs.existsSync(file)) throw new Error("Artefak ExplicitStatus belum ada. Jalankan: npm run contracts:compile"); // petunjuk
  return JSON.parse(fs.readFileSync(file, "utf8")); // isi artefak
} // akhir artefakPembanding

/** Gas total dan gas eksekusi satu transaksi pemanggilan fungsi kontrak. */
async function kirim(kontrak, nama, argumen) { // mengirim transaksi dan mengukur gasnya
  const data = kontrak.interface.encodeFunctionData(nama, argumen); // calldata transaksi
  const tx = await kontrak[nama](...argumen); // kirim
  const rc = await tx.wait(); // tunggu masuk blok
  const total = Number(rc.gasUsed); // gas total terpakai
  return { total, eksekusi: total - gasIntrinsik(data), calldataByte: (data.length - 2) / 2 }; // gas total, eksekusi, ukuran calldata
} // akhir kirim

/** Menyisipkan n pencabutan baru ke pohon dan mengembalikan root barunya (root nyata, bukan tiruan). */
async function majuEpoch(tree, n, cadangan) { // satu epoch pencabutan
  for (let k = 0; k < n; k++) await tree.revoke(cadangan.pop()); // cabut n kredensial
  return tree.root; // root baru
} // akhir majuEpoch

/**
 * Komponen analitik verifikasi Groth16 dengan harga EIP-1108 (E8-06).
 * Pairing: 45.000 + 34.000 × k (k = 4 pasangan); perkalian titik: 6.000 per public input; penjumlahan titik: 150 per public input.
 */
function komponenAnalitik(jumlahPublicInput = 3) { // rumus murni, tanpa jaringan
  const pairing = 45000 + 34000 * 4; // 4 pasangan untuk Groth16
  const perkalian = 6000 * jumlahPublicInput; // perkalian skalar titik G1
  const penjumlahan = 150 * jumlahPublicInput; // penjumlahan titik G1
  return { pairing, perkalian, penjumlahan, total: pairing + perkalian + penjumlahan, catatan: "hanya precompile; belum termasuk gas EVM lain dan calldata" }; // hasil
} // akhir komponenAnalitik

/**
 * Bitstring Status List (E8-09), ANALITIK: daftar bit sepanjang `panjangBit`, bit pencabutan diacak, dikompresi GZIP sungguhan.
 * Gas model: 21.000 + calldata terkompresi (16 gas per byte bukan nol, 4 per byte nol) + 22.100 per slot 32 byte (SSTORE dingin 0 → bukan 0).
 */
function bitstringAnalitik(n, panjangBit = 131072) { // satu nilai n
  const bytes = Buffer.alloc(panjangBit / 8); // semua bit 0
  const dipilih = new Set(); // posisi bit yang dicabut (deterministik)
  for (let k = 0; dipilih.size < n; k++) dipilih.add((k * 7919 + 13) % panjangBit); // pola tetap agar hasil dapat diulang
  for (const p of dipilih) bytes[p >> 3] |= 1 << (p & 7); // set bit
  const gz = zlib.gzipSync(bytes, { level: 9 }); // kompresi GZIP nyata
  let calldata = 0; // gas calldata
  for (const b of gz) calldata += b === 0 ? 4 : 16; // biaya per byte
  return { n, panjangBit, mentahByte: bytes.length, gzipByte: gz.length, gas: 21000 + calldata + Math.ceil(gz.length / 32) * 22100 }; // ukuran dan gas model
} // akhir bitstringAnalitik

/**
 * Menjalankan seluruh pengukuran gas.
 * @param {object} p
 * @param {import("ethers").Provider} p.provider jaringan lokal
 * @param {Object<number,{proof:object,publicSignals:string[]}>} [p.bukti] bukti sah per kedalaman (dari E4) untuk check() dan verifyProof
 * @param {number[]} [p.kedalaman] kedalaman yang diukur (bawaan: kunci `bukti`, atau [32])
 * @param {number} [p.epoch=30] jumlah epoch untuk E8-03
 * @param {number[]} [p.ns=[1,10,50,100]] jumlah pencabutan per epoch untuk E8-04 dan E8-08
 * @param {number} [p.panggilan=30] jumlah panggilan estimateGas untuk E8-05
 */
async function ukurGas({ provider, bukti = {}, kedalaman, epoch = 30, ns = [1, 10, 50, 100], panggilan = 30 }) { // seluruh E8
  const [deployer, w1, w2] = localWallets(provider, 3); // deployer dan dua issuer
  const depths = kedalaman || (Object.keys(bukti).length ? Object.keys(bukti).map(Number) : [32]); // kedalaman yang diukur
  const hasil = { deploy: {}, updateRoot: {}, konstanTerhadapN: {}, check: {}, verifyProofTx: {}, pembanding: {}, analitik: {} }; // wadah hasil

  for (const d of depths) { // E8-01: deploy per kedalaman
    const { registry, verifier, txHashes } = await deployRevocationSystem(deployer, d); // deploy
    const rcV = await provider.getTransactionReceipt(txHashes[0]); // kuitansi deploy Verifier
    const rcR = await provider.getTransactionReceipt(txHashes[1]); // kuitansi deploy Registry
    hasil.deploy[d] = { verifierGas: Number(rcV.gasUsed), registryGas: Number(rcR.gasUsed), verifierBytecodeByte: ((await provider.getCode(await verifier.getAddress())).length - 2) / 2, registryBytecodeByte: ((await provider.getCode(await registry.getAddress())).length - 2) / 2 }; // gas dan ukuran bytecode
    if (bukti[d]) { // E8-05 dan E8-07 hanya bila ada bukti sah
      const { proof, publicSignals } = bukti[d]; // bukti contoh
      const { a, b, c } = toSolidityProof(proof); // format kontrak
      const [C, rt, ctx] = publicSignals.map(BigInt); // public input
      await (await registry.connect(w1).updateRoot(rt)).wait(); // daftarkan root bukti di Registry
      if (!(await registry.check(w1.address, a, b, c, C, rt, ctx))) throw new Error(`check() d=${d} menolak bukti sah`); // pastikan diterima
      const est = []; // hasil estimateGas berulang
      for (let k = 0; k < panggilan; k++) est.push(Number(await registry.check.estimateGas(w1.address, a, b, c, C, rt, ctx))); // 30 panggilan
      hasil.check[d] = { estimateGas: est[0], identik: est.every((x) => x === est[0]), panggilan }; // E8-05
      const dataV = verifier.interface.encodeFunctionData("verifyProof", [a, b, c, [C, rt, ctx]]); // calldata verifyProof
      const tx = await deployer.sendTransaction({ to: await verifier.getAddress(), data: dataV }); // kirim sebagai transaksi (hanya untuk mengukur biaya)
      const rc = await tx.wait(); // tunggu
      hasil.verifyProofTx[d] = { gasTotal: Number(rc.gasUsed), calldataByte: (dataV.length - 2) / 2 }; // E8-07
    } // akhir bukti
  } // akhir deploy

  // E8-02 dan E8-03: dua issuer × epoch, root nyata yang berubah tiap epoch.
  const { registry } = await deployRevocationSystem(deployer, 32); // registry bersama untuk dua issuer
  for (const [nama, w] of [["issuer1", w1], ["issuer2", w2]]) { // dua issuer
    const tree = await common.RevocationTree.create(32); // pohon issuer
    const cadangan = await buatCommitments(epoch * 2); // C untuk dicabut (2 per epoch)
    const r = registry.connect(w); // registry atas nama issuer
    const baris = []; // gas tiap epoch
    for (let e = 1; e <= epoch; e++) { // setiap epoch
      const root = e === 1 ? tree.root : await majuEpoch(tree, 2, cadangan); // epoch 1 = genesis; berikutnya root berubah
      baris.push(await kirim(r, "updateRoot", [root])); // transaksi updateRoot
    } // akhir epoch
    hasil.updateRoot[nama] = { pertama: baris[0], tunak: baris.slice(2), epoch: baris.map((x) => x.eksekusi) }; // E8-02 dan E8-03 (epoch ≥ 3 = tunak)
  } // akhir issuer

  // E8-04: konstan terhadap n (n pencabutan per epoch → satu updateRoot).
  for (const n of ns) { // setiap n
    const tree = await common.RevocationTree.create(32); // pohon baru
    const cadangan = await buatCommitments(n * 3 + 3); // C yang akan dicabut
    const r = registry.connect(w1); // registry atas nama issuer 1
    await kirim(r, "updateRoot", [tree.root]); // epoch 1
    await kirim(r, "updateRoot", [await majuEpoch(tree, n, cadangan)]); // epoch 2 (pemanasan slot)
    const g = await kirim(r, "updateRoot", [await majuEpoch(tree, n, cadangan)]); // epoch 3: keadaan tunak
    hasil.konstanTerhadapN[n] = g; // gas total, eksekusi, calldata
  } // akhir n

  // E8-08: pembanding status eksplisit.
  const art = artefakPembanding(); // ABI + bytecode
  const eks = await new ContractFactory(art.abi, art.bytecode, deployer).deploy(); // deploy pembanding
  await eks.waitForDeployment(); // tunggu
  const idAcak = (k) => "0x" + BigInt(k + 1).toString(16).padStart(64, "0").replace(/^0+/, (z) => z); // id 32 byte berbeda
  hasil.pembanding.revokeSatu = await kirim(eks, "revoke", [idAcak(1)]); // satu pencabutan
  const txRead = await deployer.sendTransaction({ to: await eks.getAddress(), data: eks.interface.encodeFunctionData("isRevoked", [idAcak(1)]) }); // isRevoked sebagai transaksi
  hasil.pembanding.isRevokedTx = { gasTotal: Number((await txRead.wait()).gasUsed) }; // biaya pembacaan sebagai transaksi
  hasil.pembanding.perEpoch = {}; // n pencabutan per epoch
  let nomor = 1000; // id awal agar tidak bentrok
  for (const n of ns) { // setiap n
    const ids = Array.from({ length: n }, () => idAcak(nomor++)); // n id baru
    hasil.pembanding.perEpoch[n] = await kirim(eks, "revokeBatch", [ids]); // satu transaksi memuat n pencabutan
  } // akhir n

  hasil.analitik.komponen = komponenAnalitik(); // E8-06
  hasil.analitik.bitstring = ns.map((n) => bitstringAnalitik(n)); // E8-09

  // E8-10: biaya tahunan per issuer = gas tunak × 365 (dua angka: total dan eksekusi).
  const tunak = hasil.updateRoot.issuer1.tunak; // gas epoch tunak issuer 1
  const rata = (kunci) => tunak.reduce((a, x) => a + x[kunci], 0) / tunak.length; // rata-rata
  hasil.biayaTahunan = { gasTunakTotalRata: rata("total"), gasTunakEksekusiRata: rata("eksekusi"), setahunTotal: Math.round(rata("total") * 365), setahunEksekusi: Math.round(rata("eksekusi") * 365) }; // E8-10

  // E8-11: determinisme pada 3 pengulangan dengan urutan root yang sama.
  const urutan = [1111n, 2222n, 3333n, 3333n]; // root tiruan tetap
  const ulangan = []; // gas tiap pengulangan
  for (let k = 0; k < 3; k++) { // tiga pengulangan pada registry baru
    const { registry: reg } = await deployRevocationSystem(deployer, 32); // registry baru
    const g = []; // gas urutan ini
    for (const root of urutan) g.push((await kirim(reg.connect(w1), "updateRoot", [root])).total); // gas total tiap transaksi
    ulangan.push(g); // simpan
  } // akhir pengulangan
  hasil.determinisme = { ulangan, identik: ulangan.every((g) => JSON.stringify(g) === JSON.stringify(ulangan[0])) }; // E8-11
  return hasil; // seluruh hasil gas
} // akhir ukurGas

module.exports = { ukurGas, komponenAnalitik, bitstringAnalitik }; // fungsi yang boleh dipakai file lain
