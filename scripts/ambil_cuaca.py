"""Mengambil prakiraan cuaca BMKG untuk semua daerah di data/kota.json ke data/cuaca.json.

Hanya memakai pustaka bawaan Python. Daerah yang gagal diambil tetap memakai data terakhir.
Sumber data: BMKG (Badan Meteorologi, Klimatologi, dan Geofisika), https://www.bmkg.go.id/data/prakiraan-cuaca
"""
import json
import sys
import time
import urllib.request
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
URL = "https://www.bmkg.go.id/publik/cuaca/{}"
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
        except Exception:
            if coba == 2:
                raise
            time.sleep(5 * (coba + 1))


def main():
    kota = json.loads((DATA / "kota.json").read_text(encoding="utf-8"))["kota"]
    berkas = DATA / "cuaca.json"
    lama = json.loads(berkas.read_text(encoding="utf-8")) if berkas.exists() else {"kota": {}}
    hasil, gagal = {}, []
    for i, k in enumerate(kota):
        mulai = time.monotonic()
        try:
            hasil[k["kode"]] = ringkas(ambil(k["adm4"]))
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
    berkas.write_text(json.dumps(dict(diambil=datetime.now(WIB).isoformat(timespec="minutes"), gagal=gagal, kota=hasil),
                                 separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"selesai: {len(kota) - len(gagal)} berhasil, {len(gagal)} gagal")


if __name__ == "__main__":
    main()
