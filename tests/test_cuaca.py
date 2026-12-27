import sys
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import ambil_cuaca
from ambil_cuaca import ringkas


def slot(jam, t, kode):
    return dict(local_datetime=jam, t=t, hu=80, ws=5.5, weather=kode)


class Ringkas(unittest.TestCase):
    def test_dikelompokkan_per_tanggal_setempat(self):
        r = ringkas({"data": [{"cuaca": [[slot("2026-01-01 22:00:00", 24, 1), slot("2026-01-02 01:00:00", 22, 61)],
                                          [slot("2026-01-02 04:00:00", 24, 95)]]}]})
        self.assertEqual(list(r), ["2026-01-01", "2026-01-02"])
        self.assertEqual((r["2026-01-02"]["t"], r["2026-01-02"]["hujan"], r["2026-01-02"]["pct"]), (23, 3, 100))

    def test_kode_asing_dan_respons_kosong_ditolak(self):
        with self.assertRaises(ValueError):
            ringkas({"data": [{"cuaca": [[slot("2026-01-01 01:00:00", 24, 777)]]}]})
        with self.assertRaises(ValueError):
            ringkas({"data": [{"cuaca": []}]})

    def test_kode_cadangan_dipakai_saat_404_atau_daerahnya_salah(self):
        def palsu(adm4):
            if adm4 == "a":
                raise urllib.error.HTTPError("", 404, "", None, None)
            return {"lokasi": {"desa": adm4, "lat": 0 if adm4 == "c" else 5, "lon": 100}, "data": [{"cuaca": [[slot("2026-01-01 01:00:00", 24, 1)]]}]}
        with mock.patch.object(ambil_cuaca, "ambil", palsu), mock.patch.object(ambil_cuaca, "JEDA", 0):
            self.assertEqual(ambil_cuaca.ambil_daerah({"adm4": "a", "cadangan": ["b", "c"], "lat": 0, "lng": 100})[1]["desa"], "c")


if __name__ == "__main__":
    unittest.main()
