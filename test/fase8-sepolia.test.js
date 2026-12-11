/**
 * fase8-sepolia.test.js — Tes FASE 8: demonstrasi jaringan uji.
 *
 * Tes TIDAK menyentuh Sepolia (tidak perlu internet, kunci, atau ETH uji). Kode demonstrasi yang sama persis
 * (src/app/demo-sepolia.js) dijalankan di Hardhat lokal dengan dompet acak. Yang berbeda di Sepolia hanya provider,
 * alamat registri did:ethr, dan kecepatan jaringan; bagian itu diperiksa oleh `npm run sepolia:cek` dan peragaan nyata.
 *
 * Yang diuji (lihat docs/fase-8-sepolia.md): konfigurasi aman (kunci tidak bocor, jaringan salah ditolak),
 * pembuat dompet, seluruh skenario Bab III 3.6.3, isi transaksi tanpa C/h/s/ctx/bukti, hasil yang dicatat tanpa rahasia.
 *
 * Jalankan:  npm run test:fase8
 */

const { expect } = require("chai"); // pernyataan tes
const fs = require("fs"); // membuat berkas sementara
const os = require("os"); // folder sementara
const path = require("path"); // menyusun alamat berkas
const hre = require("hardhat"); // jaringan lokal Hardhat
const { ethers, Wallet, parseEther } = require("ethers"); // ethers.js
const { localWallets, deployDidRegistry } = require("../src/chain/contracts"); // akun uji dan registri DID lokal
const { bacaEnv, muatKonfigSepolia, hostRpc, siapkanEnv, periksaJaringan, KonfigError, NAMA_KUNCI, RPC_BAWAAN, CHAIN_ID_SEPOLIA } = require("../src/chain/sepolia"); // alat Sepolia
const { runSepolia } = require("../src/app/demo-sepolia"); // inti demonstrasi
const { simpanHasil } = require("../scripts/fase8-sepolia"); // penyimpan hasil

