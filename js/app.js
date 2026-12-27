import * as spk from './spk.js';
import { halamanPeta, hentikanGps } from './petabesar.js';
import { buatPeta, gradien, SKALA_SKOR, SKALA_SUHU, warna } from './peta.js';

const isi = document.getElementById('isi');
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const des = (n, d = 1) => n.toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });
const rp = (n) => `Rp${n.toLocaleString('id-ID')}`;
const tgl = (t, o = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(`${t}T00:00:00Z`).toLocaleDateString('id-ID', { timeZone: 'UTC', ...o });
const panah = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10h13M11 5l5 5-5 5"/></svg>';

const PULAU = {
  Sumatra: ['11', '12', '13', '14', '15', '16', '17', '18', '19', '21'], Jawa: ['31', '32', '33', '34', '35', '36'],
  'Bali dan Nusa Tenggara': ['51', '52', '53'], Kalimantan: ['61', '62', '63', '64', '65'],
  Sulawesi: ['71', '72', '73', '74', '75', '76'], Maluku: ['81', '82'], Papua: ['91', '92', '93', '94', '95', '96'],
};
const ANGGARAN = [0, 600000, 700000, 750000, 800000, 900000, 1000000, 1200000];
const PER_HALAMAN = 25;

let db; let perKode; let tanggalAda = []; let usang = false;
const cari = { asal: '32.75', tanggal: '', durasi: 2, anggaran: 0, profil: 'seimbang', wilayah: '', wajibRating: false, prioritas: null };
const MAKS_BANDING = 3;
let banding = []; let hasilTerakhir = null;
const provinsiKota = (k) => db.provinsi[k.provinsi];
const dasarAhp = spk.ahp(spk.MATRIKS);

// ---------- data ----------
async function ambilJson(nama, wajib = true) {
  const r = await fetch(`data/${nama}`, { cache: 'no-cache' });
  if (!r.ok) { if (wajib) throw new Error(nama); return null; }
  return r.json();
}

async function muat() {
  const [kota, garis, atraksi, cuaca] = await Promise.all([ambilJson('kota.json'), ambilJson('peta.json'), ambilJson('atraksi.json'), ambilJson('cuaca.json', false)]);
  db = { ...kota, garis, contoh: atraksi, cuaca: cuaca?.kota ?? {}, titik: cuaca?.titik ?? {}, diambil: cuaca?.diambil };
  perKode = Object.fromEntries(db.kota.map((k) => [k.kode, k]));
  // Tanggal yang bisa dipilih: yang prakiraannya tersedia untuk sedikitnya separuh daerah.
  const hitung = {};
  for (const h of Object.values(db.cuaca)) for (const t of Object.keys(h)) hitung[t] = (hitung[t] || 0) + 1;
  const semua = Object.keys(hitung).filter((t) => hitung[t] > db.kota.length / 2).sort();
  const kini = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  tanggalAda = semua.filter((t) => t >= kini);
  if (!tanggalAda.length) { tanggalAda = semua; usang = semua.length > 0; }
  if (db.diambil) $('#waktu-cuaca').textContent = `Diambil ${waktuAmbil()}.`;
  const simpan = JSON.parse(localStorage.getItem('spk-cari') || 'null');
  if (simpan && perKode[simpan.asal]) Object.assign(cari, simpan);
  bacaTautan();
  rapikanCari();
}

function rapikanCari() {
  if (location.hash.includes('?') && cari.tanggal && !tanggalAda.includes(cari.tanggal)) kabar('Tanggal di link sudah lewat, jadi dipakai tanggal yang tersedia.');
  if (!tanggalAda.includes(cari.tanggal)) cari.tanggal = tanggalAda[Math.min(1, tanggalAda.length - 1)] ?? '';
  cari.durasi = Math.max(1, Math.min(cari.durasi, durasiMaks(cari.tanggal)));
}
const waktuAmbil = () => `${new Date(db.diambil).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })} WIB`;
const durasiMaks = (t) => { let n = 0; while (tanggalAda.includes(spk.tambahHari(t, n))) n++; return n; };

// Tautan hasil, misalnya #/hasil?asal=32.75&tanggal=2026-12-28&durasi=2&profil=hemat
function bacaTautan() {
  const q = new URLSearchParams(location.hash.split('?')[1] ?? '');
  if (!perKode[q.get('asal')]) return;
  const w = q.get('wilayah') ?? '';
  Object.assign(cari, { asal: q.get('asal'), tanggal: q.get('tanggal') ?? '', durasi: +q.get('durasi') || 1, anggaran: +q.get('anggaran') || 0,
    wilayah: PULAU[w] || db.provinsi[w] ? w : '', profil: spk.PROFIL[q.get('profil')] ? q.get('profil') : 'seimbang', prioritas: null, wajibRating: q.get('rating') === '1' });
  const p = (q.get('prioritas') ?? '').split('_').map(Number);
  const kunci = Object.keys(spk.KELOMPOK);
  if (p.length === kunci.length && p.every((v) => v >= 0 && v <= spk.PRIORITAS_MAKS) && p.some(Boolean)) cari.prioritas = Object.fromEntries(kunci.map((k, i) => [k, p[i]]));
}
function buatTautan() {
  const q = new URLSearchParams({ asal: cari.asal, tanggal: cari.tanggal, durasi: cari.durasi, profil: cari.profil });
  if (cari.anggaran) q.set('anggaran', cari.anggaran);
  if (cari.wilayah) q.set('wilayah', cari.wilayah);
  if (cari.wajibRating) q.set('rating', 1);
  if (cari.prioritas) q.set('prioritas', Object.values(cari.prioritas).join('_'));
  return `${location.origin}${location.pathname}#/hasil?${q}`;
}
const bobotDipakai = () => (cari.prioritas ? spk.pengaliPrioritas(cari.prioritas) : cari.profil);

function peringatanCuaca() {
  if (!tanggalAda.length) return '<p class="catatan bahaya" role="alert">Data cuaca BMKG belum tersedia, jadi peringkat belum bisa dihitung. Coba lagi setelah pembaruan berikutnya.</p>';
  if (usang) return `<p class="catatan" role="status">BMKG belum bisa diakses untuk data terbaru. Yang dipakai adalah data cadangan yang diambil ${waktuAmbil()}.</p>`;
  return '';
}

// ---------- potongan tampilan ----------
const pilihanProfil = (nama) => `<div class="pilihan" style="--ke:${Object.keys(spk.PROFIL).indexOf(cari.profil)}">${Object.entries(spk.PROFIL).map(([k, p]) =>
  `<label><input type="radio" name="${nama}" value="${k}" ${k === cari.profil ? 'checked' : ''}>${p.nama}</label>`).join('')}</div>`;

function pasangProfil(el, ubah) {
  el.addEventListener('change', (e) => {
    if (e.target.type !== 'radio') return;
    cari.profil = e.target.value;
    cari.prioritas = null;
    $('.pilihan', el).style.setProperty('--ke', Object.keys(spk.PROFIL).indexOf(cari.profil));
    ubah();
  });
}

function hitungNaik(el) {
  const akhir = Number(el.dataset.v);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = des(akhir, 3); return; }
  const mulai = performance.now();
  const langkah = (t) => {
    const p = Math.min(1, (t - mulai) / 900);
    el.textContent = des(akhir * (1 - (1 - p) ** 3), 3);
    if (p < 1) requestAnimationFrame(langkah);
  };
  requestAnimationFrame(langkah);
}

