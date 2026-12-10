# WebGIS SIG Persampahan Kota Pekanbaru

WebGIS (Vite + OpenLayers 10) untuk tugas SIG Kelompok 7, Politeknik Caltex Riau.
Judul: *Sistem Informasi Geografis Pemetaan Persebaran dan Zona Pengaruh Persampahan di Kota Pekanbaru*.

## Menjalankan

```bash
npm install
npm run dev        # buka http://localhost:5173
npm run build      # hasil di folder dist/
```

## Halaman

| Menu | Isi |
|---|---|
| Home | Judul, deskripsi, tujuan pemetaan, info data survei, fitur, tombol **Jelajahi Peta** |
| Peta Persebaran | Basemap OSM / satelit, 10 layer (on/off, transparansi, zoom), filter checkbox/listbox, legenda, pencarian kode/nama, panel **Detail Informasi Spasial**, **titik terdekat** (tabel Near), **spatial query** radius |
| Dashboard Statistik | KPI per jenis, kondisi, volume, per kecamatan, per cluster, jalur, tabel 30 titik |
| Hasil Analisis Spasial | Buffer, union, intersect, DBSCAN, near, point in polygon kecamatan, relasi jalur–titik (tombol *Lihat di peta*, unduh CSV tabel Near dan cluster) |
| Tentang dan Metodologi | Parameter analisis, sumber data, daftar layer, PostGIS, teknologi, keterbatasan |

## Struktur

```
index.html          kerangka 5 halaman + navigasi
main.js             data, peta, style layer, filter, detail, near, router
pages.js            Home, Dashboard, Hasil Analisis, Tentang
config.js           warna, ikon, daftar 10 layer, label atribut
icons.js            ikon SVG + pin marker
style.css           tampilan
public/data/        10 GeoJSON (EPSG:4326) + tabel/*.json (dari CSV)
public/foto/        40 foto survei (P01–P30, A01–A05, L01–L05)
scripts/siapkan_data.py   salin GeoJSON, CSV, dan foto dari folder Hasil_SIG_Persampahan_Pekanbaru
scripts/buat_sql_data.py  buat sql/02_data.sql dari public/data
sql/01_schema.sql   skema PostGIS (tabel, indeks spasial, view API)
sql/02_data.sql     data semua layer (INSERT)
server/server.js    API GeoJSON dari PostGIS
```

## Memperbarui data

Kalau hasil analisis diperbarui, jalankan:

```bash
python scripts/siapkan_data.py "D:/lokasi/Hasil_SIG_Persampahan_Pekanbaru"
python scripts/buat_sql_data.py      # kalau memakai PostGIS
```

## PostgreSQL + PostGIS

1. Pasang PostgreSQL dan PostGIS (Windows: *Application Stack Builder > Spatial Extensions > PostGIS*).
2. Buat database dan isi data:
   ```bash
   createdb -U postgres sig_persampahan
   psql -U postgres -d sig_persampahan -f sql/01_schema.sql
   psql -U postgres -d sig_persampahan -f sql/02_data.sql
   ```
3. Jalankan API (perlu `npm install pg`):
   ```bash
   # PowerShell
   $env:PGUSER="postgres"; $env:PGPASSWORD="passwordmu"; $env:PGDATABASE="sig_persampahan"; npm run api
   ```
4. Salin `.env.example` menjadi `.env` (isi `VITE_API_URL=/api`), lalu `npm run dev`.
   WebGIS sekarang mengambil data dari PostGIS. Hapus `.env` untuk kembali ke GeoJSON statis.

Tabel: `titik_persampahan`, `jalur_persampahan`, `kawasan_survei`, `buffer_titik`, `buffer_jalur`,
`cluster_persampahan`, `near_persampahan`, `kecamatan`, plus `union_buffer`, `intersect_kawasan_buffer`,
`kawasan_x_buffer`, `relasi_jalur_titik`, `cek_jalur_vs_jalan`.

Endpoint API:

- `GET /api/geojson/<tabel>` → FeatureCollection (view `api_<tabel>`, nama kolom sama dengan atribut GeoJSON)
- `GET /api/tabel/near_titik_terdekat` (juga `jumlah_titik_kecamatan`, `kawasan_x_buffer`, `relasi_jalur_titik`, `cek_jalur_vs_jalan`)
- `GET /api/near/P21` → titik terdekat dari tabel Near

Contoh query di pgAdmin:

```sql
-- titik terdekat P21 (dari tabel near, tidak dihitung ulang)
SELECT * FROM near_persampahan WHERE id_asal = 'P21';
-- cek ulang jarak near dalam meter (UTM 47N)
SELECT n.id_asal, n.id_dekat, n.jarak_m,
       ST_Distance(ST_Transform(a.geom, 32647), ST_Transform(b.geom, 32647)) AS cek_m
FROM near_persampahan n
JOIN titik_persampahan a ON a.kode = n.id_asal
JOIN titik_persampahan b ON b.kode = n.id_dekat;
-- point in polygon kecamatan
SELECT k.nama, count(t.kode) FROM kecamatan k
LEFT JOIN titik_persampahan t ON ST_Within(t.geom, k.geom) GROUP BY k.nama ORDER BY 2 DESC;
```

## Catatan

- Jarak near = garis lurus. Buffer, union, dan intersect = zona kedekatan, bukan zona tercemar.
- Analisis administrasi dibatasi pada 12 kecamatan (batas RBI 1:50.000). Tidak ada analisis kelurahan.
- Pencarian hanya berdasarkan kode atau nama dari data (mis. P21, Ramayana), tanpa geocoding alamat.
- Spatial query menghitung jarak garis lurus di browser dan mengikuti filter yang aktif.
