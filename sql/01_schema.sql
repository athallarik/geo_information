-- =====================================================================
-- SIG Persampahan Kota Pekanbaru – skema PostgreSQL + PostGIS
-- Jalankan:  psql -d sig_persampahan -f sql/01_schema.sql
-- Geometri disimpan dalam WGS 84 (EPSG:4326), sama dengan GeoJSON WebGIS.
-- Untuk hitungan meter pakai ST_Transform(geom, 32647) (UTM 47N).
-- =====================================================================
CREATE EXTENSION IF NOT EXISTS postgis;

DROP VIEW IF EXISTS api_titik_persampahan, api_jalur_persampahan, api_kawasan_survei, api_buffer_titik,
  api_buffer_jalur, api_cluster_persampahan, api_near_persampahan, api_kecamatan, api_union_buffer,
  api_intersect_kawasan_buffer, api_tabel_near_titik_terdekat, api_tabel_jumlah_titik_kecamatan,
  api_tabel_kawasan_x_buffer, api_tabel_relasi_jalur_titik, api_tabel_cek_jalur_vs_jalan CASCADE;
DROP TABLE IF EXISTS intersect_kawasan_buffer, union_buffer, near_persampahan, cluster_persampahan,
  buffer_jalur, buffer_titik, kawasan_x_buffer, relasi_jalur_titik, cek_jalur_vs_jalan,
  titik_persampahan, jalur_persampahan, kawasan_survei, kecamatan CASCADE;

-- ---------------------------------------------------------------------
-- 1. Data dasar
-- ---------------------------------------------------------------------
CREATE TABLE kecamatan (
  nama        varchar(40) PRIMARY KEY,          -- mis. SENAPELAN (RBI 1:50.000)
  total       integer NOT NULL DEFAULT 0,       -- hasil point in polygon
  j_tps       integer NOT NULL DEFAULT 0,
  j_banksmp   integer NOT NULL DEFAULT 0,
  j_liar      integer NOT NULL DEFAULT 0,
  j_bakar     integer NOT NULL DEFAULT 0,
  k_baik      integer NOT NULL DEFAULT 0,
  k_sedang    integer NOT NULL DEFAULT 0,
  k_buruk     integer NOT NULL DEFAULT 0,
  v_sedikit   integer NOT NULL DEFAULT 0,
  v_sedang    integer NOT NULL DEFAULT 0,
  v_banyak    integer NOT NULL DEFAULT 0,
  luas_km2    numeric(10,2),
  geom        geometry(MultiPolygon, 4326) NOT NULL
);

CREATE TABLE titik_persampahan (
  kode               varchar(5) PRIMARY KEY,     -- P01..P30
  jenis              varchar(40) NOT NULL CHECK (jenis IN ('TPS','Bank Sampah','Pembuangan Sampah Liar','Tempat Pembakaran Sampah')),
  nama_lokasi        text,
  kondisi            varchar(10) NOT NULL CHECK (kondisi IN ('Baik','Sedang','Buruk')),
  volume             varchar(10) NOT NULL CHECK (volume IN ('Sedikit','Sedang','Banyak')),
  keterangan         text,
  foto               text,                       -- nama file di public/foto
  waktu_survei       timestamptz,
  kecamatan          varchar(40) REFERENCES kecamatan(nama),
  jarak_batas_kec_m  numeric(10,1),
  jalur_terdekat     varchar(5),
  jarak_jalur_m      numeric(10,1),
  cek_data           text,                       -- catatan pemeriksaan data
  geom               geometry(Point, 4326) NOT NULL
);

CREATE TABLE jalur_persampahan (
  kode           varchar(5) PRIMARY KEY,         -- L01..L05
  nama           text NOT NULL,
  jenis          text,
  kondisi        varchar(10) NOT NULL CHECK (kondisi IN ('Baik','Sedang','Buruk')),
  volume         varchar(10) CHECK (volume IN ('Sedikit','Sedang','Banyak')),
  keterangan     text,
  foto           text,
  panjang_m      numeric(10,2),
  titik_terkait  varchar(40),
  jln_rata_m     numeric(10,1),                  -- selisih rata-rata dgn jalan RBI
  jln_maks_m     numeric(10,1),
  cek_jalan      varchar(20),
  geom           geometry(LineString, 4326) NOT NULL
);

