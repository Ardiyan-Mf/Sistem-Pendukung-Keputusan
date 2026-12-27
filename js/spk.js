// Inti perhitungan SPK: AHP, profil bobot, penyaringan, dan TOPSIS.
// Tidak menyentuh tampilan, sehingga bisa diuji langsung dengan Node (tests/spk.test.mjs).

export const KRITERIA = [
  { kode: 'C1', nama: 'Suhu udara', tipe: 'benefit', label: 'Rentang ideal', satuan: 'skor 1–5' },
  { kode: 'C2', nama: 'Hujan', tipe: 'cost', label: 'Cost', satuan: 'skor 0–4' },
  { kode: 'C3', nama: 'Kelembapan', tipe: 'cost', label: 'Cost', satuan: '%' },
  { kode: 'C4', nama: 'Kecepatan angin', tipe: 'cost', label: 'Cost', satuan: 'km/jam' },
  { kode: 'C5', nama: 'Biaya akomodasi', tipe: 'cost', label: 'Cost', satuan: 'Rp/malam' },
  { kode: 'C6', nama: 'Jumlah atraksi', tipe: 'benefit', label: 'Benefit', satuan: 'tempat' },
  { kode: 'C7', nama: 'Rating wisata', tipe: 'benefit', label: 'Benefit', satuan: '1–5' },
  { kode: 'C8', nama: 'Jarak dari kota asal', tipe: 'cost', label: 'Cost', satuan: 'km' },
];

// Matriks perbandingan berpasangan (skala Saaty). Hanya segitiga atas; kebalikannya dihitung.
const SEGITIGA_ATAS = [
  [1, 1 / 2, 2, 3, 1, 1, 2, 3],
  [1, 3, 4, 1, 2, 2, 3],
  [1, 3, 1 / 3, 1 / 2, 1, 1],
  [1, 1 / 4, 1 / 2, 1 / 2, 1],
  [1, 2, 2, 3],
  [1, 1, 2],
  [1, 2],
  [1],
];
export const MATRIKS = SEGITIGA_ATAS.map((_, i) =>
  SEGITIGA_ATAS.map((_, j) => (j >= i ? SEGITIGA_ATAS[i][j - i] : 1 / SEGITIGA_ATAS[j][i - j])));

const RANDOM_INDEX = { 3: 0.58, 4: 0.9, 5: 1.12, 6: 1.24, 7: 1.32, 8: 1.41 };
export const BATAS_CR = 0.1;

const jumlah = (a) => a.reduce((x, y) => x + y, 0);

export function ahp(matriks) {
  const n = matriks.length;
  const jumlahKolom = matriks[0].map((_, j) => jumlah(matriks.map((b) => b[j])));
  const bobot = matriks.map((b) => jumlah(b.map((v, j) => v / jumlahKolom[j])) / n);
  const lambda = jumlah(matriks.map((b, i) => jumlah(b.map((v, j) => v * bobot[j])) / bobot[i])) / n;
  const ci = (lambda - n) / (n - 1);
  const cr = ci / RANDOM_INDEX[n];
  return { bobot, lambda, ci, cr, konsisten: cr < BATAS_CR };
}

export const PROFIL = {
  hemat: { nama: 'Hemat', ket: 'Bobot biaya akomodasi dikali 2.', pengali: [1, 1, 1, 1, 2, 1, 1, 1] },
  seimbang: { nama: 'Seimbang', ket: 'Bobot AHP dasar, tanpa perubahan.', pengali: [1, 1, 1, 1, 1, 1, 1, 1] },
  nyaman: { nama: 'Nyaman', ket: 'Bobot cuaca (C1–C4) dikali 1,5.', pengali: [1.5, 1.5, 1.5, 1.5, 1, 1, 1, 1] },
};

// Prioritas yang digeser sendiri oleh pengguna: satu pengali (0–3) untuk tiap kelompok kriteria.
export const KELOMPOK = {
  cuaca: { nama: 'Cuaca nyaman', kriteria: [0, 1, 2, 3] },
  biaya: { nama: 'Biaya murah', kriteria: [4] },
  atraksi: { nama: 'Banyak atraksi', kriteria: [5, 6] },
  jarak: { nama: 'Jarak dekat', kriteria: [7] },
};
export const PRIORITAS_MAKS = 3;
export function pengaliPrioritas(prioritas) {
  const m = Array(8).fill(1);
  for (const [k, { kriteria }] of Object.entries(KELOMPOK)) for (const j of kriteria) m[j] = prioritas[k];
  return m;
}

// Profil boleh berupa nama (hemat, seimbang, nyaman) atau daftar 8 pengali.
// Mengalikan bobot dengan pengali profil, mematikan kriteria tanpa data, lalu menormalkan ulang.
export function bobotProfil(bobot, profil, aktif = bobot.map(() => true)) {
  const pengali = Array.isArray(profil) ? profil : PROFIL[profil].pengali;
  const w = bobot.map((b, i) => (aktif[i] ? b * pengali[i] : 0));
  const total = jumlah(w);
  if (!total) throw new RangeError('Semua bobot bernilai 0');
  return w.map((b) => b / total);
}

