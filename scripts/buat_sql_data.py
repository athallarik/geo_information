"""Buat sql/02_data.sql (INSERT semua layer) dari public/data.

Pemakaian (dari folder proyek):
    python scripts/buat_sql_data.py
    psql -d sig_persampahan -f sql/01_schema.sql
    psql -d sig_persampahan -f sql/02_data.sql

Tidak butuh library tambahan: geometri dimasukkan lewat ST_GeomFromGeoJSON.
Alternatif tanpa skrip ini: ogr2ogr -f PostgreSQL PG:"dbname=sig_persampahan" file.geojson
(lalu salin kolom ke tabel di 01_schema.sql).
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / 'public' / 'data'
OUT = ROOT / 'sql' / '02_data.sql'


def q(v):
    if v is None or (isinstance(v, str) and v.strip() == ''):
        return 'NULL'
    if isinstance(v, bool):
        return 'TRUE' if v else 'FALSE'
    if isinstance(v, (int, float)):
        return repr(v)
    return "'" + str(v).replace("'", "''") + "'"


def geom(g, multi=False):
    s = "ST_SetSRID(ST_Force2D(ST_GeomFromGeoJSON(" + q(json.dumps(g, separators=(',', ':'))) + ")), 4326)"
    return f'ST_Multi({s})' if multi else s


def feats(name):
    return json.loads((DATA / f'{name}.geojson').read_text(encoding='utf-8'))['features']


def tabel(name):
    return json.loads((DATA / 'tabel' / f'{name}.json').read_text(encoding='utf-8'))


lines = ['-- Dibuat otomatis oleh scripts/buat_sql_data.py. Jalankan setelah 01_schema.sql.', 'BEGIN;', '']


def insert(table, cols, rows):
    lines.append(f'-- {table}: {len(rows)} baris')
    for r in rows:
        lines.append(f"INSERT INTO {table} ({', '.join(cols)}) VALUES ({', '.join(r)});")
    lines.append('')


# 1. kecamatan
insert('kecamatan', ['nama', 'total', 'j_tps', 'j_banksmp', 'j_liar', 'j_bakar', 'k_baik', 'k_sedang', 'k_buruk',
                     'v_sedikit', 'v_sedang', 'v_banyak', 'luas_km2', 'geom'],
       [[q(p[k]) for k in ['Kecamatan', 'Total', 'J_TPS', 'J_BankSmp', 'J_Liar', 'J_Bakar', 'K_Baik', 'K_Sedang',
                           'K_Buruk', 'V_Sedikit', 'V_Sedang', 'V_Banyak', 'Luas_km2']] + [geom(f['geometry'], True)]
        for f in feats('jumlah_titik_kecamatan') for p in [f['properties']]])

# 2. titik (atribut lengkap dari titik_webgis + waktu survei dari titik_persampahan)
waktu = {f['properties']['Kode']: f['properties'].get('Waktu') for f in feats('titik_persampahan')}
insert('titik_persampahan', ['kode', 'jenis', 'nama_lokasi', 'kondisi', 'volume', 'keterangan', 'foto', 'waktu_survei',
                             'kecamatan', 'jarak_batas_kec_m', 'jalur_terdekat', 'jarak_jalur_m', 'cek_data', 'geom'],
       [[q(p['Kode']), q(p['Jenis']), q(p.get('Nama_Lok')), q(p['Kondisi']), q(p['Volume']), q(p.get('Keterangan')),
         q(p.get('Foto_File')), q(waktu.get(p['Kode'])), q(p.get('Kecamatan')), q(p.get('Jarak_Batas_Kec_m')),
         q(None if p.get('Jalur_Terdekat') in (None, '-') else p['Jalur_Terdekat']), q(p.get('Jarak_Jalur_m')),
         q(p.get('Cek_Data')), geom(f['geometry'])]
        for f in feats('titik_webgis') for p in [f['properties']]])

# 3. jalur
insert('jalur_persampahan', ['kode', 'nama', 'jenis', 'kondisi', 'volume', 'keterangan', 'foto', 'panjang_m',
                             'titik_terkait', 'jln_rata_m', 'jln_maks_m', 'cek_jalan', 'geom'],
       [[q(p[k]) for k in ['Kode', 'Nama', 'Jenis', 'Kondisi', 'Volume', 'Ket', 'Foto', 'Panjang_m', 'Ttk_Terkai',
                           'Jln_Rata', 'Jln_Maks', 'Cek_Jalan']] + [geom(f['geometry'])]
        for f in feats('jalur_survei') for p in [f['properties']]])

# 4. kawasan
insert('kawasan_survei', ['kode', 'nama', 'jenis', 'kondisi', 'keterangan', 'foto', 'luas_m2', 'geom'],
       [[q(p[k]) for k in ['Kode', 'Nama', 'Jenis', 'Kondisi', 'Ket', 'Foto', 'Luas_m2']] + [geom(f['geometry'])]
        for f in feats('kawasan_survei') for p in [f['properties']]])

# 5. buffer
insert('buffer_titik', ['kode', 'jenis', 'kondisi', 'volume', 'radius_m', 'luas_m2', 'n_titik_lain', 'titik_lain', 'geom'],
       [[q(p[k]) for k in ['Kode', 'Jenis', 'Kondisi', 'Volume', 'Radius_m', 'Luas_m2', 'N_Ttk_Lain', 'Ttk_Lain']] + [geom(f['geometry'])]
        for f in feats('buffer_titik_100m') for p in [f['properties']]])
insert('buffer_jalur', ['kode', 'nama', 'kondisi', 'volume', 'titik_terkait', 'radius_m', 'luas_m2', 'geom'],
       [[q(p[k]) for k in ['Kode', 'Nama', 'Kondisi', 'Volume', 'Ttk_Terkai', 'Radius_m', 'Luas_m2']] + [geom(f['geometry'])]
        for f in feats('buffer_jalur_buruk_50m') for p in [f['properties']]])

# 6. cluster DBSCAN
insert('cluster_persampahan', ['kode', 'cluster_id', 'status', 'n_anggota', 'eps_m', 'minpts', 'geom'],
       [[q(p[k]) for k in ['Kode', 'Cluster_ID', 'Status', 'N_Anggota', 'Eps_m', 'MinPts']] + [geom(f['geometry'])]
        for f in feats('cluster_dbscan') for p in [f['properties']]])

# 7. near: garis (geometri) + atribut dari tabel near_titik_terdekat.csv
near_attr = {r['ID_Asal']: r for r in tabel('near_titik_terdekat')}
rows = []
for f in feats('near_garis_terdekat'):
    p = f['properties']
    a = near_attr.get(p['ID_Asal'], {})
    rows.append([q(p['ID_Asal']), q(a.get('Jenis_Asal')), q(p['ID_Dekat']), q(a.get('Jns_Dekat')),
                 q(a.get('Jarak_m', p['Jarak_m'])), q(a.get('Timbal_Blk')), geom(f['geometry'])])
insert('near_persampahan', ['id_asal', 'jenis_asal', 'id_dekat', 'jenis_dekat', 'jarak_m', 'timbal_balik', 'geom'], rows)

# 8. union & intersect
insert('union_buffer', ['id_zona', 'sumber', 'kode_titik', 'kode_jalur', 'n_titik', 'n_jalur', 'luas_m2', 'geom'],
       [[q(p[k]) for k in ['ID_Zona', 'Sumber', 'Kode_Titik', 'Kode_Jalur', 'N_Titik', 'N_Jalur', 'Luas_m2']] + [geom(f['geometry'])]
        for f in feats('union_buffer') for p in [f['properties']]])
insert('intersect_kawasan_buffer', ['kode_kws', 'nama_kws', 'jenis_kws', 'id_zona', 'sumber', 'kode_titik', 'kode_jalur', 'luas_m2', 'geom'],
       [[q(p[k]) for k in ['Kode_Kws', 'Nama_Kws', 'Jenis_Kws', 'ID_Zona', 'Sumber', 'Kode_Titik', 'Kode_Jalur', 'Luas_m2']] + [geom(f['geometry'])]
        for f in feats('intersect_kawasan_buffer') for p in [f['properties']]])

# 9. tabel pendukung
insert('kawasan_x_buffer', ['kode_kws', 'nama', 'luas_kws_m2', 'beririsan', 'luas_irisan_m2', 'persen_irisan',
                            'buffer_titik', 'buffer_jalur', 'titik_di_dalam'],
       [[q(r[k]) for k in ['Kode_Kws', 'Nama', 'Luas_Kws_m2', 'Beririsan', 'Luas_Irisan_m2', 'Persen_Irisan',
                           'Buffer_Titik', 'Buffer_Jalur', 'Titik_di_Dalam']] for r in tabel('kawasan_x_buffer')])
insert('relasi_jalur_titik', ['kode_jalur', 'kode_titik', 'jarak_m', 'status', 'catatan'],
       [[q(r[k]) for k in ['Kode_Jalur', 'Kode_Titik', 'Jarak_m', 'Status', 'Catatan']] for r in tabel('relasi_jalur_titik')])
insert('cek_jalur_vs_jalan', ['kode_jalur', 'panjang_m', 'jarak_rata_m', 'jarak_maks_m', 'hasil'],
       [[q(r[k]) for k in ['Kode_Jalur', 'Panjang_m', 'Jarak_Rata_m', 'Jarak_Maks_m', 'Hasil']] for r in tabel('cek_jalur_vs_jalan')])

lines.append('COMMIT;')
OUT.write_text('\n'.join(lines) + '\n', encoding='utf-8')
print('Ditulis', OUT, f'({OUT.stat().st_size // 1024} KB)')