// ---------- beranda ----------
function beranda() {
  const opsiKota = Object.entries(db.provinsi).map(([kode, nama]) =>
    `<optgroup label="${esc(nama)}">${db.kota.filter((k) => k.provinsi === kode).map((k) => `<option value="${k.kode}">${esc(k.nama)}</option>`).join('')}</optgroup>`).join('');
  const adaRating = db.kota.filter((k) => k.rating != null).length >= spk.MIN_ALTERNATIF;
  isi.innerHTML = `
  <section class="pembuka"><div class="wadah">
    <div class="kata muncul">
      <h1>Pilih kota liburan dari cuaca yang akan datang</h1>
      <p>Sistem membandingkan 514 kabupaten/kota di Indonesia berdasarkan prakiraan BMKG, biaya menginap, jumlah atraksi, dan jarak dari kotamu.</p>
      <div><div class="peta"></div>
      <p class="tip">Klik titik di peta untuk melihat cuaca dan tempat wisatanya.</p>
      <div class="legenda" ${tanggalAda.length ? '' : 'hidden'}><span>Lebih sejuk</span><i style="background:${gradien(SKALA_SUHU)}"></i><span>Lebih panas</span><span>· suhu rata-rata <span id="tgl-peta"></span></span></div></div>
    </div>
    <form class="formulir" novalidate>
      <h2 class="penuh">Rencanakan liburanmu</h2>
      <div class="isian penuh"><label for="asal">Kota asal</label><select id="asal">${opsiKota}</select><button type="button" class="tautan" id="lokasi">Pakai lokasi saya</button><small id="s-lokasi" role="status"></small></div>
      <div class="isian"><label for="tanggal">Tanggal berangkat</label><input type="date" id="tanggal" min="${tanggalAda[0] ?? ''}" max="${tanggalAda.at(-1) ?? ''}" aria-describedby="s-tanggal"></div>
      <div class="isian"><label for="durasi">Durasi</label><select id="durasi"></select></div>
      <p class="salah penuh" id="s-tanggal" role="alert" hidden></p>
      <div class="isian"><label for="anggaran">Anggaran per malam</label><select id="anggaran">${ANGGARAN.map((a) => `<option value="${a}">${a ? `Maks. ${rp(a)}` : 'Tanpa batas'}</option>`).join('')}</select></div>
      <div class="isian"><label for="wilayah">Wilayah tujuan</label><select id="wilayah"><option value="">Seluruh Indonesia</option><optgroup label="Pulau">${Object.keys(PULAU).map((p) => `<option>${p}</option>`).join('')}</optgroup><optgroup label="Provinsi">${Object.entries(db.provinsi).map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join('')}</optgroup></select></div>
      <fieldset class="penuh"><legend>Profil liburan</legend>${pilihanProfil('profil')}<small id="ket-profil"></small></fieldset>
      ${adaRating ? '<label class="penuh"><input type="checkbox" id="rating"> Hanya daerah yang punya data rating</label>' : ''}
      <button class="tombol penuh" ${tanggalAda.length ? '' : 'disabled'}>Cari rekomendasi ${panah}</button>
    </form>
  </div></section>
  <section class="bagian"><div class="wadah">${peringatanCuaca()}
    <h2>Cara kerja sistem</h2>
    <ol class="langkah">
      <li><h3>1. Ambil data cuaca</h3><p>Suhu, hujan, kelembapan, dan angin tiap daerah diambil dari BMKG dua kali sehari.</p></li>
      <li><h3>2. Timbang kriteria</h3><p>AHP memberi bobot pada delapan kriteria dan memeriksa konsistensinya. <a href="#/bobot">Lihat bobot</a></p></li>
      <li><h3>3. Ranking kota</h3><p>TOPSIS mengukur seberapa dekat tiap daerah dengan kondisi ideal, lalu mengurutkannya.</p></li>
    </ol></div></section>`;

  const form = $('form'); const f = (id) => $(`#${id}`, form); const salah = $('#s-tanggal');
  for (const id of ['asal', 'tanggal', 'anggaran', 'wilayah']) f(id).value = cari[id];
  if (f('rating')) f('rating').checked = cari.wajibRating;
  const peta = buatPeta($('.peta'), db.garis, 'Peta 514 kabupaten/kota Indonesia', bukaDetail);
  $('#lokasi').onclick = () => {
    const status = $('#s-lokasi');
    if (!navigator.geolocation) { status.textContent = 'Browser ini tidak mendukung lokasi. Pilih kota asal dari daftar.'; return; }
    status.textContent = 'Mencari lokasi…';
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      const sini = { lat: coords.latitude, lng: coords.longitude };
      const dekat = db.kota.reduce((a, b) => (spk.haversine(sini, b) < spk.haversine(sini, a) ? b : a));
      f('asal').value = dekat.kode;
      status.textContent = `Pusat daerah terdekat: ${dekat.nama}. Ubah kalau kurang tepat.`;
    }, () => { status.textContent = 'Lokasi tidak bisa dibaca. Pilih kota asal dari daftar.'; }, { timeout: 10000 });
  };
  const gambarPeta = () => {
    const t = tanggalAda.includes(f('tanggal').value) ? f('tanggal').value : tanggalAda[0];
    if (t) $('#tgl-peta').textContent = tgl(t);
    peta.atur(db.kota.map((k) => {
      const c = db.cuaca[k.kode]?.[t];
      return { kode: k.kode, lat: k.lat, lng: k.lng, warna: c ? warna(SKALA_SUHU, (c.t - 18) / 12) : [120, 160, 165], teks: c ? `${k.nama}: ${des(c.t)} °C` : k.nama };
    }));
  };
  const isiDurasi = () => {
    const n = durasiMaks(f('tanggal').value) || 1;
    f('durasi').innerHTML = Array.from({ length: n }, (_, i) => `<option value="${i + 1}">${i + 1} hari</option>`).join('');
    f('durasi').value = Math.min(cari.durasi, n);
  };
  const cekTanggal = () => {
    const v = f('tanggal').value;
    const ok = tanggalAda.includes(v);
    salah.hidden = ok;
    f('tanggal').setAttribute('aria-invalid', !ok);
    if (!ok && tanggalAda.length) salah.textContent = `${v ? 'Prakiraan BMKG belum tersedia untuk tanggal itu.' : 'Tanggal berangkat belum diisi.'} Pilih antara ${tgl(tanggalAda[0])} dan ${tgl(tanggalAda.at(-1))}.`;
    return ok;
  };
  const ketProfil = () => { $('#ket-profil').textContent = spk.PROFIL[cari.profil].ket; };
  isiDurasi(); gambarPeta(); ketProfil();
  f('tanggal').addEventListener('change', () => { if (cekTanggal()) { isiDurasi(); gambarPeta(); } });
  pasangProfil(form, ketProfil);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!cekTanggal()) { f('tanggal').focus(); return; }
    Object.assign(cari, { asal: f('asal').value, tanggal: f('tanggal').value, durasi: +f('durasi').value, anggaran: +f('anggaran').value, wilayah: f('wilayah').value, wajibRating: !!f('rating')?.checked });
    simpanCari();
    location.hash = '#/hasil';
  });
}
const simpanCari = () => localStorage.setItem('spk-cari', JSON.stringify(cari));

