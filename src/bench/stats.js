/**
 * stats.js — Statistik ringkas untuk deret pengukuran (Bab III Persamaan 3.4).
 *
 * Median, kuartil (Q1, Q3), IQR = Q3 − Q1, rata-rata, simpangan baku sampel, CV = simpangan baku / rata-rata,
 * persentil 95 (p95), dan jumlah outlier menurut pagar Tukey (di luar Q1 − 1,5·IQR sampai Q3 + 1,5·IQR).
 * Kuantil memakai interpolasi linear (sama dengan bawaan Excel PERCENTILE.INC dan NumPy).
 *
 * Dipakai oleh: src/bench/pembuktian.js, src/bench/pohonIssuer.js, tes fase 7.
 */

/** Kuantil dengan interpolasi linear pada deret yang SUDAH terurut naik. */
function quantile(sorted, q) { // sorted = deret terurut, q di antara 0 dan 1
  const pos = (sorted.length - 1) * q; // posisi pecahan di deret terurut
  const lo = Math.floor(pos); // indeks bawah
  const hi = Math.ceil(pos); // indeks atas
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo); // interpolasi antara dua titik terdekat
} // akhir quantile

/**
 * Statistik satu deret pengukuran.
 * @param {number[]} values data mentah (satuan bebas, mis. ms)
 * @returns {{n, median, q1, q3, iqr, mean, sd, cv, p95, min, max, outliers}}
 */
function stats(values) { // menghitung semua statistik sekaligus
  if (!values.length) throw new Error("Deret pengukuran kosong"); // tanpa data tidak ada statistik
  const s = [...values].sort((a, b) => a - b); // salinan terurut naik (data asli tidak diubah)
  const n = s.length; // jumlah pengukuran
  const mean = s.reduce((a, b) => a + b, 0) / n; // rata-rata
  const sd = n > 1 ? Math.sqrt(s.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : 0; // simpangan baku sampel (pembagi n − 1)
  const q1 = quantile(s, 0.25); // kuartil 1
  const q3 = quantile(s, 0.75); // kuartil 3
  const iqr = q3 - q1; // rentang antarkuartil
  const outliers = s.filter((x) => x < q1 - 1.5 * iqr || x > q3 + 1.5 * iqr).length; // jumlah nilai di luar pagar Tukey
  return { n, median: quantile(s, 0.5), q1, q3, iqr, mean, sd, cv: mean === 0 ? 0 : sd / mean, p95: quantile(s, 0.95), min: s[0], max: s[n - 1], outliers }; // semua statistik
} // akhir stats

module.exports = { quantile, stats }; // fungsi yang boleh dipakai file lain
