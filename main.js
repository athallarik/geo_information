/* =====================================================================
 * SIG Persampahan Kota Pekanbaru – WebGIS (Vite + OpenLayers)
 * main.js: pemuatan data, router halaman, peta, filter, detail, near
 * ===================================================================== */
import 'ol/ol.css';
import Map from 'ol/Map.js';
import View from 'ol/View.js';
import TileLayer from 'ol/layer/Tile.js';
import VectorLayer from 'ol/layer/Vector.js';
import VectorSource from 'ol/source/Vector.js';
import OSM from 'ol/source/OSM.js';
import XYZ from 'ol/source/XYZ.js';
import GeoJSON from 'ol/format/GeoJSON.js';
import Feature from 'ol/Feature.js';
import Point from 'ol/geom/Point.js';
import LineString from 'ol/geom/LineString.js';
import {Style, Fill, Stroke, Circle as CircleStyle, Icon, Text, RegularShape} from 'ol/style.js';
import {ScaleLine, FullScreen, MousePosition, defaults as defaultControls} from 'ol/control.js';
import {createStringXY} from 'ol/coordinate.js';
import {fromLonLat, toLonLat} from 'ol/proj.js';
import {extend as extendExtent, createEmpty, isEmpty} from 'ol/extent.js';
import {getDistance} from 'ol/sphere.js';
import {circular} from 'ol/geom/Polygon.js';

import {icon, pinSvg, svgUri} from './icons.js';
import {
  JENIS, KONDISI, VOLUME, SUMBER, CHORO, choroClass, clusterColor, clusterName, kecNama,
  LAYER_DEFS, ANALISIS_IDS, FIELD_LABELS, UNITS, HIDE_FIELDS,
} from './config.js';
import {renderHome, renderDashboard, renderAnalisis, renderTentang} from './pages.js';

/* ---------------------------------------------------------------------
 * 1. Util
 * ------------------------------------------------------------------- */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
export const clean = (v) => (v === null || v === undefined || String(v).trim() === '' || v === '-' ? null : v);
export const fmt = (n, d = 1) => (typeof n === 'number' ? n.toLocaleString('id-ID', {maximumFractionDigits: d}) : n);
export const fmtM = (m) => (m >= 1000 ? `${fmt(m / 1000, 2)} km` : `${fmt(m, 1)} m`);
export const fmtArea = (m2) => (m2 >= 10000 ? `${fmt(m2 / 10000, 2)} ha` : `${fmt(m2, 1)} m²`);
const hexA = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
const fmtWaktu = (w) => {
  if (!w) return null;
  const d = new Date(w);
  return isNaN(d) ? w : d.toLocaleString('id-ID', {dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Jakarta'}) + ' WIB';
};
export const prettyName = (nama) => String(nama || '').replace(/^[A-Z]\d+\s*[-_]\s*/, '').replace(/_/g, ' ').trim();
const splitCodes = (s) => String(s || '').split(/[,;]\s*/).map((x) => x.trim()).filter(Boolean);

function hydrateIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach((el) => {
    if (el.dataset.hydrated) return;
    el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon, +(el.dataset.size || 18)));
    el.dataset.hydrated = '1';
  });
}

/* ---------------------------------------------------------------------
 * 2. Data
 * ------------------------------------------------------------------- */
const BASE = import.meta.env.BASE_URL;
const API = import.meta.env.VITE_API_URL; // isi di .env untuk memakai PostGIS
export const FOTO_DIR = `${BASE}foto/`;
const format = new GeoJSON({dataProjection: 'EPSG:4326', featureProjection: 'EPSG:3857'});

/* DATA: indeks cepat yang dipakai peta, dashboard, dan analisis */
export const DATA = {
  titik: [], titikByKode: {}, jalur: [], jalurByKode: {}, kawasan: [], kecamatan: [],
  near: [], nearByKode: {}, cluster: {}, union: [], bufferTitik: {}, bufferJalur: {},
  tabel: {}, features: {},
};

async function fetchLayer(def) {
  const url = API ? `${API}/geojson/${def.table}` : `${BASE}data/${def.file}.geojson`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
}
async function fetchTabel(name) {
  const url = API ? `${API}/tabel/${name}` : `${BASE}data/tabel/${name}.json`;
  const res = await fetch(url);
  return res.ok ? res.json() : [];
}

/* ---------------------------------------------------------------------
 * 3. State filter
 * ------------------------------------------------------------------- */
const state = {
  jenis: new Set(Object.keys(JENIS)),
  kondisi: new Set(Object.keys(KONDISI)),
  volume: new Set(Object.keys(VOLUME)),
  kec: new Set(), // kosong = semua kecamatan
  cluster: new Set(), // kosong = semua cluster & noise
  selected: null, // {layer, feature}
  nearFrom: null,
  sqFrom: null,
  picking: false,
};

function pointPassesProps(p) {
  if (!p) return false;
  if (!state.jenis.has(p.Jenis)) return false;
  if (!state.kondisi.has(p.Kondisi)) return false;
  if (!state.volume.has(p.Volume)) return false;
  if (state.kec.size && !state.kec.has(p.Kecamatan)) return false;
  if (state.cluster.size && !state.cluster.has(String(p.Cluster_ID))) return false;
  return true;
}
const kodePasses = (kode) => pointPassesProps(DATA.titikByKode[kode]);
const jalurPasses = (kode) => {
  const j = DATA.jalurByKode[kode];
  return !!j && state.kondisi.has(j.Kondisi) && state.volume.has(j.Volume);
};
function featurePasses(id, f) {
  switch (id) {
    case 'titik': case 'cluster': case 'buffer_titik': return kodePasses(f.get('Kode'));
    case 'near': return kodePasses(f.get('ID_Asal'));
    case 'jalur': case 'buffer_jalur': return jalurPasses(f.get('Kode'));
    case 'union': case 'intersect':
      return splitCodes(f.get('Kode_Titik')).some(kodePasses) || splitCodes(f.get('Kode_Jalur')).some(jalurPasses);
    default: return true;
  }
}
const filteredTitik = () => DATA.titik.filter(pointPassesProps);

/* ---------------------------------------------------------------------
 * 4. Style
 * ------------------------------------------------------------------- */
const HIDDEN = new Style(null);
const iconCache = {};
function pinStyle(p, big = false) {
  const j = JENIS[p.Jenis] || {color: '#475569', icon: 'pin'};
  const s = (VOLUME[p.Volume]?.scale || 0.85) * (big ? 1.25 : 1) * 0.78;
  const buruk = p.Kondisi === 'Buruk';
  const key = `${p.Jenis}|${s}|${buruk}`;
  if (!iconCache[key]) {
    // kondisi Buruk = cincin tepi merah tebal
    const svg = buruk ? pinSvg(j.color, j.icon, KONDISI.Buruk.color, 5) : pinSvg(j.color, j.icon);
    iconCache[key] = new Style({
      image: new Icon({src: svgUri(svg), anchor: [0.5, 0.96], scale: s}),
      zIndex: big ? 100 : 10,
    });
  }
  return iconCache[key];
}
let labelsOn = true;
const labelText = (text, offsetY = 0, color = '#0f172a') => new Text({
  text, offsetY, font: '700 12px Archivo, sans-serif',
  fill: new Fill({color}), stroke: new Stroke({color: 'rgba(255,255,255,.95)', width: 3.5}),
});

