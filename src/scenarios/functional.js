/**
 * functional.js — Skenario uji fungsional F1–F10 (Bab III Tabel 3.7) → H3.
 *
 * Setiap skenario berdiri sendiri: ia menyiapkan prasyaratnya, menjalankan uji, lalu
 * mengembalikan holder ke lintasan terbaru. Skenario yang mencapai verifier diperiksa
 * lewat DUA jalur (eth_call dan off-chain) dan hasilnya harus sama.
 *
 * Dipakai oleh: test/fase6-functional.test.js.
 */

const { decodeCredential, signCredential } = require("../common/vc"); // membaca isi VC dan menandatangani ulang (untuk memalsukan di F9)
const { Wallet } = require("ethers"); // kunci acak milik "pemalsu" (F9)
const { addressToField } = require("../common/field"); // alamat → bilangan
const { computeContext } = require("../common/context"); // ctx (dicatat untuk pemindaian P2)

const MODES = ["eth_call", "offchain"]; // dua jalur verifikasi yang harus memberi hasil sama

/** Untuk setiap jalur: permintaan baru → presentasi → pemeriksaan. */
async function runBoth(env, makePresentation, verifier = env.verifierA) {  // satu skenario lewat kedua jalur verifikasi
  const out = {};  // hasil per jalur verifikasi
  for (const mode of MODES) { // jalankan sekali per jalur
    const request = await verifier.createRequest(); // sesi baru (nonce baru)
    env.sessionCtx.push(await computeContext(BigInt(request.nonce), addressToField(request.verifierId))); // simpan ctx untuk dicari di data on-chain (P2)
    const presentation = await makePresentation(request); // holder (atau "penyerang") menyiapkan presentasi
    const d = await verifier.verifyPresentation(presentation, { nonce: request.nonce, mode }); // Algoritma 3.3
    env.detail[mode] = `${d.steps.at(-1).step}: ${d.steps.at(-1).detail}`; // langkah terakhir verifier (yang menolak, atau langkah penutup bila diterima)
    out[mode] = d.accepted ? "diterima" : "ditolak";  // catat keputusan jalur ini
  }  // penutup blok
  return out; // { eth_call: "...", offchain: "..." }
}  // penutup blok

/** Hasil untuk skenario yang gagal di sisi holder. */
async function proofFails(env, fn) {  // skenario yang diharapkan gagal di sisi holder
  try {  // coba pekerjaan yang dapat gagal
    await fn(); // coba buat bukti
    env.detail.holder = "bukti berhasil dibuat"; // berhasil = tidak diharapkan
    return "bukti dibuat"; // berhasil = tidak diharapkan
  } catch (e) {  // galat ditangkap di sini
    env.detail.holder = e.message; // pesan galat asli dari holder
    return "bukti tidak dapat dibangkitkan"; // gagal = yang diharapkan (F4, F7)
  }  // penutup blok
}  // penutup blok

/** Presentasi ijazah Andi untuk sebuah permintaan. */
const presentIjazah = (env) => (req) => env.andi.present(env.creds.ijazahAndi.id, req).then((r) => r.presentation);  // presentasi ijazah Andi untuk satu permintaan

/**
 * Definisi skenario. `run(env)` mengembalikan { eth_call, offchain }.
 * `expected` mengikuti kolom "Hasil yang diharapkan" Tabel 3.7.
 */
