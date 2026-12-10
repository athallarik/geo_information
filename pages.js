/* =====================================================================
 * Halaman: Home, Dashboard Statistik, Hasil Analisis Spasial, Tentang
 * ===================================================================== */
import {icon} from './icons.js';
import {JENIS, KONDISI, VOLUME, SUMBER, CHORO, choroClass, clusterColor, clusterName, kecNama, LAYER_DEFS} from './config.js';
import {DATA, esc, fmt, fmtArea, openOnMap, downloadCSV} from './main.js';

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const count = (arr, k, v) => arr.filter((p) => p[k] === v).length;
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/* ---------------------------------------------------------------------
 * Komponen grafik (HTML murni). Batang tipis, label langsung, tooltip.
 * ------------------------------------------------------------------- */
function hbars(items, {max, unit = 'titik'} = {}) {
  const m = max ?? Math.max(1, ...items.map((i) => i.value));
  return `<div class="hbars">${items.map((i) => `
    <div class="hb" data-tip="<b>${esc(i.label)}</b><br>${i.value} ${unit}${i.tip ? '<br>' + esc(i.tip) : ''}">
      <div class="hb-lbl">${i.icon ? `<span class="hb-ic" style="color:${i.color}">${icon(i.icon, 16)}</span>` : `<span class="hb-sw" style="background:${i.color}"></span>`}<span>${esc(i.label)}</span></div>
      <div class="hb-track"><div class="hb-fill" style="width:${(i.value / m) * 100}%;background:${i.color}"></div></div>
      <b class="hb-val">${i.value}</b>
    </div>`).join('')}</div>`;
}

/* Batang bertumpuk horizontal: rows = [{label, parts:[{key,value}]}] */
function stacked(rows, keys, {unit = 'titik', sublabel} = {}) {
  const max = Math.max(1, ...rows.map((r) => r.parts.reduce((s, p) => s + p.value, 0)));
  const legend = `<div class="ch-legend">${keys.map((k) => `<span><i style="background:${k.color}"></i>${esc(k.label)}</span>`).join('')}</div>`;
  return legend + `<div class="hbars">${rows.map((r) => {
    const tot = r.parts.reduce((s, p) => s + p.value, 0);
    return `<div class="hb">
      <div class="hb-lbl"><span>${esc(r.label)}</span>${sublabel ? `<small>${esc(sublabel(r))}</small>` : ''}</div>
      <div class="hb-track stack">${r.parts.filter((p) => p.value).map((p) => {
        const k = keys.find((x) => x.key === p.key);
        return `<div class="hb-seg" style="width:${(p.value / max) * 100}%;background:${k.color}" data-tip="<b>${esc(r.label)}</b><br>${esc(k.label)}: ${p.value} ${unit}"></div>`;
      }).join('')}</div>
      <b class="hb-val">${tot}</b></div>`;
  }).join('')}</div>`;
}

/* Komposisi (bagian dari keseluruhan): satu batang tersegmen + legenda bernilai */
function donut(items, centerLabel) {
  const total = items.reduce((s, i) => s + i.value, 0) || 1;
  const segs = items.filter((i) => i.value).map((i) => `<div class="seg" style="flex:${i.value};background:${i.color}" data-tip="<b>${esc(i.label)}</b><br>${i.value} ${esc(centerLabel)} (${fmt((i.value / total) * 100, 0)}%)"></div>`).join('');
  return `<div class="comp"><div class="comp-total"><b>${total}</b><span>${esc(centerLabel)}</span></div>
    <div class="comp-bar">${segs}</div>
    <div class="comp-legend">${items.map((i) => `<div data-tip="<b>${esc(i.label)}</b><br>${i.value} ${esc(centerLabel)}"><i style="background:${i.color}"></i><span>${esc(i.label)}</span><b>${i.value}</b><small>${fmt((i.value / total) * 100, 0)}%</small></div>`).join('')}</div></div>`;
}

const kpiTile = (ic, color, value, label, sub) => `<div class="dkpi" style="--c:${color}"><span class="dkpi-ic">${icon(ic, 22)}</span><div><b>${value}</b><span>${esc(label)}</span>${sub ? `<small>${sub}</small>` : ''}</div></div>`;

/* ---------------------------------------------------------------------
 * HOME
 * ------------------------------------------------------------------- */
