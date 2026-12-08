// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28; // versi compiler dikunci sama dengan hardhat.config.js (Bab III Tabel 3.11)

// =============================================================================
// RevocationRegistry.sol — Kontrak Registry pencabutan (Bab III 3.3.4, Algoritma 3.2)
//
// Fungsi kontrak:
//   - Menyimpan, untuk SETIAP issuer: root pohon pencabutan terkini, root epoch
//     sebelumnya (prevRoot), dan nomor epoch. Tidak ada data kredensial di sini.
//   - updateRoot(r)  : transaksi harian issuer untuk memublikasikan root baru.
//   - isValidRoot()  : memeriksa root berada di jendela riwayat W = 2.
//   - check()        : fungsi view (dipanggil lewat eth_call, TANPA transaksi)
//                      yang memeriksa root DAN bukti Groth16 sekaligus.
//
// Satu kontrak dipakai bersama banyak issuer. Identitas issuer diambil dari
// msg.sender, sehingga setiap issuer hanya dapat mengubah root miliknya sendiri.
//
// Tata letak penyimpanan (storage) yang dipakai peragaan dan tes untuk memeriksa isi blockchain:
//   slot 0 = mapping root, slot 1 = mapping prevRoot, slot 2 = mapping epoch.
//   `verifier` bertipe immutable sehingga tidak menempati slot penyimpanan.
// =============================================================================

/// @notice Antarmuka kontrak Verifier hasil `snarkjs zkey export solidityverifier` (fase 2).
/// @dev Urutan public signal: [C, root, ctx] (sama dengan urutan di sirkuit).
interface IGroth16Verifier { // hanya fungsi yang dipakai Registry
    function verifyProof( // memeriksa satu bukti Groth16
        uint256[2] calldata _pA, // titik A bukti
        uint256[2][2] calldata _pB, // titik B bukti (koordinat sudah ditukar oleh toSolidityProof)
        uint256[2] calldata _pC, // titik C bukti
        uint256[3] calldata _pubSignals // [C, root, ctx]
    ) external view returns (bool); // true bila bukti sah untuk ketiga public signal
}

contract RevocationRegistry { // satu kontrak untuk semua issuer
    // -------------------------------------------------------------------------
    // State per issuer (Algoritma 3.2: root[i], prevRoot[i], epoch[i]).
    // Kunci mapping = alamat Ethereum issuer (issuerId).
    // -------------------------------------------------------------------------

    /// @notice Root pohon pencabutan terkini milik setiap issuer (epoch e).
    mapping(address => uint256) public root; // slot penyimpanan 0

    /// @notice Root epoch sebelumnya (e - 1). Bersama root membentuk jendela W = 2.
    mapping(address => uint256) public prevRoot; // slot penyimpanan 1

    /// @notice Nomor epoch terkini. Satu epoch = satu hari (Bab III 3.2.2).
    mapping(address => uint256) public epoch; // slot penyimpanan 2

    /// @notice Kontrak Verifier Groth16 untuk satu kedalaman pohon tertentu.
    IGroth16Verifier public immutable verifier; // ditetapkan saat deploy, tidak dapat diubah

    /// @notice Dipancarkan setiap kali issuer memublikasikan root baru.
    /// Holder memantau event ini lalu mengambil lintasan terbaru (BPS-2).
    /// Isinya hanya alamat issuer, nomor epoch, dan root: tidak ada C atau ctx.
    event RootUpdated(address indexed issuer, uint256 epoch, uint256 root); // alamat issuer diindeks agar mudah disaring

    /// @param verifier_ alamat kontrak Verifier hasil trusted setup (fase 2).
    constructor(IGroth16Verifier verifier_) { // dijalankan sekali saat deploy
        verifier = verifier_; // simpan alamat Verifier
    }

    /// @notice Memublikasikan root baru pohon pencabutan (Algoritma 3.2 baris 1-3).
    /// @dev Dipanggil issuer SETIAP HARI, ada maupun tidak ada pencabutan (BPS-4 langkah 4).
    ///      Ini satu-satunya fungsi yang menulis ke blockchain.
    /// @param r root baru hasil RevocationTree.root
    function updateRoot(uint256 r) external { // transaksi harian issuer
        address i = msg.sender;      // baris 1: identitas issuer = pengirim transaksi
        prevRoot[i] = root[i];       // baris 2: root lama digeser ke prevRoot
        root[i] = r;                 //          root baru disimpan
        epoch[i] = epoch[i] + 1;     //          epoch bertambah satu
        emit RootUpdated(i, epoch[i], r); // baris 3: beri tahu holder
    }

    /// @notice Memeriksa apakah root r berada di jendela riwayat W = 2 milik issuer i
    ///         (Algoritma 3.2 baris 4).
    /// @dev r = 0 selalu ditolak. Tanpa aturan ini, holder dapat membuktikan
    ///      non-inklusi terhadap "pohon kosong" (root 0) yang cocok dengan prevRoot
    ///      bawaan 0, sehingga pencabutan dapat dilewati (keputusan 1a: daun genesis).
    /// @return true bila r != 0 dan r sama dengan root atau prevRoot milik issuer i.
    function isValidRoot(address i, uint256 r) public view returns (bool) { // fungsi baca, tanpa biaya bila dipanggil lewat eth_call
        return r != 0 && (r == root[i] || r == prevRoot[i]); // root 0 ditolak; selain itu harus sama dengan e atau e - 1
    }

    /// @notice Memeriksa bukti non-revocation (Algoritma 3.2 baris 5).
    /// @dev Bertipe view: dipanggil verifier lewat eth_call sehingga TIDAK ada
    ///      transaksi dan bukti tidak tercatat di ledger (kriteria P2).
    /// @param i   alamat issuer (diambil verifier dari penanda tangan VC)
    /// @param a   bagian A bukti Groth16
    /// @param b   bagian B bukti Groth16
    /// @param c   bagian C bukti Groth16
    /// @param C   commitment kredensial dari credentialStatus VC
    /// @param r   root yang dipakai holder saat membuat bukti
    /// @param ctx Poseidon(nonce, verifierId) yang dihitung verifier sendiri
    /// @return true bila root dalam jendela DAN bukti sah untuk [C, r, ctx]
    function check( // pemeriksaan lengkap lewat eth_call
        address i, // issuer pemilik root
        uint256[2] calldata a, // titik A
        uint256[2][2] calldata b, // titik B
        uint256[2] calldata c, // titik C
        uint256 C, // commitment kredensial
        uint256 r, // root yang dipakai bukti
        uint256 ctx // konteks sesi
    ) external view returns (bool) { // tidak mengubah state
        if (!isValidRoot(i, r)) return false; // root di luar jendela -> tolak (F3)
        return verifier.verifyProof(a, b, c, [C, r, ctx]); // lalu periksa bukti untuk [C, r, ctx]
    }
}