const STYLE_FN = {
  titik: (f, res) => {
    const p = f.getProperties();
    if (!pointPassesProps(p)) return HIDDEN;
    const base = pinStyle(p);
    if (labelsOn && res < 6) {
      return [base, new Style({text: labelText(p.Kode, 8)})];
    }
    return base;
  },
  jalur: (f) => {
    if (!featurePasses('jalur', f)) return HIDDEN;
    const k = f.get('Kondisi');
    const c = KONDISI[k]?.color || '#334155';
    const dash = k === 'Buruk' ? [10, 7] : k === 'Sedang' ? [3, 6] : undefined;
    return [
      new Style({stroke: new Stroke({color: '#ffffff', width: 8, lineCap: 'round'})}),
      new Style({stroke: new Stroke({color: c, width: 4.5, lineDash: dash, lineCap: 'round'}),
        text: labelsOn ? new Text({text: f.get('Kode'), placement: 'line', font: '800 11px Archivo', fill: new Fill({color: c}), stroke: new Stroke({color: '#fff', width: 3})}) : undefined}),
    ];
  },
  kawasan: (f, res) => new Style({
    fill: new Fill({color: 'rgba(124,58,237,.12)'}),
    stroke: new Stroke({color: '#7c3aed', width: 2, lineDash: [6, 4]}),
    text: labelsOn && res < 8 ? labelText(f.get('Kode'), 0, '#5b21b6') : undefined,
  }),
  buffer_titik: (f) => featurePasses('buffer_titik', f) ? new Style({
    fill: new Fill({color: hexA(JENIS[f.get('Jenis')]?.color || '#14b8a6', 0.16)}),
    stroke: new Stroke({color: hexA(JENIS[f.get('Jenis')]?.color || '#14b8a6', 0.7), width: 1.4}),
  }) : HIDDEN,
  buffer_jalur: (f) => featurePasses('buffer_jalur', f) ? new Style({
    fill: new Fill({color: 'rgba(211,47,47,.18)'}),
    stroke: new Stroke({color: '#d32f2f', width: 1.6, lineDash: [5, 4]}),
  }) : HIDDEN,
  union: (f) => {
    if (!featurePasses('union', f)) return HIDDEN;
    const c = SUMBER[f.get('Sumber')]?.color || '#64748b';
    return new Style({fill: new Fill({color: hexA(c, 0.28)}), stroke: new Stroke({color: c, width: 1.2})});
  },
  intersect: (f, res) => {
    if (!featurePasses('intersect', f)) return HIDDEN;
    const c = SUMBER[f.get('Sumber')]?.color || '#e11d48';
    return new Style({fill: new Fill({color: hexA(c, 0.55)}), stroke: new Stroke({color: '#0f172a', width: 1.4}),
      text: labelsOn && res < 8 ? new Text({text: f.get('Kode_Kws'), font: '800 11px Archivo', fill: new Fill({color: '#fff'}), backgroundFill: new Fill({color: '#be123c'}), padding: [1, 4, 0, 4], overflow: true}) : undefined});
  },
  cluster: (f, res) => {
    if (!featurePasses('cluster', f)) return HIDDEN;
    const id = f.get('Cluster_ID');
    const c = clusterColor(id);
    return new Style({
      image: new CircleStyle({
        radius: 15,
        fill: new Fill({color: hexA(c, id < 0 ? 0.18 : 0.32)}),
        stroke: new Stroke({color: c, width: 2.5, lineDash: id < 0 ? [4, 3] : undefined}),
      }),
      text: labelsOn && res < 12 ? new Text({text: id < 0 ? 'N' : `C${id}`, offsetX: 19, offsetY: -14, font: '800 11px Archivo', fill: new Fill({color: '#fff'}), backgroundFill: new Fill({color: c}), padding: [1, 4, 0, 4]}) : undefined,
    });
  },
  near: (f, res) => {
    if (!featurePasses('near', f)) return HIDDEN;
    const geom = f.getGeometry();
    const styles = [new Style({stroke: new Stroke({color: '#334155', width: 1.8, lineDash: [6, 5]})})];
    // panah kecil di ujung (menuju titik terdekat)
    const coords = geom.getCoordinates();
    const [a, b] = [coords[0], coords[coords.length - 1]];
    styles.push(new Style({
      geometry: new Point(b),
      image: new RegularShape({points: 3, radius: 5, rotation: -Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2, fill: new Fill({color: '#334155'})}),
    }));
    if (res < 4) {
      styles.push(new Style({geometry: new Point(geom.getCoordinateAt(0.5)), text: labelText(`${fmt(f.get('Jarak_m'), 1)} m`, 0, '#334155')}));
    }
    return styles;
  },
  kecamatan: (f, res) => {
    const n = f.get('Total') || 0;
    const dim = state.kec.size && !state.kec.has(f.get('Kecamatan'));
    const cls = choroClass(n);
    return new Style({
      fill: new Fill({color: hexA(cls.color, dim ? 0.06 : 0.38)}),
      stroke: new Stroke({color: dim ? 'rgba(15,23,42,.25)' : '#0e5a43', width: dim ? 1 : 1.6}),
      text: labelsOn && res < 60 ? new Text({
        text: `${kecNama(f.get('Kecamatan'))}\n${n} titik`, font: '700 12px Archivo', overflow: false,
        fill: new Fill({color: dim ? '#94a3b8' : '#14261f'}), stroke: new Stroke({color: 'rgba(255,255,255,.9)', width: 3}),
      }) : undefined,
    });
  },
};

/* ---------------------------------------------------------------------
 * 5. Peta
 * ------------------------------------------------------------------- */