export function topsis(X, bobot, tipe) {
  const kolom = bobot.map((_, j) => j);
  const norma = kolom.map((j) => Math.sqrt(jumlah(X.map((b) => b[j] ** 2))) || 1);
  const Y = X.map((b) => b.map((v, j) => (v / norma[j]) * bobot[j]));
  const maks = kolom.map((j) => Y.reduce((m, b) => Math.max(m, b[j]), -Infinity));
  const min = kolom.map((j) => Y.reduce((m, b) => Math.min(m, b[j]), Infinity));
  const positif = kolom.map((j) => (tipe[j] === 'benefit' ? maks[j] : min[j]));
  const negatif = kolom.map((j) => (tipe[j] === 'benefit' ? min[j] : maks[j]));
  const jarak = (b, ideal) => Math.sqrt(jumlah(b.map((v, j) => (v - ideal[j]) ** 2)));
  const baris = Y.map((y) => {
    const dPlus = jarak(y, positif);
    const dMin = jarak(y, negatif);
    return { y, dPlus, dMin, v: dPlus + dMin ? dMin / (dPlus + dMin) : 0 };
  });
  return { norma, positif, negatif, baris };
}

// C1: suhu dibulatkan, lalu diberi skor. 24–28 °C paling nyaman.
export function skorSuhu(t) {
  const s = Math.round(t);
  if (s >= 24 && s <= 28) return 5;
  if (s >= 22 && s <= 30) return 4;
  if (s >= 20 && s <= 32) return 3;
  if (s >= 18 && s <= 34) return 2;
  return 1;
}

export function haversine(a, b) {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2
    + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export function tambahHari(tanggal, n) {
  const d = new Date(`${tanggal}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Rata-rata cuaca selama liburan. null bila ada satu hari pun yang tidak punya prakiraan.
export function cuacaLiburan(harian, tanggal, durasi) {
  const hari = [];
  for (let i = 0; i < durasi; i++) {
    const h = harian?.[tambahHari(tanggal, i)];
    if (!h) return null;
    hari.push(h);
  }
  const rata = (k) => jumlah(hari.map((h) => h[k])) / hari.length;
  return { suhu: rata('t'), lembap: rata('hu'), angin: rata('ws'), hujan: rata('hujan'), jamHujan: rata('pct') };
}

export const MIN_ALTERNATIF = 3;

export function rekomendasi({ kota, cuaca, asal, tanggal, durasi, anggaran = 0, profil = 'seimbang', wilayah = null, wajibRating = false }) {
  const { bobot: dasar, cr } = ahp(MATRIKS);
  const lewat = { anggaran: 0, dataKurang: 0 };
  const alternatif = [];
  for (const k of kota) {
    if (k.kode === asal.kode || (wilayah && !wilayah.includes(k.provinsi))) continue;
    if (wajibRating && k.rating == null) continue;
    if (anggaran && k.biaya > anggaran) { lewat.anggaran++; continue; }
    const c = cuacaLiburan(cuaca[k.kode], tanggal, durasi);
    if (!c || k.atraksi == null) { lewat.dataKurang++; continue; }
    alternatif.push({ kota: k, cuaca: c, jarak: haversine(asal, k) });
  }
  if (alternatif.length < MIN_ALTERNATIF) return { kurang: true, jumlah: alternatif.length, lewat };

  // Rating hanya dipakai bila semua alternatif memilikinya; nilai kosong tidak pernah ditebak.
  const aktif = KRITERIA.map((k) => k.kode !== 'C7' || alternatif.every((a) => a.kota.rating != null));
  const bobot = bobotProfil(dasar, profil, aktif);
  const X = alternatif.map(({ kota: k, cuaca: c, jarak }) =>
    [skorSuhu(c.suhu), c.hujan, c.lembap, c.angin, k.biaya, k.atraksi, k.rating ?? 0, jarak]);
  const hasil = topsis(X, bobot, KRITERIA.map((k) => k.tipe));
  const urut = alternatif
    .map((a, i) => ({ ...a, x: X[i], ...hasil.baris[i] }))
    .sort((a, b) => b.v - a.v || a.kota.kode.localeCompare(b.kota.kode));
  urut.forEach((a, i) => { a.peringkat = i + 1; });
  return { urut, bobot, aktif, cr, lewat, positif: hasil.positif, negatif: hasil.negatif };
}

// Kriteria yang paling mengangkat dan paling menahan sebuah kota, dilihat dari posisinya di antara A⁻ dan A⁺.
export function kekuatan(baris, { bobot, positif, negatif, aktif }) {
  const nilai = KRITERIA.map((k, j) => {
    const rentang = Math.abs(positif[j] - negatif[j]);
    const posisi = rentang ? Math.abs(baris.y[j] - negatif[j]) / rentang : 0;
    return { j, posisi, untung: rentang * posisi, rugi: rentang * (1 - posisi) };
  }).filter((n) => aktif[n.j] && bobot[n.j] > 0);
  return {
    unggul: [...nilai].sort((a, b) => b.untung - a.untung).filter((n) => n.posisi >= 0.5).slice(0, 3).map((n) => n.j),
    lemah: [...nilai].sort((a, b) => b.rugi - a.rugi).filter((n) => n.posisi < 0.5).slice(0, 1).map((n) => n.j),
  };
}
