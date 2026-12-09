/**
 * privacy.js — Skenario uji privasi P1–P5 (Bab III Tabel 3.8) → H2.
 *
 * Setiap kriteria diuji dengan PERCOBAAN SERANGAN dari sudut pandang penyerang
 * Bab II 2.1.7. Setiap skenario mengembalikan LOLOS/GAGAL beserta bukti terukur.
 *
 * Dipakai oleh: test/fase6-privacy.test.js.
 * P5 mematikan layanan issuer, sehingga sebaiknya dijalankan di lingkungan sendiri.
 */

const { addressToField } = require("../common/field"); // alamat → bilangan
const { computeContext } = require("../common/context"); // ctx (dicatat untuk dicari di P2)
const { generateSecret, generateCredId } = require("../common/commitment"); // nilai acak untuk "tebakan" penyerang
const { buildCircuitInput, calculateWitness } = require("../common/zk"); // mencoba membuat witness tanpa s (P1)

/** Satu sesi presentasi lengkap; ctx sesi dicatat untuk pemindaian P2. */
async function session(env, holder, cred, mode = "eth_call") {  // satu sesi presentasi lengkap
  const request = await env.verifierA.createRequest(); // verifier: nonce baru
  env.sessionCtx.push(await computeContext(BigInt(request.nonce), addressToField(request.verifierId))); // simpan ctx sesi ini
  const { presentation } = await holder.present(cred.id, request); // holder: bukti ZK
  return env.verifierA.verifyPresentation(presentation, { nonce: request.nonce, mode }); // verifier: Algoritma 3.3
}  // penutup blok

/** POST /path ke layanan issuer. */
const postPath = (url, body) =>  // POST /path ke layanan issuer
  fetch(`${url}/path`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });  // permintaan HTTP dengan isi JSON

/** Bilangan sebagai 64 karakter hex (cara nilai 256 bit tersimpan di data transaksi/log). */
const hex64 = (x) => BigInt(x).toString(16).padStart(64, "0");  // bilangan sebagai 64 karakter heksadesimal