const BASEMAPS = {
  osm: {label: 'Jalan (OSM)', icon: 'map', layer: new TileLayer({source: new OSM(), visible: true})},
  satelit: {label: 'Satelit', icon: 'satellite', layer: new TileLayer({
    visible: false,
    source: new XYZ({url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', attributions: 'Tiles © Esri', maxZoom: 19}),
  })},
};
export const LAYERS = {};
LAYER_DEFS.forEach((def, i) => {
  const layer = new VectorLayer({
    source: new VectorSource(),
    style: STYLE_FN[def.id],
    visible: def.visible,
    zIndex: 10 + i,
    declutter: def.id === 'kecamatan' ? 'kec' : false,
    properties: {id: def.id, def},
  });
  if (def.id === 'kecamatan') layer.setOpacity(0.85);
  LAYERS[def.id] = layer;
});

/* Layer sorotan: pilihan, hasil near, hasil pencarian alamat */
const hiSource = new VectorSource();
const hiLayer = new VectorLayer({
  source: hiSource, zIndex: 99,
  style: (f, res) => {
    const t = f.get('kind');
    if (t === 'ring') return new Style({image: new CircleStyle({radius: 20, stroke: new Stroke({color: '#0e5a43', width: 4}), fill: new Fill({color: 'rgba(14,90,67,.16)'})})});
    if (t === 'ring2') return new Style({image: new CircleStyle({radius: 20, stroke: new Stroke({color: '#f59e0b', width: 4}), fill: new Fill({color: 'rgba(245,158,11,.18)'})})});
    if (t === 'nearline') {
      return [
        new Style({stroke: new Stroke({color: '#ffffff', width: 8})}),
        new Style({stroke: new Stroke({color: '#f59e0b', width: 4.5, lineDash: [12, 6]}),
          text: new Text({text: f.get('label'), placement: 'point', font: '800 13px Archivo', fill: new Fill({color: '#fff'}), backgroundFill: new Fill({color: '#b45309'}), padding: [3, 7, 2, 7], offsetY: -14})}),
      ];
    }
    if (t === 'outline') return new Style({stroke: new Stroke({color: '#0e5a43', width: 4}), fill: new Fill({color: 'rgba(14,90,67,.10)'})});
    if (t === 'sqcircle') return new Style({fill: new Fill({color: 'rgba(31,78,140,.08)'}), stroke: new Stroke({color: '#1f4e8c', width: 2.5, lineDash: [8, 6]})});
    if (t === 'sqline') return new Style({stroke: new Stroke({color: '#1f4e8c', width: 1.6}), text: res < 4 ? labelText(f.get('label'), 0, '#1f4e8c') : undefined});
    if (t === 'sqcenter') return new Style({image: new CircleStyle({radius: 22, stroke: new Stroke({color: '#1f4e8c', width: 4}), fill: new Fill({color: 'rgba(31,78,140,.16)'})})});
    if (t === 'sqhit') return new Style({image: new CircleStyle({radius: 18, stroke: new Stroke({color: '#1f4e8c', width: 3}), fill: new Fill({color: 'rgba(31,78,140,.12)'})})});
    return null;
  },
});

const map = new Map({
  target: 'map',
  layers: [BASEMAPS.osm.layer, BASEMAPS.satelit.layer, ...Object.values(LAYERS), hiLayer],
  view: new View({center: fromLonLat([101.44, 0.53]), zoom: 12, maxZoom: 20}),
  controls: defaultControls({attribution: true}).extend([
    new ScaleLine({bar: true, minWidth: 110}),
    new FullScreen({source: 'view-peta'}),
    new MousePosition({coordinateFormat: createStringXY(5), projection: 'EPSG:4326', className: 'mouse-pos'}),
  ]),
});

function fitTo(extentOrFeatures, maxZoom = 17, pad = 80) {
  let ext = extentOrFeatures;
  if (Array.isArray(extentOrFeatures) && extentOrFeatures[0] instanceof Feature) {
    ext = createEmpty();
    extentOrFeatures.forEach((f) => extendExtent(ext, f.getGeometry().getExtent()));
  }
  if (!ext || isEmpty(ext)) return;
  const sidebarOpen = !document.body.classList.contains('collapsed') && window.innerWidth > 900;
  const detailOpen = document.getElementById('detail').classList.contains('open') && window.innerWidth > 900;
  map.getView().fit(ext, {padding: [pad, pad + (detailOpen ? 420 : 0), pad, pad], maxZoom, duration: 600});
}
function zoomAll() {
  const ext = createEmpty();
  ['titik', 'jalur', 'kawasan'].forEach((id) => extendExtent(ext, LAYERS[id].getSource().getExtent()));
  fitTo(ext, 15, 60);
}

/* ---------------------------------------------------------------------
 * 6. Pemuatan semua data
 * ------------------------------------------------------------------- */
async function loadAll() {
  const results = await Promise.all(LAYER_DEFS.map(fetchLayer));
  const extra = await fetch(`${BASE}data/titik_persampahan.geojson`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const waktu = {};
  extra?.features?.forEach((x) => { waktu[x.properties.Kode] = x.properties.Waktu; });

  LAYER_DEFS.forEach((def, i) => {
    const feats = format.readFeatures(results[i]);
    feats.forEach((f) => f.set('_layer', def.id, true));
    if (def.id === 'titik') feats.forEach((f) => { if (!f.get('Waktu')) f.set('Waktu', waktu[f.get('Kode')] || null, true); });
    LAYERS[def.id].getSource().addFeatures(feats);
    DATA.features[def.id] = feats;
  });

  const props = (id) => DATA.features[id].map((f) => f.getProperties());
  DATA.titik = props('titik').sort((a, b) => a.Kode.localeCompare(b.Kode));
  DATA.titik.forEach((p) => { DATA.titikByKode[p.Kode] = p; });
  DATA.jalur = props('jalur').sort((a, b) => a.Kode.localeCompare(b.Kode));
  DATA.jalur.forEach((p) => { DATA.jalurByKode[p.Kode] = p; });
  DATA.kawasan = props('kawasan').sort((a, b) => a.Kode.localeCompare(b.Kode));
  DATA.kecamatan = props('kecamatan').sort((a, b) => b.Total - a.Total || a.Kecamatan.localeCompare(b.Kecamatan));
  DATA.union = props('union');
  props('buffer_titik').forEach((p) => { DATA.bufferTitik[p.Kode] = p; });
  props('buffer_jalur').forEach((p) => { DATA.bufferJalur[p.Kode] = p; });
  props('cluster').forEach((p) => { (DATA.cluster[p.Cluster_ID] ||= []).push(p); });

  const names = ['near_titik_terdekat', 'jumlah_titik_kecamatan', 'kawasan_x_buffer', 'relasi_jalur_titik', 'cek_jalur_vs_jalan'];
  const tabs = await Promise.all(names.map(fetchTabel));
  names.forEach((n, i) => { DATA.tabel[n] = tabs[i]; });
  DATA.near = DATA.tabel.near_titik_terdekat;
  DATA.near.forEach((r) => { DATA.nearByKode[r.ID_Asal] = r; });
}

export const featureByKode = (layerId, kode) => DATA.features[layerId]?.find((f) => f.get('Kode') === kode || f.get('Kecamatan') === kode);

/* ---------------------------------------------------------------------
 * 7. UI peta: layer, filter, legenda, statistik
 * ------------------------------------------------------------------- */
function layerRow(def) {
  const row = document.createElement('div');
  row.className = 'layer-row';
  row.innerHTML = `
    <label class="switch"><input type="checkbox" data-layer="${def.id}" ${LAYERS[def.id].getVisible() ? 'checked' : ''}/><span></span></label>
    <span class="lr-ic">${icon(def.icon, 18)}</span>
    <div class="lr-txt"><b>${esc(def.title)}</b><small>${esc(def.desc)} · <span class="lr-n" data-count="${def.id}"></span></small></div>
    <button class="lr-zoom" type="button" title="Zoom ke layer">${icon('zoom', 17)}</button>
    <input class="lr-op" type="range" min="0" max="100" value="${Math.round(LAYERS[def.id].getOpacity() * 100)}" title="Transparansi"/>`;
  row.querySelector('input[type=checkbox]').addEventListener('change', (e) => setLayerVisible(def.id, e.target.checked));
  row.querySelector('.lr-zoom').addEventListener('click', () => { setLayerVisible(def.id, true); fitTo(LAYERS[def.id].getSource().getExtent(), 16); });
  row.querySelector('.lr-op').addEventListener('input', (e) => LAYERS[def.id].setOpacity(e.target.value / 100));
  return row;
}

export function setLayerVisible(id, on) {
  LAYERS[id].setVisible(on);
  document.querySelectorAll(`input[data-layer="${id}"]`).forEach((el) => { el.checked = on; });
  renderLegend();
}

function chip(group, value, color, iconName, count) {
  return `<label class="chip" style="--c:${color}"><input type="checkbox" data-group="${group}" value="${esc(value)}" checked/>
    <span class="chip-dot" style="--c:${color}">${iconName ? icon(iconName, 14) : ''}</span>
    <span class="chip-txt">${esc(value)}</span><span class="chip-n">${count}</span></label>`;
}

function buildUI() {
  LAYER_DEFS.slice().reverse().forEach((def) => {
    document.getElementById(`layers-${def.group}`).appendChild(layerRow(def));
  });
  const cnt = (k, v) => DATA.titik.filter((p) => p[k] === v).length;
  document.getElementById('f-jenis').innerHTML = Object.entries(JENIS).map(([k, v]) => chip('jenis', k, v.color, v.icon, cnt('Jenis', k))).join('');
  document.getElementById('f-kondisi').innerHTML = Object.entries(KONDISI).map(([k, v]) => chip('kondisi', k, v.color, v.icon, cnt('Kondisi', k))).join('');
  document.getElementById('f-volume').innerHTML = Object.entries(VOLUME).map(([k, v]) => chip('volume', k, v.color, 'box', cnt('Volume', k))).join('');
  document.querySelectorAll('input[data-group]').forEach((el) => el.addEventListener('change', () => {
    const set = state[el.dataset.group];
    el.checked ? set.add(el.value) : set.delete(el.value);
    refresh();
  }));

  const kecSel = document.getElementById('f-kecamatan');
  kecSel.innerHTML = DATA.kecamatan.map((k) => `<option value="${k.Kecamatan}">${esc(kecNama(k.Kecamatan))} (${k.Total})</option>`).join('');
  kecSel.addEventListener('change', () => {
    state.kec = new Set([...kecSel.selectedOptions].map((o) => o.value));
    refresh();
    if (state.kec.size) fitTo(DATA.features.kecamatan.filter((f) => state.kec.has(f.get('Kecamatan'))), 15);
  });

  const clSel = document.getElementById('f-cluster');
  const ids = Object.keys(DATA.cluster).map(Number).sort((a, b) => a - b);
  clSel.innerHTML = ids.filter((i) => i >= 0).map((i) => `<option value="${i}">${clusterName(i)} (${DATA.cluster[i].length} titik)</option>`).join('') +
    (DATA.cluster[-1] ? `<option value="-1">Noise (${DATA.cluster[-1].length} titik)</option>` : '');
  clSel.addEventListener('change', () => {
    state.cluster = new Set([...clSel.selectedOptions].map((o) => o.value));
    if (state.cluster.size) setLayerVisible('cluster', true);
    refresh();
    if (state.cluster.size) fitTo(DATA.features.titik.filter((f) => pointPassesProps(f.getProperties())), 16);
  });

  document.getElementById('f-analisis').innerHTML = ANALISIS_IDS.map((id) => {
    const def = LAYER_DEFS.find((d) => d.id === id);
    return `<label class="check-item"><input type="checkbox" data-layer="${id}" ${LAYERS[id].getVisible() ? 'checked' : ''}/>
      <span class="ci-ic">${icon(def.icon, 17)}</span><span><b>${esc(def.title)}</b><small>${esc(def.desc)}</small></span></label>`;
  }).join('');
  document.querySelectorAll('#f-analisis input').forEach((el) => el.addEventListener('change', () => setLayerVisible(el.dataset.layer, el.checked)));

  document.getElementById('btn-reset').addEventListener('click', resetFilters);
  document.getElementById('btn-all-on').addEventListener('click', () => LAYER_DEFS.forEach((d) => setLayerVisible(d.id, true)));
  document.getElementById('btn-all-off').addEventListener('click', () => LAYER_DEFS.forEach((d) => setLayerVisible(d.id, d.id === 'titik')));

  // basemap
  const bm = document.getElementById('basemaps');
  bm.innerHTML = Object.entries(BASEMAPS).map(([k, b]) => `<button type="button" data-bm="${k}" class="${b.layer.getVisible() ? 'on' : ''}">${icon(b.icon, 16)}${b.label}</button>`).join('') +
    `<button type="button" id="btn-labels" class="on" title="Label kode di peta">${icon('tag', 16)}Label</button>`;
  bm.querySelectorAll('[data-bm]').forEach((b) => b.addEventListener('click', () => {
    Object.entries(BASEMAPS).forEach(([k, x]) => x.layer.setVisible(k === b.dataset.bm));
    bm.querySelectorAll('[data-bm]').forEach((x) => x.classList.toggle('on', x === b));
  }));
  document.getElementById('btn-labels').addEventListener('click', (e) => {
    labelsOn = !labelsOn;
    e.currentTarget.classList.toggle('on', labelsOn);
    Object.values(LAYERS).forEach((l) => l.changed());
  });

  document.getElementById('btn-sidebar').addEventListener('click', () => {
    document.body.classList.toggle('collapsed');
    setTimeout(() => map.updateSize(), 280);
  });
  document.getElementById('btn-home').addEventListener('click', zoomAll);
  document.getElementById('btn-locate-all').addEventListener('click', () => fitTo(DATA.features.titik.filter((f) => pointPassesProps(f.getProperties())), 16));
  document.getElementById('legend-toggle').addEventListener('click', () => document.getElementById('legend-card').classList.toggle('collapsed'));

  buildSearch();
  buildNearUI();
  buildSpatialQueryUI();
}

function resetFilters() {
  state.jenis = new Set(Object.keys(JENIS));
  state.kondisi = new Set(Object.keys(KONDISI));
  state.volume = new Set(Object.keys(VOLUME));
  state.kec = new Set();
  state.cluster = new Set();
  document.querySelectorAll('input[data-group]').forEach((el) => { el.checked = true; });
  [...document.getElementById('f-kecamatan').options].forEach((o) => { o.selected = false; });
  [...document.getElementById('f-cluster').options].forEach((o) => { o.selected = false; });
  refresh();
}

function renderSummary() {
  const ft = filteredTitik();
  const kecIsi = new Set(ft.map((p) => p.Kecamatan)).size;
  const jl = DATA.jalur.filter((j) => jalurPasses(j.Kode)).length;
  const kpi = (ic, n, label, sub, color) => `<div class="kpi"><span class="kpi-ic" style="--c:${color}">${icon(ic, 20)}</span><div><b>${n}</b><span>${label}</span>${sub ? `<small>${sub}</small>` : ''}</div></div>`;
  document.getElementById('summary').innerHTML =
    kpi('pin', `${ft.length}<small>/${DATA.titik.length}</small>`, 'Titik tampil', '', '#0e5a43') +
    kpi('truck', `${jl}<small>/${DATA.jalur.length}</small>`, 'Jalur tampil', '', '#1565c0') +
    kpi('alert', ft.filter((p) => p.Kondisi === 'Buruk').length, 'Titik kondisi buruk', '', '#d32f2f') +
    kpi('building', `${kecIsi}<small>/12</small>`, 'Kecamatan berisi titik', '', '#7c3aed');

  document.getElementById('f-count').innerHTML = `Menampilkan <b>${ft.length}</b> dari ${DATA.titik.length} titik`;
  document.querySelectorAll('[data-count]').forEach((el) => {
    const id = el.dataset.count;
    const all = DATA.features[id] || [];
    const vis = all.filter((f) => featurePasses(id, f)).length;
    el.textContent = vis === all.length ? `${all.length} fitur` : `${vis}/${all.length} fitur`;
  });

  const bar = (label, n, max, color, ic) => `<div class="bar"><div class="bar-lbl">${ic ? `<span style="color:${color}">${icon(ic, 15)}</span>` : ''}${esc(label)}</div>
    <div class="bar-track"><div class="bar-fill" style="width:${max ? (n / max) * 100 : 0}%;background:${color}"></div></div><b>${n}</b></div>`;
  const grp = (k, conf, useIcon) => {
    const counts = Object.keys(conf).map((v) => [v, ft.filter((p) => p[k] === v).length]);
    const max = Math.max(1, ...counts.map((c) => c[1]));
    return counts.map(([v, n]) => bar(conf[v].short || v, n, max, conf[v].color, useIcon ? conf[v].icon : null)).join('');
  };
  document.getElementById('stats').innerHTML = ft.length
    ? `<h4>Jenis</h4>${grp('Jenis', JENIS, true)}<h4>Kondisi</h4>${grp('Kondisi', KONDISI, true)}<h4>Volume</h4>${grp('Volume', VOLUME)}`
    : '<p class="muted">Tidak ada titik yang cocok dengan filter.</p>';
}

function renderLegend() {
  const parts = [];
  const vis = (id) => LAYERS[id].getVisible();
  const sw = (html, label) => `<div class="lg-row"><span class="lg-sw">${html}</span><span>${label}</span></div>`;
  if (vis('titik')) {
    parts.push(`<h5>Titik persampahan</h5>` + Object.entries(JENIS).map(([k, v]) => sw(`<img src="${svgUri(pinSvg(v.color, v.icon))}" width="22" height="27" alt=""/>`, k)).join('') +
      sw(`<img src="${svgUri(pinSvg('#94a3b8', 'pin', KONDISI.Buruk.color, 5))}" width="22" height="27" alt=""/>`, 'Cincin merah tebal = kondisi Buruk') +
      `<small class="muted">Ukuran pin = volume (Sedikit → Banyak)</small>`);
  }
  if (vis('jalur')) {
    parts.push(`<h5>Jalur survei (kondisi)</h5>` + Object.entries(KONDISI).map(([k, v]) =>
      sw(`<svg width="34" height="10"><line x1="2" y1="5" x2="32" y2="5" stroke="${v.color}" stroke-width="4" stroke-linecap="round" ${k === 'Buruk' ? 'stroke-dasharray="8 5"' : k === 'Sedang' ? 'stroke-dasharray="2 5"' : ''}/></svg>`, k)).join(''));
  }
  if (vis('kawasan')) parts.push(`<h5>Kawasan survei</h5>` + sw('<span class="box" style="background:rgba(124,58,237,.15);border:2px dashed #7c3aed"></span>', 'Kawasan A01–A05'));
  if (vis('buffer_titik')) parts.push(`<h5>Buffer titik 100 m</h5>` + sw('<span class="box" style="background:rgba(21,101,192,.16);border:1.5px solid rgba(21,101,192,.7)"></span>', 'Zona kedekatan (warna = jenis titik)'));
  if (vis('buffer_jalur')) parts.push(`<h5>Buffer jalur buruk 50 m</h5>` + sw('<span class="box" style="background:rgba(211,47,47,.18);border:1.5px dashed #d32f2f"></span>', 'L01, L03'));
  if (vis('union') || vis('intersect')) {
    parts.push(`<h5>Union / intersect (sumber buffer)</h5>` + Object.values(SUMBER).map((s) => sw(`<span class="box" style="background:${hexA(s.color, 0.4)};border:1.5px solid ${s.color}"></span>`, s.label)).join('') +
      (vis('intersect') ? '<small class="muted">Intersect: warna pekat, garis gelap</small>' : ''));
  }
  if (vis('cluster')) {
    const ids = Object.keys(DATA.cluster).map(Number).sort((a, b) => a - b);
    parts.push(`<h5>Cluster DBSCAN</h5>` + ids.map((i) => sw(`<span class="dot" style="background:${hexA(clusterColor(i), 0.35)};border:2.5px ${i < 0 ? 'dashed' : 'solid'} ${clusterColor(i)}"></span>`, `${clusterName(i)} · ${DATA.cluster[i].length} titik`)).join(''));
  }
  if (vis('near')) parts.push(`<h5>Near</h5>` + sw('<svg width="34" height="10"><line x1="2" y1="5" x2="28" y2="5" stroke="#334155" stroke-width="2" stroke-dasharray="5 4"/><polygon points="28,1 34,5 28,9" fill="#334155"/></svg>', 'Garis lurus ke titik terdekat'));
  if (vis('kecamatan')) parts.push(`<h5>Jumlah titik per kecamatan</h5>` + CHORO.map((c) => sw(`<span class="box" style="background:${hexA(c.color, 0.7)};border:1px solid #0e5a43"></span>`, c.label)).join(''));
  const warn = [];
  if (['buffer_titik', 'buffer_jalur', 'union', 'intersect'].some(vis)) warn.push('Zona buffer, union, dan intersect = kedekatan geografis, bukan bukti pencemaran atau risiko.');
  if (vis('near')) warn.push('Jarak near = garis lurus, bukan lewat jaringan jalan.');
  if (warn.length) parts.push(`<p class="lg-note">${icon('info', 14)}<span>${warn.join(' ')}</span></p>`);
  document.getElementById('legend').innerHTML = parts.join('') || '<p class="muted">Tidak ada layer aktif.</p>';
}

function refresh() {
  renderSummary();
  renderLegend();
  Object.values(LAYERS).forEach((l) => l.changed());
}

/* ---------------------------------------------------------------------
 * 8. Pencarian lokasi
 * ------------------------------------------------------------------- */
function buildSearch() {
  const input = document.getElementById('q');
  const out = document.getElementById('q-results');
  const index = [
    ...DATA.titik.map((p) => ({layer: 'titik', kode: p.Kode, title: `${p.Kode} · ${p.Nama_Lok || p.Jenis}`, sub: `${p.Jenis} · ${kecNama(p.Kecamatan)}`, ic: JENIS[p.Jenis]?.icon, color: JENIS[p.Jenis]?.color,
      text: [p.Kode, p.Nama_Lok, p.Jenis, p.Keterangan, p.Kecamatan, kecNama(p.Kecamatan)].join(' ')})),
    ...DATA.jalur.map((p) => ({layer: 'jalur', kode: p.Kode, title: `${p.Kode} · ${prettyName(p.Nama)}`, sub: `Jalur · ${p.Kondisi}`, ic: 'truck', color: KONDISI[p.Kondisi]?.color, text: [p.Kode, p.Nama, p.Ket].join(' ')})),
    ...DATA.kawasan.map((p) => ({layer: 'kawasan', kode: p.Kode, title: `${p.Kode} · ${prettyName(p.Nama)}`, sub: `Kawasan · ${p.Jenis}`, ic: 'hexagon', color: '#7c3aed', text: [p.Kode, p.Nama, p.Jenis, p.Ket].join(' ')})),
    ...DATA.kecamatan.map((p) => ({layer: 'kecamatan', kode: p.Kecamatan, title: `Kec. ${kecNama(p.Kecamatan)}`, sub: `${p.Total} titik`, ic: 'building', color: '#0e5a43', text: [p.Kecamatan, kecNama(p.Kecamatan), 'kecamatan'].join(' ')})),
  ];
  let timer;
  const run = () => {
    const q = input.value.trim().toLowerCase();
    if (!q) { out.innerHTML = ''; return; }
    const terms = q.split(/\s+/);
    const score = (it) => (it.title.toLowerCase().includes(q) ? 0 : 1);
    const hits = index.filter((it) => terms.every((t) => it.text.toLowerCase().includes(t)))
      .sort((a, b) => score(a) - score(b)).slice(0, 8);
    out.innerHTML = hits.map((h, i) => `<button type="button" class="q-hit" data-i="${i}"><span style="color:${h.color}">${icon(h.ic || 'pin', 17)}</span><span><b>${esc(h.title)}</b><small>${esc(h.sub)}</small></span></button>`).join('') ||
      '<p class="hint">Tidak ditemukan. Cari dengan kode (P21, L03, A04) atau nama dari data.</p>';
    out.querySelectorAll('.q-hit[data-i]').forEach((b) => b.addEventListener('click', () => {
      const h = hits[+b.dataset.i];
      const f = featureByKode(h.layer, h.kode);
      if (f) { setLayerVisible(h.layer, true); selectFeature(h.layer, f, true); }
    }));
  };
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 150); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const b = out.querySelector('.q-hit'); b?.click(); } });
}