export function renderHome() {
  const T = DATA.titik;
  const clusters = Object.keys(DATA.cluster).filter((k) => +k >= 0).length;
  document.getElementById('home-kpis').innerHTML = [
    ['pin', T.length, 'titik persampahan'],
    ['truck', DATA.jalur.length, 'jalur survei'],
    ['hexagon', DATA.kawasan.length, 'kawasan survei'],
    ['building', DATA.kecamatan.length, 'kecamatan'],
    ['network', clusters, 'cluster DBSCAN'],
  ].map(([ic, n, l]) => `<div class="hk">${icon(ic, 20)}<b>${n}</b><span>${l}</span></div>`).join('');

  const tgl = [...new Set(T.map((p) => (p.Waktu || '').slice(0, 10)).filter(Boolean))].sort()
    .map((d) => { const [y, m, dd] = d.split('-').map(Number); return `${dd} ${BULAN[m - 1]} ${y}`; });
  const card = (ic, color, title, body) => `<div class="data-card" style="--c:${color}"><span class="dc-ic">${icon(ic, 22)}</span><div><b>${title}</b><p>${body}</p></div></div>`;
  document.getElementById('home-data').innerHTML = [
    card('pin', '#0e5a43', `${T.length} titik persampahan`, Object.keys(JENIS).map((j) => `${j} ${count(T, 'Jenis', j)}`).join(' · ')),
    card('truck', '#1565c0', `${DATA.jalur.length} jalur survei`, `${count(DATA.jalur, 'Kondisi', 'Buruk')} jalur kondisi Buruk (${DATA.jalur.filter((j) => j.Kondisi === 'Buruk').map((j) => j.Kode).join(', ')})`),
    card('hexagon', '#7c3aed', `${DATA.kawasan.length} kawasan survei`, DATA.kawasan.map((k) => `${k.Kode} ${k.Jenis}`).join(' · ')),
    card('calendar', '#ef6c00', 'Waktu survei', tgl.join(' dan ') || '-'),
    card('camera', '#db2777', 'Foto lapangan', 'Diambil dengan Avenza Maps, 40 foto (titik, jalur, kawasan)'),
    card('compass', '#475569', 'Sistem koordinat', 'Analisis di WGS 84 / UTM 47N (EPSG:32647), ditampilkan dalam EPSG:4326'),
  ].join('');
}

/* ---------------------------------------------------------------------
 * DASHBOARD
 * ------------------------------------------------------------------- */
