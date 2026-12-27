"""Menyusun data/kota.json, data/atraksi.json, dan data/peta.json (514 kabupaten/kota).

Dijalankan manual saat data ingin diperbarui, bukan setiap hari:
    pip install -r scripts/requirements.txt
    python scripts/bangun_data_kota.py

Sumber:
  - Kode & koordinat ibu kota : github.com/cahyadsn/wilayah (Kepmendagri 300.2.2-2430/2025)
  - Batas wilayah & tempat    : Overture Maps (rilis pada konstanta RILIS)
  - Biaya akomodasi           : scripts/sbm_penginapan.json (PMK 32/2025)
  - Rating (opsional)         : data/rating.csv
"""
import csv, difflib, io, json, math, os, re, sys, tempfile
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq
import requests
import shapely

AKAR = Path(__file__).resolve().parent.parent
CACHE = Path(os.environ.get("SPK_CACHE", Path(tempfile.gettempdir()) / "spk-cache"))
RILIS = "2026-12-16.0"
S3 = "https://overturemaps-us-west-2.s3.amazonaws.com/"
WILAYAH = "https://raw.githubusercontent.com/cahyadsn/wilayah/master/db/"
KOTAK = (94.5, -11.3, 141.2, 6.4)  # Indonesia: bujur min, lintang min, bujur maks, lintang maks


# ---------- pengambilan data ----------
class BerkasS3(io.RawIOBase):
    """Membaca sebagian berkas Parquet lewat HTTP Range, tanpa mengunduh seluruhnya."""

    def __init__(self, kunci, ukuran):
        self.kunci, self.ukuran, self.pos, self.sesi = kunci, ukuran, 0, requests.Session()

    def seekable(self): return True
    def readable(self): return True
    def tell(self): return self.pos

    def seek(self, geser, dari=0):
        self.pos = {0: 0, 1: self.pos, 2: self.ukuran}[dari] + geser
        return self.pos

    def read(self, n=-1):
        n = self.ukuran - self.pos if n < 0 else n
        if n == 0:
            return b""
        for _ in range(4):
            r = self.sesi.get(S3 + self.kunci, timeout=60,
                              headers={"Range": f"bytes={self.pos}-{self.pos + n - 1}"})
            if r.status_code == 206:
                break
        r.raise_for_status()
        self.pos += len(r.content)
        return r.content

    def readinto(self, b):
        d = self.read(len(b))
        b[:len(d)] = d
        return len(d)


def ambil_overture(tema, kolom, saring, tujuan):
    if tujuan.exists():
        return pq.read_table(tujuan)
    daftar = requests.get(f"{S3}?list-type=2&prefix=release/{RILIS}/{tema}/", timeout=60).text
    berkas = [(k, int(u)) for k, u in re.findall(r"<Key>([^<]+)</Key>.*?<Size>(\d+)</Size>", daftar)]

    def grup(f):
        m = pq.ParquetFile(BerkasS3(*f)).metadata
        nama = [m.schema.column(i).path for i in range(m.num_columns)]
        ix, iy = nama.index("bbox.xmin"), nama.index("bbox.ymin")
        hasil = []
        for g in range(m.num_row_groups):
            x, y = (m.row_group(g).column(i).statistics for i in (ix, iy))
            if x is None or (x.max >= KOTAK[0] and x.min <= KOTAK[2] and y.max >= KOTAK[1] and y.min <= KOTAK[3]):
                hasil.append((f, g))
        return hasil

    def baca(fg):
        return saring(pq.ParquetFile(BerkasS3(*fg[0]), pre_buffer=True).read_row_groups([fg[1]], columns=kolom))

    with ThreadPoolExecutor(12) as ex:
        tugas = [x for g in ex.map(grup, berkas) for x in g]
        tabel = pa.concat_tables(ex.map(baca, tugas))
    pq.write_table(tabel, tujuan)
    return tabel


def ambil_teks(nama):
    p = CACHE / nama
    if not p.exists():
        r = requests.get(WILAYAH + nama, timeout=120)
        r.raise_for_status()
        p.write_bytes(r.content)
    return p.read_text(encoding="utf-8")


def dalam_kotak(t):
    x, y = pc.struct_field(t["bbox"], "xmin"), pc.struct_field(t["bbox"], "ymin")
    return t.filter(pc.and_(pc.and_(pc.greater_equal(x, KOTAK[0]), pc.less_equal(x, KOTAK[2])),
                            pc.and_(pc.greater_equal(y, KOTAK[1]), pc.less_equal(y, KOTAK[3]))))