CREATE TABLE kawasan_survei (
  kode        varchar(5) PRIMARY KEY,            -- A01..A05
  nama        text NOT NULL,
  jenis       text,
  kondisi     varchar(10),
  keterangan  text,
  foto        text,
  luas_m2     numeric(12,2),
  geom        geometry(Polygon, 4326) NOT NULL
);

-- ---------------------------------------------------------------------
-- 2. Hasil analisis
-- ---------------------------------------------------------------------
CREATE TABLE buffer_titik (
  kode          varchar(5) PRIMARY KEY REFERENCES titik_persampahan(kode) ON DELETE CASCADE,
  jenis         varchar(40),
  kondisi       varchar(10),
  volume        varchar(10),
  radius_m      numeric(6,1) NOT NULL DEFAULT 100,
  luas_m2       numeric(12,2),
  n_titik_lain  integer NOT NULL DEFAULT 0,      -- titik lain dalam radius
  titik_lain    text,
  geom          geometry(Polygon, 4326) NOT NULL
);

CREATE TABLE buffer_jalur (
  kode           varchar(5) PRIMARY KEY REFERENCES jalur_persampahan(kode) ON DELETE CASCADE,
  nama           text,
  kondisi        varchar(10),
  volume         varchar(10),
  titik_terkait  varchar(40),
  radius_m       numeric(6,1) NOT NULL DEFAULT 50,
  luas_m2        numeric(12,2),
  geom           geometry(Polygon, 4326) NOT NULL
);

CREATE TABLE cluster_persampahan (
  kode        varchar(5) PRIMARY KEY REFERENCES titik_persampahan(kode) ON DELETE CASCADE,
  cluster_id  integer NOT NULL,                  -- -1 = noise
  status      varchar(10) NOT NULL,              -- Cluster / Noise
  n_anggota   integer NOT NULL DEFAULT 0,
  eps_m       numeric(8,1) NOT NULL DEFAULT 500,
  minpts      integer NOT NULL DEFAULT 2,
  geom        geometry(Point, 4326) NOT NULL
);

CREATE TABLE near_persampahan (
  id_asal       varchar(5) PRIMARY KEY REFERENCES titik_persampahan(kode) ON DELETE CASCADE,
  jenis_asal    varchar(40),
  id_dekat      varchar(5) NOT NULL REFERENCES titik_persampahan(kode),
  jenis_dekat   varchar(40),
  jarak_m       numeric(10,2) NOT NULL,          -- jarak garis lurus (planar, UTM 47N)
  timbal_balik  varchar(5),
  geom          geometry(LineString, 4326) NOT NULL
);

CREATE TABLE union_buffer (
  id_zona     integer PRIMARY KEY,
  sumber      varchar(20) NOT NULL CHECK (sumber IN ('Titik','Jalur','Titik+Jalur')),
  kode_titik  text,
  kode_jalur  text,
  n_titik     integer,
  n_jalur     integer,
  luas_m2     numeric(12,2),
  geom        geometry(Polygon, 4326) NOT NULL
);

CREATE TABLE intersect_kawasan_buffer (
  id          serial PRIMARY KEY,
  kode_kws    varchar(5) NOT NULL REFERENCES kawasan_survei(kode) ON DELETE CASCADE,
  nama_kws    text,
  jenis_kws   text,
  id_zona     integer REFERENCES union_buffer(id_zona),
  sumber      varchar(20),
  kode_titik  text,
  kode_jalur  text,
  luas_m2     numeric(12,2),
  geom        geometry(Polygon, 4326) NOT NULL
);

-- Tabel atribut pendukung (tanpa geometri)
CREATE TABLE kawasan_x_buffer (
  kode_kws        varchar(5) PRIMARY KEY REFERENCES kawasan_survei(kode),
  nama            text,
  luas_kws_m2     numeric(12,1),
  beririsan       varchar(5),
  luas_irisan_m2  numeric(12,1),
  persen_irisan   numeric(5,1),
  buffer_titik    text,
  buffer_jalur    text,
  titik_di_dalam  text
);
CREATE TABLE relasi_jalur_titik (
  kode_jalur  varchar(5) REFERENCES jalur_persampahan(kode),
  kode_titik  varchar(5) REFERENCES titik_persampahan(kode),
  jarak_m     numeric(10,1),
  status      text,
  catatan     text,
  PRIMARY KEY (kode_jalur, kode_titik)
);
CREATE TABLE cek_jalur_vs_jalan (
  kode_jalur    varchar(5) PRIMARY KEY REFERENCES jalur_persampahan(kode),
  panjang_m     numeric(10,1),
  jarak_rata_m  numeric(10,1),
  jarak_maks_m  numeric(10,1),
  hasil         text
);