// ---------- hasil ----------
const hitungHasil = (profil = bobotDipakai()) => spk.rekomendasi({
  ...cari, profil, kota: db.kota, cuaca: db.cuaca, asal: perKode[cari.asal],
  wilayah: cari.wilayah ? PULAU[cari.wilayah] ?? [cari.wilayah] : null,
});

const FRASA = [
  [(a) => `suhunya nyaman (${des(a.cuaca.suhu)} °C)`, (a) => `suhunya kurang ideal (${des(a.cuaca.suhu)} °C)`],
  [() => 'prakiraannya minim hujan', () => 'hujannya perlu diantisipasi'],
  [(a) => `udaranya tidak terlalu lembap (${des(a.cuaca.lembap, 0)}%)`, (a) => `udaranya lembap (${des(a.cuaca.lembap, 0)}%)`],
  [() => 'anginnya tenang', (a) => `anginnya lebih kencang (${des(a.cuaca.angin)} km/jam)`],
  [() => 'patokan biaya menginapnya relatif rendah', () => 'patokan biaya menginapnya relatif tinggi'],
  [(a) => `atraksinya banyak (${a.kota.atraksi} tempat)`, (a) => `atraksi yang terdata sedikit (${a.kota.atraksi} tempat)`],
  [() => 'rating wisatanya tinggi', () => 'rating wisatanya lebih rendah'],
  [(a) => `jaraknya ${a.jarak > 500 ? 'relatif ' : ''}dekat (${des(a.jarak, 0)} km)`, (a) => `jaraknya jauh (${des(a.jarak, 0)} km)`],
];
function alasan(a, r) {
  const { unggul, lemah } = spk.kekuatan(a, r);
  const u = unggul.map((j) => FRASA[j][0](a));
  let s = u.length > 1 ? `${u.slice(0, -1).join(', ')}${u.length > 2 ? ',' : ''} dan ${u.at(-1)}` : u[0] ?? 'nilainya seimbang di semua kriteria';
  if (lemah.length) s += `. Catatannya, ${FRASA[lemah[0]][1](a)}`;
  return `${s[0].toUpperCase()}${s.slice(1)}.`;
}

const hujanTeks = (c) => `${des(c.jamHujan, 0)}% waktu`;