# ---------- wilayah ----------
def rapikan(s):
    s = re.sub(r"\b(kabupaten|kab\.?|kota|administrasi)\b", "", s.lower()).replace("kep.", "kepulauan")
    return re.sub(r"[^a-z]", "", s)


def baca_wilayah():
    semua = re.findall(r"\('([\d.]+)','((?:[^']|'')*)'\)", ambil_teks("wilayah.sql"))
    angka = r",\s*([-\d.]+|NULL)"
    pola = r"\n\('([\d.]+)','((?:[^']|'')*)','((?:[^']|'')*)'" + angka * 6
    baris = re.findall(pola, ambil_teks("wilayah_level_1_2.sql"))
    provinsi = {b[0]: b[1] for b in baris if len(b[0]) == 2}
    kota = [dict(kode=b[0], nama=b[1].replace("''", "'"), ibukota=b[2].replace("''", "'"),
                 lat=float(b[3]), lng=float(b[4]), luas=None if b[7] == "NULL" else float(b[7]),
                 provinsi=provinsi[b[0][:2]]) for b in baris if len(b[0]) == 5]
    return kota, provinsi, semua


KHUSUS = json.loads((AKAR / "scripts" / "adm4_khusus.json").read_text(encoding="utf-8"))["kode"]


def pilih_adm4(kota, semua):
    """Satu desa/kelurahan per daerah: yang namanya sama dengan ibu kota, lalu kecamatan ibu kota."""
    anak = defaultdict(list)
    for kode, nama in semua:
        if len(kode) in (8, 13):
            anak[kode[:5]].append((kode, nama))
    for k in kota:
        target = rapikan(k["ibukota"])
        desa = [(c, n) for c, n in anak[k["kode"]] if len(c) == 13]
        kec = [(c, n) for c, n in anak[k["kode"]] if len(c) == 8]
        mirip = lambda n: difflib.SequenceMatcher(None, rapikan(n), target).ratio()
        kec_ibu = max(kec, key=lambda x: mirip(x[1]))
        di_kec = [d for d in desa if d[0].startswith(kec_ibu[0])] if mirip(kec_ibu[1]) >= .8 else []
        calon = max(di_kec or desa, key=lambda x: mirip(x[1]))
        terbaik = max(desa, key=lambda x: mirip(x[1]))
        if mirip(calon[1]) < .8 and mirip(terbaik[1]) >= .9:
            calon = terbaik
        if mirip(calon[1]) < .8 and di_kec:
            lurah = [d for d in di_kec if d[0][9] == "1"]
            calon = (lurah or di_kec)[0]
        k["adm4"], k["desa"] = calon[0], calon[1].replace("''", "'")
        # Cadangan bila BMKG belum mengenal kode utama: satu kelurahan/desa dari kecamatan lain.
        per_kec = {}
        for d in sorted(di_kec, key=lambda x: x[0][9] != "1") + desa:
            if d[0] != k["adm4"]:
                per_kec.setdefault(d[0][:8], d[0])
        k["cadangan"] = list(per_kec.values())[:5]
        if k["kode"] in KHUSUS:
            k["adm4"], *k["cadangan"] = KHUSUS[k["kode"]]
            k["desa"] = dict(desa).get(k["adm4"], "")
            k["adm4_cocok"] = True
            continue
        k["adm4_cocok"] = mirip(calon[1]) >= .8 or bool(di_kec)


def pasangkan_batas(kota):
    t = ambil_overture("theme=divisions/type=division_area", ["names", "country", "subtype", "geometry", "bbox"],
                       lambda x: x.filter(pc.and_(pc.equal(x["country"], "ID"), pc.equal(x["subtype"], "county"))),
                       CACHE / f"kabupaten-{RILIS}.parquet")
    nama = [n["primary"] for n in t["names"].to_pylist()]
    asli = shapely.make_valid(shapely.from_wkb(t["geometry"].to_pylist()))
    luas = [g.area * 12364 * math.cos(math.radians(g.centroid.y)) for g in asli]
    geo = shapely.make_valid(shapely.simplify(asli, .0005))
    pasangan = []
    for i, k in enumerate(kota):
        titik = shapely.Point(k["lng"], k["lat"])
        kotakah = k["nama"].startswith("Kota ")
        for j in range(len(nama)):
            jarak = geo[j].distance(titik)
            if jarak > .3:
                continue
            s = difflib.SequenceMatcher(None, rapikan(k["nama"]), rapikan(nama[j])).ratio()
            if s < .75:
                continue
            nilai = s * 3 - jarak * 5
            if nama[j].startswith("Kota ") and not kotakah or nama[j].startswith("Kabupaten ") and kotakah:
                nilai -= 1.5
            if k["luas"]:
                nilai -= min(1.5, abs(math.log(luas[j] / k["luas"])))
            pasangan.append((nilai, i, j))
    hasil, dipakai = {}, set()
    for nilai, i, j in sorted(pasangan, reverse=True):
        if i not in hasil and j not in dipakai:
            hasil[i] = j
            dipakai.add(j)
    for i, k in enumerate(kota):
        k["_geo"] = geo[hasil[i]] if i in hasil else None
        k["_batas"] = nama[hasil[i]] if i in hasil else None
        k["_luas"] = luas[hasil[i]] if i in hasil else None