const FUNCTIONAL = {  // daftar skenario F1–F10
  F1: {  // definisi skenario
    title: "Kredensial sah dengan root epoch terkini (e)",  // judul skenario (kolom Tabel 3.7/3.8)
    expected: "diterima",  // hasil yang diharapkan (kolom Tabel 3.7)
    async run(env) {  // menjalankan skenario di lingkungan env
      await env.andi.syncPaths(); // lintasan terbaru (root e)
      return runBoth(env, presentIjazah(env));  // jalankan kedua jalur dengan presentasi Andi
    },  // penutup blok
  },  // penutup blok
  F2: {  // definisi skenario
    title: "Kredensial sah dengan root epoch e − 1",  // judul skenario (kolom Tabel 3.7/3.8)
    expected: "diterima",  // hasil yang diharapkan (kolom Tabel 3.7)
    async run(env) {  // menjalankan skenario di lingkungan env
      await env.andi.syncPaths();  // holder mengambil lintasan terbaru
      await env.nextDayWithoutSync(); // lintasan holder kini mengacu ke root e − 1
      const r = await runBoth(env, presentIjazah(env)); // masih dalam jendela W = 2 → diterima
      await env.andi.syncPaths(); // kembalikan ke lintasan terbaru
      return r;  // kembalikan hasil kedua jalur
    },  // penutup blok
  },  // penutup blok
  F3: {  // definisi skenario
    title: "Kredensial sah dengan root epoch e − 2",  // judul skenario (kolom Tabel 3.7/3.8)
    expected: "ditolak",  // hasil yang diharapkan (kolom Tabel 3.7)
    async run(env) {  // menjalankan skenario di lingkungan env
      await env.andi.syncPaths();  // holder mengambil lintasan terbaru
      await env.nextDayWithoutSync(); // setiap hari ada pencabutan → root selalu berbeda
      await env.nextDayWithoutSync(); // lintasan holder kini mengacu ke root e − 2
      const r = await runBoth(env, presentIjazah(env)); // di luar jendela → ditolak
      await env.andi.syncPaths();  // holder mengambil lintasan terbaru
      return r;  // kembalikan hasil kedua jalur
    },  // penutup blok
  },  // penutup blok
  F4: {  // definisi skenario
    title: "Kredensial yang telah dicabut",  // judul skenario (kolom Tabel 3.7/3.8)
    expected: "bukti tidak dapat dibangkitkan",  // hasil yang diharapkan (kolom Tabel 3.7)
    async run(env) {  // menjalankan skenario di lingkungan env
      env.uni.revoke(env.creds.ijazahAndi2.credId); // cabut ijazah kedua Andi
      await env.sys.advanceDay(); // publikasi root + holder sinkron (holder mendapati {revoked: true})
      const r = await proofFails(env, async () => env.andi.present(env.creds.ijazahAndi2.id, await env.verifierA.createRequest()));  // coba membuat bukti untuk ijazah yang sudah dicabut
      return { eth_call: r, offchain: r }; // gagal di holder, sama untuk kedua jalur
    },  // penutup blok
  },  // penutup blok
  F5: {  // definisi skenario
    title: "Bukti dipresentasikan ulang kepada verifier lain (verifierId berbeda)",  // judul skenario (kolom Tabel 3.7/3.8)
    expected: "ditolak",  // hasil yang diharapkan (kolom Tabel 3.7)
    async run(env) {  // menjalankan skenario di lingkungan env
      await env.andi.syncPaths();  // holder mengambil lintasan terbaru
      const out = {};  // hasil per jalur verifikasi
      for (const mode of MODES) {  // ulangi untuk setiap jalur verifikasi
        const reqA = await env.verifierA.createRequest();  // permintaan dari verifier A
        const { presentation } = await env.andi.present(env.creds.ijazahAndi.id, reqA); // dibuat untuk verifier A
        const reqB = await env.verifierB.createRequest(); // diteruskan ke sesi verifier B
        const d = await env.verifierB.verifyPresentation(presentation, { nonce: reqB.nonce, mode }); // ctx B ≠ ctx A → bukti tidak cocok
        env.detail[mode] = `${d.steps.at(-1).step}: ${d.steps.at(-1).detail}`; // alasan asli dari verifier B
        out[mode] = d.accepted ? "diterima" : "ditolak";  // catat keputusan verifier B
      }  // penutup blok
      return out;  // kembalikan hasil per jalur
    },  // penutup blok
  },  // penutup blok
  F6: {  // definisi skenario
    title: "Bukti dipresentasikan ulang pada sesi lain (nonce lama atau nonce berbeda)",  // judul skenario (kolom Tabel 3.7/3.8)
    expected: "ditolak",  // hasil yang diharapkan (kolom Tabel 3.7)
    async run(env) {  // menjalankan skenario di lingkungan env
      await env.andi.syncPaths();  // holder mengambil lintasan terbaru
      const out = {};  // hasil per jalur verifikasi
      for (const mode of MODES) {  // ulangi untuk setiap jalur verifikasi
        const req = await env.verifierA.createRequest();  // permintaan dari verifier A
        const { presentation } = await env.andi.present(env.creds.ijazahAndi.id, req);  // Andi membuat bukti untuk permintaan ini
        await env.verifierA.verifyPresentation(presentation, { nonce: req.nonce, mode }); // sesi asli
        const replayOld = await env.verifierA.verifyPresentation(presentation, { nonce: req.nonce, mode }); // ulang dengan nonce lama → nonce sudah terpakai
        const newReq = await env.verifierA.createRequest();  // permintaan baru (nonce berbeda)
        const replayNew = await env.verifierA.verifyPresentation(presentation, { nonce: newReq.nonce, mode }); // ulang dengan nonce baru → ctx tidak cocok
        env.detail[`${mode} (nonce lama)`] = `${replayOld.steps.at(-1).step}: ${replayOld.steps.at(-1).detail}`; // alasan penolakan nonce lama
        env.detail[`${mode} (nonce baru)`] = `${replayNew.steps.at(-1).step}: ${replayNew.steps.at(-1).detail}`; // alasan penolakan nonce baru
        out[mode] = replayOld.accepted || replayNew.accepted ? "diterima" : "ditolak"; // ditolak hanya bila KEDUANYA ditolak
      }  // penutup blok
      return out;  // kembalikan hasil per jalur
    },  // penutup blok
  },  // penutup blok
  F7: {  // definisi skenario
    title: "Pembuatan bukti dengan rahasia s yang salah",  // judul skenario (kolom Tabel 3.7/3.8)
    expected: "bukti tidak dapat dibangkitkan",  // hasil yang diharapkan (kolom Tabel 3.7)
    async run(env) {  // menjalankan skenario di lingkungan env
      await env.andi.syncPaths();  // holder mengambil lintasan terbaru
      const cred = env.creds.ijazahAndi;  // kredensial Andi yang diuji
      const original = cred.s;  // simpan rahasia asli agar dapat dikembalikan
      cred.s = original + 1n; // rahasia salah (mis. VC dicuri tanpa s)
      const r = await proofFails(env, async () => env.andi.present(cred.id, await env.verifierA.createRequest())); // constraint C' = C gagal
      cred.s = original; // kembalikan rahasia asli
      return { eth_call: r, offchain: r };  // gagal di holder, sama untuk kedua jalur
    },  // penutup blok
  },  // penutup blok
  F8: {  // definisi skenario
    title: "Commitment pada bukti berbeda dengan commitment pada VC",  // judul skenario (kolom Tabel 3.7/3.8)
    expected: "ditolak",  // hasil yang diharapkan (kolom Tabel 3.7)
    async run(env) {  // menjalankan skenario di lingkungan env
      await env.andi.syncPaths();  // holder mengambil lintasan terbaru
      return runBoth(env, async (req) => {  // C pada bukti berbeda dengan C pada VC
        const { presentation } = await env.andi.present(env.creds.ijazahAndi.id, req); // bukti untuk C Andi
        return { ...presentation, vcJwt: env.creds.ijazahSari.vcJwt }; // VC milik Sari (C lain)
      });  // penutup blok
    },  // penutup blok
  },  // penutup blok
  F9: {  // definisi skenario
    title: "Tanda tangan VC tidak valid atau issuer tidak sesuai",  // judul skenario (kolom Tabel 3.7/3.8)
    expected: "ditolak",  // hasil yang diharapkan (kolom Tabel 3.7)
    async run(env) {  // menjalankan skenario di lingkungan env
      await env.andi.syncPaths();  // holder mengambil lintasan terbaru
      const isiDiubah = await runBoth(env, async (req) => { // varian 1: tanda tangan tidak valid
        const { presentation } = await env.andi.present(env.creds.ijazahAndi.id, req);  // Andi membuat bukti untuk permintaan ini
        const [h, , s] = presentation.vcJwt.split("."); // pisahkan header, isi, tanda tangan
        const vc = decodeCredential(presentation.vcJwt);  // isi VC sebagai objek
        vc.credentialSubject.gelar = "Dr."; // isi VC diubah setelah ditandatangani
        return { ...presentation, vcJwt: [h, Buffer.from(JSON.stringify(vc)).toString("base64url"), s].join(".") }; // tanda tangan lama + isi baru → tidak cocok
      });  // penutup blok
      const pemalsu = Wallet.createRandom(); // varian 2: issuer tidak sesuai (kunci lain mengaku DID issuer 1)
      const kunciLain = await runBoth(env, async (req) => {  // varian 2: ditandatangani kunci lain
        const { presentation } = await env.andi.present(env.creds.ijazahAndi.id, req);  // Andi membuat bukti untuk permintaan ini
        return { ...presentation, vcJwt: await signCredential(decodeCredential(presentation.vcJwt), pemalsu, env.uni.did) }; // ditandatangani kunci lain, tetap mengaku DID issuer 1
      });  // penutup blok
      return Object.fromEntries(MODES.map((m) => [m, isiDiubah[m] === "ditolak" && kunciLain[m] === "ditolak" ? "ditolak" : "diterima"])); // ditolak hanya bila KEDUA varian ditolak
    },  // penutup blok
  },  // penutup blok
  F10: {  // definisi skenario
    title: "Sertifikat pelatihan yang telah melewati masa berlaku",  // judul skenario (kolom Tabel 3.7/3.8)
    expected: "ditolak",  // hasil yang diharapkan (kolom Tabel 3.7)
    async run(env) {  // menjalankan skenario di lingkungan env
      await env.sari.syncPaths();  // holder mengambil lintasan terbaru
      return runBoth(env, (req) => env.sari.present(env.creds.sertifikatKedaluwarsa.id, req).then((r) => r.presentation)); // validUntil 2026-01-31
    },  // penutup blok
  },  // penutup blok
};  // penutup blok

/**
 * Menjalankan satu skenario fungsional dan merangkum hasilnya.
 * @returns {Promise<{code, title, expected, results, passed, detail}>}
 */
async function runFunctional(code, env) {  // menjalankan satu skenario dan merangkum hasil
  const s = FUNCTIONAL[code]; // definisi skenario
  if (!s) throw new Error(`Skenario ${code} tidak dikenal`);  // kode skenario harus dikenal
  env.detail = {}; // alasan penolakan asli, diisi selama skenario berjalan
  const results = await s.run(env); // hasil NYATA per jalur
  const passed = MODES.every((m) => results[m] === s.expected); // sesuai bila kedua jalur = harapan
  return { code, title: s.title, expected: s.expected, results, passed, detail: { ...env.detail } }; // detail = pesan asli dari verifier atau holder
}  // penutup blok

module.exports = { FUNCTIONAL, runFunctional, MODES }; // ekspor
