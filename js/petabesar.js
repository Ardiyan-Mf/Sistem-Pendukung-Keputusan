// Halaman Peta: peta yang bisa di-zoom, posisi GPS, titik wisata, dan tautan rute.
import { SKALA_SKOR, SKALA_SUHU, warna, gradien } from './peta.js';
import { haversine } from './spk.js';

const SKALA_HUJAN = [[255, 214, 120], [95, 211, 196], [46, 110, 190], [66, 52, 140]];
const RADIUS = [50, 100, 250, 500];
const rute = (lat, lng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
const mode = { warna: 'skor', radius: 250 };
let posisi = null; // hanya disimpan di memori selama halaman terbuka
let pantau = null;

export function hentikanGps() {
  if (pantau != null) navigator.geolocation.clearWatch(pantau);
  pantau = null;
}

export async function halamanPeta({ isi, db, hasil, tanggal, fokus, alat }) {
  const { esc, des, tgl, kabar, pakaiAsal } = alat;
  isi.innerHTML = `<section class="jelajah">
    <div class="panel">
      <h1>Peta liburan</h1>
      <button class="tombol" id="gps">Aktifkan GPS</button>
      <p class="kecil" id="s-gps" role="status">Posisimu dipakai di perangkat ini saja untuk mencari daerah terdekat. Aplikasi tidak menyimpannya.</p>
      <div id="sekitar"></div>
      <div class="isian"><label for="warna-peta">Warna titik</label><select id="warna-peta"><option value="skor">Peringkat rekomendasi</option><option value="suhu">Suhu</option><option value="hujan">Hujan</option></select></div>
      <div class="legenda gelap"><span id="kiri"></span><i></i><span id="kanan"></span></div>
    </div>
    <div id="kanvas-peta" role="region" aria-label="Peta interaktif"></div></section>`;
  const { map, tileLayer, canvas, circleMarker, circle, layerGroup, marker, divIcon, latLngBounds, control } = await import('./leaflet/leaflet.js');
  const wadah = document.getElementById('kanvas-peta');
  if (!wadah) return; // pengguna sudah pindah halaman
  const $ = (s) => isi.querySelector(s);
  const peta = map(wadah, { renderer: canvas({ tolerance: 8 }), minZoom: 3, zoomSnap: 0.25, maxBounds: [[-25, 80], [20, 156]], zoomControl: false });
  control.zoom({ position: 'topright', zoomInTitle: 'Perbesar', zoomOutTitle: 'Perkecil' }).addTo(peta);
  control.scale({ imperial: false }).addTo(peta);
  peta.fitBounds([[-10.8, 95], [5.8, 141]]);
  let gagalUbin = 0;
  tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">Kontributor OpenStreetMap</a>' })
    .on('tileerror', () => { if (++gagalUbin === 4) kabar('Gambar peta gagal dimuat. Titik daerah tetap bisa dipakai.'); }).addTo(peta);

  const perKode = new Map(hasil?.urut.map((a) => [a.kota.kode, a]) ?? []);
  const abu = [140, 155, 158];
  const cuaca = (k) => db.cuaca[k.kode]?.[tanggal];
  const MODE = {
    skor: { skala: SKALA_SKOR, label: ['Peringkat bawah', 'Peringkat atas'], nilai: (k) => { const a = perKode.get(k.kode); return a && 1 - (a.peringkat - 1) / (hasil.urut.length - 1); } },
    suhu: { skala: SKALA_SUHU, label: ['Lebih sejuk', 'Lebih panas'], nilai: (k) => cuaca(k) && (cuaca(k).t - 18) / 12 },
    hujan: { skala: SKALA_HUJAN, label: ['Tanpa hujan', 'Hujan lebat'], nilai: (k) => cuaca(k) && cuaca(k).hujan / 4 },
  };

  // ---------- titik daerah ----------
  const wisata = layerGroup().addTo(peta);
  const titik = db.kota.map((k) => {
    const t = circleMarker([k.lat, k.lng], { radius: 4, weight: 1, color: '#0b2a33', fillOpacity: 0.95 }).addTo(peta);
    t.kota = k;
    t.bindTooltip(k.nama, { direction: 'top' });
    t.on('click', () => pilih(k));
    return t;
  });
  function popupDaerah(k) {
    const a = perKode.get(k.kode); const c = cuaca(k);
    return `<b>${esc(k.nama)}</b><br>${esc(db.provinsi[k.provinsi])}${a ? `<br>Peringkat ${a.peringkat} dari ${hasil.urut.length}, skor ${des(a.v, 3)}` : ''}${c ? `<br>${des(c.t)} °C, hujan ${c.pct}% waktu (${tgl(tanggal, { day: 'numeric', month: 'short' })})` : ''}
      <span class="aksi-popup"><button data-detail="${k.kode}">Lihat detail</button><a href="${rute(k.lat, k.lng)}" target="_blank" rel="noopener">Rute</a></span>`;
  }
  function pilih(k, gerak = true) {
    wisata.clearLayers();
    const tempat = db.contoh[k.kode] ?? [];
    for (const [nama, lat, lng] of tempat) {
      marker([lat, lng], { icon: divIcon({ className: 'pin', html: '<i></i>', iconSize: [26, 32], iconAnchor: [13, 31], popupAnchor: [0, -28] }), title: nama, alt: nama })
        .bindPopup(`<b>${esc(nama)}</b><br>${esc(k.nama)}${posisi ? `<br>${des(haversine(posisi, { lat, lng }), 0)} km garis lurus dari posisimu` : ''}<span class="aksi-popup"><a href="${rute(lat, lng)}" target="_blank" rel="noopener">Rute di Google Maps</a></span>`)
        .addTo(wisata);
    }
    if (gerak) {
      const batas = latLngBounds([[k.lat, k.lng], ...tempat.map((t) => [t[1], t[2]])]);
      peta.flyToBounds(batas.pad(0.15), { maxZoom: 12, paddingTopLeft: [0, 120], duration: 1.1, animate: !matchMedia('(prefers-reduced-motion: reduce)').matches });
    }
    peta.openPopup(popupDaerah(k), [k.lat, k.lng], { autoPan: false });
  }
  const ukuran = () => { const r = Math.min(9, Math.max(3.5, peta.getZoom() * 1.6 - 4)); for (const t of titik) t.setRadius(r); };
  peta.on('zoomend', ukuran); ukuran();
  function warnai() {
    const m = MODE[mode.warna];
    for (const t of titik) {
      const n = m.nilai(t.kota);
      t.setStyle({ fillColor: `rgb(${n == null || n === false ? abu : warna(m.skala, n)})` });
    }
    $('#kiri').textContent = m.label[0]; $('#kanan').textContent = m.label[1];
    $('.legenda i').style.background = gradien(m.skala);
  }
  $('#warna-peta').value = hasil ? mode.warna : 'suhu';
  if (!hasil) mode.warna = 'suhu';
  $('#warna-peta').onchange = (e) => { mode.warna = e.target.value; warnai(); };
  warnai();

  // ---------- GPS ----------
  const sini = layerGroup().addTo(peta);
  function sekitar() {
    const el = $('#sekitar');
    if (!posisi || !el) return;
    const dekat = db.kota.map((k) => ({ k, km: haversine(posisi, k), a: perKode.get(k.kode) }))
      .filter((d) => d.km <= mode.radius && d.a).sort((x, y) => x.a.peringkat - y.a.peringkat).slice(0, 5);
    el.innerHTML = `<div class="isian"><label for="radius">Daerah terbaik di sekitarmu</label><select id="radius">${RADIUS.map((r) => `<option value="${r}" ${r === mode.radius ? 'selected' : ''}>Dalam ${r} km</option>`).join('')}</select></div>
      ${dekat.length ? `<ol class="dekat">${dekat.map((d) => `<li><button data-ke="${d.k.kode}"><span><b>${esc(d.k.nama)}</b><small>${des(d.km, 0)} km, peringkat ${d.a.peringkat}</small></span><strong>${des(d.a.v, 3)}</strong></button></li>`).join('')}</ol>` : `<p class="kecil">${hasil ? 'Belum ada daerah hasil pencarian dalam jarak ini. Coba perluas jaraknya.' : 'Peringkat belum tersedia.'}</p>`}`;
    $('#radius').onchange = (e) => { mode.radius = +e.target.value; sekitar(); lingkari(); };
  }
  function lingkari() {
    sini.clearLayers();
    if (!posisi) return;
    circle([posisi.lat, posisi.lng], { radius: mode.radius * 1000, color: '#0c7a6f', weight: 1.5, fillOpacity: 0.04, interactive: false, dashArray: '6 6' }).addTo(sini);
    circle([posisi.lat, posisi.lng], { radius: posisi.akurasi, color: '#2d7dff', weight: 1, fillOpacity: 0.12, interactive: false }).addTo(sini);
    marker([posisi.lat, posisi.lng], { icon: divIcon({ className: 'aku', html: '<i></i>', iconSize: [22, 22] }), title: 'Posisimu', alt: 'Posisimu', zIndexOffset: 1000 }).addTo(sini);
  }
  function terdekat() { return db.kota.reduce((a, b) => (haversine(posisi, b) < haversine(posisi, a) ? b : a)); }
  function tampilkanPosisi(gerak) {
    lingkari(); sekitar();
    $('#gps').textContent = 'Ke posisiku';
    const k = terdekat();
    $('#s-gps').innerHTML = `Pusat daerah terdekat: <b>${esc(k.nama)}</b>, akurasi sekitar ${des(posisi.akurasi, 0)} m. <button class="tautan" id="jadi-asal">Jadikan kota asal</button>`;
    $('#jadi-asal').onclick = () => pakaiAsal(k.kode);
    if (gerak) peta.flyToBounds(latLngBounds([[posisi.lat, posisi.lng]]).getCenter().toBounds(mode.radius * 2000), { duration: 1.1 });
  }
  $('#gps').onclick = () => {
    if (!navigator.geolocation) { $('#s-gps').textContent = 'Browser ini tidak mendukung GPS.'; return; }
    if (posisi && pantau != null) { tampilkanPosisi(true); return; }
    $('#s-gps').textContent = 'Mencari posisimu…';
    let pertama = true;
    hentikanGps();
    pantau = navigator.geolocation.watchPosition(({ coords }) => {
      if (!wadah.isConnected) { hentikanGps(); return; }
      const baru = { lat: coords.latitude, lng: coords.longitude, akurasi: coords.accuracy };
      // Perbarui saat posisi benar-benar bergeser, supaya daftar tidak terus berganti.
      if (!pertama && haversine(posisi, baru) < 0.05) return;
      posisi = baru;
      tampilkanPosisi(pertama);
      pertama = false;
    }, (e) => {
      hentikanGps();
      $('#s-gps').textContent = e.code === 1 ? 'Izin lokasi ditolak. Aktifkan izin lokasi untuk situs ini di browser, lalu coba lagi.' : 'Posisi tidak ditemukan. Pastikan GPS aktif, lalu coba lagi.';
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  };
  if (posisi) tampilkanPosisi(false);

  isi.querySelector('.panel').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ke]');
    if (b) { pilih(db.kota.find((k) => k.kode === b.dataset.ke)); wadah.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  });
  const ukur = new ResizeObserver(() => { if (wadah.isConnected) peta.invalidateSize(); else { ukur.disconnect(); peta.remove(); } });
  ukur.observe(wadah);
  const awal = db.kota.find((k) => k.kode === fokus);
  if (awal) pilih(awal);
}
