import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as spk from '../js/spk.js';

const dekat = (a, b, tol, ket = '') => assert.ok(Math.abs(a - b) <= tol, `${ket}: ${a} seharusnya ${b}`);
const tipe = spk.KRITERIA.map((k) => k.tipe);
const nama = ['Bandung', 'Yogyakarta', 'Malang', 'Semarang', 'Denpasar'];
// Contoh lima kota dengan hasil hitungan manual
const X = [
  [5, 35, 75, 8, 480, 42, 4.5, 160],
  [5, 45, 78, 10, 420, 58, 4.6, 520],
  [4, 40, 77, 7, 390, 37, 4.5, 800],
  [4, 55, 80, 12, 360, 24, 4.3, 440],
  [5, 60, 79, 14, 650, 61, 4.6, 1100],
];
const { bobot, lambda, ci, cr, konsisten } = spk.ahp(spk.MATRIKS);

test('Bobot dan CR AHP sama dengan hitungan manual', () => {
  [0.1590, 0.2222, 0.0831, 0.0505, 0.2034, 0.1197, 0.1009, 0.0612].forEach((w, i) => dekat(bobot[i], w, 0.00006, `C${i + 1}`));
  dekat(lambda, 8.1575, 0.0001);
  dekat(ci, 0.0225, 0.0001);
  dekat(cr, 0.0160, 0.0001);
  assert.ok(konsisten);
});

test('Matriks yang tidak konsisten terdeteksi', () => {
  assert.equal(spk.ahp([[1, 9, 1 / 9], [1 / 9, 1, 9], [9, 1 / 9, 1]]).konsisten, false);
});

test('TOPSIS sama dengan hitungan manual', () => {
  const { baris } = spk.topsis(X, bobot, tipe);
  const acuan = [[0.0320, 0.0776, 0.7083], [0.0288, 0.0730, 0.7174], [0.0424, 0.0696, 0.6212], [0.0635, 0.0629, 0.4977], [0.0864, 0.0454, 0.3445]];
  acuan.forEach(([dp, dm, v], i) => {
    dekat(baris[i].dPlus, dp, 0.0001, nama[i]);
    dekat(baris[i].dMin, dm, 0.0001, nama[i]);
    dekat(baris[i].v, v, 0.0001, nama[i]);
  });
});

test('Bobot dan peringkat tiap profil sama dengan hitungan manual', () => {
  const acuan = {
    hemat: [['Yogyakarta', 0.751], ['Malang', 0.719], ['Bandung', 0.652], ['Semarang', 0.645], ['Denpasar', 0.259]],
    seimbang: [['Yogyakarta', 0.717], ['Bandung', 0.708], ['Malang', 0.621], ['Semarang', 0.498], ['Denpasar', 0.345]],
    nyaman: [['Bandung', 0.756], ['Yogyakarta', 0.688], ['Malang', 0.644], ['Semarang', 0.441], ['Denpasar', 0.315]],
  };
  dekat(spk.bobotProfil(bobot, 'hemat')[4], 0.338, 0.0006);
  dekat(spk.bobotProfil(bobot, 'nyaman')[1], 0.265, 0.0006);
  for (const [profil, urutan] of Object.entries(acuan)) {
    const w = spk.bobotProfil(bobot, profil);
    dekat(w.reduce((a, b) => a + b), 1, 1e-12);
    const hasil = spk.topsis(X, w, tipe).baris.map((b, i) => [nama[i], b.v]).sort((a, b) => b[1] - a[1]);
    urutan.forEach(([n, v], i) => { assert.equal(hasil[i][0], n, profil); dekat(hasil[i][1], v, 0.0006, `${profil} ${n}`); });
  }
});

test('Uji sensitivitas: bobot ±10% dan ±20% menggeser skor secara wajar', () => {
  const awal = spk.topsis(X, bobot, tipe).baris.map((b) => b.v);
  for (let j = 0; j < 8; j++) for (const f of [0.8, 0.9, 1.1, 1.2]) {
    const w = bobot.map((b, i) => (i === j ? b * f : b));
    const t = w.reduce((a, b) => a + b);
    spk.topsis(X, w.map((b) => b / t), tipe).baris.forEach((b, i) => dekat(b.v, awal[i], 0.05, `C${j + 1} x${f}`));
  }
});

