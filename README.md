# SPK Kota Liburan

Sistem pendukung keputusan untuk memilih kota tujuan liburan di 514 kabupaten/kota Indonesia.
Bobot kriteria dihitung dengan AHP, peringkatnya dengan TOPSIS, dan cuacanya dari prakiraan BMKG.

**Buka aplikasi:** https://ardiyan-mf.github.io/Sistem-Pendukung-Keputusan/

## Yang bisa dilakukan pengguna

- Mengisi kota asal dari daftar atau dari lokasi perangkat (aplikasi tidak menyimpan atau mengirim koordinatnya).
- Memilih profil, atau menggeser prioritas sendiri. Bobot AHP dikali 0 sampai 3 per kelompok kriteria, lalu dinormalkan ulang.
- Menekan titik di peta atau nama daerah untuk melihat cuaca harian, tempat wisata, dan kedekatannya dengan kondisi ideal.
- Menjelajahi peta yang bisa di-zoom, mengaktifkan GPS untuk melihat daerah terbaik di sekitarnya, dan membuka rute ke tempat wisata di Google Maps.
- Membandingkan 2 sampai 3 daerah, membagikan hasil lewat link, dan mengunduh perhitungan sebagai CSV.

## Isi repositori

| Berkas | Isi |
|---|---|
| `js/spk.js` | Perhitungan AHP, profil bobot, penyaringan anggaran, TOPSIS |
| `js/petabesar.js`, `js/leaflet/` | Halaman peta dan GPS, memakai [Leaflet](https://leafletjs.com) 1.9.4 (BSD-2) dan gambar peta OpenStreetMap |
| `js/app.js`, `js/peta.js`, `css/gaya.css` | Tampilan dan animasi |
| `data/kota.json` | 514 daerah: koordinat, biaya, jumlah atraksi, rating |
| `data/cuaca.json` | Prakiraan BMKG terakhir, diperbarui otomatis dua kali sehari |
| `scripts/ambil_cuaca.py` | Pengambil data BMKG |
| `scripts/bangun_data_kota.py` | Penyusun data wilayah dan atraksi |
| `tests/` | Pengujian, termasuk pencocokan dengan hitungan manual AHP-TOPSIS |

## Menjalankan di laptop

```
python -m http.server 8000
```

Lalu buka http://localhost:8000. Berkas `index.html` tidak bisa dibuka langsung dengan klik dua kali.

Menjalankan pengujian: `node --test tests/*.mjs` dan `python tests/test_cuaca.py`.

## Sumber data

| Kriteria | Sumber | Catatan |
|---|---|---|
| C1–C4 cuaca | [BMKG](https://www.bmkg.go.id/data/prakiraan-cuaca) | Satu desa/kelurahan mewakili tiap daerah |
| C5 biaya | [PMK 32 Tahun 2025](https://jdih.kemenkeu.go.id/api/download/ccce2e9f-11fe-41ee-9da3-c7d42609b484/2025pmkeuangan032.pdf) | Batas tarif hotel perjalanan dinas per provinsi, bukan harga pasar |
| C6 atraksi | [Overture Maps](https://overturemaps.org) | Tempat wisata yang tercatat di peta terbuka |
| C7 rating | Belum tersedia | Tidak dihitung sampai datanya diisi |
| C8 jarak | Rumus Haversine | Dari koordinat [cahyadsn/wilayah](https://github.com/cahyadsn/wilayah) (MIT) |

Untuk mengisi rating, buat `data/rating.csv` dengan kolom `kode,rating,sumber,tanggal`, lalu jalankan `scripts/bangun_data_kota.py`.

## Metode

1. **AHP** menghitung bobot delapan kriteria dari matriks perbandingan berpasangan. Nilai CR 0,0160, jadi penilaiannya konsisten (batasnya kurang dari 0,1).
2. **Profil atau prioritas** mengalikan bobot itu, lalu bobot dinormalkan ulang agar totalnya tetap 1.
3. **Anggaran** menyaring daerah yang patokan biayanya di atas batas. Peringkat hanya dihitung bila tersisa minimal 3 daerah.
4. **TOPSIS** mengurutkan daerah berdasarkan kedekatannya dengan kondisi ideal: V = D⁻ / (D⁺ + D⁻).

## Batasan

- Prakiraan BMKG tersedia sekitar 3 hari ke depan, jadi durasi liburan yang bisa dipilih 1 sampai 3 hari.
- BMKG tidak menerbitkan persentase peluang hujan. Hujan dinilai dengan skor 0 sampai 4 dari kode cuaca.
- Biaya akomodasi sama untuk semua daerah dalam satu provinsi.
- Daerah yang jarang dipetakan bisa memiliki jumlah atraksi lebih sedikit dari kenyataan.
- Rating wisata belum dihitung. Selama kosong, bobotnya dibagi ke tujuh kriteria lain.