-- Indeks spasial
CREATE INDEX ON kecamatan USING gist (geom);
CREATE INDEX ON titik_persampahan USING gist (geom);
CREATE INDEX ON jalur_persampahan USING gist (geom);
CREATE INDEX ON kawasan_survei USING gist (geom);
CREATE INDEX ON buffer_titik USING gist (geom);
CREATE INDEX ON buffer_jalur USING gist (geom);
CREATE INDEX ON cluster_persampahan USING gist (geom);
CREATE INDEX ON near_persampahan USING gist (geom);
CREATE INDEX ON union_buffer USING gist (geom);
CREATE INDEX ON intersect_kawasan_buffer USING gist (geom);

-- =====================================================================
-- 3. View untuk API GeoJSON. Nama kolom disamakan dengan atribut GeoJSON
--    yang dipakai WebGIS, jadi frontend tidak perlu diubah.
-- =====================================================================
CREATE VIEW api_titik_persampahan AS
SELECT t.kode AS "Kode", t.jenis AS "Jenis", t.nama_lokasi AS "Nama_Lok", t.kondisi AS "Kondisi",
       t.volume AS "Volume", t.keterangan AS "Keterangan", t.foto AS "Foto_File", t.waktu_survei AS "Waktu",
       t.cek_data AS "Cek_Data", t.jalur_terdekat AS "Jalur_Terdekat", t.jarak_jalur_m::float AS "Jarak_Jalur_m",
       t.kecamatan AS "Kecamatan", t.jarak_batas_kec_m::float AS "Jarak_Batas_Kec_m",
       c.cluster_id AS "Cluster_ID", c.status AS "Status", c.n_anggota AS "N_Anggota",
       n.id_dekat AS "Titik_Terdekat", n.jenis_dekat AS "Jenis_Terdekat", n.jarak_m::float AS "Jarak_Terdekat_m",
       n.timbal_balik AS "Timbal_Blk", b.n_titik_lain AS "N_Titik_100m", b.titik_lain AS "Titik_100m",
       t.geom
FROM titik_persampahan t
LEFT JOIN cluster_persampahan c ON c.kode = t.kode
LEFT JOIN near_persampahan n ON n.id_asal = t.kode
LEFT JOIN buffer_titik b ON b.kode = t.kode;

CREATE VIEW api_jalur_persampahan AS
SELECT kode AS "Kode", nama AS "Nama", jenis AS "Jenis", kondisi AS "Kondisi", volume AS "Volume",
       keterangan AS "Ket", foto AS "Foto", panjang_m::float AS "Panjang_m", titik_terkait AS "Ttk_Terkai",
       jln_rata_m::float AS "Jln_Rata", jln_maks_m::float AS "Jln_Maks", cek_jalan AS "Cek_Jalan", geom
FROM jalur_persampahan;

CREATE VIEW api_kawasan_survei AS
SELECT kode AS "Kode", nama AS "Nama", jenis AS "Jenis", kondisi AS "Kondisi", keterangan AS "Ket",
       foto AS "Foto", luas_m2::float AS "Luas_m2", geom
FROM kawasan_survei;

CREATE VIEW api_buffer_titik AS
SELECT kode AS "Kode", jenis AS "Jenis", kondisi AS "Kondisi", volume AS "Volume", radius_m::float AS "Radius_m",
       luas_m2::float AS "Luas_m2", n_titik_lain AS "N_Ttk_Lain", titik_lain AS "Ttk_Lain", geom
FROM buffer_titik;

CREATE VIEW api_buffer_jalur AS
SELECT kode AS "Kode", nama AS "Nama", kondisi AS "Kondisi", volume AS "Volume", titik_terkait AS "Ttk_Terkai",
       radius_m::float AS "Radius_m", luas_m2::float AS "Luas_m2", geom
FROM buffer_jalur;