function unduhCsv(r) {
  const kolom = ['peringkat', 'kode', 'nama', 'provinsi', ...spk.KRITERIA.map((k) => `${k.kode} ${k.nama} (${k.satuan})`), 'D+', 'D-', 'V'];
  const sel = (v) => `"${String(v).replaceAll('"', '""')}"`;
  const baris = r.urut.map((a) => [a.peringkat, a.kota.kode, a.kota.nama, provinsiKota(a.kota), ...a.x.map((v, j) => (r.aktif[j] ? v : '')), a.dPlus, a.dMin, a.v]);
  const teks = [kolom, ['', '', 'BOBOT', '', ...r.bobot, '', '', ''], ...baris].map((b) => b.map(sel).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([`\ufeff${teks}`], { type: 'text/csv' }));
  a.download = `spk-${cari.tanggal}-${cari.prioritas ? 'prioritas-sendiri' : cari.profil}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function hasil() {
  const asal = perKode[cari.asal];
  const namaWilayah = cari.wilayah ? db.provinsi[cari.wilayah] ?? cari.wilayah : 'Seluruh Indonesia';
  isi.innerHTML = `
  <section class="kepala"><div class="wadah">
    <div class="baris"><div><h1>Rekomendasi kota liburan</h1>
      <p class="ringkas">Dari ${esc(asal.nama)}${cari.tanggal ? `, ${tgl(cari.tanggal)}` : ''}, ${cari.durasi} hari. ${esc(namaWilayah)}, ${cari.anggaran ? `maksimal ${rp(cari.anggaran)} per malam` : 'tanpa batas anggaran'}.</p></div>
      <div class="aksi"><button class="tombol garis" id="bagikan">Bagikan hasil</button><a class="tombol garis" href="#/">Ubah pencarian</a></div></div>
    <div class="atur"><div><h2>Pilih profil</h2>${pilihanProfil('profil-hasil')}<p class="ket" role="status"></p></div>
      <div><h2>Atau atur prioritasmu</h2><div class="geser">${Object.entries(spk.KELOMPOK).map(([k, g]) =>
    `<label><span>${g.nama}<output></output></span><input type="range" min="0" max="${spk.PRIORITAS_MAKS}" step="0.5" data-k="${k}"></label>`).join('')}</div></div></div>
    <div class="peta"></div><p class="tip">Klik titik di peta untuk melihat detailnya.</p><div class="legenda"><span>Skor rendah</span><i style="background:${gradien(SKALA_SKOR)}"></i><span>Skor tinggi</span></div>
  </div></section>
  <section class="wadah" id="keluaran" style="padding-bottom:3rem"></section>`;
  const peta = buatPeta($('.peta'), db.garis, 'Peta skor rekomendasi tiap kabupaten/kota', bukaDetail);
  const geser = [...document.querySelectorAll('.geser input')];
  const tampilkan = (langsung) => {
    const nilai = cari.prioritas ? spk.pengaliPrioritas(cari.prioritas) : spk.PROFIL[cari.profil].pengali;
    for (const g of geser) {
      const v = nilai[spk.KELOMPOK[g.dataset.k].kriteria[0]];
      g.value = v; g.style.setProperty('--isi', `${(v / spk.PRIORITAS_MAKS) * 100}%`);
      const kata = v === 0 ? 'Abaikan' : v < 1 ? 'Kurang penting' : v === 1 ? 'Biasa' : v < 2.5 ? 'Penting' : 'Sangat penting';
      $('output', g.parentElement).textContent = kata; g.setAttribute('aria-valuetext', kata);
    }
    $('.kepala .pilihan').classList.toggle('kosong', !!cari.prioritas);
    if (cari.prioritas) document.querySelectorAll('.kepala [type=radio]').forEach((r) => { r.checked = false; });
    $('.ket').textContent = cari.prioritas ? 'Memakai prioritasmu sendiri. Pilih profil untuk mengembalikannya.' : spk.PROFIL[cari.profil].ket;
    keluaran(peta, asal, langsung);
  };
  pasangProfil($('.kepala'), () => { simpanCari(); tampilkan(false); });
  let antre = 0;
  $('.geser').addEventListener('input', () => {
    const p = Object.fromEntries(geser.map((g) => [g.dataset.k, +g.value]));
    if (!Object.values(p).some(Boolean)) { tampilkan(true); $('.ket').textContent = 'Minimal satu prioritas harus lebih dari nol.'; return; }
    cari.prioritas = p; simpanCari();
    cancelAnimationFrame(antre); antre = requestAnimationFrame(() => tampilkan(true));
  });
  $('#bagikan').onclick = async () => {
    const url = buatTautan();
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: 'Rekomendasi kota liburan', url });
      else { await navigator.clipboard.writeText(url); kabar('Link hasil sudah disalin.'); }
    } catch (e) { if (e.name !== 'AbortError') kabar('Link tidak bisa disalin di browser ini.'); }
  };
  saringan = '';
  tampilkan(false);
}
let saringan = '';

function keluaran(peta, asal, langsung) {
  const el = $('#keluaran');
  const r = tanggalAda.length ? hitungHasil() : null;
  hasilTerakhir = r && !r.kurang ? r : null;
  el.classList.toggle('langsung', !!langsung);
  if (!r || r.kurang) {
    peta.atur(db.kota.map((k) => ({ kode: k.kode, lat: k.lat, lng: k.lng, warna: [80, 125, 133], teks: k.nama })));
    el.innerHTML = r ? `<p class="catatan bahaya" role="alert">Hanya ${r.jumlah} daerah yang memenuhi syarat, padahal peringkat butuh minimal ${spk.MIN_ALTERNATIF}. ${r.lewat.anggaran ? `${r.lewat.anggaran} daerah melebihi anggaran, jadi naikkan anggaran` : 'Perluas wilayah tujuan'} lalu cari lagi.</p><a class="tombol" href="#/">Ubah pencarian</a>` : peringatanCuaca();
    return;
  }
  const { urut } = r; const atasV = urut[0].v; const bawahV = urut.at(-1).v;
  peta.atur([...urut].reverse().map((a) => ({ kode: a.kota.kode, lat: a.kota.lat, lng: a.kota.lng, warna: warna(SKALA_SKOR, (a.v - bawahV) / (atasV - bawahV || 1)), teks: `${a.peringkat}. ${a.kota.nama}: ${des(a.v, 3)}` })),
    urut.slice(0, 3).map((a) => ({ dari: asal, ke: a.kota, label: a.peringkat })).reverse(), langsung);
  // Perubahan peringkat dibandingkan profil Seimbang
  const awal = cari.prioritas || cari.profil !== 'seimbang' ? new Map(hitungHasil('seimbang').urut.map((a) => [a.kota.kode, a.peringkat])) : null;
  const gerak = (a, ket = '') => { const d = awal ? awal.get(a.kota.kode) - a.peringkat : 0; return d ? `<small class="${d > 0 ? 'naik' : 'turun'}" title="Dibanding profil Seimbang">${d > 0 ? '▲ naik' : '▼ turun'} ${Math.abs(d)}${ket}</small>` : ''; };

  const lewat = [r.lewat.anggaran && `${r.lewat.anggaran} daerah di atas anggaran`, r.lewat.dataKurang && `${r.lewat.dataKurang} daerah yang datanya belum lengkap`].filter(Boolean);
  el.innerHTML = `${peringatanCuaca()}
    <h2 style="margin-top:2rem">Tiga teratas dari ${urut.length} daerah</h2>
    <div class="juara muncul">${urut.slice(0, 3).map((a) => `<article>
      <header><div><h3>${a.peringkat}. ${esc(a.kota.nama)}</h3><p class="prov">${esc(provinsiKota(a.kota))}</p></div><span class="skor" data-v="${a.v}">${des(a.v, 3)}</span></header>
      <dl class="fakta"><div><dt>Suhu rata-rata</dt><dd>${des(a.cuaca.suhu)} °C</dd></div><div><dt>Prakiraan hujan</dt><dd>${hujanTeks(a.cuaca)}</dd></div>
      <div><dt>Patokan biaya</dt><dd>${rp(a.kota.biaya)}</dd></div><div><dt>Jarak</dt><dd>${des(a.jarak, 0)} km</dd></div></dl>
      <p class="alasan">${esc(alasan(a, r))}</p>
      ${gerak(a, ' dari profil Seimbang')}<div class="aksi bawahnya"><button class="tombol garis" data-detail="${a.kota.kode}">Lihat detail</button>${tombolBanding(a.kota)}</div></article>`).join('')}</div>
    ${r.aktif[6] ? '' : '<p class="catatan">Rating wisata (C7) tidak ikut dihitung karena belum ada datanya untuk semua daerah. Bobotnya dibagi ke tujuh kriteria lain. <a href="#/data">Penjelasan data</a></p>'}
    <div class="alat"><div><h2>Peringkat lengkap</h2><p style="color:var(--redup)">Tekan nama daerah untuk detail, atau centang untuk membandingkan.${lewat.length ? ` Tidak dihitung: ${lewat.join(' dan ')}.` : ''}</p></div>
      <div class="kanan"><input type="search" id="saring" placeholder="Cari daerah atau provinsi" aria-label="Cari daerah atau provinsi"><button class="tombol garis" id="csv">Unduh CSV</button></div></div>
    <div class="gulir"><table class="peringkat"><thead><tr><th class="n">No.</th><th>Daerah</th><th>Skor (V)</th><th class="n">Suhu</th><th class="n">Hujan</th><th class="n">Biaya</th><th class="n">Atraksi</th><th class="n">Jarak</th><th>Bandingkan</th></tr></thead><tbody></tbody></table></div>
    <div class="lagi"><button class="tombol garis">Tampilkan lebih banyak</button></div>
    <p style="color:var(--redup);margin-top:1rem">V = D⁻ / (D⁺ + D⁻). Semakin dekat ke 1, semakin dekat dengan kondisi ideal. <a href="#/bobot">Lihat bobot kriteria</a></p>`;
  if (!langsung) el.querySelectorAll('.skor').forEach(hitungNaik);
  $('#csv').onclick = () => unduhCsv(r);

  let batas = PER_HALAMAN; const badan = $('tbody', el); const lagi = $('.lagi', el);
  $('#saring').value = saringan;
  const isiTabel = () => {
    saringan = $('#saring').value;
    const q = $('#saring').value.trim().toLowerCase();
    const cocok = q ? urut.filter((a) => `${a.kota.nama} ${provinsiKota(a.kota)} ${a.kota.ibukota}`.toLowerCase().includes(q)) : urut;
    badan.innerHTML = cocok.slice(0, batas).map((a, i) => `<tr class="kota" data-i="${a.peringkat - 1}">
      <td class="n r">${a.peringkat}</td><td class="nama"><button data-detail="${a.kota.kode}">${esc(a.kota.nama)}</button><span>${esc(provinsiKota(a.kota))} ${gerak(a)}</span></td>
      <td class="v"><div class="batang"><div class="rel"><i style="--p:${a.v};--i:${i % PER_HALAMAN}"></i></div><b>${des(a.v, 3)}</b></div></td>
      <td class="n" data-l="Suhu">${des(a.cuaca.suhu)} °C</td><td class="n" data-l="Hujan">${des(a.cuaca.jamHujan, 0)}%</td><td class="n" data-l="Biaya">${rp(a.kota.biaya)}</td><td class="n" data-l="Atraksi">${a.kota.atraksi}</td><td class="n" data-l="Jarak">${des(a.jarak, 0)} km</td><td class="b"><label class="centang"><input type="checkbox" data-banding="${a.kota.kode}" ${banding.includes(a.kota.kode) ? 'checked' : ''} aria-label="Bandingkan ${esc(a.kota.nama)}"><span>Bandingkan</span></label></td></tr>`).join('')
      || '<tr><td colspan="9">Tidak ada daerah yang cocok.</td></tr>';
    lagi.hidden = cocok.length <= batas; lagi.style.display = lagi.hidden ? 'none' : '';
  };
  $('#saring').oninput = () => { batas = PER_HALAMAN; isiTabel(); };
  $('button', lagi).onclick = () => { batas += PER_HALAMAN * 2; isiTabel(); };
  isiTabel();
}

// ---------- detail dan perbandingan ----------
const dialog = document.createElement('dialog');
const baki = document.createElement('div');
const pesan = document.createElement('div');
baki.className = 'baki'; baki.hidden = true;
pesan.className = 'pesan'; pesan.setAttribute('role', 'status');
document.body.append(dialog, baki, pesan);
let waktuPesan = 0;
function kabar(teks) {
  pesan.textContent = teks; pesan.classList.add('ada');
  (dialog.open ? dialog : document.body).append(pesan);
  clearTimeout(waktuPesan); waktuPesan = setTimeout(() => pesan.classList.remove('ada'), 2800);
}
const tombolBanding = (k) => `<button class="tombol garis" data-banding="${k.kode}" aria-pressed="${banding.includes(k.kode)}">${banding.includes(k.kode) ? 'Batal bandingkan' : 'Bandingkan'}</button>`;
const CUACA = (kode) => ([0, 1].includes(kode) ? ['☀️', 'Cerah'] : kode === 2 ? ['🌤️', 'Cerah berawan'] : [3, 4, 5].includes(kode) ? ['☁️', 'Berawan'] : [10, 45].includes(kode) ? ['🌫️', 'Berkabut'] : [60, 61, 80].includes(kode) ? ['🌦️', 'Hujan ringan'] : kode === 63 ? ['🌧️', 'Hujan sedang'] : kode === 65 ? ['🌧️', 'Hujan lebat'] : ['⛈️', 'Hujan petir']);

function bukaDialog(judul, badan) {
  dialog.innerHTML = `<div class="lembar"><header><h2>${judul}</h2><button class="tutup" aria-label="Tutup">✕</button></header>${badan}</div>`;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
dialog.addEventListener('click', (e) => { if (e.target === dialog || e.target.closest('.tutup')) dialog.close(); });

function bukaDetail(kode) {
  const k = perKode[kode];
  const a = /^#\/(hasil|peta)/.test(location.hash) ? hasilTerakhir?.urut.find((x) => x.kota.kode === kode) : null;
  const hari = tanggalAda.map((t) => [t, db.cuaca[kode]?.[t]]).filter(([, h]) => h);
  const posisi = a && spk.KRITERIA.map((kr, j) => {
    const rentang = Math.abs(hasilTerakhir.positif[j] - hasilTerakhir.negatif[j]);
    return [kr, rentang ? Math.abs(a.y[j] - hasilTerakhir.negatif[j]) / rentang : 1, j];
  }).filter(([, , j]) => hasilTerakhir.bobot[j] > 0);
  const peta = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`tempat wisata di ${k.nama.replace('Kab.', 'Kabupaten')} ${provinsiKota(k)}`)}`;
  bukaDialog(esc(k.nama), `<p class="prov">${esc(provinsiKota(k))}. Ibu kota: ${esc(k.ibukota || '–')}.</p>
    ${a ? `<p class="rangking"><b>Peringkat ${a.peringkat}</b> dari ${hasilTerakhir.urut.length}, skor ${des(a.v, 3)}</p><p>${esc(alasan(a, hasilTerakhir))}</p>` : ''}
    <h3>Cuaca per hari</h3><div class="hari">${hari.map(([t, h]) => { const [ikon, nama] = CUACA(h.kode); return `<div><b>${tgl(t, { weekday: 'short', day: 'numeric', month: 'short' })}</b><span class="ikon" aria-hidden="true">${ikon}</span><span>${nama}</span><strong>${des(h.t)} °C</strong><small>Hujan ${h.pct}% waktu</small><small>Lembap ${des(h.hu, 0)}%</small><small>Angin ${des(h.ws)} km/jam</small></div>`; }).join('') || '<p>Prakiraan belum tersedia.</p>'}</div>
    ${posisi ? `<h3>Seberapa dekat ke kondisi ideal</h3><div class="ideal">${posisi.map(([kr, p], i) => `<span>${kr.nama}</span><div class="rel"><i style="--p:${p};--i:${i * 2}"></i></div><b>${des(p * 100, 0)}%</b>`).join('')}</div>
      <p class="kecil">100% berarti terbaik di antara daerah yang dibandingkan. Suhu ${a.x[0]} dari 5, skor hujan ${des(a.x[1], 2)}, D⁺ ${des(a.dPlus, 5)}, D⁻ ${des(a.dMin, 5)}.</p>` : ''}
    <h3>Tempat wisata yang terdata: ${k.atraksi ?? 'belum ada data'}</h3>${db.contoh[kode] ? `<ul class="tempat">${db.contoh[kode].slice(0, 8).map(([n]) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
    <p class="kecil">Patokan biaya menginap ${rp(k.biaya)} per malam. Titik cuaca BMKG: ${esc(db.titik[kode] ?? k.desa)}.</p>
    <div class="aksi"><a class="tombol" href="#/peta?daerah=${kode}">Lihat di peta</a><a class="tombol garis" href="${peta}" target="_blank" rel="noopener">Google Maps</a>${a ? tombolBanding(k) : !$('#asal') ? '' : `<button class="tombol garis" data-asal="${kode}">Jadikan kota asal</button>`}</div>`);
}

function ubahBanding(kode) {
  if (banding.includes(kode)) banding = banding.filter((x) => x !== kode);
  else if (banding.length >= MAKS_BANDING) kabar(`Maksimal ${MAKS_BANDING} daerah. Hapus salah satu dulu.`);
  else banding.push(kode);
  segarkanBanding();
}
function segarkanBanding() {
  document.querySelectorAll('[data-banding]').forEach((el) => {
    const ada = banding.includes(el.dataset.banding);
    if (el.type === 'checkbox') el.checked = ada;
    else { el.setAttribute('aria-pressed', ada); el.textContent = ada ? 'Batal bandingkan' : 'Bandingkan'; }
  });
  baki.hidden = !banding.length || !location.hash.startsWith('#/hasil');
  document.body.classList.toggle('ada-baki', !baki.hidden);
  baki.innerHTML = `<div>${banding.map((k) => `<button data-lepas="${k}" aria-label="Hapus ${esc(perKode[k].nama)}">${esc(perKode[k].nama)} ✕</button>`).join('')}</div>
    <button class="tombol" id="buka-banding" ${banding.length < 2 ? 'disabled' : ''}>${banding.length < 2 ? 'Pilih 1 lagi' : `Bandingkan ${banding.length} daerah`}</button>`;
}

function bukaBanding() {
  const d = banding.map((k) => hasilTerakhir?.urut.find((a) => a.kota.kode === k)).filter(Boolean);
  if (d.length < 2) { kabar('Sebagian daerah tidak masuk hasil pencarian ini.'); return; }
  const baris = [
    ['Skor (V)', (a) => a.v, (v) => des(v, 3), 1], ['Peringkat', (a) => a.peringkat, String, -1],
    ['Suhu', (a) => a.x[0], (_, a) => `${des(a.cuaca.suhu)} °C`, 1], ['Skor hujan', (a) => a.x[1], (v) => des(v, 2), -1],
    ['Kelembapan', (a) => a.x[2], (v) => `${des(v, 0)}%`, -1], ['Angin', (a) => a.x[3], (v) => `${des(v)} km/jam`, -1],
    ['Patokan biaya', (a) => a.x[4], rp, -1], ['Atraksi', (a) => a.x[5], (v) => `${v} tempat`, 1], ['Jarak', (a) => a.x[7], (v) => `${des(v, 0)} km`, -1],
  ];
  const juara = [...d].sort((a, b) => a.peringkat - b.peringkat)[0];
  bukaDialog('Perbandingan daerah', `<p>Dengan prioritasmu sekarang, <b>${esc(juara.kota.nama)}</b> paling unggul. Nilai terbaik di tiap baris ditandai ✓.</p>
    <div class="gulir"><table class="adu"><thead><tr><th></th>${d.map((a) => `<th>${esc(a.kota.nama)}</th>`).join('')}</tr></thead><tbody>${baris.map(([n, ambil, format, arah]) => {
    const v = d.map(ambil); const baik = arah > 0 ? Math.max(...v) : Math.min(...v); const beda = v.some((x) => x !== v[0]);
    return `<tr><th scope="row">${n}</th>${d.map((a, i) => `<td class="${beda && v[i] === baik ? 'baik' : ''}">${format(v[i], a)}${beda && v[i] === baik ? ' ✓' : ''}</td>`).join('')}</tr>`;
  }).join('')}</tbody></table></div>`);
}

document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-detail], button[data-banding], [data-lepas], [data-asal], #buka-banding');
  if (!t) return;
  if (t.id === 'buka-banding') bukaBanding();
  else if (t.dataset.detail) bukaDetail(t.dataset.detail);
  else if (t.dataset.asal) { $('#asal').value = t.dataset.asal; dialog.close(); kabar(`Kota asal: ${perKode[t.dataset.asal].nama}`); }
  else ubahBanding(t.dataset.banding ?? t.dataset.lepas);
});
document.addEventListener('change', (e) => { if (e.target.matches('input[data-banding]')) ubahBanding(e.target.dataset.banding); });

// ---------- bobot ----------
function bobot() {
  const pecahan = (v) => (v >= 1 ? des(v, 0) : `1/${Math.round(1 / v)}`);
  const ratingAktif = db.kota.every((k) => k.rating != null);
  isi.innerHTML = `<section class="bagian"><div class="wadah"><h1 style="font-size:clamp(2rem,4.4vw,3.1rem)">Bobot kriteria (AHP)</h1>
    <p style="color:var(--redup);margin-top:.6rem;max-width:44rem">Bobot diperoleh dari perbandingan berpasangan dengan skala Saaty 1–9, lalu dipakai TOPSIS untuk meranking daerah.</p>
    <div class="dua"><div class="kotak"><h2>Bobot tiap kriteria</h2>${pilihanProfil('profil-bobot')}<p style="color:var(--redup);margin:.5rem 0 1rem" class="ket"></p><div id="daftar"></div>
      ${ratingAktif ? '' : '<p style="margin-top:1rem;color:var(--redup)">Selama data rating belum lengkap, bobot C7 dibagi ke kriteria lain saat peringkat dihitung. Yang tampil di sini adalah bobot penuh kedelapan kriteria.</p>'}</div>
    <div class="tumpuk"><div class="kotak"><h2>Uji konsistensi</h2><p class="cr angka">${des(dasarAhp.cr, 4)}</p><p><b>${dasarAhp.konsisten ? 'Konsisten' : 'Tidak konsisten, penilaian perlu diulang'}</b> (batas CR kurang dari 0,1)</p>
      <p style="color:var(--redup)">λmax ${des(dasarAhp.lambda, 4)}, CI ${des(dasarAhp.ci, 4)}, RI 1,41 untuk 8 kriteria.</p></div>
      <div class="kotak"><h2>Rumus TOPSIS</h2><p>r = x / √Σx²</p><p>y = bobot × r</p><p>D⁺ dan D⁻ = jarak ke solusi ideal positif dan negatif</p><p><b>V = D⁻ / (D⁺ + D⁻)</b></p></div></div></div>
    <div class="kotak" style="margin-top:1.2rem"><h2>Matriks perbandingan berpasangan</h2><div class="gulir"><table><thead><tr><th>Kriteria</th>${spk.KRITERIA.map((k) => `<th class="n">${k.kode}</th>`).join('')}</tr></thead>
      <tbody>${spk.MATRIKS.map((b, i) => `<tr><td>${spk.KRITERIA[i].kode} ${spk.KRITERIA[i].nama}</td>${b.map((v) => `<td class="n">${pecahan(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div></div></section>`;
  $('#daftar').innerHTML = spk.KRITERIA.map((k) => `<div class="bobot"><span>${k.kode}</span><span>${k.nama}<small>${k.label}</small></span><div class="rel"><i></i></div><b></b></div>`).join('');
  const perbarui = () => {
    const w = spk.bobotProfil(dasarAhp.bobot, cari.profil);
    document.querySelectorAll('.bobot').forEach((el, i) => { $('i', el).style.setProperty('--p', w[i] / 0.35); $('b', el).textContent = des(w[i], 4); });
    $('.ket').textContent = spk.PROFIL[cari.profil].ket;
  };
  perbarui(); pasangProfil($('.kotak'), () => { simpanCari(); perbarui(); });
}

// ---------- data ----------
function data() {
  const s = db.sumber; const n = db.kota.length;
  const adaCuaca = db.kota.filter((k) => db.cuaca[k.kode]).length;
  const baris = [
    ['C1–C4 Cuaca', `BMKG, satu desa/kelurahan per daerah`, db.diambil ? waktuAmbil() : 'Belum diambil', `${adaCuaca} dari ${n}`],
    ['C5 Biaya akomodasi', esc(s.biaya), tgl(s.biaya_tanggal, { day: 'numeric', month: 'long', year: 'numeric' }), `${n} dari ${n} (per provinsi)`],
    ['C6 Jumlah atraksi', esc(s.atraksi), tgl(s.atraksi_tanggal, { day: 'numeric', month: 'long', year: 'numeric' }), `${db.kota.filter((k) => k.atraksi != null).length} dari ${n}`],
    ['C7 Rating wisata', 'Belum ada sumber terbuka untuk seluruh Indonesia', '–', `${db.kota.filter((k) => k.rating != null).length} dari ${n}`],
    ['C8 Jarak', 'Dihitung dari koordinat ibu kota dengan rumus Haversine', '–', `${n} dari ${n}`],
  ];
  isi.innerHTML = `<section class="bagian"><div class="wadah"><h1 style="font-size:clamp(2rem,4.4vw,3.1rem)">Sumber data</h1>
    <div class="gulir" style="margin-top:1.5rem"><table><thead><tr><th>Kriteria</th><th>Sumber</th><th>Tanggal data</th><th>Cakupan</th></tr></thead><tbody>${baris.map((b) => `<tr>${b.map((v) => `<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <div class="dua"><div class="kotak"><h2>Yang perlu diketahui saat membaca hasil</h2><ul>
      <li><b>Biaya</b> adalah batas tarif hotel perjalanan dinas dari pemerintah, bukan harga pasar. Semua daerah dalam satu provinsi nilainya sama.</li>
      <li><b>Jumlah atraksi</b> dihitung dari tempat yang tercatat di peta terbuka dan namanya menunjukkan tempat wisata. Daerah yang jarang dipetakan bisa terlihat lebih sedikit dari kenyataan.</li>
      <li><b>Hujan</b> dinilai 0 sampai 4 dari kode cuaca, karena BMKG tidak menerbitkan persentase peluang hujan. Angka “% waktu” adalah bagian dari waktu prakiraan yang berisi hujan.</li>
      <li><b>Rating</b> dibiarkan kosong sampai ada data asli. Nilainya tidak ditebak.</li>
      <li><b>Prakiraan</b> BMKG hanya tersedia sekitar 3 hari ke depan.</li></ul></div>
    <div class="kotak"><h2>Aturan skor</h2><p><b>Suhu (C1):</b> 24–28 °C = 5; 22–23 atau 29–30 = 4; 20–21 atau 31–32 = 3; 18–19 atau 33–34 = 2; selain itu 1.</p>
      <p><b>Hujan (C2):</b> cerah dan cerah berawan = 0; berawan, kabut, atau asap = 1; hujan ringan = 2; hujan sedang = 3; hujan lebat atau petir = 4. Nilainya dirata-rata selama liburan.</p></div></div>
    <p style="margin-top:1.2rem;color:var(--redup);font-size:.92rem">Kode dan koordinat wilayah: ${esc(s.wilayah)}. Data tempat dan batas wilayah: © Overture Maps Foundation dan kontributor OpenStreetMap.</p></div></section>`;
}

// ---------- navigasi ----------
function peta() {
  const r = tanggalAda.length ? hitungHasil() : null;
  hasilTerakhir = r && !r.kurang ? r : null;
  const fokus = new URLSearchParams(location.hash.split('?')[1] ?? '').get('daerah');
  halamanPeta({ isi, db, hasil: hasilTerakhir, tanggal: cari.tanggal, fokus, alat: { esc, des, tgl, kabar,
    pakaiAsal: (kode) => { cari.asal = kode; simpanCari(); kabar(`Kota asal: ${perKode[kode].nama}. Peringkat dihitung ulang.`); rute(false); } } })
    .catch((e) => { console.error(e); kabar('Peta gagal dimuat. Muat ulang halaman.'); });
}
const HALAMAN = { beranda: [beranda, 'SPK Kota Liburan'], hasil: [hasil, 'Hasil rekomendasi'], peta: [peta, 'Peta liburan'], bobot: [bobot, 'Bobot kriteria'], data: [data, 'Sumber data'] };
function rute(fokus) {
  const nama = location.hash.replace(/^#\/?/, '').split('?')[0] || 'beranda';
  if (nama === 'isi') return;
  const [buka, judul] = HALAMAN[nama] ?? HALAMAN.beranda;
  document.querySelectorAll('nav a').forEach((a) => (a.dataset.rute === nama ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  document.title = nama === 'beranda' ? judul : `${judul} · SPK Kota Liburan`;
  if (dialog.open) dialog.close();
  if (nama !== 'peta') hentikanGps();
  document.body.classList.toggle('layar-peta', nama === 'peta');
  if (nama === 'hasil' && location.hash.includes('?')) { bacaTautan(); rapikanCari(); }
  const ganti = () => { buka(); segarkanBanding(); scrollTo({ top: 0, behavior: 'instant' }); if (fokus) isi.focus({ preventScroll: true }); };
  if (fokus && document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(ganti);
  else ganti();
}

try {
  await muat();
  addEventListener('hashchange', () => rute(true));
  rute(false);
} catch (e) {
  console.error(e);
  isi.innerHTML = '<p class="muat" role="alert">Data gagal dimuat. Periksa koneksi internet lalu muat ulang halaman.</p>';
}