# ---------- atraksi (C6) ----------
KATA = re.compile(r"\b(pantai|beach|curug|coban|air ?terjun|waterfall|candi|temple|museum|danau|lake|telaga|goa|gua|cave|"
                  r"keraton|kraton|istana|palace|benteng|fort|kebun raya|botanical|taman nasional|national park|"
                  r"water ?(?:park|boom)|kebun binatang|zoo|safari|desa wisata|kampung wisata|wisata|agrowisata|ekowisata|"
                  r"kawah|crater|air panas|hot ?springs?|pemandian|taman hutan raya|tahura|cagar alam|suaka|mangrove|"
                  r"monumen|tugu|bukit|puncak|gunung|mount|pulau|island|taman mini|taman bunga)\b", re.I)
BUKAN = re.compile(r"\b(perum|perumahan|residence|residen|komplek|kompleks|komp|blok|cluster|apartemen|apartement|villa|"
                   r"hotel|homestay|kost?|warung|toko|cv|pt|rm|resto|restaurant|cafe|kafe|sd|sdn|smp|smpn|sma|smk|tk|paud|"
                   r"masjid|musholla|mushola|gereja|kantor|dinas|puskesmas|desa(?! wisata)|kelurahan|jl|jalan|gang|gg|rt|rw|"
                   r"laundry|futsal|bengkel|salon|jembatan|terminal|pelabuhan|spbu|tour|travel|rental|karaoke|pos|polsek|"
                   r"camp|grand wisata|kota wisata)\b", re.I)
KATEGORI_KHUSUS = {"beach", "waterfall", "hot_springs", "lake", "nature_reserve", "national_park", "water_park",
                   "amusement_park", "museum", "zoo", "aquarium", "botanical_garden", "palace", "monument",
                   "history_museum", "art_museum", "hiking_trail", "island", "cave"}
KATEGORI_UMUM = {"mountain", "historic_site", "geographic_entities", "park", "arts_and_entertainment",
                 "sports_and_recreation", "forest", "cultural_center"}
KATA_ALAM = {"gunung", "bukit", "puncak", "mount", "pulau", "island"}  # terlalu umum untuk KATEGORI_UMUM
KEYAKINAN_MIN = .6


def atraksi_sah(nama, kategori, keyakinan, status):
    if len(nama) < 4 or keyakinan < KEYAKINAN_MIN or status == "permanently_closed" or BUKAN.search(nama):
        return False
    kata = KATA.search(nama)
    if not kata:
        return False
    return kategori in KATEGORI_KHUSUS or (kategori in KATEGORI_UMUM and kata[0].lower() not in KATA_ALAM)


def kunci_nama(nama):
    s = re.sub(r"\b(the|wisata|objek|obyek|beach|pantai|air terjun|waterfall|curug|kabupaten|kab|kota)\b", "", nama.lower())
    return re.sub(r"[^a-z0-9]", "", s)


