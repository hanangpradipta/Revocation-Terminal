/**
 * e2e.js — Uji menyeluruh skala besar (Excel E7, Bab III 3.6.2).
 *
 * Setiap skenario: satu issuer, satu holder dengan n kredensial (rahasia s DIPERTAHANKAN di wallet), sebagian dicabut,
 * root dipublikasikan, holder mengambil lintasan, lalu SETIAP kredensial dicoba dipresentasikan ke verifier:
 *   - kredensial sah     → bukti dibuat, diperiksa lewat jalur off-chain DAN check() (eth_call); diterima = TP, ditolak = FN;
 *   - kredensial dicabut → bukti tidak dapat dibuat (issuer tidak melayani lintasan, keputusan 1b) = TN;
 *                          bila entah bagaimana tetap diterima = FP.
 * Dilaporkan: matriks TP/TN/FP/FN, kesepakatan dua jalur verifikasi, waktu total, ukuran bukti (seragam atau tidak).
 *
 * Dipakai oleh: scripts/07-e2e.js, tes fase 7 (sampel kecil). Angka resmi hanya dari jalan penuh di laptop peneliti.
 */

const { createLocalSystem } = require("../app/system"); // perakit sistem lokal
const { stats } = require("./stats"); // statistik Persamaan 3.4
const { SAMPLE_SUBJECTS } = require("../app/system"); // atribut contoh kredensial

/** Tiga skenario tingkat pencabutan (persentase dari n). */
const SKENARIO = [ // bawaan E7
  { nama: "rendah", persen: 0.01 }, // 1% dicabut
  { nama: "sedang", persen: 0.10 }, // 10% dicabut
  { nama: "tinggi", persen: 0.30 }, // 30% dicabut
];

/**
 * Menjalankan satu skenario.
 * @param {object} p
 * @param {import("ethers").Provider} p.provider jaringan lokal
 * @param {number} p.n jumlah kredensial
 * @param {number} p.persen bagian yang dicabut (0..1)
 * @param {number} [p.depth=32] kedalaman pohon
 * @param {(msg:string)=>void} [p.progres] pencatat kemajuan
 */
async function jalankanSkenario({ provider, n, persen, depth = 32, progres = () => {} }) { // satu skenario
  const sys = await createLocalSystem({ provider, depth }); // sistem baru
  try {
    const issuer = sys.issuers[0]; // universitas (skema ijazah)
    const holder = sys.holders[0]; // satu holder memegang semua kredensial
    const verifier = sys.verifier; // verifier utama
    const ids = []; // id kredensial di wallet holder
    const credIds = []; // credId di basis data issuer
    for (let k = 0; k < n; k++) { // penerbitan n kredensial
      const cred = await sys.issueTo(holder, issuer, SAMPLE_SUBJECTS.ijazah(`Holder ${k}`), undefined); // BPS-1 lengkap (tanpa transaksi); atribut sintetis
      ids.push(cred.id); // simpan id wallet
      credIds.push(cred.credId.toString()); // simpan credId
    } // akhir penerbitan
    const jumlahCabut = Math.max(1, Math.round(n * persen)); // jumlah dicabut (minimal 1)
    const dicabut = new Set(); // indeks yang dicabut
    for (let k = 0; dicabut.size < jumlahCabut; k++) dicabut.add((k * 7919 + 3) % n); // pola tetap agar dapat diulang
    for (const k of dicabut) issuer.revoke(credIds[k]); // catat pencabutan
    await sys.advanceDay(); // publikasi root + holder mengambil lintasan baru

    const m = { TP: 0, TN: 0, FP: 0, FN: 0 }; // matriks konfusi
    const waktu = []; // waktu total per presentasi sah (ms)
    const ukuranBukti = new Set(); // ukuran JSON bukti yang berbeda
    let tidakSepakat = 0; // jumlah kasus dua jalur verifikasi berbeda
    for (let k = 0; k < n; k++) { // setiap kredensial dicoba
      const sah = !dicabut.has(k); // kebenaran dasar
      let presentasi = null; // hasil present()
      let msTotal = 0; // waktu satu presentasi lengkap
      const t0 = process.hrtime.bigint(); // stopwatch total
      try {
        const req = await verifier.createRequest(); // nonce baru
        const { presentation } = await holder.present(ids[k], req); // bukti (gagal bila dicabut)
        const lewatOff = (await verifier.verifyPresentation(presentation, { nonce: req.nonce, mode: "offchain" })).accepted; // jalur off-chain
        msTotal = Number(process.hrtime.bigint() - t0) / 1e6; // waktu total SATU presentasi (permintaan + bukti + verifikasi off-chain), sebelum bukti kedua
        const req2 = await verifier.createRequest(); // nonce kedua (nonce dibakar setelah dipakai)
        const { presentation: p2 } = await holder.present(ids[k], req2); // bukti kedua untuk jalur eth_call
        const lewatChain = (await verifier.verifyPresentation(p2, { nonce: req2.nonce, mode: "eth_call" })).accepted; // jalur check()
        if (lewatOff !== lewatChain) tidakSepakat++; // dua jalur harus sepakat
        presentasi = { diterima: lewatOff && lewatChain, ukuran: JSON.stringify(presentation.proof).length }; // ringkasan
      } catch { presentasi = null; } // bukti tidak dapat dibuat
      const ms = msTotal; // lama total satu presentasi (bukti kedua untuk jalur eth_call tidak dihitung)
      if (presentasi) ukuranBukti.add(presentasi.ukuran); // catat ukuran
      if (sah) { if (presentasi && presentasi.diterima) { m.TP++; waktu.push(ms); } else m.FN++; } // kredensial sah
      else { if (presentasi && presentasi.diterima) m.FP++; else m.TN++; } // kredensial dicabut
      if ((k + 1) % 50 === 0) progres(`${k + 1}/${n}`); // kemajuan
    } // akhir percobaan
    return { n, persen, dicabut: dicabut.size, ...m, tidakSepakat, waktuTotalMs: waktu.length ? stats(waktu) : null, ukuranBuktiBerbeda: [...ukuranBukti] }; // hasil skenario
  } finally { await sys.stop(); } // matikan server issuer
} // akhir jalankanSkenario

/** Menjalankan semua skenario. */
async function ujiMenyeluruh({ provider, n = 1200, depth = 32, skenario = SKENARIO, progres = () => {} }) { // seluruh E7
  const hasil = []; // hasil per skenario
  for (const s of skenario) { // setiap skenario
    progres(`skenario ${s.nama} (${s.persen * 100}% dicabut)`); // penanda
    hasil.push({ nama: s.nama, ...(await jalankanSkenario({ provider, n, persen: s.persen, depth, progres })) }); // jalankan
  } // akhir skenario
  return hasil; // seluruh hasil
} // akhir ujiMenyeluruh

module.exports = { ujiMenyeluruh, jalankanSkenario, SKENARIO }; // fungsi yang boleh dipakai file lain
