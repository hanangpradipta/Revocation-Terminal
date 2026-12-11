/**
 * bukti.js — Pembuktian ASAL-USUL data di jaringan (fase 8).
 *
 * Prinsip: setiap angka yang ditampilkan demonstrasi harus dapat ditelusuri ke data mentah yang
 * dapat diperiksa siapa saja, bukan sekadar jawaban fungsi. Berkas ini menyediakan pemeriksaan itu:
 *   - transaksi: hash dihitung ulang dari isi yang ditandatangani, pengirim dipulihkan dari tanda tangan,
 *   - kontrak: alamat dihitung dari (pengirim, nonce), hash kode dibandingkan dengan hasil kompilasi,
 *   - eth_call: bentuk mentah data panggilan dan jawabannya,
 *   - event: topik dihitung ulang dari tanda tangan event.
 * Semua fungsi hanya MEMBACA jaringan; tidak ada yang mengirim transaksi.
 */

const { Transaction, getCreateAddress, keccak256, id, getAddress, AbiCoder } = require("ethers"); // alat kriptografi dan pengodean ABI
const { hex64 } = require("./inspeksi"); // bilangan → 64 karakter heksadesimal

/** Memendekkan teks heksadesimal panjang untuk tampilan: 0x1234abcd…89ef. */
const pendek = (x, depan = 10, belakang = 6) => { const s = String(x); return s.length > depan + belakang + 2 ? `${s.slice(0, depan)}…${s.slice(-belakang)}` : s; }; // potong bagian tengah

/**
 * Memeriksa satu transaksi dari data mentah node.
 *   hashHitung   = keccak256 dari isi transaksi bertanda tangan (dihitung di komputer ini, bukan dari node)
 *   pengirimPulih = alamat yang dipulihkan dari tanda tangan ECDSA transaksi
 * Bila hash atau pengirim yang diklaim node tidak cocok dengan hitungan ini, `cocok` bernilai false.
 * @returns {Promise<object>} catatan mentah satu transaksi
 */
async function periksaTransaksi(provider, hash, ambilReceipt) { // memeriksa transaksi
  const tx = await provider.getTransaction(hash); // isi transaksi menurut node
  const receipt = await ambilReceipt(provider, hash); // receipt menurut node
  let hashHitung = null; // hash hasil hitung ulang
  let pengirimPulih = null; // pengirim hasil pemulihan tanda tangan
  let cocok = false; // apakah klaim node cocok dengan hitungan
  try { // Transaction.from melempar galat bila hash atau pengirim yang diklaim tidak cocok dengan isinya
    const t = Transaction.from(tx); // bangun ulang transaksi bertanda tangan dari isinya
    hashHitung = t.hash; // keccak256 dari bentuk serialisasi bertanda tangan
    pengirimPulih = t.from; // alamat pemilik tanda tangan
    cocok = hashHitung === tx.hash && pengirimPulih.toLowerCase() === tx.from.toLowerCase(); // keduanya harus sama dengan klaim node
  } catch { cocok = false; } // tidak cocok: biarkan cocok = false
  const blokData = await provider.getBlock(receipt.blockNumber); // blok yang memuat transaksi
  return { // semua nilai mentah
    hash: tx.hash, // hash menurut node
    hashHitung, // hash hasil hitung ulang
    pengirim: tx.from, // pengirim menurut node
    pengirimPulih, // pengirim hasil pemulihan tanda tangan
    cocok, // klaim node = hitungan sendiri
    nonce: tx.nonce, // nomor urut transaksi pengirim
    kepada: tx.to, // tujuan (null = pembuatan kontrak)
    nilaiWei: tx.value.toString(), // jumlah ETH yang dikirim (wei)
    data: tx.data, // data masukan (calldata atau kode deploy)
    panjangData: (tx.data.length - 2) / 2, // ukuran data dalam byte
    blok: receipt.blockNumber, // nomor blok
    hashBlok: receipt.blockHash, // hash blok
    hashBlokSama: blokData.hash === receipt.blockHash, // blok yang dibaca ulang berhash sama
    status: receipt.status, // 1 = berhasil
    gasUsed: Number(receipt.gasUsed), // gas terpakai
    hargaGasWei: receipt.gasPrice.toString(), // harga gas efektif
    alamatKontrak: receipt.contractAddress, // alamat kontrak baru (bila deploy)
    logs: receipt.logs.map((l) => ({ alamat: l.address, topik: [...l.topics], data: l.data })), // log mentah
  };
}

/**
 * Menghitung ulang alamat kontrak hasil deploy: CREATE → keccak256(rlp([pengirim, nonce])) 20 byte terakhir.
 * @returns {{hitung: string, cocok: boolean}}
 */
function alamatDeployHitung(pengirim, nonce, alamatReceipt) { // menghitung alamat kontrak dari pengirim dan nonce
  const hitung = getCreateAddress({ from: pengirim, nonce }); // aturan penentuan alamat kontrak Ethereum
  return { hitung, cocok: !!alamatReceipt && hitung.toLowerCase() === alamatReceipt.toLowerCase() }; // dibandingkan dengan alamat dari node
}