def hitung_atraksi(kota):
    t = ambil_overture("theme=places/type=place", ["names", "taxonomy", "confidence", "operating_status", "bbox"],
                       dalam_kotak, CACHE / f"tempat-{RILIS}.parquet").combine_chunks()
    x = pc.struct_field(t["bbox"].combine_chunks(), "xmin").to_numpy(zero_copy_only=False)
    y = pc.struct_field(t["bbox"].combine_chunks(), "ymin").to_numpy(zero_copy_only=False)
    calon = []
    for i, (n, tx, c, st) in enumerate(zip(t["names"].to_pylist(), t["taxonomy"].to_pylist(),
                                           t["confidence"].to_pylist(), t["operating_status"].to_pylist())):
        nama, kategori = ((n or {}).get("primary") or "").strip(), (tx or {}).get("primary")
        if atraksi_sah(nama, kategori, c or 0, st):
            calon.append((c, nama, kategori, float(x[i]), float(y[i])))
    ada = [k for k in kota if k["_geo"] is not None]
    pohon = shapely.STRtree([k["_geo"] for k in ada])
    titik, wilayah = pohon.query(shapely.points([c[3] for c in calon], [c[4] for c in calon]), predicate="intersects")
    pemilik = {}
    for p, w in zip(titik.tolist(), wilayah.tolist()):
        if p not in pemilik or ada[w]["_luas"] < ada[pemilik[p]]["_luas"]:
            pemilik[p] = w
    hasil = defaultdict(dict)
    for p, w in pemilik.items():
        c, kunci = calon[p], kunci_nama(calon[p][1])
        if kunci and c[0] > hasil[ada[w]["kode"]].get(kunci, (0,))[0]:
            hasil[ada[w]["kode"]][kunci] = c
    return {k["kode"]: sorted(hasil[k["kode"]].values(), reverse=True) if k["_geo"] is not None else None for k in kota}


# ---------- keluaran ----------
def baca_rating():
    p = AKAR / "data" / "rating.csv"
    if not p.exists():
        return {}
    with p.open(encoding="utf-8", newline="") as f:
        return {b["kode"]: b for b in csv.DictReader(f) if b.get("rating", "").strip()}


def tulis(nama, isi):
    (AKAR / "data" / nama).write_text(json.dumps(isi, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    kota, provinsi, semua = baca_wilayah()
    assert len(kota) == 514 and len(provinsi) == 38, (len(kota), len(provinsi))
    pilih_adm4(kota, semua)
    pasangkan_batas(kota)
    atraksi = hitung_atraksi(kota)
    sbm = json.loads((AKAR / "scripts" / "sbm_penginapan.json").read_text(encoding="utf-8"))
    rating = baca_rating()
    baris = []
    for k in kota:
        a, r = atraksi[k["kode"]], rating.get(k["kode"])
        baris.append(dict(kode=k["kode"], nama=k["nama"].replace("Kabupaten ", "Kab. ").replace("Kota Administrasi", "Kota"),
                          provinsi=k["kode"][:2], ibukota=k["ibukota"], lat=round(k["lat"], 4), lng=round(k["lng"], 4),
                          adm4=k["adm4"], desa=k["desa"], cadangan=k["cadangan"], biaya=sbm["tarif"][k["kode"][:2]],
                          atraksi=None if a is None else len(a), rating=float(r["rating"]) if r else None))
    tulis("kota.json", dict(
        provinsi=provinsi, kota=baris,
        sumber=dict(wilayah="Kepmendagri 300.2.2-2430/2025 via github.com/cahyadsn/wilayah",
                    atraksi=f"Overture Maps Places, rilis {RILIS[:10]}", atraksi_tanggal=RILIS[:10],
                    biaya=sbm["sumber"], biaya_tanggal=sbm["ditetapkan"])))
    # [nama, lintang, bujur], paling banyak 30 tempat per daerah agar berkas tetap ringan
    tulis("atraksi.json", {k: [[c[1], round(c[4], 5), round(c[3], 5)] for c in v[:30]] for k, v in atraksi.items() if v})
    garis = []
    for p in sorted(provinsi):
        g = shapely.union_all([k["_geo"] for k in kota if k["kode"][:2] == p and k["_geo"] is not None])
        g = shapely.make_valid(shapely.simplify(shapely.buffer(g, .005), .03))
        for b in shapely.get_parts(g):
            if b.geom_type == "Polygon" and b.area > .003:
                garis.append([p, [[round(a, 2), round(c, 2)] for a, c in b.exterior.coords]])
    tulis("peta.json", garis)

    for k in kota:
        if k["_geo"] is None:
            print("batas tidak ditemukan:", k["kode"], k["nama"])
        elif k["luas"] and abs(math.log(k["_luas"] / k["luas"])) > .7:
            print("luas berbeda jauh:", k["nama"], "->", k["_batas"], round(k["luas"]), round(k["_luas"]))
        if not k["adm4_cocok"]:
            print("desa perkiraan:", k["nama"], k["ibukota"], "->", k["adm4"], k["desa"])
    n = [b["atraksi"] for b in baris if b["atraksi"] is not None]
    print("atraksi total", sum(n), "| daerah bernilai 0:", n.count(0))


if __name__ == "__main__":
    sys.exit(main())