/* ---------------------------------------------------------------------
 * 9. Titik terdekat (dari tabel Near, tidak dihitung ulang)
 * ------------------------------------------------------------------- */
function buildNearUI() {
  const sel = document.getElementById('near-from');
  sel.innerHTML = '<option value="">— Pilih titik asal —</option>' + DATA.titik.map((p) => `<option value="${p.Kode}">${p.Kode} · ${esc(p.Nama_Lok || p.Jenis)}</option>`).join('');
  sel.addEventListener('change', () => showNearest(sel.value || null));
  document.getElementById('near-pick').addEventListener('click', () => setPicking('near'));
  document.getElementById('pick-cancel').addEventListener('click', () => setPicking(false));
}
function setPicking(on) {
  state.picking = on; // 'near' | 'sq' | false
  document.getElementById('pick-banner').hidden = !on;
  map.getTargetElement().classList.toggle('picking', on);
}

export function showNearest(kode, {zoom = true} = {}) {
  state.nearFrom = kode;
  document.getElementById('near-from').value = kode || '';
  hiSource.getFeatures().filter((f) => ['nearline', 'ring2'].includes(f.get('kind'))).forEach((f) => hiSource.removeFeature(f));
  const out = document.getElementById('near-result');
  if (!kode) { out.innerHTML = ''; return; }
  const r = DATA.nearByKode[kode];
  const fa = featureByKode('titik', kode);
  const fb = r && featureByKode('titik', r.ID_Dekat);
  if (!r || !fa || !fb) { out.innerHTML = '<p class="muted">Data near untuk titik ini tidak ada.</p>'; return; }
  const a = fa.getGeometry().getCoordinates();
  const b = fb.getGeometry().getCoordinates();
  hiSource.addFeature(new Feature({geometry: new LineString([a, b]), kind: 'nearline', label: `${fmt(r.Jarak_m, 2)} m`}));
  hiSource.addFeature(new Feature({geometry: new Point(a), kind: 'ring'}));
  hiSource.addFeature(new Feature({geometry: new Point(b), kind: 'ring2'}));
  const pa = DATA.titikByKode[kode];
  const pb = DATA.titikByKode[r.ID_Dekat];
  out.innerHTML = `
    <div class="near-card">
      <div class="near-pt">${pinBadge(pa)}<div><b>${esc(pa.Kode)}</b><small>${esc(pa.Nama_Lok || pa.Jenis)}</small></div></div>
      <div class="near-dist">${icon('ruler', 16)}<b>${fmt(r.Jarak_m, 2)} m</b><small>garis lurus</small></div>
      <div class="near-pt">${pinBadge(pb)}<div><b>${esc(pb.Kode)}</b><small>${esc(pb.Nama_Lok || pb.Jenis)}</small></div></div>
    </div>
    <p class="small muted">Jenis terdekat: <b>${esc(r.Jns_Dekat)}</b>. Timbal balik: <b>${esc(r.Timbal_Blk)}</b>${r.Timbal_Blk === 'Ya' ? ` (${esc(r.ID_Dekat)} juga paling dekat ke ${esc(kode)})` : ''}.</p>
    <div class="row-btns"><button type="button" class="btn btn-soft" data-open="${pb.Kode}">${icon('info', 15)}Detail ${esc(pb.Kode)}</button><button type="button" class="btn btn-soft" data-clear>${icon('x', 15)}Hapus</button></div>`;
  out.querySelector('[data-open]').addEventListener('click', () => selectFeature('titik', fb, true));
  out.querySelector('[data-clear]').addEventListener('click', () => showNearest(null));
  if (zoom) fitTo([fa, fb], 17, 110);
}
const pinBadge = (p) => `<span class="pin-badge" style="--c:${JENIS[p.Jenis]?.color}">${icon(JENIS[p.Jenis]?.icon || 'pin', 16)}</span>`;

