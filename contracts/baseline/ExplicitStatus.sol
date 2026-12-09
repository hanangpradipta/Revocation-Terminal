// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28; // versi compiler dikunci sama dengan hardhat.config.js (Bab III Tabel 3.11)

// =============================================================================
// ExplicitStatus.sol — Kontrak PEMBANDING "pencatatan status eksplisit" (Excel E8-08, E11).
//
// BUKAN bagian modul pencabutan. Dipakai hanya untuk mengukur gas pembanding: setiap kredensial yang dicabut
// ditulis sebagai satu entri status di blockchain (identitas kredensial terlihat publik), berbeda dengan modul
// yang hanya mempublikasikan satu root per hari.
// =============================================================================
contract ExplicitStatus { // kontrak pembanding sederhana
    mapping(bytes32 => bool) public revoked; // status pencabutan per identitas kredensial

    /// @notice Mencabut satu kredensial (satu transaksi per pencabutan).
    function revoke(bytes32 id) external { // satu pencabutan
        revoked[id] = true; // tulis status (slot kosong -> bukan nol)
    }

    /// @notice Mencabut banyak kredensial dalam satu transaksi (skenario n pencabutan per epoch).
    function revokeBatch(bytes32[] calldata ids) external { // banyak pencabutan sekaligus
        for (uint256 k = 0; k < ids.length; k++) { // untuk setiap identitas
            revoked[ids[k]] = true; // tulis status
        }
    }

    /// @notice Membaca status; dipanggil sebagai transaksi hanya untuk mengukur biayanya (E8-08).
    function isRevoked(bytes32 id) external view returns (bool) { // pembacaan status
        return revoked[id]; // status tersimpan
    }
}
