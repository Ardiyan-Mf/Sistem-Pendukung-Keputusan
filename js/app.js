import * as spk from './spk.js';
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
const cari = { asal: '32.75', tanggal: '', durasi: 2, anggaran: 0, profil: 'seimbang', wilayah: '', wajibRating: false };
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
  if (!tanggalAda.includes(cari.tanggal)) cari.tanggal = tanggalAda[Math.min(1, tanggalAda.length - 1)] ?? '';
  cari.durasi = Math.max(1, Math.min(cari.durasi, durasiMaks(cari.tanggal)));
}
const waktuAmbil = () => `${new Date(db.diambil).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })} WIB`;
const durasiMaks = (t) => { let n = 0; while (tanggalAda.includes(spk.tambahHari(t, n))) n++; return n; };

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
      <div class="legenda" ${tanggalAda.length ? '' : 'hidden'}><span>Lebih sejuk</span><i style="background:${gradien(SKALA_SUHU)}"></i><span>Lebih panas</span><span>· suhu rata-rata <span id="tgl-peta"></span></span></div></div>
    </div>
    <form class="formulir" novalidate>
      <h2 class="penuh">Rencanakan liburanmu</h2>
      <div class="isian penuh"><label for="asal">Kota asal</label><select id="asal">${opsiKota}</select></div>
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
  const peta = buatPeta($('.peta'), db.garis, 'Peta 514 kabupaten/kota Indonesia');
  const gambarPeta = () => {
    const t = tanggalAda.includes(f('tanggal').value) ? f('tanggal').value : tanggalAda[0];
    if (t) $('#tgl-peta').textContent = tgl(t);
    peta.atur(db.kota.map((k) => {
      const c = db.cuaca[k.kode]?.[t];
      return { lat: k.lat, lng: k.lng, warna: c ? warna(SKALA_SUHU, (c.t - 18) / 12) : [120, 160, 165], teks: c ? `${k.nama}: ${des(c.t)} °C` : k.nama };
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
const hitungHasil = () => spk.rekomendasi({
  ...cari, kota: db.kota, cuaca: db.cuaca, asal: perKode[cari.asal],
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
  a.download = `spk-${cari.tanggal}-${cari.profil}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function hasil() {
  const asal = perKode[cari.asal];
  const namaWilayah = cari.wilayah ? db.provinsi[cari.wilayah] ?? cari.wilayah : 'Seluruh Indonesia';
  isi.innerHTML = `
  <section class="kepala"><div class="wadah">
    <div class="baris"><div><h1>Rekomendasi kota liburan</h1>
      <p class="ringkas">Dari ${esc(asal.nama)}${cari.tanggal ? `, ${tgl(cari.tanggal)}` : ''}, ${cari.durasi} hari. ${esc(namaWilayah)}, ${cari.anggaran ? `maksimal ${rp(cari.anggaran)} per malam` : 'tanpa batas anggaran'}.</p></div>
      <a class="tombol garis" href="#/">Ubah pencarian</a></div>
    ${pilihanProfil('profil-hasil')}<p class="ket"></p>
    <div class="peta"></div><div class="legenda"><span>Skor rendah</span><i style="background:${gradien(SKALA_SKOR)}"></i><span>Skor tinggi</span></div>
  </div></section>
  <section class="wadah" id="keluaran" style="padding-bottom:3rem"></section>`;
  const peta = buatPeta($('.peta'), db.garis, 'Peta skor rekomendasi tiap kabupaten/kota');
  const hitung = () => { $('.ket').textContent = spk.PROFIL[cari.profil].ket; keluaran(peta, asal); };
  pasangProfil($('.kepala'), () => { simpanCari(); hitung(); });
  hitung();
}

function keluaran(peta, asal) {
  const el = $('#keluaran');
  const r = tanggalAda.length ? hitungHasil() : null;
  if (!r || r.kurang) {
    peta.atur(db.kota.map((k) => ({ lat: k.lat, lng: k.lng, warna: [80, 125, 133], teks: k.nama })));
    el.innerHTML = r ? `<p class="catatan bahaya" role="alert">Hanya ${r.jumlah} daerah yang memenuhi syarat, padahal peringkat butuh minimal ${spk.MIN_ALTERNATIF}. ${r.lewat.anggaran ? `${r.lewat.anggaran} daerah melebihi anggaran, jadi naikkan anggaran` : 'Perluas wilayah tujuan'} lalu cari lagi.</p><a class="tombol" href="#/">Ubah pencarian</a>` : peringatanCuaca();
    return;
  }
  const { urut } = r; const atasV = urut[0].v; const bawahV = urut.at(-1).v;
  peta.atur([...urut].reverse().map((a) => ({ lat: a.kota.lat, lng: a.kota.lng, warna: warna(SKALA_SKOR, (a.v - bawahV) / (atasV - bawahV || 1)), teks: `${a.peringkat}. ${a.kota.nama}: ${des(a.v, 3)}` })),
    urut.slice(0, 3).map((a) => ({ dari: asal, ke: a.kota, label: a.peringkat })).reverse());

  const lewat = [r.lewat.anggaran && `${r.lewat.anggaran} daerah di atas anggaran`, r.lewat.dataKurang && `${r.lewat.dataKurang} daerah yang datanya belum lengkap`].filter(Boolean);
  el.innerHTML = `${peringatanCuaca()}
    <h2 style="margin-top:2rem">Tiga teratas dari ${urut.length} daerah</h2>
    <div class="juara muncul">${urut.slice(0, 3).map((a) => `<article>
      <header><div><h3>${a.peringkat}. ${esc(a.kota.nama)}</h3><p class="prov">${esc(provinsiKota(a.kota))}</p></div><span class="skor" data-v="${a.v}">${des(a.v, 3)}</span></header>
      <dl class="fakta"><div><dt>Suhu rata-rata</dt><dd>${des(a.cuaca.suhu)} °C</dd></div><div><dt>Prakiraan hujan</dt><dd>${hujanTeks(a.cuaca)}</dd></div>
      <div><dt>Patokan biaya</dt><dd>${rp(a.kota.biaya)}</dd></div><div><dt>Jarak</dt><dd>${des(a.jarak, 0)} km</dd></div></dl>
      <p class="alasan">${esc(alasan(a, r))}</p>
      ${db.contoh[a.kota.kode] ? `<p class="tempat"><b>Contoh tempat:</b> ${db.contoh[a.kota.kode].slice(0, 3).map(esc).join('; ')}</p>` : ''}</article>`).join('')}</div>
    ${r.aktif[6] ? '' : '<p class="catatan">Rating wisata (C7) tidak ikut dihitung karena belum ada datanya untuk semua daerah. Bobotnya dibagi ke tujuh kriteria lain. <a href="#/data">Penjelasan data</a></p>'}
    <div class="alat"><div><h2>Peringkat lengkap</h2><p style="color:var(--redup)">Tekan nama daerah untuk melihat rinciannya.${lewat.length ? ` Tidak dihitung: ${lewat.join(' dan ')}.` : ''}</p></div>
      <div class="kanan"><input type="search" id="saring" placeholder="Cari daerah atau provinsi" aria-label="Cari daerah atau provinsi"><button class="tombol garis" id="csv">Unduh CSV</button></div></div>
    <div class="gulir"><table class="peringkat"><thead><tr><th class="n">No.</th><th>Daerah</th><th>Skor (V)</th><th class="n">Suhu</th><th class="n">Hujan</th><th class="n">Biaya</th><th class="n">Atraksi</th><th class="n">Jarak</th></tr></thead><tbody></tbody></table></div>
    <div class="lagi"><button class="tombol garis">Tampilkan lebih banyak</button></div>
    <p style="color:var(--redup);margin-top:1rem">V = D⁻ / (D⁺ + D⁻). Semakin dekat ke 1, semakin dekat dengan kondisi ideal. <a href="#/bobot">Lihat bobot kriteria</a></p>`;
  el.querySelectorAll('.skor').forEach(hitungNaik);
  $('#csv').onclick = () => unduhCsv(r);

  let batas = PER_HALAMAN; const badan = $('tbody', el); const lagi = $('.lagi', el);
  const isiTabel = () => {
    const q = $('#saring').value.trim().toLowerCase();
    const cocok = q ? urut.filter((a) => `${a.kota.nama} ${provinsiKota(a.kota)} ${a.kota.ibukota}`.toLowerCase().includes(q)) : urut;
    badan.innerHTML = cocok.slice(0, batas).map((a, i) => `<tr class="kota" data-i="${a.peringkat - 1}">
      <td class="n r">${a.peringkat}</td><td class="nama"><button aria-expanded="false">${esc(a.kota.nama)}</button><span>${esc(provinsiKota(a.kota))}</span></td>
      <td class="v"><div class="batang"><div class="rel"><i style="--p:${a.v};--i:${i % PER_HALAMAN}"></i></div><b>${des(a.v, 3)}</b></div></td>
      <td class="n" data-l="Suhu">${des(a.cuaca.suhu)} °C</td><td class="n" data-l="Hujan">${des(a.cuaca.jamHujan, 0)}%</td><td class="n" data-l="Biaya">${rp(a.kota.biaya)}</td><td class="n" data-l="Atraksi">${a.kota.atraksi}</td><td class="n" data-l="Jarak">${des(a.jarak, 0)} km</td></tr>`).join('')
      || '<tr><td colspan="8">Tidak ada daerah yang cocok.</td></tr>';
    lagi.hidden = cocok.length <= batas; lagi.style.display = lagi.hidden ? 'none' : '';
  };
  $('#saring').oninput = () => { batas = PER_HALAMAN; isiTabel(); };
  $('button', lagi).onclick = () => { batas += PER_HALAMAN * 2; isiTabel(); };
  badan.onclick = (e) => {
    const tr = e.target.closest('tr.kota'); if (!tr) return;
    const buka = tr.nextElementSibling?.classList.contains('rincian');
    $('button', tr).setAttribute('aria-expanded', !buka);
    if (buka) { tr.nextElementSibling.remove(); return; }
    const a = urut[tr.dataset.i];
    const butir = [['Skor suhu (C1)', a.x[0]], ['Skor hujan (C2)', des(a.x[1], 2)], ['Kelembapan (C3)', `${des(a.x[2])}%`], ['Angin (C4)', `${des(a.x[3])} km/jam`], ['D⁺', des(a.dPlus, 5)], ['D⁻', des(a.dMin, 5)], ['Titik prakiraan BMKG', esc(db.titik[a.kota.kode] ?? a.kota.desa)]];
    tr.insertAdjacentHTML('afterend', `<tr class="rincian"><td colspan="8"><div>${butir.map(([n, v]) => `<span><small>${n}</small>${v}</span>`).join('')}</div><p style="margin-top:.7rem">${esc(alasan(a, r))}</p></td></tr>`);
  };
  isiTabel();
}

// ---------- bobot ----------
function bobot() {
  const pecahan = (v) => (v >= 1 ? des(v, 0) : `1/${Math.round(1 / v)}`);
  const ratingAktif = db.kota.every((k) => k.rating != null);
  isi.innerHTML = `<section class="bagian"><div class="wadah"><h1 style="font-size:clamp(2rem,4.4vw,3.1rem)">Bobot kriteria (AHP)</h1>
    <p style="color:var(--redup);margin-top:.6rem;max-width:44rem">Bobot diperoleh dari perbandingan berpasangan dengan skala Saaty 1–9, lalu dipakai TOPSIS untuk meranking daerah.</p>
    <div class="dua"><div class="kotak"><h2>Bobot tiap kriteria</h2>${pilihanProfil('profil-bobot')}<p style="color:var(--redup);margin:.5rem 0 1rem" class="ket"></p><div id="daftar"></div>
      ${ratingAktif ? '' : '<p style="margin-top:1rem;color:var(--redup)">Selama data rating belum lengkap, bobot C7 dibagi ke kriteria lain saat peringkat dihitung. Yang tampil di sini adalah bobot penuh sesuai laporan.</p>'}</div>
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
const HALAMAN = { beranda: [beranda, 'SPK Kota Liburan'], hasil: [hasil, 'Hasil rekomendasi'], bobot: [bobot, 'Bobot kriteria'], data: [data, 'Sumber data'] };
function rute(fokus) {
  const nama = location.hash.replace(/^#\/?/, '') || 'beranda';
  if (nama === 'isi') return;
  const [buka, judul] = HALAMAN[nama] ?? HALAMAN.beranda;
  document.querySelectorAll('nav a').forEach((a) => (a.dataset.rute === nama ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  document.title = nama === 'beranda' ? judul : `${judul} · SPK Kota Liburan`;
  const ganti = () => { buka(); scrollTo({ top: 0, behavior: 'instant' }); if (fokus) isi.focus({ preventScroll: true }); };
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