const PRIVACY = {  // daftar percobaan serangan P1–P5
  P1: {  // definisi skenario
    attacker: "Verifier honest-but-curious",  // penyerang menurut Bab II 2.1.7
    attempt: "Setelah sesi berakhir, verifier yang memegang C meminta lintasan Merkle untuk C ke layanan issuer dan mencoba membuat bukti baru tanpa s",  // percobaan serangan
    passWhen: "Kedua upaya gagal",  // kriteria lolos (kolom Tabel 3.8)
    async run(env) {  // menjalankan skenario di lingkungan env
      await env.andi.syncPaths();  // holder mengambil lintasan terbaru
      const sah = (await session(env, env.andi, env.creds.ijazahAndi)).accepted; // verifier kini memegang C
      const C = env.creds.ijazahAndi.C.toString(); // C yang dilihat verifier di VC
      const noH = (await postPath(env.uni.url, { C })).status; // serangan 1a: minta lintasan TANPA h → harus 401
      const guessH = (await postPath(env.uni.url, { C, h: generateSecret().toString() })).status; // serangan 1b: h tebakan → harus 401
      let proofFailed = false;  // apakah pembuatan bukti tanpa s gagal
      try {  // coba pekerjaan yang dapat gagal
        await calculateWitness( // serangan 2: susun witness dengan s acak (verifier tidak tahu s)
          32,  // kedalaman pohon 32
          buildCircuitInput({  // susun input sirkuit dengan s acak
            C: env.creds.ijazahAndi.C,  // C milik Andi (yang dilihat verifier di VC)
            root: env.uni.tree.root,  // root pohon issuer
            ctx: 1n,  // ctx sembarang
            credId: generateCredId(),  // credId acak
            issuerId: addressToField(env.uni.address),  // issuerId issuer 1
            schemaId: 1n,  // schemaId ijazah
            s: generateSecret(),  // rahasia s acak (verifier tidak tahu s asli)
            path: { siblings: Array(32).fill(0n), oldKey: 0n, oldValue: 0n, isOld0: 1n },  // lintasan sembarang
          })  // penutup blok
        );  // akhir pemanggilan
      } catch {  // galat ditangkap di sini
        proofFailed = true; // constraint gagal = serangan gagal (yang diharapkan)
      }  // penutup blok
      return {  // hasil percobaan
        passed: sah && noH === 401 && guessH === 401 && proofFailed, // LOLOS bila semua upaya penyerang gagal
        evidence: `sesi awal diterima: ${sah}; POST /path tanpa h → ${noH}; dengan h tebakan → ${guessH}; bukti tanpa s → ${proofFailed ? "gagal" : "BERHASIL"}`,  // bukti terukur dari percobaan
      };  // penutup blok
    },  // penutup blok
  },  // penutup blok
  P2: {  // definisi skenario
    attacker: "Pengamat pasif on-chain",  // penyerang menurut Bab II 2.1.7
    attempt: "Seluruh transaksi dan event pada jaringan uji dipindai untuk mencari nilai C dan ctx",  // percobaan serangan
    passWhen: "Nilai C dan ctx tidak ditemukan",  // kriteria lolos (kolom Tabel 3.8)
    async run(env) {  // menjalankan skenario di lingkungan env
      const provider = env.sys.provider;  // provider jaringan lokal
      await env.andi.syncPaths();  // holder mengambil lintasan terbaru
      await env.sari.syncPaths();  // holder mengambil lintasan terbaru
      const before = await provider.getBlockNumber(); // nomor blok sebelum sesi verifikasi
      for (const mode of ["eth_call", "offchain"]) {  // dua jalur verifikasi
        await session(env, env.andi, env.creds.ijazahAndi, mode);  // sesi untuk ijazah Andi
        await session(env, env.sari, env.creds.sertifikatSari, mode);  // sesi untuk sertifikat Sari
      }  // penutup blok
      const txDuringSessions = (await provider.getBlockNumber()) - before; // blok baru selama verifikasi (harus 0)
      const needles = [env.creds.ijazahAndi.C, env.creds.sertifikatSari.C, ...env.sessionCtx].map(hex64); // nilai yang dicari pengamat
      let found = 0;  // jumlah kemunculan C/ctx
      let scannedTx = 0;  // jumlah transaksi dipindai
      const latest = await provider.getBlockNumber();  // nomor blok terakhir
      for (let b = 0; b <= latest; b++) { // pindai SETIAP blok dari awal
        const block = await provider.getBlock(b, true);  // blok beserta transaksinya
        for (const tx of block.prefetchedTransactions) { // SETIAP transaksi
          scannedTx++;  // hitung transaksi
          const receipt = await provider.getTransactionReceipt(tx.hash);  // log event transaksi ini
          const haystack = [tx.data, ...receipt.logs.flatMap((l) => [l.data, ...l.topics])].join("").toLowerCase(); // data transaksi + semua event
          found += needles.filter((n) => haystack.includes(n)).length; // hitung kemunculan C/ctx
        }  // penutup blok
      }  // penutup blok
      return {  // hasil percobaan
        passed: found === 0 && txDuringSessions === 0,  // lolos bila tidak ada kemunculan dan tidak ada transaksi
        evidence: `${latest + 1} blok, ${scannedTx} transaksi dipindai; ${needles.length} nilai C/ctx dicari; ditemukan ${found}; transaksi selama 4 sesi verifikasi: ${txDuringSessions}`,  // bukti terukur dari percobaan
      };  // penutup blok
    },  // penutup blok
  },  // penutup blok
  P3: {  // definisi skenario
    attacker: "Pengamat pasif on-chain",  // penyerang menurut Bab II 2.1.7
    attempt: "Data on-chain diperiksa; pihak tanpa autentikasi meminta isi pohon atau lintasan",  // percobaan serangan
    passWhen: "Data on-chain hanya berisi root harian; permintaan ditolak",  // kriteria lolos (kolom Tabel 3.8)
    async run(env) {  // menjalankan skenario di lingkungan env
      const provider = env.sys.provider;  // provider jaringan lokal
      const registry = env.sys.contracts.registry;  // kontrak Registry
      const registryAddr = (await registry.getAddress()).toLowerCase();  // alamat Registry (huruf kecil)
      const publishedRoots = new Set(env.sys.issuers.flatMap((i) => i.history.map((h) => h.root))); // semua root yang memang dipublikasikan
      const updateSelector = registry.interface.getFunction("updateRoot").selector; // 4 byte penanda fungsi updateRoot
      let txToRegistry = 0;  // transaksi ke Registry
      let unexpected = 0;  // transaksi yang menyimpang
      const latest = await provider.getBlockNumber();  // nomor blok terakhir
      for (let b = 0; b <= latest; b++) {  // periksa setiap blok
        const block = await provider.getBlock(b, true);  // blok beserta transaksinya
        for (const tx of block.prefetchedTransactions) {  // setiap transaksi di blok
          if (!tx.to || tx.to.toLowerCase() !== registryAddr) continue; // hanya transaksi ke Registry
          txToRegistry++;  // hitung transaksi ke Registry
          const ok =  // pemeriksaan: updateRoot dengan root terpublikasi
            tx.data.startsWith(updateSelector) && // harus panggilan updateRoot ...
            publishedRoots.has(registry.interface.decodeFunctionData("updateRoot", tx.data)[0].toString()); // ... yang isinya hanya root terpublikasi
          if (!ok) unexpected++;  // hitung yang menyimpang
        }  // penutup blok
      }  // penutup blok
      const fns = registry.interface.fragments.filter((f) => f.type === "function").map((f) => f.name).sort(); // daftar fungsi kontrak
      const allowed = ["check", "epoch", "isValidRoot", "prevRoot", "root", "updateRoot", "verifier"]; // tidak ada fungsi daftar/isi pohon
      const statuses = [  // status HTTP dari tiga permintaan tanpa autentikasi
        (await fetch(`${env.uni.url}/tree`)).status, // coba minta isi pohon → 404
        (await fetch(`${env.uni.url}/credentials`)).status, // coba minta daftar kredensial → 404
        (await postPath(env.uni.url, {})).status, // coba minta lintasan tanpa data → 401
      ];  // penutup daftar
      return {  // hasil percobaan
        passed: unexpected === 0 && JSON.stringify(fns) === JSON.stringify(allowed) && statuses.join() === "404,404,401",  // lolos bila semua syarat terpenuhi
        evidence: `${txToRegistry} transaksi ke Registry, semuanya updateRoot dengan root terpublikasi (menyimpang: ${unexpected}); fungsi kontrak: ${fns.join(", ")}; /tree, /credentials, /path tanpa data → ${statuses.join(", ")}; ${env.revokedCount} pencabutan hanya terlihat sebagai perubahan root`,  // bukti terukur dari percobaan
      };  // penutup blok
    },  // penutup blok
  },  // penutup blok
  P4: {  // definisi skenario
    attacker: "Kolusi issuer dan verifier",  // penyerang menurut Bab II 2.1.7
    attempt: "Presentasi dilakukan pada waktu acak, lalu log layanan issuer diperiksa",  // percobaan serangan
    passWhen: "Log hanya berisi pengambilan lintasan terjadwal",  // kriteria lolos (kolom Tabel 3.8)
    async run(env) {  // menjalankan skenario di lingkungan env
      const logBefore = env.uni.log.length; // jumlah entri log issuer sebelum uji
      let syncCalls = 0;  // jumlah permintaan lintasan terjadwal
      let entriesDuringPresentations = 0;  // entri log yang muncul saat presentasi
      for (let day = 0; day < 3; day++) { // simulasi 3 hari
        await env.sys.advanceDay(); // publikasi + holder sinkron (terjadwal)
        syncCalls += env.sys.holders.reduce( // hitung permintaan lintasan terjadwal ke issuer ini
          (n, h) => n + [...h.credentials.values()].filter((c) => c.issuerAddress === env.uni.address).length,  // hitung kredensial tiap holder di issuer ini
          0  // nilai awal penjumlahan
        );  // akhir penghitungan
        const presentations = 1 + Math.floor(Math.random() * 3); // 1–3 presentasi pada waktu acak
        for (let k = 0; k < presentations; k++) {  // presentasi pada waktu acak
          const n = env.uni.log.length;  // jumlah log sebelum presentasi
          await session(env, env.andi, env.creds.ijazahAndi);  // presentasi Andi
          entriesDuringPresentations += env.uni.log.length - n; // entri log yang muncul SELAMA presentasi (harus 0)
        }  // penutup blok
      }  // penutup blok
      const newEntries = env.uni.log.slice(logBefore);  // entri log baru selama uji
      const onlyScheduled = newEntries.every((e) => e.endpoint === "/path") && newEntries.length === syncCalls; // log hanya berisi sinkronisasi terjadwal
      return {  // hasil percobaan
        passed: onlyScheduled && entriesDuringPresentations === 0,  // lolos bila log hanya sinkronisasi terjadwal
        evidence: `${newEntries.length} entri log issuer baru, semuanya POST /path pada sinkronisasi harian (${syncCalls} permintaan terjadwal selama 3 hari); entri log saat presentasi: ${entriesDuringPresentations}`,  // bukti terukur dari percobaan
      };  // penutup blok
    },  // penutup blok
  },  // penutup blok
  P5: {  // definisi skenario
    attacker: "Kolusi issuer dan verifier",  // penyerang menurut Bab II 2.1.7
    attempt: "Layanan issuer dimatikan, lalu presentasi dan verifikasi dijalankan",  // percobaan serangan
    passWhen: "Verifikasi tetap berhasil",  // kriteria lolos (kolom Tabel 3.8)
    async run(env) {  // menjalankan skenario di lingkungan env
      await env.andi.syncPaths();  // holder mengambil lintasan terbaru
      await env.sari.syncPaths();  // holder mengambil lintasan terbaru
      await env.sys.stop(); // layanan issuer DIMATIKAN
      const down = await fetch(`${env.uni.url}/info`).then(() => false).catch(() => true); // pastikan benar-benar mati
      const results = [];  // hasil keputusan verifikasi
      for (const mode of ["eth_call", "offchain"]) {  // dua jalur verifikasi
        results.push((await session(env, env.andi, env.creds.ijazahAndi, mode)).accepted); // ijazah
        results.push((await session(env, env.sari, env.creds.sertifikatSari, mode)).accepted); // sertifikat
      }  // penutup blok
      return {  // hasil percobaan
        passed: down && results.every(Boolean), // LOLOS bila semua tetap diterima tanpa issuer
        evidence: `layanan issuer mati: ${down ? "ya" : "tidak"}; verifikasi diterima: ${results.filter(Boolean).length}/4 (2 issuer × 2 jalur)`,  // bukti terukur dari percobaan
      };  // penutup blok
    },  // penutup blok
  },  // penutup blok
};  // penutup blok

/**
 * Menjalankan satu skenario privasi.
 * @returns {Promise<{code, attacker, attempt, passWhen, result, evidence, passed}>}
 */
async function runPrivacy(code, env) {  // menjalankan satu skenario privasi
  const s = PRIVACY[code];  // definisi skenario
  if (!s) throw new Error(`Skenario ${code} tidak dikenal`);  // kode skenario harus dikenal
  const { passed, evidence } = await s.run(env); // jalankan serangan
  return { code, attacker: s.attacker, attempt: s.attempt, passWhen: s.passWhen, result: passed ? "LOLOS" : "GAGAL", evidence, passed };  // rangkuman hasil
}  // penutup blok

module.exports = { PRIVACY, runPrivacy }; // ekspor
