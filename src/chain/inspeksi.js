/**
 * inspeksi.js — Alat memeriksa ISI blockchain: slot penyimpanan kontrak dan jejak di ledger (fase 3).
 *
 * Dipakai tes dan peragaan fase 3 untuk menunjukkan bukti nyata, bukan hanya jawaban fungsi:
 *   - apa yang benar-benar tersimpan di storage Registry (tiga slot per issuer),
 *   - apa saja yang tercatat di ledger (transaksi dan event), dan apakah ada C, ctx, atau bukti di sana.
 */

const { AbiCoder, Interface, keccak256, zeroPadValue, toBeHex, getBytes } = require("ethers"); // pengodean ABI, hash keccak, format hex, pembacaan byte
const { registryArtifact } = require("./contracts"); // ABI Registry untuk mengenali fungsi dari selector

/** Urutan deklarasi mapping di RevocationRegistry.sol menentukan nomor slotnya. */
const SLOT = { root: 0n, prevRoot: 1n, epoch: 2n }; // slot 0, 1, 2

/**
 * Lokasi nilai mapping(address => uint256) di storage: keccak256(abi.encode(kunci, nomorSlot)).
 * Ini aturan penyimpanan Solidity untuk mapping.
 */
function slotMapping(kunci, nomorSlot) { // menghitung alamat slot
  return keccak256(AbiCoder.defaultAbiCoder().encode(["address", "uint256"], [kunci, nomorSlot])); // 32 byte heksadesimal
}

/**
 * Membaca mentah isi storage Registry untuk satu issuer (tanpa memakai fungsi getter kontrak).
 * @returns {Promise<{root: bigint, prevRoot: bigint, epoch: bigint, slot: object}>}
 */
async function bacaState(provider, alamatKontrak, issuer) { // membaca tiga slot milik issuer
  const slot = { // alamat ketiga slot
    root: slotMapping(issuer, SLOT.root), // slot nilai root[issuer]
    prevRoot: slotMapping(issuer, SLOT.prevRoot), // slot nilai prevRoot[issuer]
    epoch: slotMapping(issuer, SLOT.epoch), // slot nilai epoch[issuer]
  };
  const baca = async (s) => BigInt(await provider.getStorage(alamatKontrak, s)); // eth_getStorageAt
  return { root: await baca(slot.root), prevRoot: await baca(slot.prevRoot), epoch: await baca(slot.epoch), slot }; // nilai mentah
}

/** Mengubah bilangan menjadi 64 karakter heksadesimal huruf kecil, bentuk yang muncul di data transaksi. */
const hex64 = (x) => zeroPadValue(toBeHex(BigInt(x)), 32).slice(2).toLowerCase(); // tanpa awalan 0x

/**
 * Menghitung berapa kali tiap nilai muncul di SELURUH data transaksi dan log di ledger.
 * @param {object} daftar peta nama → bilangan atau string heksadesimal yang dicari
 * @returns {Promise<object>} peta nama → jumlah kemunculan
 */
async function pindaiLedger(provider, daftar) { // memindai semua blok
  const hasil = Object.fromEntries(Object.keys(daftar).map((k) => [k, 0])); // mulai dari nol
  const cari = Object.fromEntries(Object.entries(daftar).map(([k, v]) => [k, typeof v === "string" && v.startsWith("0x") ? v.slice(2).toLowerCase() : hex64(v)])); // bentuk teks yang dicari
  const tambah = (teks) => { // hitung kemunculan di satu teks heksadesimal
    const t = teks.toLowerCase(); // seragamkan huruf
    for (const [k, c] of Object.entries(cari)) { let i = t.indexOf(c); while (i !== -1) { hasil[k]++; i = t.indexOf(c, i + 1); } } // semua kemunculan
  };
  const akhir = await provider.getBlockNumber(); // nomor blok terakhir
  for (let n = 0; n <= akhir; n++) { // setiap blok
    const blok = await provider.getBlock(n, true); // blok beserta transaksinya
    for (const tx of blok.prefetchedTransactions) tambah(tx.data); // data masukan transaksi (calldata atau kode deploy)
  }
  for (const log of await provider.getLogs({ fromBlock: 0, toBlock: "latest" })) tambah(log.data + log.topics.map((t) => t.slice(2)).join("")); // data dan topik event
  return hasil; // jumlah kemunculan per nama
}

/**
 * Menghitung jumlah transaksi per jenis fungsi di ledger (dikenali dari 4 byte pertama calldata).
 * @returns {Promise<{perFungsi: object, total: number}>}
 */
async function ringkasTransaksi(provider) { // mengelompokkan semua transaksi
  const iface = new Interface(registryArtifact().abi); // ABI Registry
  const perFungsi = {}; // jumlah per nama fungsi
  let total = 0; // jumlah semua transaksi
  const akhir = await provider.getBlockNumber(); // nomor blok terakhir
  for (let n = 0; n <= akhir; n++) { // setiap blok
    const blok = await provider.getBlock(n, true); // blok beserta transaksinya
    for (const tx of blok.prefetchedTransactions) { // setiap transaksi
      total++; // hitung
      const nama = tx.to === null ? "(deploy kontrak)" : (iface.parseTransaction({ data: tx.data })?.name ?? "(fungsi lain)"); // pembuatan kontrak atau nama fungsi
      perFungsi[nama] = (perFungsi[nama] ?? 0) + 1; // tambah hitungan
    }
  }
  return { perFungsi, total }; // ringkasan
}

/**
 * Gas intrinsik sebuah transaksi pemanggilan: 21.000 + 4 per byte calldata bernilai nol + 16 per byte bukan nol.
 * Gas total transaksi = gas intrinsik + gas eksekusi kontrak. Gas eksekusi tidak bergantung pada isi byte calldata.
 */
function gasIntrinsik(data) { // menghitung gas dasar transaksi dari calldata
  let g = 21000; // biaya dasar setiap transaksi
  for (const byte of getBytes(data)) g += byte === 0 ? 4 : 16; // biaya per byte calldata
  return g; // gas intrinsik
}

module.exports = { SLOT, slotMapping, bacaState, hex64, pindaiLedger, ringkasTransaksi, gasIntrinsik }; // fungsi yang boleh dipakai file lain