/* ---------------------------------------------------------------------
 * 9b. Spatial query: titik lain di dalam radius dari titik terpilih
 *     (jarak geodesik garis lurus, dihitung di browser; mengikuti filter aktif)
 * ------------------------------------------------------------------- */
function buildSpatialQueryUI() {
  const sel = document.getElementById('sq-from');
  sel.innerHTML = '<option value="">— Pilih titik pusat —</option>' + DATA.titik.map((p) => `<option value="${p.Kode}">${p.Kode} · ${esc(p.Nama_Lok || p.Jenis)}</option>`).join('');
  const go = () => runSpatialQuery(sel.value || null);
  sel.addEventListener('change', go);
  document.getElementById('sq-radius').addEventListener('change', () => { if (state.sqFrom) runSpatialQuery(state.sqFrom); });
  document.getElementById('sq-pick').addEventListener('click', () => setPicking('sq'));
}

export function runSpatialQuery(kode, {zoom = true} = {}) {
  state.sqFrom = kode;
  document.getElementById('sq-from').value = kode || '';
  hiSource.getFeatures().filter((f) => String(f.get('kind')).startsWith('sq')).forEach((f) => hiSource.removeFeature(f));
  const out = document.getElementById('sq-result');
  if (!kode) { out.innerHTML = ''; return; }
  const radius = +document.getElementById('sq-radius').value;
  const fa = featureByKode('titik', kode);
  const ca = fa.getGeometry().getCoordinates();
  const lla = toLonLat(ca);
  const hits = DATA.features.titik
    .filter((f) => f.get('Kode') !== kode && pointPassesProps(f.getProperties()))
    .map((f) => ({f, p: f.getProperties(), d: getDistance(lla, toLonLat(f.getGeometry().getCoordinates()))}))
    .filter((h) => h.d <= radius)
    .sort((a, b) => a.d - b.d);

  const circle = circular(lla, radius, 96).transform('EPSG:4326', 'EPSG:3857');
  hiSource.addFeature(new Feature({geometry: circle, kind: 'sqcircle'}));
  hiSource.addFeature(new Feature({geometry: new Point(ca), kind: 'sqcenter'}));
  hits.forEach((h) => {
    const cb = h.f.getGeometry().getCoordinates();
    hiSource.addFeature(new Feature({geometry: new LineString([ca, cb]), kind: 'sqline', label: `${fmt(h.d, 1)} m`}));
    hiSource.addFeature(new Feature({geometry: new Point(cb), kind: 'sqhit'}));
  });

  const pa = DATA.titikByKode[kode];
  const perJenis = Object.keys(JENIS).map((j) => [j, hits.filter((h) => h.p.Jenis === j).length]).filter(([, n]) => n);
  out.innerHTML = `
    <div class="sq-head">${pinBadge(pa)}<div><b>${hits.length} titik</b> dalam radius <b>${fmt(radius, 0)} m</b> dari ${esc(kode)}
      <small>${perJenis.map(([j, n]) => `${esc(JENIS[j].short)} ${n}`).join(' · ') || 'Tidak ada titik lain di dalam radius'}</small></div></div>
    ${hits.length ? `<div class="sq-list">${hits.map((h) => `<button type="button" class="q-hit" data-kode="${esc(h.p.Kode)}">${pinBadge(h.p)}<span><b>${esc(h.p.Kode)} · ${esc(h.p.Nama_Lok || h.p.Jenis)}</b><small>${esc(h.p.Jenis)} · ${esc(h.p.Kondisi)}</small></span><b class="sq-d">${fmt(h.d, 1)} m</b></button>`).join('')}</div>` : ''}
    <p class="small muted">Jarak garis lurus, dihitung di browser. Titik yang tersembunyi oleh filter tidak ikut dihitung.</p>
    <div class="row-btns">${hits.length ? `<button type="button" class="btn btn-soft" data-csv>${icon('list', 15)}Unduh CSV</button>` : ''}<button type="button" class="btn btn-soft" data-clear>${icon('x', 15)}Hapus</button></div>`;
  out.querySelectorAll('[data-kode]').forEach((b) => b.addEventListener('click', () => gotoKode(b.dataset.kode)));
  out.querySelector('[data-clear]').addEventListener('click', () => runSpatialQuery(null));
  out.querySelector('[data-csv]')?.addEventListener('click', () => downloadCSV(`spatial_query_${kode}_${radius}m.csv`,
    ['Titik_Pusat', 'Radius_m', 'Kode', 'Jenis', 'Kondisi', 'Volume', 'Kecamatan', 'Jarak_m'],
    hits.map((h) => [kode, radius, h.p.Kode, h.p.Jenis, h.p.Kondisi, h.p.Volume, kecNama(h.p.Kecamatan), h.d.toFixed(2)])));
  if (zoom) fitTo(circle.getExtent(), 18, 60);
}