CREATE VIEW api_cluster_persampahan AS
SELECT c.kode AS "Kode", t.jenis AS "Jenis", t.kondisi AS "Kondisi", t.volume AS "Volume",
       c.cluster_id AS "Cluster_ID", c.status AS "Status", c.n_anggota AS "N_Anggota",
       c.eps_m::float AS "Eps_m", c.minpts AS "MinPts", c.geom
FROM cluster_persampahan c JOIN titik_persampahan t USING (kode);

CREATE VIEW api_near_persampahan AS
SELECT id_asal AS "ID_Asal", id_dekat AS "ID_Dekat", jarak_m::float AS "Jarak_m", geom
FROM near_persampahan;

CREATE VIEW api_kecamatan AS
SELECT nama AS "Kecamatan", total AS "Total", j_tps AS "J_TPS", j_banksmp AS "J_BankSmp", j_liar AS "J_Liar",
       j_bakar AS "J_Bakar", k_baik AS "K_Baik", k_sedang AS "K_Sedang", k_buruk AS "K_Buruk",
       v_sedikit AS "V_Sedikit", v_sedang AS "V_Sedang", v_banyak AS "V_Banyak", luas_km2::float AS "Luas_km2", geom
FROM kecamatan;

CREATE VIEW api_union_buffer AS
SELECT id_zona AS "ID_Zona", sumber AS "Sumber", kode_titik AS "Kode_Titik", kode_jalur AS "Kode_Jalur",
       n_titik AS "N_Titik", n_jalur AS "N_Jalur", luas_m2::float AS "Luas_m2", geom
FROM union_buffer;

CREATE VIEW api_intersect_kawasan_buffer AS
SELECT kode_kws AS "Kode_Kws", nama_kws AS "Nama_Kws", jenis_kws AS "Jenis_Kws", id_zona AS "ID_Zona",
       sumber AS "Sumber", kode_titik AS "Kode_Titik", kode_jalur AS "Kode_Jalur", luas_m2::float AS "Luas_m2", geom
FROM intersect_kawasan_buffer;

-- View tabel (tanpa geometri) untuk endpoint /api/tabel/<nama>
CREATE VIEW api_tabel_near_titik_terdekat AS
SELECT id_asal AS "ID_Asal", jenis_asal AS "Jenis_Asal", id_dekat AS "ID_Dekat", jenis_dekat AS "Jns_Dekat",
       jarak_m::float AS "Jarak_m", timbal_balik AS "Timbal_Blk"
FROM near_persampahan ORDER BY id_asal;

CREATE VIEW api_tabel_jumlah_titik_kecamatan AS
SELECT "Kecamatan", "Total", "J_TPS", "J_BankSmp", "J_Liar", "J_Bakar", "K_Baik", "K_Sedang", "K_Buruk",
       "V_Sedikit", "V_Sedang", "V_Banyak", "Luas_km2"
FROM api_kecamatan ORDER BY "Total" DESC;

CREATE VIEW api_tabel_kawasan_x_buffer AS
SELECT kode_kws AS "Kode_Kws", nama AS "Nama", luas_kws_m2::float AS "Luas_Kws_m2", beririsan AS "Beririsan",
       luas_irisan_m2::float AS "Luas_Irisan_m2", persen_irisan::float AS "Persen_Irisan",
       buffer_titik AS "Buffer_Titik", buffer_jalur AS "Buffer_Jalur", titik_di_dalam AS "Titik_di_Dalam"
FROM kawasan_x_buffer ORDER BY kode_kws;

CREATE VIEW api_tabel_relasi_jalur_titik AS
SELECT kode_jalur AS "Kode_Jalur", kode_titik AS "Kode_Titik", jarak_m::float AS "Jarak_m",
       status AS "Status", catatan AS "Catatan"
FROM relasi_jalur_titik ORDER BY kode_jalur, jarak_m;

CREATE VIEW api_tabel_cek_jalur_vs_jalan AS
SELECT kode_jalur AS "Kode_Jalur", panjang_m::float AS "Panjang_m", jarak_rata_m::float AS "Jarak_Rata_m",
       jarak_maks_m::float AS "Jarak_Maks_m", hasil AS "Hasil"
FROM cek_jalur_vs_jalan ORDER BY kode_jalur;

-- Contoh: GeoJSON FeatureCollection langsung dari SQL
-- SELECT json_build_object('type','FeatureCollection',
--          'features', json_agg(ST_AsGeoJSON(v.*)::json)) FROM api_titik_persampahan v;
