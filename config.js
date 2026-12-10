/* =====================================================================
 * Konfigurasi: warna, ikon, daftar layer, dan label atribut
 * ===================================================================== */

export const JENIS = {
  /* Palet kategori divalidasi aman buta warna (CVD ΔE ≥ 13) */
  'TPS': {color: '#2a62a8', icon: 'trash', short: 'TPS'},
  'Bank Sampah': {color: '#2f9e86', icon: 'leaf', short: 'Bank Sampah'},
  'Pembuangan Sampah Liar': {color: '#7b3a96', icon: 'alert', short: 'Pembuangan Liar'},
  'Tempat Pembakaran Sampah': {color: '#cf7a10', icon: 'flame', short: 'Pembakaran'},
};
export const KONDISI = {
  'Baik': {color: '#3d8b3d', icon: 'shield'},
  'Sedang': {color: '#d19a0a', icon: 'gauge'},
  'Buruk': {color: '#c0392b', icon: 'octagon'},
};
/* Volume: satu hue (amber → cokelat tua), terang → gelap */
export const VOLUME = {
  'Sedikit': {color: '#e8c36a', scale: 0.72},
  'Sedang': {color: '#c47f1a', scale: 0.86},
  'Banyak': {color: '#7a3d0c', scale: 1.0},
};
/* Warna cluster DBSCAN (urutan tetap per Cluster_ID); noise = abu-abu */
export const CLUSTER_COLORS = ['#7c3aed', '#0891b2', '#db2777', '#65a30d', '#a16207'];
export const NOISE_COLOR = '#94a3b8';
export const clusterColor = (id) => (id < 0 ? NOISE_COLOR : CLUSTER_COLORS[id % CLUSTER_COLORS.length]);
export const clusterName = (id) => (id < 0 ? 'Noise' : `Cluster ${id}`);

/* Union / intersect: warna menurut sumber buffer */
export const SUMBER = {
  'Titik': {color: '#14b8a6', label: 'Buffer titik saja'},
  'Jalur': {color: '#8b5cf6', label: 'Buffer jalur saja'},
  'Titik+Jalur': {color: '#e11d48', label: 'Titik + jalur (tumpang tindih)'},
};

/* Choropleth kecamatan (jumlah titik) – satu hue, terang → gelap */
export const CHORO = [
  {min: 0, max: 0, color: '#eef1ec', label: '0 titik'},
  {min: 1, max: 2, color: '#b9d6c3', label: '1–2 titik'},
  {min: 3, max: 5, color: '#5f9f7c', label: '3–5 titik'},
  {min: 6, max: 99, color: '#0e5a43', label: '6–10 titik'},
];
export const choroClass = (n) => CHORO.find((c) => n >= c.min && n <= c.max) || CHORO[0];

export const KEC_NAMA = {
  BUKITRAYA: 'Bukit Raya', LIMAPULUH: 'Limapuluh', MARPOYANDAMAI: 'Marpoyan Damai',
  PAYUNGSEKAKI: 'Payung Sekaki', PEKANBARUKOTA: 'Pekanbaru Kota', RUMBAI: 'Rumbai',
  RUMBAIPESISIR: 'Rumbai Pesisir', SAIL: 'Sail', SENAPELAN: 'Senapelan',
  SUKAJADI: 'Sukajadi', TAMPAN: 'Tampan', TENAYANRAYA: 'Tenayan Raya',
};
export const kecNama = (k) => KEC_NAMA[k] || k || '-';

/* ---------------------------------------------------------------------
 * 10 layer. file = nama GeoJSON di public/data, table = nama tabel PostGIS
 * (dipakai bila VITE_API_URL diisi). Urutan = urutan gambar (bawah → atas).
 * ------------------------------------------------------------------- */