/* Unduh tabel sebagai CSV (dipakai juga di halaman Hasil Analisis) */
export function downloadCSV(filename, header, rows) {
  const cell = (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = '\ufeff' + [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], {type: 'text/csv;charset=utf-8'}));
  const a = Object.assign(document.createElement('a'), {href: url, download: filename});
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------------------------------------------------------------------
 * 10. Foto survei
 * ------------------------------------------------------------------- */
const photoCache = {};
export function findPhoto(file) {
  if (!file) return Promise.resolve(null);
  const base = String(file).split(/[\\/]/).pop();
  const stem = base.replace(/\.(jpe?g|png)$/i, '');
  const cands = [...new Set([base, `${stem}.jpg`, `${stem}.JPG`, `${stem}.jpeg`, `${stem}.png`])];
  if (!photoCache[base]) {
    photoCache[base] = new Promise((resolve) => {
      const tryAt = (i) => {
        if (i >= cands.length) return resolve(null);
        const url = FOTO_DIR + encodeURIComponent(cands[i]);
        const img = new Image();
        img.onload = () => resolve({url, file: cands[i]});
        img.onerror = () => tryAt(i + 1);
        img.src = url;
      };
      tryAt(0);
    });
  }
  return photoCache[base];
}
async function renderPhoto(file, el, caption) {
  const p = await findPhoto(file);
  if (!el.isConnected) return;
  if (!p) {
    el.className = 'dphoto missing';
    el.innerHTML = `${icon('camera', 24)}<span>${file ? `Foto <code>${esc(file)}</code> belum ada di <code>public/foto/</code>` : 'Tidak ada foto survei'}</span>`;
    return;
  }
  el.className = 'dphoto';
  el.innerHTML = `<img src="${p.url}" alt="Foto ${esc(caption)}"/><span class="dphoto-cap">${icon('camera', 13)}${esc(p.file)} · klik untuk perbesar</span>`;
  el.addEventListener('click', () => openLightbox(p.url, caption));
}
export function openLightbox(url, caption) {
  const lb = document.getElementById('lightbox');
  lb.innerHTML = `<button type="button" class="lb-x" aria-label="Tutup">${icon('x', 22)}</button><figure><img src="${url}" alt=""/><figcaption>${esc(caption)}</figcaption></figure>`;
  lb.hidden = false;
  const close = () => { lb.hidden = true; lb.innerHTML = ''; document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  lb.onclick = (e) => { if (e.target === lb || e.target.closest('.lb-x')) close(); };
  document.addEventListener('keydown', onKey);
}

/* ---------------------------------------------------------------------
 * 11. Panel Detail Informasi Spasial
 * ------------------------------------------------------------------- */
const fmtVal = (k, v) => {
  if (v === null || v === undefined || v === '') return '<span class="muted">-</span>';
  if (k === 'Kecamatan') return esc(kecNama(v));
  if (k === 'Luas_m2') return fmtArea(v);
  if (typeof v === 'number') return `${fmt(v, 2)}${UNITS[k] || ''}`;
  return esc(v);
};
const rows = (obj, keys) => `<table class="attr">${keys.filter((k) => k in obj).map((k) => `<tr><th>${esc(FIELD_LABELS[k] || k)}</th><td>${fmtVal(k, obj[k])}</td></tr>`).join('')}</table>`;
const tag = (txt, color, ic) => `<span class="tag" style="--c:${color}">${ic ? icon(ic, 13) : ''}${esc(txt)}</span>`;
const codeBtn = (kode) => `<button type="button" class="code-link" data-goto="${esc(kode)}">${esc(kode)}</button>`;
const section = (ic, title, body) => `<section class="dsec"><h4>${icon(ic, 16)}${title}</h4>${body}</section>`;

function detailTitik(p) {
  const j = JENIS[p.Jenis] || {color: '#475569', icon: 'pin'};
  const near = DATA.nearByKode[p.Kode];
  const buf = DATA.bufferTitik[p.Kode];
  const zones = DATA.union.filter((u) => splitCodes(u.Kode_Titik).includes(p.Kode));
  const cl = DATA.cluster[p.Cluster_ID] || [];
  const relasi = (DATA.tabel.relasi_jalur_titik || []).filter((r) => r.Kode_Titik === p.Kode);
  const lain = splitCodes(buf?.Ttk_Lain || p.Titik_100m);
  const html = `
    <header class="dhead" style="--c:${j.color}">
      <span class="dhead-ic">${icon(j.icon, 24)}</span>
      <div><small>${esc(p.Jenis)}</small><h3>${esc(p.Kode)} · ${esc(p.Nama_Lok || p.Jenis)}</h3>
      <div class="tags">${tag(p.Kondisi, KONDISI[p.Kondisi]?.color, KONDISI[p.Kondisi]?.icon)}${tag('Volume ' + p.Volume, VOLUME[p.Volume]?.color, 'box')}${tag(kecNama(p.Kecamatan), '#0e5a43', 'building')}</div></div>
    </header>
    <div class="dphoto loading" data-photo></div>
    ${p.Cek_Data ? `<div class="warn">${icon('alert', 16)}<span><b>Catatan pemeriksaan data:</b> ${esc(p.Cek_Data)}</span></div>` : ''}
    ${section('list', 'Atribut titik', rows({...p, Waktu: fmtWaktu(p.Waktu)}, ['Kode', 'Jenis', 'Nama_Lok', 'Kondisi', 'Volume', 'Keterangan', 'Waktu', 'Kecamatan', 'Jarak_Batas_Kec_m']))}
    ${section('locate', 'Titik terdekat <small>(tabel Near)</small>', near ? `
      <div class="near-mini"><div>${codeBtn(near.ID_Dekat)} <span>${esc(near.Jns_Dekat)}</span></div><b>${fmt(near.Jarak_m, 2)} m</b></div>
      <p class="small muted">Jarak garis lurus (bukan lewat jalan). Timbal balik: <b>${esc(near.Timbal_Blk)}</b>.</p>
      <button type="button" class="btn btn-soft" data-near="${esc(p.Kode)}">${icon('ruler', 15)}Tampilkan garis di peta</button>` : '<p class="muted">-</p>')}
    ${section('buffer', 'Buffer 100 m', buf ? `
      <p>Luas zona <b>${fmtArea(buf.Luas_m2)}</b>. Titik lain dalam radius 100 m: <b>${buf.N_Ttk_Lain}</b>${lain.length ? ` → ${lain.map(codeBtn).join(' ')}` : ' (berdiri sendiri)'}.</p>
      ${zones.length ? `<p class="small muted">Masuk ${zones.length} poligon union: ${zones.map((z) => `zona ${z.ID_Zona} (${esc(z.Sumber)})`).join(', ')}.</p>` : ''}
      <button type="button" class="btn btn-soft" data-show="buffer_titik">${icon('buffer', 15)}Tampilkan buffer</button>` : '<p class="muted">-</p>')}
    ${section('network', 'Cluster DBSCAN', `
      <div class="near-mini"><div><span class="dot" style="background:${clusterColor(p.Cluster_ID)}"></span> <b>${clusterName(p.Cluster_ID)}</b></div><b>${p.Cluster_ID < 0 ? '–' : cl.length + ' titik'}</b></div>
      <p class="small muted">${p.Cluster_ID < 0 ? 'Tidak punya tetangga dalam radius 500 m (eps), sehingga dianggap noise.' : `Anggota: ${cl.map((c) => c.Kode).sort().map(codeBtn).join(' ')}`}</p>
      <button type="button" class="btn btn-soft" data-show="cluster">${icon('network', 15)}Tampilkan cluster</button>`)}
    ${section('truck', 'Jalur survei terdekat', `
      <p>${clean(p.Jalur_Terdekat) ? `${codeBtn(p.Jalur_Terdekat)} berjarak <b>${fmt(p.Jarak_Jalur_m, 1)} m</b>` : `Tidak ada jalur ≤ 150 m (jalur terdekat ${fmt(p.Jarak_Jalur_m, 1)} m).`}</p>
      ${relasi.map((r) => `<p class="small muted">Relasi ${esc(r.Kode_Jalur)}–${esc(r.Kode_Titik)}: ${esc(r.Status)}${r.Catatan ? `. ${esc(r.Catatan)}` : ''}</p>`).join('')}`)}
  `;
  return {html, photo: p.Foto_File || p.Foto, caption: `${p.Kode} · ${p.Nama_Lok || p.Jenis}`};
}

function detailJalur(p) {
  const c = KONDISI[p.Kondisi]?.color || '#334155';
  const buf = DATA.bufferJalur[p.Kode];
  const cek = (DATA.tabel.cek_jalur_vs_jalan || []).find((r) => r.Kode_Jalur === p.Kode);
  const relasi = (DATA.tabel.relasi_jalur_titik || []).filter((r) => r.Kode_Jalur === p.Kode);
  return {
    html: `
    <header class="dhead" style="--c:${c}"><span class="dhead-ic">${icon('truck', 24)}</span>
      <div><small>${esc(p.Jenis)}</small><h3>${esc(p.Kode)} · ${esc(prettyName(p.Nama))}</h3>
      <div class="tags">${tag(p.Kondisi, c, KONDISI[p.Kondisi]?.icon)}${tag('Volume ' + p.Volume, VOLUME[p.Volume]?.color, 'box')}${tag(fmt(p.Panjang_m, 1) + ' m', '#475569', 'ruler')}</div></div></header>
    <div class="dphoto loading" data-photo></div>
    ${p.Cek_Jalan === 'Periksa' ? `<div class="warn">${icon('alert', 16)}<span>Geometri jalur menyimpang dari jalan RBI (maks ${fmt(p.Jln_Maks, 1)} m). Perlu dicek ulang.</span></div>` : ''}
    ${section('list', 'Atribut jalur', rows(p, ['Kode', 'Nama', 'Jenis', 'Kondisi', 'Volume', 'Ket', 'Panjang_m', 'Ttk_Terkai', 'Jln_Rata', 'Jln_Maks', 'Cek_Jalan']))}
    ${section('pin', 'Titik terkait', relasi.length ? relasi.map((r) => `<div class="near-mini"><div>${codeBtn(r.Kode_Titik)} <span>${esc(r.Status)}</span></div><b>${fmt(r.Jarak_m, 1)} m</b></div>`).join('') : '<p class="muted">-</p>')}
    ${buf ? section('route', 'Buffer 50 m (jalur buruk)', `<p>Luas zona <b>${fmtArea(buf.Luas_m2)}</b>.</p><button type="button" class="btn btn-soft" data-show="buffer_jalur">${icon('route', 15)}Tampilkan buffer</button>`) : ''}
    ${cek ? `<p class="small muted">Cek jaringan jalan: ${esc(cek.Hasil)}.</p>` : ''}`,
    photo: p.Foto, caption: `${p.Kode} · ${p.Nama}`,
  };
}

function detailKawasan(p) {
  const x = (DATA.tabel.kawasan_x_buffer || []).find((r) => r.Kode_Kws === p.Kode);
  return {
    html: `
    <header class="dhead" style="--c:#7c3aed"><span class="dhead-ic">${icon('hexagon', 24)}</span>
      <div><small>Kawasan survei</small><h3>${esc(p.Kode)} · ${esc(p.Jenis)}</h3>
      <div class="tags">${tag(p.Kondisi, KONDISI[p.Kondisi]?.color, KONDISI[p.Kondisi]?.icon)}${tag(fmtArea(p.Luas_m2), '#475569', 'ruler')}</div></div></header>
    <div class="dphoto loading" data-photo></div>
    ${section('list', 'Atribut kawasan', rows(p, ['Kode', 'Nama', 'Jenis', 'Kondisi', 'Ket', 'Luas_m2']))}
    ${x ? section('crosshair', 'Intersect dengan zona buffer', `
      <p>${x.Beririsan === 'Ya' ? `<b>${fmt(x.Persen_Irisan, 1)}%</b> luas kawasan (${fmtArea(x.Luas_Irisan_m2)}) berada di dalam zona buffer` : 'Kawasan ini <b>tidak</b> beririsan dengan zona buffer'}.</p>
      ${clean(x.Buffer_Titik) ? `<p class="small">Buffer titik: ${splitCodes(x.Buffer_Titik).map(codeBtn).join(' ')}</p>` : ''}
      ${clean(x.Titik_di_Dalam) ? `<p class="small">Titik di dalam kawasan: ${splitCodes(x.Titik_di_Dalam).map(codeBtn).join(' ')}</p>` : ''}
      <p class="small muted">Irisan = kedekatan geografis, bukan bukti pencemaran.</p>
      ${x.Beririsan === 'Ya' ? `<button type="button" class="btn btn-soft" data-show="intersect">${icon('crosshair', 15)}Tampilkan intersect</button>` : ''}`) : ''}`,
    photo: p.Foto, caption: `${p.Kode} · ${p.Nama}`,
  };
}

function detailKecamatan(p) {
  const pts = DATA.titik.filter((t) => t.Kecamatan === p.Kecamatan);
  const mini = (label, n, color) => `<div class="bar"><div class="bar-lbl">${esc(label)}</div><div class="bar-track"><div class="bar-fill" style="width:${p.Total ? (n / p.Total) * 100 : 0}%;background:${color}"></div></div><b>${n}</b></div>`;
  return {
    html: `
    <header class="dhead" style="--c:#0e5a43"><span class="dhead-ic">${icon('building', 24)}</span>
      <div><small>Kecamatan · Kota Pekanbaru</small><h3>${esc(kecNama(p.Kecamatan))}</h3>
      <div class="tags">${tag(p.Total + ' titik', '#0e5a43', 'pin')}${tag(fmt(p.Luas_km2, 2) + ' km²', '#475569', 'ruler')}</div></div></header>
    ${p.Total ? `
      ${section('trash', 'Per jenis', mini('TPS', p.J_TPS, JENIS.TPS.color) + mini('Bank Sampah', p.J_BankSmp, JENIS['Bank Sampah'].color) + mini('Pembuangan Liar', p.J_Liar, JENIS['Pembuangan Sampah Liar'].color) + mini('Pembakaran', p.J_Bakar, JENIS['Tempat Pembakaran Sampah'].color))}
      ${section('shield', 'Per kondisi', mini('Baik', p.K_Baik, KONDISI.Baik.color) + mini('Sedang', p.K_Sedang, KONDISI.Sedang.color) + mini('Buruk', p.K_Buruk, KONDISI.Buruk.color))}
      ${section('box', 'Per volume', mini('Sedikit', p.V_Sedikit, VOLUME.Sedikit.color) + mini('Sedang', p.V_Sedang, VOLUME.Sedang.color) + mini('Banyak', p.V_Banyak, VOLUME.Banyak.color))}
      ${section('pin', 'Daftar titik', `<p>${pts.map((t) => codeBtn(t.Kode)).join(' ')}</p>`)}` : '<p class="muted pad">Tidak ada titik survei di kecamatan ini.</p>'}
    <p class="small muted pad">Hasil point in polygon (batas RBI 1:50.000). Mencerminkan lokasi survei, bukan sebaran sampah seluruh kota.</p>`,
  };
}

function detailGeneric(id, p) {
  const def = LAYER_DEFS.find((d) => d.id === id);
  const keys = Object.keys(p).filter((k) => k !== 'geometry' && !k.startsWith('_') && !HIDE_FIELDS.has(k));
  let extra = '';
  if (id === 'near') {
    extra = `<button type="button" class="btn btn-soft" data-near="${esc(p.ID_Asal)}">${icon('ruler', 15)}Sorot pasangan titik</button>`;
  }
  const codes = [...splitCodes(p.Kode_Titik), ...splitCodes(p.Kode_Jalur)];
  if (p.Kode && id !== 'near') codes.unshift(p.Kode);
  const color = id === 'cluster' ? clusterColor(p.Cluster_ID) : (SUMBER[p.Sumber]?.color || '#0e5a43');
  return {
    html: `
    <header class="dhead" style="--c:${color}"><span class="dhead-ic">${icon(def.icon, 24)}</span>
      <div><small>${esc(def.title)}</small><h3>${esc(p.Kode || p.Kode_Kws || (p.ID_Asal ? `${p.ID_Asal} → ${p.ID_Dekat}` : `Zona ${p.ID_Zona}`))}</h3>
      <div class="tags">${p.Sumber ? tag(p.Sumber, color, 'union') : ''}${p.Status ? tag(p.Status, color, 'network') : ''}${p.Jarak_m ? tag(fmt(p.Jarak_m, 2) + ' m', '#475569', 'ruler') : ''}</div></div></header>
    ${section('list', 'Atribut', rows(p, keys))}
    ${codes.length ? section('pin', 'Fitur terkait', `<p>${[...new Set(codes)].map(codeBtn).join(' ')}</p>`) : ''}
    ${extra ? `<div class="pad">${extra}</div>` : ''}
    ${['union', 'intersect', 'buffer_titik', 'buffer_jalur'].includes(id) ? '<p class="small muted pad">Zona buffer = zona kedekatan, bukan zona tercemar.</p>' : ''}`,
  };
}

const PRIORITY = ['titik', 'cluster', 'near', 'jalur', 'kawasan', 'intersect', 'buffer_jalur', 'buffer_titik', 'union', 'kecamatan'];

export function selectFeature(layerId, feature, zoom = false, others = []) {
  state.selected = {layerId, feature};
  const p = feature.getProperties();
  delete p.geometry;
  const builder = {titik: detailTitik, jalur: detailJalur, kawasan: detailKawasan, kecamatan: detailKecamatan}[layerId];
  const d = builder ? builder(p) : detailGeneric(layerId, p);
  const body = document.getElementById('detail-body');
  const alt = others.filter((o) => o.feature !== feature);
  body.innerHTML = `
    <div class="dbar"><span>${icon('info', 16)}Detail Informasi Spasial</span><button type="button" class="dclose" aria-label="Tutup">${icon('x', 18)}</button></div>
    ${d.html}
    ${alt.length ? `<section class="dsec"><h4>${icon('layers', 16)}Fitur lain di lokasi ini</h4><div class="alt-list">${alt.slice(0, 8).map((o, i) => `<button type="button" class="alt" data-alt="${i}">${icon(LAYER_DEFS.find((x) => x.id === o.layerId).icon, 14)}${esc(LAYER_DEFS.find((x) => x.id === o.layerId).title)}: ${esc(o.feature.get('Kode') || o.feature.get('Kode_Kws') || o.feature.get('Kecamatan') || o.feature.get('ID_Asal') || 'zona ' + o.feature.get('ID_Zona'))}</button>`).join('')}</div></section>` : ''}`;
  const panel = document.getElementById('detail');
  panel.classList.add('open');
  if (window.innerWidth < 1500) document.getElementById('legend-card').classList.add('collapsed');
  document.body.classList.add('detail-open');
  panel.scrollTop = 0;
  body.querySelector('.dclose').addEventListener('click', closeDetail);
  const ph = body.querySelector('[data-photo]');
  if (ph) renderPhoto(d.photo, ph, d.caption);
  body.querySelectorAll('[data-goto]').forEach((b) => b.addEventListener('click', () => gotoKode(b.dataset.goto)));
  body.querySelectorAll('[data-near]').forEach((b) => b.addEventListener('click', () => showNearest(b.dataset.near)));
  body.querySelectorAll('[data-show]').forEach((b) => b.addEventListener('click', () => setLayerVisible(b.dataset.show, true)));
  body.querySelectorAll('[data-alt]').forEach((b) => b.addEventListener('click', () => { const o = alt[+b.dataset.alt]; selectFeature(o.layerId, o.feature, false, others); }));

  hiSource.getFeatures().filter((f) => ['ring', 'outline'].includes(f.get('kind'))).forEach((f) => hiSource.removeFeature(f));
  const g = feature.getGeometry();
  if (g.getType() === 'Point') hiSource.addFeature(new Feature({geometry: g.clone(), kind: 'ring'}));
  else hiSource.addFeature(new Feature({geometry: g.clone(), kind: 'outline'}));
  if (zoom) {
    if (g.getType() === 'Point') {
      const c = g.getCoordinates();
      fitTo([c[0], c[1], c[0], c[1]], Math.max(map.getView().getZoom(), 17));
    } else fitTo(g.getExtent(), 17);
  }
}
function closeDetail() {
  document.getElementById('detail').classList.remove('open');
  document.body.classList.remove('detail-open');
  hiSource.getFeatures().filter((f) => ['ring', 'outline'].includes(f.get('kind'))).forEach((f) => hiSource.removeFeature(f));
  state.selected = null;
}
export function gotoKode(kode) {
  const layer = /^P\d/.test(kode) ? 'titik' : /^L\d/.test(kode) ? 'jalur' : /^A\d/.test(kode) ? 'kawasan' : 'kecamatan';
  const f = featureByKode(layer, kode);
  if (!f) return;
  setLayerVisible(layer, true);
  selectFeature(layer, f, true);
}

/* Klik & hover di peta */
function hitsAt(pixel) {
  const out = [];
  map.forEachFeatureAtPixel(pixel, (f, layer) => {
    const id = layer?.get('id');
    if (!id || !LAYERS[id]) return;
    if (!featurePasses(id, f)) return;
    out.push({layerId: id, feature: f});
  }, {hitTolerance: 6});
  return out.sort((a, b) => PRIORITY.indexOf(a.layerId) - PRIORITY.indexOf(b.layerId));
}
map.on('singleclick', (e) => {
  document.getElementById('legend-card').classList.add('collapsed');
  const hits = hitsAt(e.pixel);
  if (state.picking) {
    const t = hits.find((h) => h.layerId === 'titik' || h.layerId === 'cluster');
    if (t) {
      const mode = state.picking;
      setPicking(false);
      if (mode === 'sq') runSpatialQuery(t.feature.get('Kode'));
      else showNearest(t.feature.get('Kode'));
    }
    return;
  }
  if (!hits.length) { closeDetail(); return; }
  selectFeature(hits[0].layerId, hits[0].feature, false, hits);
});
const tip = document.getElementById('hover-tip');
map.on('pointermove', (e) => {
  if (e.dragging) return;
  const hits = hitsAt(e.pixel);
  const h = hits[0];
  map.getTargetElement().style.cursor = h ? 'pointer' : '';
  if (!h || h.layerId === 'kecamatan' && hits.length === 1 && !state.picking) {
    if (h && h.layerId === 'kecamatan') {
      tip.innerHTML = `<b>Kec. ${esc(kecNama(h.feature.get('Kecamatan')))}</b> · ${h.feature.get('Total')} titik`;
      tip.style.cssText = `display:block;left:${e.pixel[0] + 16}px;top:${e.pixel[1] + 12}px`;
    } else tip.style.display = 'none';
    return;
  }
  const f = h.feature;
  let txt;
  if (h.layerId === 'titik' || h.layerId === 'cluster') txt = `<b>${esc(f.get('Kode'))}</b> · ${esc(f.get('Nama_Lok') || f.get('Jenis'))}<br><small>${esc(f.get('Jenis'))} · ${esc(f.get('Kondisi'))} · ${esc(f.get('Volume'))}${h.layerId === 'cluster' ? ' · ' + clusterName(f.get('Cluster_ID')) : ''}</small>`;
  else if (h.layerId === 'near') txt = `<b>${esc(f.get('ID_Asal'))} → ${esc(f.get('ID_Dekat'))}</b> · ${fmt(f.get('Jarak_m'), 2)} m`;
  else if (h.layerId === 'jalur') txt = `<b>${esc(f.get('Kode'))}</b> · ${esc(prettyName(f.get('Nama')))}<br><small>Kondisi ${esc(f.get('Kondisi'))}</small>`;
  else if (h.layerId === 'kawasan') txt = `<b>${esc(f.get('Kode'))}</b> · ${esc(f.get('Jenis'))}`;
  else txt = `<b>${esc(LAYER_DEFS.find((d) => d.id === h.layerId).title)}</b>${f.get('Sumber') ? ' · ' + esc(f.get('Sumber')) : ''}${f.get('Kode') ? ' · ' + esc(f.get('Kode')) : ''}`;
  tip.innerHTML = txt;
  tip.style.cssText = `display:block;left:${e.pixel[0] + 16}px;top:${e.pixel[1] + 12}px`;
});
map.getViewport().addEventListener('mouseleave', () => { tip.style.display = 'none'; });

/* ---------------------------------------------------------------------
 * 12. Router halaman (hash)
 * ------------------------------------------------------------------- */
const ROUTES = ['home', 'peta', 'dashboard', 'analisis', 'tentang'];
let firstMapShow = true;
function route() {
  const r = (location.hash.replace('#', '').split('?')[0]) || 'home';
  const view = ROUTES.includes(r) ? r : 'home';
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.dataset.view === view));
  document.querySelectorAll('#nav-links a').forEach((a) => a.classList.toggle('on', a.dataset.route === view));
  document.body.dataset.view = view;
  document.getElementById('nav-links').classList.remove('open');
  if (view === 'peta') {
    requestAnimationFrame(() => {
      map.updateSize();
      if (firstMapShow && DATA.titik.length) { firstMapShow = false; zoomAll(); }
    });
  } else window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