export function renderDashboard() {
  const T = DATA.titik;
  const nearD = DATA.near.map((r) => r.Jarak_m);
  const noise = (DATA.cluster[-1] || []).length;
  const clIds = Object.keys(DATA.cluster).map(Number).filter((i) => i >= 0).sort((a, b) => a - b);
  document.getElementById('dash-kpis').innerHTML = [
    kpiTile('pin', '#0e5a43', T.length, 'Total titik', `${DATA.kecamatan.filter((k) => k.Total).length} dari 12 kecamatan`),
    ...Object.entries(JENIS).map(([k, v]) => kpiTile(v.icon, v.color, count(T, 'Jenis', k), k, `${fmt((count(T, 'Jenis', k) / T.length) * 100, 0)}% dari total`)),
    kpiTile('octagon', '#d32f2f', count(T, 'Kondisi', 'Buruk'), 'Titik kondisi Buruk', `${T.filter((p) => p.Kondisi === 'Buruk' && p.Jenis === 'Pembuangan Sampah Liar').length} di antaranya pembuangan liar`),
    kpiTile('truck', '#1565c0', DATA.jalur.length, 'Jalur survei', `${count(DATA.jalur, 'Kondisi', 'Buruk')} berkondisi Buruk`),
    kpiTile('network', '#7c3aed', clIds.length, 'Cluster DBSCAN', `${noise} titik noise`),
    kpiTile('crosshair', '#be123c', `${(DATA.tabel.kawasan_x_buffer || []).filter((r) => r.Beririsan === 'Ya').length} / ${DATA.kawasan.length}`, 'Kawasan beririsan buffer', (DATA.tabel.kawasan_x_buffer || []).filter((r) => r.Beririsan === 'Ya').map((r) => r.Kode_Kws).join(', ')),
    kpiTile('ruler', '#475569', `${fmt(median(nearD), 0)} m`, 'Median jarak terdekat', `min ${fmt(Math.min(...nearD), 1)} m · maks ${fmt(Math.max(...nearD), 0)} m`),
  ].join('');

  document.getElementById('ch-jenis').innerHTML = hbars(Object.entries(JENIS).map(([k, v]) => ({label: k, value: count(T, 'Jenis', k), color: v.color, icon: v.icon})).sort((a, b) => b.value - a.value));
  document.getElementById('ch-kondisi').innerHTML = donut(Object.entries(KONDISI).map(([k, v]) => ({label: k, value: count(T, 'Kondisi', k), color: v.color})), 'titik');
  document.getElementById('ch-volume').innerHTML = donut(Object.entries(VOLUME).map(([k, v]) => ({label: k, value: count(T, 'Volume', k), color: v.color})), 'titik');

  const kondKeys = Object.entries(KONDISI).map(([k, v]) => ({key: k, label: k, color: v.color}));
  document.getElementById('ch-jenis-kondisi').innerHTML = stacked(
    Object.keys(JENIS).map((j) => ({label: JENIS[j].short, parts: kondKeys.map((k) => ({key: k.key, value: T.filter((p) => p.Jenis === j && p.Kondisi === k.key).length}))})),
    kondKeys,
  ) + `<p class="ch-note">${T.filter((p) => p.Jenis === 'Pembuangan Sampah Liar' && p.Kondisi === 'Buruk').length} dari ${count(T, 'Jenis', 'Pembuangan Sampah Liar')} titik pembuangan liar berkondisi Buruk.</p>`;

  const jenisKeys = [
    {key: 'J_TPS', label: 'TPS', color: JENIS.TPS.color},
    {key: 'J_BankSmp', label: 'Bank Sampah', color: JENIS['Bank Sampah'].color},
    {key: 'J_Liar', label: 'Pembuangan Liar', color: JENIS['Pembuangan Sampah Liar'].color},
    {key: 'J_Bakar', label: 'Pembakaran', color: JENIS['Tempat Pembakaran Sampah'].color},
  ];
  document.getElementById('ch-kecamatan').innerHTML = stacked(
    DATA.kecamatan.map((k) => ({label: kecNama(k.Kecamatan), raw: k, parts: jenisKeys.map((j) => ({key: j.key, value: k[j.key]}))})),
    jenisKeys, {sublabel: (r) => `${fmt(r.raw.Luas_km2, 1)} km²`},
  ) + `<p class="ch-note">5 kecamatan (Bukit Raya, Limapuluh, Marpoyan Damai, Tampan, Tenayan Raya) belum memiliki titik survei. Hasil ini mencerminkan lokasi survei, bukan sebaran sampah seluruh kota.</p>`;

  document.getElementById('ch-cluster').innerHTML = hbars([
    ...clIds.map((i) => ({label: clusterName(i), value: DATA.cluster[i].length, color: clusterColor(i), tip: DATA.cluster[i].map((p) => p.Kode).sort().join(', ')})),
    {label: 'Noise', value: noise, color: clusterColor(-1), tip: (DATA.cluster[-1] || []).map((p) => p.Kode).sort().join(', ')},
  ]) + `<p class="ch-note">eps 500 m, minPts 2. Arahkan kursor ke batang untuk melihat anggota.</p>`;

  document.getElementById('ch-jalur').innerHTML = hbars(Object.entries(KONDISI).map(([k, v]) => ({label: k, value: count(DATA.jalur, 'Kondisi', k), color: v.color, icon: v.icon, tip: DATA.jalur.filter((j) => j.Kondisi === k).map((j) => j.Kode).join(', ')})), {unit: 'jalur'}) +
    `<p class="ch-note">Total panjang jalur ${fmt(DATA.jalur.reduce((s, j) => s + (j.Panjang_m || 0), 0), 0)} m.</p>`;

  const head = ['Kode', 'Jenis', 'Nama lokasi', 'Kondisi', 'Volume', 'Kecamatan', 'Cluster', 'Terdekat', 'Jarak (m)'];
  document.getElementById('tbl-titik').innerHTML = `<table class="tbl"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}<th></th></tr></thead><tbody>${T.map((p) => {
    const n = DATA.nearByKode[p.Kode] || {};
    return `<tr><td><b>${esc(p.Kode)}</b></td><td><span class="tdot" style="background:${JENIS[p.Jenis]?.color}"></span>${esc(p.Jenis)}</td><td>${esc(p.Nama_Lok || '-')}</td>
      <td><span class="pill" style="--c:${KONDISI[p.Kondisi]?.color}">${esc(p.Kondisi)}</span></td><td>${esc(p.Volume)}</td><td>${esc(kecNama(p.Kecamatan))}</td>
      <td class="nw">${clusterName(p.Cluster_ID)}</td><td>${esc(n.ID_Dekat || '-')}</td><td class="num">${fmt(n.Jarak_m, 1)}</td>
      <td><button type="button" class="btn-mini" data-map="${esc(p.Kode)}">${icon('map', 14)}Peta</button></td></tr>`;
  }).join('')}</tbody></table>`;
  document.querySelectorAll('#tbl-titik [data-map]').forEach((b) => b.addEventListener('click', () => openOnMap({kode: b.dataset.map})));
}