/**
 * Membandingkan kode yang tersimpan di jaringan dengan hasil kompilasi.
 * @param {string} kodeJaringan hasil eth_getCode
 * @param {string} kodeArtefak deployedBytecode dari hasil kompilasi Hardhat
 * @param {Record<string,string>} [harusMemuat] nama → heksadesimal (tanpa 0x) yang harus ada di dalam kode
 * @returns {{hashJaringan: string, hashArtefak: string, panjangJaringan: number, panjangArtefak: number, samaPersis: boolean, memuat: Record<string, boolean>}}
 */
function bandingkanKode(kodeJaringan, kodeArtefak, harusMemuat = {}) { // membandingkan kode
  const memuat = Object.fromEntries(Object.entries(harusMemuat).map(([k, h]) => [k, kodeJaringan.toLowerCase().includes(h.toLowerCase())])); // apakah nilai tertanam di kode
  return { // hasil perbandingan
    hashJaringan: keccak256(kodeJaringan), // hash kode di jaringan
    hashArtefak: keccak256(kodeArtefak), // hash kode hasil kompilasi
    panjangJaringan: (kodeJaringan.length - 2) / 2, // ukuran kode di jaringan (byte)
    panjangArtefak: (kodeArtefak.length - 2) / 2, // ukuran kode hasil kompilasi (byte)
    samaPersis: keccak256(kodeJaringan) === keccak256(kodeArtefak), // sama persis? (tidak berlaku bila ada nilai immutable)
    memuat, // nilai yang diperiksa tertanam
  };
}

/**
 * Memeriksa satu panggilan eth_call ke fungsi view secara mentah: data yang dikirim dan jawaban yang kembali.
 * @param {import("ethers").Provider} provider koneksi
 * @param {import("ethers").Contract} kontrak kontrak sasaran
 * @param {string} namaFungsi nama fungsi (mis. "check")
 * @param {any[]} argumen argumen fungsi
 * @param {Record<string, bigint|string>} [cari] nilai yang harus terlihat di data panggilan (nama → bilangan)
 * @returns {Promise<{selector: string, selectorHitung: string, panjangByte: number, memuat: Record<string, boolean>, kembali: string, hasil: boolean}>}
 */
async function periksaEthCall(provider, kontrak, namaFungsi, argumen, cari = {}) { // eth_call mentah
  const fragmen = kontrak.interface.getFunction(namaFungsi); // definisi fungsi dari ABI
  const data = kontrak.interface.encodeFunctionData(fragmen, argumen); // data panggilan mentah
  const kembali = await provider.call({ to: await kontrak.getAddress(), data }); // eth_call: TIDAK membuat transaksi
  const memuat = Object.fromEntries(Object.entries(cari).map(([k, v]) => [k, data.toLowerCase().includes(hex64(v))])); // nilai tampak di data panggilan
  return { // nilai mentah
    selector: data.slice(0, 10), // 4 byte pertama data panggilan
    selectorHitung: id(fragmen.format("sighash")).slice(0, 10), // keccak256 tanda tangan fungsi, 4 byte pertama
    tandaTangan: fragmen.format("sighash"), // teks tanda tangan fungsi
    panjangByte: (data.length - 2) / 2, // ukuran data panggilan
    memuat, // nilai yang terlihat di data
    kembali, // jawaban mentah (32 byte untuk bool)
    hasil: BigInt(kembali) === 1n, // jawaban sebagai benar/salah
  };
}

/**
 * Mendekode satu log RootUpdated(issuer, epoch, root) secara mentah dan menghitung ulang topiknya.
 * @returns {{topik0Hitung: string, topik0Cocok: boolean, issuer: string, issuerCocok: boolean, epoch: bigint, root: bigint}}
 */
function dekodeRootUpdated(log, issuerDiharapkan) { // mendekode event
  const topik0Hitung = id("RootUpdated(address,uint256,uint256)"); // keccak256 tanda tangan event
  const [epoch, root] = AbiCoder.defaultAbiCoder().decode(["uint256", "uint256"], log.data); // data event = epoch lalu root
  const issuer = getAddress("0x" + log.topik[1].slice(26)); // topik 1 = alamat issuer (indeks), 20 byte terakhir
  return { // hasil dekode
    topik0Hitung, // topik hasil hitung ulang
    topik0Cocok: log.topik[0] === topik0Hitung, // sama dengan topik di log?
    topik1Hex: log.topik[1], // topik 1 mentah
    issuer, // alamat issuer dari topik
    issuerCocok: issuer.toLowerCase() === issuerDiharapkan.toLowerCase(), // sama dengan issuer yang diharapkan?
    epoch, // epoch dari data log
    root, // root dari data log
    dataMentah: log.data, // data log mentah
    alamatPemancar: log.alamat, // kontrak yang memancarkan log
  };
}

module.exports = { pendek, periksaTransaksi, alamatDeployHitung, bandingkanKode, periksaEthCall, dekodeRootUpdated }; // fungsi yang boleh dipakai file lain