document.getElementById('nav-toggle').addEventListener('click', () => document.getElementById('nav-links').classList.toggle('open'));

/* Dipanggil dari halaman lain: buka peta dengan layer tertentu */
export function openOnMap({layers = [], only = false, kode = null, near = null} = {}) {
  if (only) LAYER_DEFS.forEach((d) => setLayerVisible(d.id, ['titik', 'kecamatan'].includes(d.id) || layers.includes(d.id)));
  layers.forEach((id) => setLayerVisible(id, true));
  if (location.hash !== '#peta') location.hash = 'peta';
  firstMapShow = false;
  setTimeout(() => {
    map.updateSize();
    if (near) showNearest(near);
    else if (kode) gotoKode(kode);
    else if (layers.length) {
      const ext = createEmpty();
      layers.forEach((id) => extendExtent(ext, LAYERS[id].getSource().getExtent()));
      fitTo(ext, 16);
    }
  }, 60);
}

/* Tooltip grafik (dashboard) */
const ctip = document.getElementById('chart-tip');
document.addEventListener('mousemove', (e) => {
  const t = e.target.closest?.('[data-tip]');
  if (!t) { ctip.style.display = 'none'; return; }
  ctip.innerHTML = t.dataset.tip;
  ctip.style.cssText = `display:block;position:fixed;left:${e.clientX + 14}px;top:${e.clientY + 12}px`;
});

/* ---------------------------------------------------------------------
 * 13. Start
 * ------------------------------------------------------------------- */
hydrateIcons();
route();
loadAll().then(() => {
  buildUI();
  hydrateIcons();
  refresh();
  renderHome();
  renderDashboard();
  renderAnalisis();
  renderTentang();
  hydrateIcons();
  if (document.body.dataset.view === 'peta') { firstMapShow = false; zoomAll(); }
}).catch((err) => {
  console.error(err);
  document.body.insertAdjacentHTML('beforeend', `<div class="load-error">${icon('alert', 18)}Gagal memuat data: ${esc(err.message)}</div>`);
});
