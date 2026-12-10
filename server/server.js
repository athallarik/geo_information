/* =====================================================================
 * API GeoJSON dari PostgreSQL + PostGIS untuk WebGIS OpenLayers
 *   npm install pg
 *   npm run api            (port 3000)
 * Koneksi memakai variabel standar PostgreSQL:
 *   PGHOST=localhost PGPORT=5432 PGDATABASE=sig_persampahan PGUSER=postgres PGPASSWORD=...
 *
 * Endpoint:
 *   GET /api/geojson/<tabel>   FeatureCollection (EPSG:4326)
 *   GET /api/tabel/<nama>      tabel atribut (JSON array)
 *   GET /api/near/<kode>       titik terdekat dari tabel near_persampahan
 * ===================================================================== */
import http from 'node:http';
import pg from 'pg';

const PORT = Number(process.env.PORT || 3000);
const pool = new pg.Pool({database: process.env.PGDATABASE || 'sig_persampahan'});

// Hanya nama di daftar ini yang boleh diakses (mencegah SQL injection)
const LAYERS = new Set([
  'titik_persampahan', 'jalur_persampahan', 'kawasan_survei', 'buffer_titik', 'buffer_jalur',
  'cluster_persampahan', 'near_persampahan', 'kecamatan', 'union_buffer', 'intersect_kawasan_buffer',
]);
const TABEL = new Set(['near_titik_terdekat', 'jumlah_titik_kecamatan', 'kawasan_x_buffer', 'relasi_jalur_titik', 'cek_jalur_vs_jalan']);

async function geojson(layer) {
  const sql = `SELECT json_build_object(
      'type', 'FeatureCollection',
      'features', COALESCE(json_agg(ST_AsGeoJSON(v.*, 'geom', 7)::json), '[]'::json)
    ) AS fc FROM api_${layer} v`;
  const {rows} = await pool.query(sql);
  return rows[0].fc;
}

async function tabel(name) {
  const {rows} = await pool.query(`SELECT * FROM api_tabel_${name}`);
  return rows;
}

async function near(kode) {
  const {rows} = await pool.query(
    `SELECT n.id_asal, n.id_dekat, n.jarak_m::float, n.timbal_balik, t.jenis AS jenis_dekat, t.nama_lokasi
       FROM near_persampahan n JOIN titik_persampahan t ON t.kode = n.id_dekat
      WHERE n.id_asal = $1`, [kode]);
  return rows[0] || null;
}

function send(res, code, body) {
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const [, api, kind, name] = url.pathname.split('/');
  try {
    if (api !== 'api') return send(res, 404, {error: 'not found'});
    if (kind === 'geojson' && LAYERS.has(name)) return send(res, 200, await geojson(name));
    if (kind === 'tabel' && TABEL.has(name)) return send(res, 200, await tabel(name));
    if (kind === 'near' && /^P\d{2}$/.test(name || '')) return send(res, 200, await near(name));
    if (kind === 'health') return send(res, 200, {ok: true, db: (await pool.query('SELECT postgis_version() v')).rows[0].v});
    return send(res, 404, {error: 'endpoint tidak dikenal'});
  } catch (err) {
    console.error(err);
    return send(res, 500, {error: err.message});
  }
}).listen(PORT, () => console.log(`API PostGIS siap di http://localhost:${PORT}/api/geojson/titik_persampahan`));