describe("FASE 8 — Demonstrasi jaringan uji", function () { // kelompok tes fase 8
  this.timeout(600000); // pembuatan bukti Groth16 beberapa kali: beri waktu panjang
  const provider = new ethers.BrowserProvider(hre.network.provider, undefined, { cacheTimeout: -1 }); // jaringan lokal; cache dimatikan
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fase8-")); // folder sementara untuk berkas .env uji
  const kunciUji = () => Wallet.createRandom().privateKey; // kunci acak untuk tes konfigurasi

  describe("konfigurasi dan keselamatan", function () { // tanpa jaringan
    it("bacaEnv: komentar, kutip, dan CRLF Windows dibaca benar", function () { // pembaca .env
      const f = path.join(tmp, "a.env"); // berkas uji
      fs.writeFileSync(f, '# komentar\r\nA=1\r\nB="dua"\r\n\r\nC=\'tiga\'\r\nD = empat \r\n'); // isi bergaya Windows
      expect(bacaEnv(f)).to.deep.equal({ A: "1", B: "dua", C: "tiga", D: "empat" }); // semua terbaca
      expect(bacaEnv(path.join(tmp, "tidak-ada.env"))).to.deep.equal({}); // berkas tidak ada
    });

    it("muatKonfigSepolia: lengkap diterima, RPC bawaan dipakai bila kosong", function () { // konfigurasi sah
      const sumber = { DEPLOYER_PRIVATE_KEY: kunciUji(), ISSUER1_PRIVATE_KEY: kunciUji(), ISSUER2_PRIVATE_KEY: kunciUji() }; // tiga kunci berbeda
      const cfg = muatKonfigSepolia(sumber); // muat
      expect(cfg.rpcUrl).to.equal(RPC_BAWAAN); // RPC bawaan
      expect(Object.keys(cfg.kunci)).to.have.members(["deployer", "universitas", "lpk"]); // tiga peran
    });

    it("muatKonfigSepolia: kunci hilang, salah bentuk, atau kembar ditolak TANPA memuat nilai kunci di pesan", function () { // galat aman
      const k1 = kunciUji(); // kunci acak
      const k2 = kunciUji(); // kunci acak
      const k3 = kunciUji(); // kunci acak
      const coba = (sumber) => { try { muatKonfigSepolia(sumber); return null; } catch (e) { return e; } }; // tangkap galat
      const e1 = coba({ DEPLOYER_PRIVATE_KEY: k1, ISSUER1_PRIVATE_KEY: k2 }); // issuer 2 hilang
      expect(e1).to.be.instanceOf(KonfigError); // jenis galat
      expect(e1.message).to.include("ISSUER2_PRIVATE_KEY"); // menyebut nama variabel
      const rusak = "0x1234"; // bentuk salah
      const e2 = coba({ DEPLOYER_PRIVATE_KEY: rusak, ISSUER1_PRIVATE_KEY: k2, ISSUER2_PRIVATE_KEY: k3 }); // salah bentuk
      expect(e2.message).to.include("DEPLOYER_PRIVATE_KEY").and.not.include(rusak); // nilai tidak dicetak
      const e3 = coba({ DEPLOYER_PRIVATE_KEY: k1, ISSUER1_PRIVATE_KEY: k1, ISSUER2_PRIVATE_KEY: k3 }); // kembar
      expect(e3.message).to.match(/berbeda/); // alasan
      expect(e3.message).to.not.include(k1); // nilai tidak dicetak
      const e4 = coba({ DEPLOYER_PRIVATE_KEY: k1, ISSUER1_PRIVATE_KEY: k2, ISSUER2_PRIVATE_KEY: k3, SEPOLIA_RPC_URL: "ftp://x" }); // RPC salah
      expect(e4.message).to.include("SEPOLIA_RPC_URL"); // menyebut variabel RPC
    });

    it("hostRpc: kunci API di alamat RPC tidak ikut tercetak", function () { // alamat RPC bisa memuat kunci
      expect(hostRpc("https://eth-sepolia.g.alchemy.com/v2/RAHASIA123")).to.equal("eth-sepolia.g.alchemy.com"); // hanya host
      expect(hostRpc("bukan url")).to.equal("(tidak dikenal)"); // masukan rusak
    });

    it("siapkanEnv: membuat tiga kunci berbeda di .env (izin 0600), hanya alamat yang dikembalikan, tidak menimpa", function () { // pembuat dompet
      const f = path.join(tmp, "b.env"); // berkas uji
      const r1 = siapkanEnv({ berkas: f }); // buat
      expect(r1.dibuat).to.equal(true); // berhasil
      const teks = fs.readFileSync(f, "utf8"); // isi berkas
      const env = bacaEnv(f); // isi sebagai peta
      for (const nama of Object.values(NAMA_KUNCI)) expect(env[nama]).to.match(/^0x[0-9a-f]{64}$/); // tiga kunci sah
      expect(new Set(Object.values(NAMA_KUNCI).map((n) => env[n])).size).to.equal(3); // semuanya berbeda
      expect(env.SEPOLIA_RPC_URL).to.equal(RPC_BAWAAN); // RPC bawaan ditulis
      const hasilTeks = JSON.stringify(r1); // seluruh nilai kembalian
      for (const nama of Object.values(NAMA_KUNCI)) expect(hasilTeks).to.not.include(env[nama].slice(2)); // kunci tidak ikut kembali
      expect(new Wallet(env.DEPLOYER_PRIVATE_KEY).address).to.equal(r1.alamat.deployer); // alamat sesuai kunci
      if (process.platform !== "win32") expect(fs.statSync(f).mode & 0o777).to.equal(0o600); // hanya pemilik yang boleh membaca
      expect(muatKonfigSepolia(env).kunci.universitas).to.equal(env.ISSUER1_PRIVATE_KEY); // dapat dimuat kembali
      const r2 = siapkanEnv({ berkas: f }); // panggilan kedua
      expect(r2.dibuat).to.equal(false); // ditolak
      expect(fs.readFileSync(f, "utf8")).to.equal(teks); // berkas tidak berubah
    });

    it("siapkanEnv: .env yang sudah berisi hal lain tidak dihapus", function () { // menambah, bukan menimpa
      const f = path.join(tmp, "c.env"); // berkas uji
      fs.writeFileSync(f, "LAIN=ada\nSEPOLIA_RPC_URL=https://rpc.contoh.test\n"); // isi awal
      expect(siapkanEnv({ berkas: f }).dibuat).to.equal(true); // tambah kunci
      const env = bacaEnv(f); // isi sekarang
      expect(env.LAIN).to.equal("ada"); // isi lama utuh
      expect(env.SEPOLIA_RPC_URL).to.equal("https://rpc.contoh.test"); // RPC pilihan peneliti utuh
    });

    it("periksaJaringan: jaringan yang salah ditolak (mencegah transaksi ke jaringan keliru)", async function () { // penjaga
      let galat = null; // galat yang diharapkan
      try { await periksaJaringan(provider); } catch (e) { galat = e; } // Hardhat lokal (31337) bukan Sepolia
      expect(galat).to.be.instanceOf(KonfigError); // ditolak
      expect(galat.message).to.include("31337").and.include(String(CHAIN_ID_SEPOLIA)); // menyebut kedua nomor
      expect(await periksaJaringan(provider, 31337n)).to.equal(31337n); // cocok bila diharapkan sama
    });
  });

  describe("demonstrasi lengkap (Hardhat lokal, kode yang sama dengan Sepolia)", function () { // seluruh skenario
    let hasil; // hasil demonstrasi
    let keluaran; // seluruh teks yang tercetak
    let dompet; // tiga dompet
    const aksiDipanggil = []; // daftar aksi yang diminta

    before(async function () { // jalankan sekali untuk semua tes
      const [deployer] = localWallets(provider, 1); // akun uji Hardhat sebagai deployer
      dompet = { deployer, universitas: Wallet.createRandom().connect(provider), lpk: Wallet.createRandom().connect(provider) }; // issuer baru, saldo 0
      const didRegistry = await deployDidRegistry(deployer); // registri did:ethr lokal (di Sepolia: alamat resmi)
      const baris = []; // penampung keluaran
      hasil = await runSepolia({ // jalankan demonstrasi
        provider, dompet, alamatRegistriDid: await didRegistry.getAddress(), danaIssuerWei: parseEther("0.01"), // issuer didanai dari deployer
        cetak: (t) => baris.push(t), // tangkap keluaran
        aksi: async (dari, ke, isi) => { aksiDipanggil.push({ dari, ke, isi }); }, // catat aksi, tanpa menunggu Enter
      });
      keluaran = baris.join("\n"); // gabungkan keluaran
    });

    it("semua pemeriksaan demonstrasi sesuai harapan", function () { // ringkasan
      expect(hasil.semuaSesuai).to.equal(true); // semua baris ringkasan lolos
      expect(keluaran).to.include("Semua sesuai harapan: YA"); // kesimpulan tercetak
    });

    it("transaksi: 2 pendanaan + 2 deploy + 4 updateRoot (3 issuer 1 + 1 issuer 2), semuanya berhasil", function () { // hitungan transaksi
      const per = (awal) => hasil.transaksi.filter((t) => t.label.startsWith(awal)).length; // hitung menurut awalan label
      expect(per("pendanaan")).to.equal(2); // dua issuer didanai
      expect(per("deploy")).to.equal(2); // Verifier dan Registry
      expect(per("updateRoot")).to.equal(4); // tiga milik issuer 1, satu genesis issuer 2
      expect(hasil.updateRootJumlah).to.equal(4); // sama
      expect(hasil.transaksi.every((t) => t.status === 1 && /^0x[0-9a-f]{64}$/.test(t.hash))).to.equal(true); // berhasil dan hash sah
      expect(new Set(hasil.transaksi.map((t) => t.hash)).size).to.equal(hasil.transaksi.length); // hash unik
    });

    it("gas eksekusi updateRoot sama dengan hasil fase 3 dan 7 (issuer baru 48.776, root berubah 34.476)", function () { // konsistensi gas
      const g = (label) => hasil.transaksi.find((t) => t.label.startsWith(label)).gasEksekusi; // gas eksekusi satu transaksi
      expect(g("updateRoot issuer 1, epoch 1")).to.equal(48776); // issuer baru
      expect(g("updateRoot issuer 2, epoch 1")).to.equal(48776); // issuer baru
      expect(g("updateRoot issuer 1, epoch 2")).to.equal(34476); // root berubah
    });

    it("Registry menyimpan epoch 3 untuk issuer 1 dan epoch 1 untuk issuer 2", function () { // keadaan akhir
      expect(hasil.ringkasanIssuer[0].epoch).to.equal(3); // issuer 1
      expect(hasil.ringkasanIssuer[1].epoch).to.equal(1); // issuer 2
      expect(hasil.ringkasanIssuer[0].riwayat.map((r) => r.pencabutan)).to.deep.equal([0, 1, 0]); // satu pencabutan di epoch 2
    });

    it("kredensial sah diterima lewat eth_call (epoch 1 dan epoch 3), dan dua jalur verifikasi sama", function () { // kredensial sah
      expect(hasil.ijazahEpoch1).to.equal(true); // ijazah A epoch 1
      expect(hasil.sertifikatEpoch1).to.equal(true); // sertifikat epoch 1
      expect(hasil.sahEpoch3).to.equal(true); // keduanya epoch 3
      expect(hasil.duaJalurSama).to.equal(true); // eth_call = off-chain
      expect(hasil.gasCheck).to.be.within(200000, 300000); // estimateGas check() sekitar 236 ribu
    });

    it("ijazah dicabut: bukti baru tidak dapat dibuat, bukti lama (root epoch 1) ditolak", function () { // F4
      expect(hasil.dicabutTakBisaBukti).to.equal(true); // holder tidak bisa membuat bukti
      expect(hasil.dicabutBuktiLamaDitolak).to.equal(true); // verifier menolak bukti lama
      const baris = hasil.verifikasi.find((v) => v.nama.startsWith("ijazah B (dicabut), bukti baru")); // catatan galat holder
      expect(baris.alasan).to.match(/tidak dapat dibuat/); // pesan galat asli dicatat
    });

    it("jendela W = 2: root epoch 1 sah di epoch 2 (masa toleransi), kedaluwarsa di epoch 3, bukti root kedaluwarsa ditolak", function () { // F3
      expect(hasil.toleransiEpoch2).to.equal(true); // epoch 2
      expect(hasil.kedaluwarsaEpoch3).to.equal(true); // epoch 3
      expect(hasil.rootKedaluwarsaDitolak).to.equal(true); // verifier menolak
      const baris = hasil.verifikasi.find((v) => v.nama.startsWith("ijazah A, bukti dibuat epoch 1")); // catatan
      expect(baris.diterima).to.equal(false); // ditolak
      expect(baris.alasan).to.match(/di luar jendela/); // alasan dari verifier
    });

    it("blockchain tidak memuat C, h, s, ctx, atau bukti; verifikasi dan penerbitan tanpa transaksi", function () { // privasi dasar
      expect(hasil.ledger.kemunculan).to.equal(0); // tidak ada kemunculan
      expect(hasil.cDanCtxTidakDiChain).to.equal(true); // ringkasan
      expect(hasil.verifikasiTanpaTransaksi).to.equal(true); // eth_call
      expect(hasil.penerbitanTanpaTransaksi).to.equal(true); // penerbitan
    });

    it("hanya deployer dan issuer yang mengirim transaksi (holder dan verifier tidak punya akun berdana)", function () { // aktor
      expect(hasil.ledger.semuaPengirimSah).to.equal(true); // pengirim sah
      expect(hasil.ledger.verifierMengirim).to.equal(false); // verifier tidak mengirim
      expect(hasil.ledger.pengirim).to.have.lengthOf(3); // deployer + 2 issuer
    });

    it("keluaran tidak memuat s, h, atau kunci privat", function () { // aturan 6
      expect(hasil.rahasia.length).to.equal(6); // s dan h untuk tiga kredensial
      for (const nilai of hasil.rahasia) expect(keluaran, "rahasia tercetak").to.not.include(nilai); // tidak tercetak
      for (const w of [dompet.deployer, dompet.universitas, dompet.lpk]) expect(keluaran).to.not.include(w.privateKey.slice(2)); // kunci privat
    });

    it("keluaran memuat bukti teknis (alamat, nomor blok, gas, catatan langkah), bukan kalimat tetap", function () { // gaya peragaan
      expect(keluaran).to.include(hasil.alamat.registry); // alamat kontrak
      expect(keluaran).to.match(/blok \d+/); // nomor blok
      expect(keluaran).to.include("di luar jendela riwayat"); // pesan verifier asli
      expect(keluaran).to.match(/gas \d+/); // gas nyata
      expect(keluaran).to.not.match(/[✔✘✓✗]/); // tanpa ikon
      expect(keluaran).to.not.match(/(?<![0-9A-Za-z])(Bab [IVX\d]|BPS-?\d|Tabel \d|Persamaan \d|Algoritma \d)/); // tanpa rujukan dokumen (tidak ikut mencocokkan potongan alamat acak seperti ...Bab)
      expect(aksiDipanggil.length).to.be.greaterThan(12); // setiap pertukaran data diawali aksi
    });

    it("bukti asal-usul: setiap transaksi dan kontrak diperiksa dengan hitung ulang independen, tanpa satu pun perbandingan gagal", function () { // inti perbaikan peragaan
      expect(hasil.cekAsalUsul.gagal, "perbandingan yang gagal").to.deep.equal([]); // tidak ada yang gagal
      expect(hasil.cekAsalUsul.jumlah).to.be.greaterThan(80); // banyak perbandingan nyata, bukan segelintir kalimat
      for (const t of hasil.transaksi) { // tiap transaksi: hash di keluaran harus muncul bersama hitung ulangnya
        expect(keluaran, `hash ${t.label}`).to.include(t.hash); // hash tercetak
        const i = keluaran.indexOf(t.hash); // posisi pertama
        expect(keluaran.slice(i, i + 400), `hitung ulang ${t.label}`).to.include("hash dihitung ulang dari isi bertanda tangan"); // dengan hitung ulang
      }
      expect(keluaran).to.include("pengirim dipulihkan dari tanda tangan"); // pemulihan pengirim
      expect(keluaran).to.include("alamat dihitung dari keccak256(rlp[pengirim, nonce])"); // alamat kontrak dihitung
      expect(keluaran).to.include("kode Verifier: hash di jaringan / hasil kompilasi"); // kode dibandingkan
      expect(keluaran).to.include("alpha_x dari verification_key.json"); // kunci trusted setup tertanam
      expect(keluaran).to.include("storage slot root[issuer]"); // storage mentah
      expect(keluaran).to.include("tanda tangan diperiksa ulang (node:crypto)"); // VC diperiksa independen
      expect(keluaran).to.include("C dihitung ulang (credId, issuerId, schemaId, h)"); // C dihitung ulang
      expect(keluaran).to.include("naik ke akar: jumlah tingkat / root dihitung ulang"); // root dihitung ulang dari lintasan
      expect(keluaran).to.include("jawaban mentah eth_call"); // jawaban 32 byte
      const root3 = hasil.transaksi.find((t) => t.label.includes("epoch 3")); // transaksi epoch 3
      expect(root3.selector).to.equal("0xbcfd3d47"); // selector updateRoot(uint256)
    });

    it("bukti.js: pemeriksa benar-benar menolak data yang dipalsukan (bukan hanya mencetak true)", async function () { // uji negatif
      const { periksaTransaksi, alamatDeployHitung, bandingkanKode, dekodeRootUpdated } = require("../src/chain/bukti"); // pemeriksa
      const asli = hasil.transaksi[4].hash; // satu transaksi updateRoot
      const tx = await provider.getTransaction(asli); // transaksi asli dari node
      const palsu = { ...tx, hash: "0x" + "11".repeat(32), from: tx.from }; // node mengklaim hash lain
      const fakeProvider = { getTransaction: async () => ({ ...tx, hash: palsu.hash, signature: tx.signature, type: tx.type, to: tx.to, nonce: tx.nonce, data: tx.data, value: tx.value, gasLimit: tx.gasLimit, chainId: tx.chainId, maxFeePerGas: tx.maxFeePerGas, maxPriorityFeePerGas: tx.maxPriorityFeePerGas, gasPrice: tx.gasPrice, accessList: tx.accessList, from: tx.from }), getBlock: (x) => provider.getBlock(x) }; // provider bohongan
      const ambil = async (_p, h) => (await provider.getTransactionReceipt(asli)); // receipt asli
      const r = await periksaTransaksi(fakeProvider, asli, ambil); // pemeriksaan
      expect(r.cocok, "hash palsu harus terdeteksi").to.equal(false); // terdeteksi
      const benar = await periksaTransaksi(provider, asli, async (p, h) => p.getTransactionReceipt(h)); // pemeriksaan data jujur
      expect(benar.cocok).to.equal(true); // data jujur lolos
      expect(benar.hashHitung).to.equal(asli); // hash dihitung sendiri sama dengan hash asli
      const a = alamatDeployHitung(benar.pengirim, benar.nonce, "0x" + "22".repeat(20)); // alamat kontrak diklaim lain
      expect(a.cocok).to.equal(false); // terdeteksi
      const k = bandingkanKode("0x6080", "0x6081", { x: "ff" }); // kode berbeda
      expect(k.samaPersis).to.equal(false); // terdeteksi
      expect(k.memuat.x).to.equal(false); // nilai tidak tertanam
      const log = { alamat: "0x" + "00".repeat(20), topik: ["0x" + "33".repeat(32), "0x" + "00".repeat(12) + "44".repeat(20)], data: "0x" + "00".repeat(31) + "01" + "00".repeat(31) + "02" }; // log dengan topik salah
      const ev = dekodeRootUpdated(log, "0x" + "55".repeat(20)); // dekode
      expect(ev.topik0Cocok).to.equal(false); // topik salah terdeteksi
      expect(ev.issuerCocok).to.equal(false); // issuer salah terdeteksi
      expect(ev.epoch).to.equal(1n); // dekode epoch benar
      expect(ev.root).to.equal(2n); // dekode root benar
    });

    it("simpanHasil: berkas hasil hanya berisi data publik (tanpa s, h, kunci privat, alamat RPC lengkap)", function () { // berkas yang di-commit
      const folder = path.join(tmp, "hasil"); // folder uji
      const rpc = "https://eth-sepolia.g.alchemy.com/v2/KUNCI-API-RAHASIA"; // RPC dengan kunci API
      const berkas = simpanHasil(hasil, rpc, folder); // simpan
      const teks = fs.readFileSync(berkas, "utf8"); // isi berkas
      const json = JSON.parse(teks); // harus JSON sah
      expect(json.rpcHost).to.equal("eth-sepolia.g.alchemy.com"); // hanya host
      expect(teks).to.not.include("KUNCI-API-RAHASIA"); // kunci API tidak tercatat
      expect(json.rahasia).to.equal(undefined); // daftar rahasia dibuang
      for (const nilai of hasil.rahasia) expect(teks).to.not.include(nilai); // s dan h tidak tercatat
      for (const w of [dompet.deployer, dompet.universitas, dompet.lpk]) expect(teks.toLowerCase()).to.not.include(w.privateKey.slice(2).toLowerCase()); // kunci privat
      expect(json.transaksi).to.have.lengthOf(8); // semua transaksi tercatat
      expect(json.alamat.registry).to.equal(hasil.alamat.registry); // alamat kontrak tercatat
      const berkas2 = simpanHasil(hasil, rpc, folder); // simpan lagi
      expect(fs.readdirSync(folder).filter((n) => n.startsWith("sepolia-lama-"))).to.have.lengthOf(1); // hasil lama tidak ditimpa
      expect(berkas2).to.equal(berkas); // berkas utama tetap sepolia.json
    });
  });
});
