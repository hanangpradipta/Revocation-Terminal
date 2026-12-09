/**
 * server.js — Server HTTP layanan issuer.
 *
 * Hanya DUA endpoint yang dibuka untuk pihak luar:
 *   GET  /info  → identitas publik issuer (nama, DID, alamat, skema, alamat Registry)
 *   POST /path  → lintasan non-inklusi; WAJIB menyertakan { C, h } (keputusan 1b)
 *
 * Tidak ada endpoint yang membuka isi pohon pencabutan, jumlah daun, atau daftar
 * kredensial (kriteria P3). Menerbitkan, mencabut, dan memublikasikan root adalah
 * tindakan internal issuer (dipanggil langsung lewat objek Issuer), bukan lewat HTTP publik.
 *
 * Server ini sengaja bisa dimatikan (close) untuk uji P5: verifikasi harus tetap
 * berhasil walaupun layanan issuer tidak aktif.
 */

const express = require("express"); // kerangka server HTTP
const { AuthError } = require("./Issuer"); // jenis galat "tidak terautentikasi" → dijawab HTTP 401

/**
 * Menyalakan server HTTP untuk satu issuer.
 * @param {import("./Issuer").Issuer} issuer
 * @param {number} [port=0] 0 = pilih port kosong otomatis
 * @returns {Promise<{url: string, close: () => Promise<void>}>}
 */
function startIssuerServer(issuer, port = 0) {
  const app = express(); // aplikasi HTTP baru
  app.use(express.json()); // baca isi permintaan berformat JSON

  // Catat SETIAP permintaan (waktu, metode, endpoint, status) ke log issuer.
  app.use((req, res, next) => {
    res.on("finish", () => issuer.recordRequest({ method: req.method, endpoint: req.path, status: res.statusCode })); // setelah jawaban dikirim → catat (tanpa C dan h); log ini diperiksa uji P4
    next(); // lanjut ke handler berikutnya
  });

  // Identitas publik issuer.
  app.get("/info", async (req, res) => {
    res.json({ // semua isi ini memang publik
      name: issuer.name,
      did: issuer.did,
      address: issuer.address,
      schemaId: issuer.schemaId,
      registry: await issuer.registry.getAddress(),
    });
  });

  // Lintasan non-inklusi untuk holder terautentikasi (BPS-2 langkah 3).
  app.post("/path", async (req, res) => {
    try {
      const { C, h } = req.body || {}; // ambil C dan h dari isi permintaan
      res.json(await issuer.servePath({ C, h })); // periksa h lalu kirim lintasan (lihat Issuer.servePath)
    } catch (e) {
      if (e instanceof AuthError) return res.status(401).json({ error: e.message }); // C tak dikenal / h salah → 401 (P1)
      res.status(500).json({ error: e.message }); // galat lain
    }
  });

  // Semua alamat lain ditolak (termasuk upaya meminta isi pohon).
  app.use((req, res) => res.status(404).json({ error: "Tidak tersedia" }));

  return new Promise((resolve) => {
    const server = app.listen(port, "127.0.0.1", () => { // hanya mendengarkan di komputer ini (localhost)
      const url = `http://127.0.0.1:${server.address().port}`; // alamat lengkap, port dipilih otomatis
      resolve({
        url, // diberikan ke holder bersama VC
        // closeAllConnections memutus koneksi keep-alive agar server benar-benar mati.
        close: () =>
          new Promise((r) => {
            server.close(() => r()); // berhenti menerima koneksi baru
            server.closeAllConnections(); // putus koneksi yang masih terbuka
          }),
      });
    });
  });
}

module.exports = { startIssuerServer }; // fungsi yang boleh dipakai file lain
