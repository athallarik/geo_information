"""Salin layer GeoJSON dan tabel CSV hasil analisis ke public/data.

Pemakaian:
    python scripts/siapkan_data.py "D:/path/Hasil_SIG_Persampahan_Pekanbaru"
"""
import csv
import json
import shutil
import sys
from pathlib import Path

SRC = Path(sys.argv[1] if len(sys.argv) > 1 else 'Hasil_SIG_Persampahan_Pekanbaru')
OUT = Path(__file__).resolve().parent.parent / 'public' / 'data'
(OUT / 'tabel').mkdir(parents=True, exist_ok=True)

for f in sorted((SRC / '07_GeoJSON_WebGIS').glob('*.geojson')):
    shutil.copyfile(f, OUT / f.name)
    print('layer ', f.name)

# Foto survei (P01-P30, A01-A05, L01-L05) -> public/foto
FOTO = OUT.parent / 'foto'
FOTO.mkdir(exist_ok=True)
for f in sorted((SRC / '07_GeoJSON_WebGIS' / 'images').glob('*')):
    if f.suffix.lower() in ('.jpg', '.jpeg', '.png'):
        shutil.copyfile(f, FOTO / f.name)
print('foto  ', len(list(FOTO.glob('*.*'))), 'file')


def num(v):
    try:
        x = float(v)
        return int(x) if x.is_integer() and '.' not in v else x
    except (TypeError, ValueError):
        return v


TABEL = {
    'near_titik_terdekat': SRC / '05_Near' / 'near_titik_terdekat.csv',
    **{p.stem: p for p in sorted((SRC / '06_Tabel').glob('*.csv'))},
}
for name, path in TABEL.items():
    with open(path, encoding='utf-8-sig', newline='') as fh:
        rows = [{k: num(v) for k, v in r.items()} for r in csv.DictReader(fh)]
    (OUT / 'tabel' / f'{name}.json').write_text(json.dumps(rows, ensure_ascii=False, indent=1), encoding='utf-8')
    print('tabel ', name, len(rows))