export const LAYER_DEFS = [
  {id: 'kecamatan', file: 'jumlah_titik_kecamatan', table: 'kecamatan', group: 'wilayah', visible: true, icon: 'building',
    title: 'Batas kecamatan + jumlah titik', desc: 'Choropleth 12 kecamatan (RBI 1:50.000)'},
  {id: 'union', file: 'union_buffer', table: 'union_buffer', group: 'analisis', visible: false, icon: 'union',
    title: 'Union buffer', desc: '42 poligon, warna menurut sumber buffer'},
  {id: 'buffer_titik', file: 'buffer_titik_100m', table: 'buffer_titik', group: 'analisis', visible: false, icon: 'buffer',
    title: 'Buffer titik 100 m', desc: '30 zona kedekatan di sekitar titik'},
  {id: 'buffer_jalur', file: 'buffer_jalur_buruk_50m', table: 'buffer_jalur', group: 'analisis', visible: false, icon: 'route',
    title: 'Buffer jalur buruk 50 m', desc: 'L01 dan L03 (kondisi Buruk)'},
  {id: 'intersect', file: 'intersect_kawasan_buffer', table: 'intersect_kawasan_buffer', group: 'analisis', visible: false, icon: 'crosshair',
    title: 'Intersect kawasan × buffer', desc: 'Bagian kawasan di dalam zona buffer'},
  {id: 'kawasan', file: 'kawasan_survei', table: 'kawasan_survei', group: 'survei', visible: true, icon: 'hexagon',
    title: 'Kawasan survei', desc: 'A01–A05, poligon transparan'},
  {id: 'jalur', file: 'jalur_survei', table: 'jalur_persampahan', group: 'survei', visible: true, icon: 'truck',
    title: 'Jalur survei', desc: 'L01–L05, gaya garis menurut kondisi'},
  {id: 'near', file: 'near_garis_terdekat', table: 'near_persampahan', group: 'analisis', visible: false, icon: 'ruler',
    title: 'Near: garis terdekat', desc: 'Garis lurus ke titik terdekat + jarak'},
  {id: 'cluster', file: 'cluster_dbscan', table: 'cluster_persampahan', group: 'analisis', visible: false, icon: 'network',
    title: 'Cluster DBSCAN', desc: 'eps 500 m, minPts 2 (abu-abu = noise)'},
  {id: 'titik', file: 'titik_webgis', table: 'titik_persampahan', group: 'survei', visible: true, icon: 'pin',
    title: 'Titik persampahan', desc: '30 titik, ikon menurut jenis'},
];
export const ANALISIS_IDS = ['buffer_titik', 'buffer_jalur', 'union', 'intersect', 'cluster', 'near'];

/* Label kolom untuk tabel atribut */
export const FIELD_LABELS = {
  Kode: 'Kode', Jenis: 'Jenis', Nama_Lok: 'Nama lokasi', Nama: 'Nama', Kondisi: 'Kondisi', Volume: 'Volume',
  Keterangan: 'Keterangan', Ket: 'Keterangan', Waktu: 'Waktu survei', Kecamatan: 'Kecamatan',
  Jarak_Batas_Kec_m: 'Jarak ke batas kecamatan', Panjang_m: 'Panjang', Ttk_Terkai: 'Titik terkait',
  Jln_Rata: 'Selisih rata-rata dgn jalan RBI', Jln_Maks: 'Selisih maks. dgn jalan RBI', Cek_Jalan: 'Cek jaringan jalan',
  Luas_m2: 'Luas', Radius_m: 'Radius', N_Ttk_Lain: 'Titik lain ≤ 100 m', Ttk_Lain: 'Daftar titik lain',
  ID_Zona: 'ID zona', Sumber: 'Sumber buffer', Kode_Titik: 'Buffer titik', Kode_Jalur: 'Buffer jalur',
  N_Titik: 'Jumlah buffer titik', N_Jalur: 'Jumlah buffer jalur', Kode_Kws: 'Kode kawasan', Nama_Kws: 'Nama kawasan',
  Jenis_Kws: 'Jenis kawasan', Cluster_ID: 'Cluster ID', Status: 'Status', N_Anggota: 'Jumlah anggota',
  Eps_m: 'eps', MinPts: 'minPts', ID_Asal: 'Titik asal', ID_Dekat: 'Titik terdekat', Jarak_m: 'Jarak garis lurus',
  Total: 'Jumlah titik', J_TPS: 'TPS', J_BankSmp: 'Bank Sampah', J_Liar: 'Pembuangan liar', J_Bakar: 'Pembakaran',
  K_Baik: 'Kondisi Baik', K_Sedang: 'Kondisi Sedang', K_Buruk: 'Kondisi Buruk', V_Sedikit: 'Volume Sedikit',
  V_Sedang: 'Volume Sedang', V_Banyak: 'Volume Banyak', Luas_km2: 'Luas',
};
export const UNITS = {
  Luas_m2: ' m²', Radius_m: ' m', Panjang_m: ' m', Jln_Rata: ' m', Jln_Maks: ' m', Eps_m: ' m',
  Jarak_m: ' m', Luas_km2: ' km²', Jarak_Batas_Kec_m: ' m',
};
export const HIDE_FIELDS = new Set(['Foto', 'Foto_File', 'Foto_URL', 'X_UTM', 'Y_UTM']);
