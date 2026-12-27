// Peta titik 514 kabupaten/kota pada kanvas. Titik muncul dari barat ke timur seperti matahari terbit.
const B = { x0: 94.6, x1: 141.1, y0: -11.6, y1: 6.9 };
const tenang = matchMedia('(prefers-reduced-motion: reduce)');
const campur = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

export function warna(skala, t) {
  const p = Math.min(1, Math.max(0, t)) * (skala.length - 1);
  const i = Math.min(skala.length - 2, Math.floor(p));
  return campur(skala[i], skala[i + 1], p - i);
}
export const SKALA_SUHU = [[92, 178, 255], [95, 211, 196], [255, 214, 120], [255, 122, 72]];
export const SKALA_SKOR = [[52, 98, 110], [95, 211, 196], [255, 181, 69]];
export const gradien = (s) => `linear-gradient(90deg, ${s.map((c) => `rgb(${c})`).join(', ')})`;

export function buatPeta(wadah, garis, keterangan, pilih = null) {
  wadah.innerHTML = '<canvas role="img"></canvas><div class="petunjuk"></div>';
  const kanvas = wadah.firstChild;
  const petunjuk = wadah.lastChild;
  kanvas.setAttribute('aria-label', keterangan);
  const c = kanvas.getContext('2d');
  let W = 0; let H = 0; let latar; let titik = []; let busur = []; let mulai = 0; let rangka = 0; let sorot = null;
  const px = (lng, lat) => [((lng - B.x0) / (B.x1 - B.x0)) * W, ((B.y1 - lat) / (B.y1 - B.y0)) * H];

  function ukur() {
    const r = devicePixelRatio || 1;
    W = kanvas.clientWidth; H = kanvas.clientHeight;
    if (!W) return;
    kanvas.width = W * r; kanvas.height = H * r;
    c.setTransform(r, 0, 0, r, 0, 0);
    latar = new Path2D();
    for (const [, ring] of garis) {
      ring.forEach(([x, y], i) => latar[i ? 'lineTo' : 'moveTo'](...px(x, y)));
      latar.closePath();
    }
    gambar(performance.now());
  }

  function gambar(kini) {
    const lalu = tenang.matches ? 1e9 : kini - mulai;
    c.clearRect(0, 0, W, H);
    c.fillStyle = '#17505c'; c.fill(latar);
    const dasar = Math.max(1.5, W / 330);
    for (const t of titik) {
      const p = Math.min(1, Math.max(0, (lalu - ((t.lng - B.x0) / (B.x1 - B.x0)) * 1100) / 450));
      if (!p) continue;
      const [x, y] = px(t.lng, t.lat);
      c.globalAlpha = p;
      c.fillStyle = `rgb(${t.warna})`;
      c.beginPath(); c.arc(x, y, dasar * (t.besar || 1) * (1 + (1 - p) * 2.2), 0, 7); c.fill();
    }
    c.globalAlpha = 1;
    busur.forEach((b, i) => {
      const p = Math.min(1, Math.max(0, (lalu - 900 - i * 220) / 800));
      if (!p) return;
      const [x0, y0] = px(b.dari.lng, b.dari.lat); const [x1, y1] = px(b.ke.lng, b.ke.lat);
      const mx = (x0 + x1) / 2; const my = (y0 + y1) / 2 - Math.hypot(x1 - x0, y1 - y0) * 0.28 - 8;
      c.strokeStyle = '#ffb545'; c.lineWidth = 1.8; c.beginPath(); c.moveTo(x0, y0);
      for (let s = 1; s <= 30; s++) {
        const u = (s / 30) * p; const v = 1 - u;
        c.lineTo(v * v * x0 + 2 * v * u * mx + u * u * x1, v * v * y0 + 2 * v * u * my + u * u * y1);
      }
      c.stroke();
      if (p === 1) {
        c.fillStyle = '#ffb545'; c.beginPath(); c.arc(x1, y1, 9, 0, 7); c.fill();
        c.fillStyle = '#0b2a33'; c.font = '700 12px "Bricolage Grotesque", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(b.label, x1, y1 + 0.5);
      }
    });
    if (busur.length) {
      const [x, y] = px(busur[0].dari.lng, busur[0].dari.lat);
      c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.arc(x, y, 5, 0, 7); c.stroke();
    }
    if (sorot) {
      const [x, y] = px(sorot.lng, sorot.lat);
      c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.arc(x, y, 7, 0, 7); c.stroke();
    }
    cancelAnimationFrame(rangka);
    if (lalu < 2600 && kanvas.isConnected) rangka = requestAnimationFrame(gambar);
  }

  function arahkan(e) {
    const r = kanvas.getBoundingClientRect();
    let dekat = 16 ** 2; let kena = null;
    for (const t of titik) {
      const [x, y] = px(t.lng, t.lat); const d = (x - e.clientX + r.left) ** 2 + (y - e.clientY + r.top) ** 2;
      if (d < dekat) { dekat = d; kena = t; }
    }
    if (kena === sorot) return;
    sorot = kena;
    petunjuk.classList.toggle('ada', !!kena);
    if (kena) {
      const [x, y] = px(kena.lng, kena.lat);
      petunjuk.textContent = kena.teks;
      const s = petunjuk.offsetWidth / 2;
      petunjuk.style.left = `${Math.min(W - s, Math.max(s, x))}px`; petunjuk.style.top = `${y}px`;
    }
    kanvas.style.cursor = kena && pilih ? 'pointer' : '';
    gambar(performance.now());
  }
  kanvas.addEventListener('pointermove', arahkan);
  kanvas.addEventListener('click', (e) => { arahkan(e); if (sorot && pilih) pilih(sorot.kode); });
  kanvas.addEventListener('pointerleave', () => { sorot = null; petunjuk.classList.remove('ada'); gambar(performance.now()); });
  new ResizeObserver(ukur).observe(kanvas);

  return {
    // langsung: tanpa animasi muncul, dipakai saat slider digeser
    atur(t, b = [], langsung = false) { titik = t; busur = b; mulai = langsung ? -1e6 : performance.now(); sorot = null; petunjuk.classList.remove('ada'); if (W) gambar(performance.now()); },
  };
}