/* ---------------------------------------------------------------------
 * HASIL ANALISIS SPASIAL
 * ------------------------------------------------------------------- */
function tbl(head, rows, numCols = []) {
  return `<div class="tbl-wrap"><table class="tbl"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td class="${numCols.includes(i) ? 'num' : ''}">${c ?? '-'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function block({id, ic, color, title, metode, stats, body, layers, note, csv}) {
  return `<article class="an-card" id="an-${id}" style="--c:${color}">
    <header><span class="an-ic">${icon(ic, 22)}</span><div><h2>${title}</h2><p>${metode}</p></div>
    ${csv ? `<button type="button" class="btn btn-outline" data-csv="${csv}">${icon('list', 16)}Unduh CSV</button>` : ''}
    ${layers ? `<button type="button" class="btn btn-primary" data-layers="${layers.join(',')}">${icon('map', 16)}Lihat di peta</button>` : ''}</header>
    ${stats ? `<div class="an-stats">${stats.map(([n, l]) => `<div><b>${n}</b><span>${l}</span></div>`).join('')}</div>` : ''}
    ${body || ''}
    ${note ? `<p class="note">${icon('info', 15)}<span>${note}</span></p>` : ''}
  </article>`;
}

export function renderAnalisis() {
  const T = DATA.titik;
  const bt = Object.values(DATA.bufferTitik);
  const withNb = bt.filter((b) => b.N_Ttk_Lain > 0).sort((a, b) => a.Kode.localeCompare(b.Kode));
  const bj = Object.values(DATA.bufferJalur);
  const uSum = Object.keys(SUMBER).map((s) => {
    const fs = DATA.union.filter((u) => u.Sumber === s);
    return [s, fs.length, fs.reduce((a, u) => a + (u.Luas_m2 || 0), 0)];
  });
  const kx = DATA.tabel.kawasan_x_buffer || [];
  const clIds = Object.keys(DATA.cluster).map(Number).sort((a, b) => a - b);
  const nearD = DATA.near.map((r) => r.Jarak_m);
  const kode = (k) => `<button type="button" class="code-link" data-kode="${esc(k)}">${esc(k)}</button>`;
  const codes = (s) => String(s || '').split(/,\s*/).filter(Boolean).map(kode).join(' ') || '-';
  const dominant = (arr) => {
    const c = {};
    arr.forEach((p) => { c[p.Jenis] = (c[p.Jenis] || 0) + 1; });
    return Object.entries(c).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ');
  };

  const html = [
    `<nav class="an-toc">${[['buffer', 'Buffer'], ['union', 'Union'], ['intersect', 'Intersect'], ['cluster', 'Cluster DBSCAN'], ['near', 'Near'], ['pip', 'Point in polygon'], ['relasi', 'Relasi jalur–titik']].map(([id, l]) => `<a href="#analisis" data-jump="an-${id}">${l}</a>`).join('')}</nav>`,

    block({id: 'buffer', ic: 'buffer', color: '#1565c0', title: 'Buffer titik 100 m dan jalur buruk 50 m',
      metode: 'Buffer FULL / ROUND, dissolve NONE, sehingga satu buffer mewakili satu titik atau jalur.',
      stats: [[bt.length, 'buffer titik 100 m'], [bj.length, 'buffer jalur buruk 50 m'], [withNb.length, 'titik punya tetangga ≤ 100 m'], [bt.length - withNb.length, 'titik berdiri sendiri']],
      body: `<div class="grid-2">
        <div><h3>Titik dengan titik lain dalam 100 m</h3>${tbl(['Titik', 'Jenis', 'Titik lain ≤ 100 m'], withNb.map((b) => [kode(b.Kode), esc(b.Jenis), codes(b.Ttk_Lain)]))}</div>
        <div><h3>Buffer jalur kondisi Buruk</h3>${tbl(['Jalur', 'Nama', 'Titik terkait', 'Luas'], bj.map((b) => [kode(b.Kode), esc(b.Nama), codes(b.Ttk_Terkai), fmtArea(b.Luas_m2)]), [3])}</div></div>`,
      layers: ['buffer_titik', 'buffer_jalur']}),

    block({id: 'union', ic: 'union', color: '#14b8a6', title: 'Union buffer',
      metode: 'Union buffer titik 100 m dan buffer jalur 50 m. Hasilnya poligon tanpa tumpang tindih, dengan sumber zona di setiap poligon.',
      stats: [[DATA.union.length, 'poligon union'], ...uSum.map(([s, n]) => [n, SUMBER[s].label.toLowerCase()])],
      body: tbl(['Sumber', 'Jumlah poligon', 'Total luas'], uSum.map(([s, n, a]) => [`<span class="tdot" style="background:${SUMBER[s].color}"></span>${esc(SUMBER[s].label)}`, n, fmtArea(a)]), [1, 2]),
      layers: ['union'], note: 'Union menunjukkan zona kedekatan dan asal zonanya, bukan zona tercemar.'}),

    block({id: 'intersect', ic: 'crosshair', color: '#e11d48', title: 'Intersect kawasan survei × zona buffer',
      metode: 'Intersect kawasan survei dengan hasil union, sehingga tersisa bagian kawasan yang masuk zona buffer.',
      stats: [[kx.filter((r) => r.Beririsan === 'Ya').length + ' / ' + kx.length, 'kawasan beririsan'], [DATA.features.intersect.length, 'poligon intersect']],
      body: tbl(['Kawasan', 'Nama', 'Luas kawasan', 'Luas irisan', '% irisan', 'Buffer titik', 'Titik di dalam'],
        kx.map((r) => [kode(r.Kode_Kws), esc(r.Nama), fmtArea(r.Luas_Kws_m2), fmtArea(r.Luas_Irisan_m2), `<b>${fmt(r.Persen_Irisan, 1)}%</b>`, codes(r.Buffer_Titik), codes(r.Titik_di_Dalam)]), [2, 3, 4]),
      layers: ['intersect', 'kawasan'], note: 'Irisan hanya berarti kedekatan geografis, bukan bukti pencemaran atau risiko.'}),

    block({id: 'cluster', ic: 'network', color: '#7c3aed', title: 'Clustering DBSCAN', csv: 'cluster',
      metode: 'eps = 500 m, minPts = 2. Rentang eps 400–600 m memberi struktur yang sama (5 cluster).',
      stats: [[clIds.filter((i) => i >= 0).length, 'cluster'], [(DATA.cluster[-1] || []).length, 'titik noise'], [Math.max(...clIds.map((i) => (i >= 0 ? DATA.cluster[i].length : 0))), 'anggota cluster terbesar']],
      body: tbl(['Cluster', 'Jumlah', 'Anggota', 'Komposisi jenis'], clIds.map((i) => [
        `<span class="tdot" style="background:${clusterColor(i)}"></span><b>${clusterName(i)}</b>`, DATA.cluster[i].length,
        DATA.cluster[i].map((p) => p.Kode).sort().map(kode).join(' '), esc(dominant(DATA.cluster[i]))]), [1]),
      layers: ['cluster'], note: 'Sampel 30 titik ditentukan surveyor (tidak acak). Cluster mencerminkan lokasi survei, bukan pola sampah kota.'}),

    block({id: 'near', ic: 'ruler', color: '#475569', title: 'Near: titik persampahan terdekat', csv: 'near',
      metode: 'Generate Near Table (planar, meter), satu titik terdekat per titik. Jarak = garis lurus, bukan lewat jalan.',
      stats: [[`${fmt(Math.min(...nearD), 2)} m`, 'jarak terpendek'], [`${fmt(median(nearD), 2)} m`, 'median'], [`${fmt(Math.max(...nearD), 2)} m`, 'jarak terjauh'], [DATA.near.filter((r) => r.Timbal_Blk === 'Ya').length, 'pasangan timbal balik']],
      body: tbl(['Asal', 'Jenis asal', 'Terdekat', 'Jenis terdekat', 'Jarak (m)', 'Timbal balik', ''],
        [...DATA.near].sort((a, b) => a.Jarak_m - b.Jarak_m).map((r) => [kode(r.ID_Asal), esc(r.Jenis_Asal), kode(r.ID_Dekat), esc(r.Jns_Dekat), fmt(r.Jarak_m, 2), esc(r.Timbal_Blk),
          `<button type="button" class="btn-mini" data-near="${esc(r.ID_Asal)}">${icon('locate', 14)}Peta</button>`]), [4]),
      layers: ['near']}),

    block({id: 'pip', ic: 'building', color: '#0e5a43', title: 'Point in polygon: jumlah titik per kecamatan',
      metode: 'Spatial join titik ke batas 12 kecamatan Kota Pekanbaru (RBI 1:50.000), JOIN_ONE_TO_ONE.',
      stats: [[DATA.kecamatan.filter((k) => k.Total).length + ' / 12', 'kecamatan berisi titik'], [T.length, 'titik terhitung']],
      body: tbl(['Kecamatan', 'Total', 'TPS', 'Bank Sampah', 'Liar', 'Bakar', 'Baik', 'Sedang', 'Buruk', 'Luas (km²)'],
        DATA.kecamatan.map((k) => [`<span class="tdot" style="background:${choroClass(k.Total).color};border:1px solid #0e5a43"></span>${esc(kecNama(k.Kecamatan))}`, `<b>${k.Total}</b>`, k.J_TPS, k.J_BankSmp, k.J_Liar, k.J_Bakar, k.K_Baik, k.K_Sedang, k.K_Buruk, fmt(k.Luas_km2, 2)]), [1, 2, 3, 4, 5, 6, 7, 8, 9]),
      layers: ['kecamatan'], note: 'Titik P01, P09, dan P30 berjarak ≤ 100 m dari batas kecamatan. Karena batas berskala 1:50.000, penempatannya perlu dicek bila hasilnya krusial. Analisis dibatasi pada tingkat kecamatan.'}),

    block({id: 'relasi', ic: 'truck', color: '#1565c0', title: 'Relasi jalur–titik dan cek jaringan jalan',
      metode: 'Jarak tiap titik ke jalur survei (≤ 50 m = terkait, 50–150 m = perlu verifikasi) dan penyimpangan jalur terhadap jalan RBI.',
      body: `<div class="grid-2">
        <div><h3>Relasi jalur–titik</h3>${tbl(['Jalur', 'Titik', 'Jarak (m)', 'Status'], (DATA.tabel.relasi_jalur_titik || []).map((r) => [kode(r.Kode_Jalur), kode(r.Kode_Titik), fmt(r.Jarak_m, 1), esc(r.Status)]), [2])}</div>
        <div><h3>Jalur vs jaringan jalan</h3>${tbl(['Jalur', 'Panjang (m)', 'Rata-rata (m)', 'Maks (m)', 'Hasil'], (DATA.tabel.cek_jalur_vs_jalan || []).map((r) => [kode(r.Kode_Jalur), r.Panjang_m, r.Jarak_Rata_m, r.Jarak_Maks_m, esc(r.Hasil)]), [1, 2, 3])}</div></div>`,
      layers: ['jalur']}),
  ].join('');

  const root = document.getElementById('analisis-body');
  root.innerHTML = html;
  root.querySelectorAll('[data-layers]').forEach((b) => b.addEventListener('click', () => openOnMap({layers: b.dataset.layers.split(','), only: true})));
  root.querySelectorAll('[data-kode]').forEach((b) => b.addEventListener('click', () => openOnMap({kode: b.dataset.kode})));
  root.querySelectorAll('[data-near]').forEach((b) => b.addEventListener('click', () => openOnMap({layers: ['near'], near: b.dataset.near})));
  root.querySelectorAll('[data-csv]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.csv === 'near') {
      downloadCSV('near_titik_terdekat.csv', ['ID_Asal', 'Jenis_Asal', 'ID_Dekat', 'Jns_Dekat', 'Jarak_m', 'Timbal_Blk'],
        DATA.near.map((r) => [r.ID_Asal, r.Jenis_Asal, r.ID_Dekat, r.Jns_Dekat, r.Jarak_m, r.Timbal_Blk]));
    } else {
      downloadCSV('cluster_dbscan.csv', ['Kode', 'Jenis', 'Kondisi', 'Volume', 'Kecamatan', 'Cluster_ID', 'Status', 'N_Anggota', 'Eps_m', 'MinPts'],
        DATA.titik.map((p) => [p.Kode, p.Jenis, p.Kondisi, p.Volume, kecNama(p.Kecamatan), p.Cluster_ID, p.Status, p.N_Anggota, 500, 2]));
    }
  }));
  root.querySelectorAll('[data-jump]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    document.getElementById(a.dataset.jump).scrollIntoView({behavior: 'smooth', block: 'start'});
  }));
}

/* ---------------------------------------------------------------------
 * TENTANG
 * ------------------------------------------------------------------- */
export function renderTentang() {
  const api = import.meta.env.VITE_API_URL;
  document.getElementById('tentang-body').innerHTML = `
  <article class="panel">
    <h2>${icon('info', 20)}Deskripsi</h2>
    <p>WebGIS ini menampilkan hasil survei dan analisis spasial persampahan di Kota Pekanbaru. Pengguna dapat menampilkan dan menyembunyikan layer, menyaring titik, mengklik objek untuk melihat detail dan foto, mencari titik terdekat, menjalankan spatial query berdasarkan radius, serta melihat rekap statistik dan hasil analisis.</p>
  </article>
  <article class="panel">
    <h2>${icon('target', 20)}Metodologi dan parameter</h2>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Analisis</th><th>Parameter</th><th>Keterangan</th></tr></thead><tbody>
      <tr><td><b>Buffer titik</b></td><td>100 m, FULL / ROUND, dissolve NONE</td><td>Satu zona per titik (30 poligon)</td></tr>
      <tr><td><b>Buffer jalur</b></td><td>50 m, hanya jalur kondisi Buruk</td><td>L01 dan L03</td></tr>
      <tr><td><b>Union</b></td><td>Buffer titik ∪ buffer jalur</td><td>42 poligon dengan sumber Titik / Jalur / Titik+Jalur</td></tr>
      <tr><td><b>Intersect</b></td><td>Kawasan survei ∩ union buffer</td><td>Bagian kawasan di dalam zona kedekatan</td></tr>
      <tr><td><b>Clustering DBSCAN</b></td><td>eps 500 m, minPts 2</td><td>eps 400–600 m memberi 5 cluster yang sama; noise = -1</td></tr>
      <tr><td><b>Near</b></td><td>Planar, meter, 1 titik terdekat</td><td>Jarak garis lurus, bukan lewat jaringan jalan</td></tr>
      <tr><td><b>Point in polygon</b></td><td>Spatial join, JOIN_ONE_TO_ONE</td><td>12 kecamatan, batas RBI 1:50.000</td></tr>
      <tr><td><b>Spatial query</b></td><td>Radius 100 m – 2 km dari titik pilihan</td><td>Jarak garis lurus dihitung di browser</td></tr>
    </tbody></table></div>
    <p class="small muted">Analisis dihitung di ArcMap 10.8 / Python dalam WGS 84 / UTM Zone 47N (EPSG:32647), lalu ditampilkan di WebGIS dalam EPSG:4326. Tidak ada klasifikasi risiko rendah, sedang, atau tinggi karena data belum mendukung.</p>
  </article>
  <article class="panel">
    <h2>${icon('book', 20)}Sumber data</h2>
    <ul class="notes">
      <li>Survei lapangan dengan Avenza Maps pada 3 dan 8 Oktober 2026: 30 titik persampahan, 5 jalur, 5 kawasan, dan 40 foto.</li>
      <li>Batas administrasi kecamatan Kota Pekanbaru dari RBI skala 1:50.000 (12 kecamatan).</li>
      <li>Basemap: OpenStreetMap dan Esri World Imagery.</li>
    </ul>
  </article>
  <article class="panel">
    <h2>${icon('layers', 20)}Layer yang digunakan</h2>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Layer</th><th>File GeoJSON</th><th>Tabel PostGIS</th><th>Fitur</th></tr></thead><tbody>
    ${LAYER_DEFS.slice().reverse().map((d) => `<tr><td>${icon(d.icon, 15)} ${esc(d.title)}</td><td><code>${d.file}.geojson</code></td><td><code>${d.table}</code></td><td class="num">${DATA.features[d.id]?.length ?? '-'}</td></tr>`).join('')}
    </tbody></table></div>
    <p class="small muted">Sumber data aktif: <b>${api ? `API PostGIS (${esc(api)})` : 'file GeoJSON statis (public/data)'}</b>.</p>
  </article>
  <article class="panel">
    <h2>${icon('database', 20)}Basis data PostgreSQL + PostGIS</h2>
    <p>Semua layer bisa disimpan di PostGIS dan dikirim ke OpenLayers dalam format GeoJSON. Tabel utama: <code>titik_persampahan</code>, <code>jalur_persampahan</code>, <code>kawasan_survei</code>, <code>buffer_titik</code>, <code>buffer_jalur</code>, <code>cluster_persampahan</code>, <code>near_persampahan</code>, dan <code>kecamatan</code>, ditambah <code>union_buffer</code> dan <code>intersect_kawasan_buffer</code>.</p>
    <ol class="steps">
      <li>Buat database: <code>createdb sig_persampahan</code></li>
      <li>Jalankan skema dan data: <code>psql -d sig_persampahan -f sql/01_schema.sql</code> lalu <code>psql -d sig_persampahan -f sql/02_data.sql</code></li>
      <li>Jalankan API: <code>npm run api</code> (port 3000, atur koneksi lewat variabel <code>PG*</code>)</li>
      <li>Buat file <code>.env</code> berisi <code>VITE_API_URL=/api</code>, lalu <code>npm run dev</code></li>
    </ol>
    <p class="small muted">Contoh query GeoJSON: <code>SELECT json_build_object('type','FeatureCollection','features',json_agg(ST_AsGeoJSON(t.*)::json)) FROM titik_persampahan t;</code></p>
  </article>
  <article class="panel">
    <h2>${icon('box', 20)}Teknologi</h2>
    <div class="tech">${[['Vite', 'build tool & dev server'], ['OpenLayers 10', 'peta interaktif'], ['OpenStreetMap', 'basemap jalan'], ['Esri World Imagery', 'basemap satelit'], ['PostgreSQL + PostGIS', 'basis data spasial'], ['Node.js + pg', 'API GeoJSON'], ['ArcMap 10.8 / Python', 'analisis spasial']].map(([a, b]) => `<div><b>${a}</b><span>${b}</span></div>`).join('')}</div>
  </article>
  <article class="panel">
    <h2>${icon('alert', 20)}Keterbatasan dan catatan data</h2>
    <ul class="notes">
      <li>Sampel kecil (30 titik) dan tidak acak, sehingga cluster dan jumlah per kecamatan mencerminkan lokasi survei, bukan sebaran sampah seluruh kota.</li>
      <li>Batas kecamatan berskala 1:50.000. Titik P01, P09, dan P30 berjarak 100 m atau kurang dari batas, jadi penempatan kecamatannya perlu dicek bila hasilnya krusial.</li>
      <li>Kolom jenis pada data titik asli bergeser. Jenis sebenarnya diambil dari kolom lokasi foto (TPS 12, Bank Sampah 9, Pembuangan Liar 7, Pembakaran 2).</li>
      <li>P12 dan P15 berkondisi Buruk tetapi keterangannya “tidak dalam kondisi buruk”. P05 berkondisi Baik tetapi keterangannya “berantakan”. Kondisi ini ditandai di detail titik.</li>
      <li>P20–P23 dan P25–P27 berjenis Bank Sampah, padahal nama fotonya “Tempat Sampah”. Perlu diverifikasi.</li>
      <li>Jalur L01 menyimpang hingga 50 m dari jalan RBI. P04 (“jl Geso”) berjarak 1,12 km dari L03 (“jlGeso”).</li>
      <li>Jarak near adalah jarak garis lurus. Zona buffer, union, dan intersect adalah zona kedekatan, bukan zona tercemar.</li>
    </ul>
  </article>
  <article class="panel team">
    <h2>${icon('users', 20)}Tim</h2>
    <p><b>Kelompok 7</b> · Mata kuliah Sistem Informasi Geografis · Politeknik Caltex Riau · 2026</p>
  </article>`;
}
