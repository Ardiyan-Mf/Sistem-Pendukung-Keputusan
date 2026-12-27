"""Mengambil prakiraan cuaca BMKG untuk semua daerah di data/kota.json ke data/cuaca.json.

Tanpa argumen, semua daerah diambil. Dengan argumen kode daerah (misalnya 32.73 51.71),
hanya daerah itu yang diperbarui.

Hanya memakai pustaka bawaan Python. Daerah yang gagal diambil tetap memakai data terakhir.
Sumber data: BMKG (Badan Meteorologi, Klimatologi, dan Geofisika), https://www.bmkg.go.id/data/prakiraan-cuaca
"""
import json
import math
import sys
import time
import urllib.error
import urllib.request
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
URL = "https://www.bmkg.go.id/publik/cuaca/{}"
JARAK_MAKS = 100  # km; titik yang lebih jauh dari ini berarti kodenya milik daerah lain
JEDA = 1.1  # detik; batas BMKG 60 permintaan per menit per IP
WIB = timezone(timedelta(hours=7))

# C2: skor hujan 0-4 dari kode cuaca BMKG
SKOR_HUJAN = {0: 0, 1: 0, 2: 0, 3: 1, 4: 1, 5: 1, 10: 1, 45: 1, 60: 2, 61: 2, 80: 2, 63: 3,
              17: 4, 65: 4, 95: 4, 96: 4, 97: 4, 99: 4}


def ringkas(respons):
    """Mengubah prakiraan per 3 jam menjadi rata-rata per tanggal (waktu setempat)."""
    per_hari = defaultdict(list)
    for kelompok in respons["data"][0]["cuaca"]:
        for p in kelompok:
            if all(p.get(k) is not None for k in ("t", "hu", "ws", "weather")):
                per_hari[p["local_datetime"][:10]].append(p)
    hasil = {}
    for tanggal, slot in sorted(per_hari.items()):
        rata = lambda f: round(sum(f(p) for p in slot) / len(slot), 2)
        kode = [int(p["weather"]) for p in slot]
        tak_dikenal = set(kode) - SKOR_HUJAN.keys()
        if tak_dikenal:
            raise ValueError(f"kode cuaca belum dikenal: {tak_dikenal}")
        hasil[tanggal] = dict(t=rata(lambda p: float(p["t"])), hu=rata(lambda p: float(p["hu"])),
                              ws=rata(lambda p: float(p["ws"])),
                              hujan=round(sum(SKOR_HUJAN[k] for k in kode) / len(kode), 2),
                              pct=round(100 * sum(SKOR_HUJAN[k] >= 2 for k in kode) / len(kode)),
                              kode=Counter(kode).most_common(1)[0][0], n=len(slot))
    if not hasil:
        raise ValueError("respons tidak berisi prakiraan")
    return hasil


def ambil(adm4):
    for coba in range(3):
        try:
            req = urllib.request.Request(URL.format(adm4), headers={"User-Agent": "spk-kota-liburan", "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=20) as r:
                return json.load(r)
        except Exception as e:
            if coba == 2 or getattr(e, "code", None) == 404:
                raise
            time.sleep(5 * (coba + 1))


def ambil_daerah(k):
    """Mencoba kode utama, lalu kode cadangan bila BMKG menjawab 404."""
    for adm4 in [k["adm4"], *k.get("cadangan", [])]:
        try:
            r = ambil(adm4)
        except urllib.error.HTTPError as e:
            if e.code != 404:
                raise
            time.sleep(JEDA)
            continue
        if jarak_km(k, r["lokasi"]) <= JARAK_MAKS:
            return ringkas(r), r["lokasi"]
        time.sleep(JEDA)
    raise ValueError("tidak ada kode wilayah BMKG yang cocok")


def jarak_km(k, lokasi):
    x = (float(lokasi["lon"]) - k["lng"]) * math.cos(math.radians(k["lat"]))
    return 111.2 * math.hypot(x, float(lokasi["lat"]) - k["lat"])


def main():
    kota = json.loads((DATA / "kota.json").read_text(encoding="utf-8"))["kota"]
    berkas = DATA / "cuaca.json"
    lama = json.loads(berkas.read_text(encoding="utf-8")) if berkas.exists() else {"kota": {}}
    pilihan = set(sys.argv[1:])
    if pilihan:
        kota = [k for k in kota if k["kode"] in pilihan]
    hasil, titik, gagal = {}, {}, []
    for i, k in enumerate(kota):
        mulai = time.monotonic()
        try:
            hasil[k["kode"]], lokasi = ambil_daerah(k)
            titik[k["kode"]] = lokasi["desa"]
            if jarak_km(k, lokasi) > 30:
                print(f"jauh {k['kode']} {k['nama']}: {lokasi['desa']} {jarak_km(k, lokasi):.0f} km dari ibu kota", flush=True)
        except Exception as e:
            gagal.append(k["kode"])
            print(f"gagal {k['kode']} {k['nama']} ({k['adm4']}): {e}", flush=True)
            if i == 9 and len(gagal) == 10:
                sys.exit("10 permintaan pertama gagal semua; BMKG tidak dapat diakses. Data lama dipertahankan.")
        time.sleep(max(0, JEDA - (time.monotonic() - mulai)))
    if len(hasil) < len(kota) / 2:
        sys.exit(f"hanya {len(hasil)} daerah berhasil; data lama dipertahankan.")
    for kode in gagal:
        if kode in lama["kota"]:
            hasil[kode] = lama["kota"][kode]
            titik[kode] = lama.get("titik", {}).get(kode)
    diambil = datetime.now(WIB).isoformat(timespec="minutes")
    if pilihan:
        diambil = lama.get("diambil", diambil)
        hasil, titik = {**lama["kota"], **hasil}, {**lama.get("titik", {}), **titik}
    berkas.write_text(json.dumps(dict(diambil=diambil, gagal=gagal, titik=titik, kota=hasil),
                                 separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"selesai: {len(kota) - len(gagal)} berhasil, {len(gagal)} gagal")


if __name__ == "__main__":
    main()
