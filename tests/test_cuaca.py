import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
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


if __name__ == "__main__":
    unittest.main()