test('Skor suhu mengikuti rentang ideal', () => {
  assert.deepEqual([24, 28, 23, 29, 30, 21, 32, 18, 34, 15, 36].map(spk.skorSuhu), [5, 5, 4, 4, 4, 3, 3, 2, 2, 1, 1]);
});

// ---------- alur lengkap ----------
const hari = (t, hujan) => ({ '2026-01-01': { t, hu: 80, ws: 8, hujan, pct: 10 }, '2026-01-02': { t, hu: 82, ws: 6, hujan, pct: 30 } });
const buat = (kode, biaya, extra = {}) => ({ kode, nama: kode, provinsi: kode.slice(0, 2), lat: -6 - kode[1], lng: 107, biaya, atraksi: 10, rating: null, ...extra });
const kota = [buat('31', 700), buat('32', 500), buat('33', 600), buat('34', 900), buat('35', 800, { atraksi: 40 })];
const cuaca = Object.fromEntries(kota.map((k, i) => [k.kode, hari(26 + i, i)]));
const dasar = { kota, cuaca, asal: kota[0], tanggal: '2026-01-01', durasi: 2 };

test('Kota asal tidak ikut diranking dan skor berada di 0 sampai 1', () => {
  const r = spk.rekomendasi(dasar);
  assert.equal(r.urut.length, 4);
  assert.ok(!r.urut.some((a) => a.kota.kode === '31'));
  assert.ok(r.urut.every((a) => a.v >= 0 && a.v <= 1));
  assert.equal(r.urut[0].cuaca.lembap, 81);
});

test('Anggaran adalah batas keras; kurang dari 3 kota tidak diranking', () => {
  assert.equal(spk.rekomendasi({ ...dasar, anggaran: 800 }).urut.length, 3);
  const r = spk.rekomendasi({ ...dasar, anggaran: 600 });
  assert.ok(r.kurang);
  assert.equal(r.lewat.anggaran, 2);
});

test('Tanggal tanpa prakiraan tidak ditebak', () => {
  assert.equal(spk.cuacaLiburan(cuaca['31'], '2026-01-02', 2), null);
  assert.ok(spk.rekomendasi({ ...dasar, tanggal: '2026-01-05' }).kurang);
});

test('Rating: nonaktif bila ada yang kosong, aktif bila semua terisi', () => {
  const tanpa = spk.rekomendasi(dasar);
  assert.equal(tanpa.bobot[6], 0);
  dekat(tanpa.bobot.reduce((a, b) => a + b), 1, 1e-12);
  const isi = kota.map((k) => ({ ...k, rating: 4.5 }));
  assert.ok(spk.rekomendasi({ ...dasar, kota: isi }).bobot[6] > 0);
});

test('Prioritas sendiri: nilai 1 sama dengan Seimbang, 0 mengabaikan, semua 0 ditolak', () => {
  const p = (cuaca, biaya, atraksi, jarak) => spk.bobotProfil(bobot, spk.pengaliPrioritas({ cuaca, biaya, atraksi, jarak }));
  assert.deepEqual(p(1, 1, 1, 1), spk.bobotProfil(bobot, 'seimbang'));
  assert.deepEqual(p(1, 2, 1, 1), spk.bobotProfil(bobot, 'hemat'));
  assert.equal(p(1, 1, 0, 1)[5], 0);
  assert.throws(() => p(0, 0, 0, 0), RangeError);
});

test('Haversine Jakarta–Surabaya sekitar 660 km', () => {
  dekat(spk.haversine({ lat: -6.2, lng: 106.816 }, { lat: -7.25, lng: 112.75 }), 666, 10);
});

test('Data 514 kabupaten/kota lengkap dan masuk akal', () => {
  const d = JSON.parse(readFileSync(new URL('../data/kota.json', import.meta.url)));
  assert.equal(d.kota.length, 514);
  assert.equal(new Set(d.kota.map((k) => k.kode)).size, 514);
  assert.equal(new Set(d.kota.map((k) => k.provinsi)).size, 38);
  for (const k of d.kota) {
    assert.ok(k.lat > -11.5 && k.lat < 6.5 && k.lng > 94 && k.lng < 142, k.nama);
    assert.match(k.adm4, /^\d\d\.\d\d\.\d\d\.\d{4}$/);
    // Di Papua Barat Daya (96) urutan kode kabupaten BMKG berbeda; lihat scripts/adm4_khusus.json.
    assert.ok(k.adm4.startsWith(k.provinsi === '96' ? '96' : k.kode), k.nama);
    assert.ok(k.biaya > 300000);
  }
});
