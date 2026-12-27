'use strict';
const HOTEL = { t: 'hotel', n: 'Hotel Star Plaza Ikebukuro', p: [139.70792, 35.73270], sub: '2-10-2 Ikebukuro, Toshima-ku' };
const CATS = {
  wc: { label: 'Toilettes', one: 'Toilettes', filters: [['w', 'Accessible fauteuil'], ['b', 'Table à langer']] },
  atm: { label: 'ATM', one: 'ATM', filters: [['f', 'Cartes étrangères']] },
  konbini: { label: 'Konbini', one: 'Konbini', filters: [['a', 'Avec ATM Seven Bank']] },
};
const OPS = { TokyoMetro: 'Tokyo Metro', Toei: 'Toei', 'JR-East': 'JR East', 'JR-Central': 'JR Central', Seibu: 'Seibu', Tobu: 'Tobu', Tokyu: 'Tokyu', Keio: 'Keio', Odakyu: 'Odakyu', Keisei: 'Keisei', Keikyu: 'Keikyu', TWR: 'Rinkai', MIR: 'Tsukuba Express' };
const $ = id => document.getElementById(id);
const store = { get(k) { try { return JSON.parse(localStorage.getItem('tqm.' + k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem('tqm.' + k, JSON.stringify(v)); } catch {} } };
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v; else if (v != null) e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter(x => x != null && x !== '')); return e;
}

// --- Géométrie
const rad = d => d * Math.PI / 180;
function dist(a, b) { const x = rad(b[0] - a[0]) * Math.cos(rad((a[1] + b[1]) / 2)), y = rad(b[1] - a[1]); return Math.hypot(x, y) * 6371000; }
function bearing(a, b) { const x = rad(b[0] - a[0]) * Math.cos(rad((a[1] + b[1]) / 2)), y = rad(b[1] - a[1]); return (Math.atan2(x, y) * 180 / Math.PI + 360) % 360; }
const fmt = m => m < 1000 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(m < 10000 ? 1 : 0).replace('.', ',') + ' km';
// Les rues rallongent la ligne droite d'environ 30 % ; 80 m par minute à pied.
const walk = m => { const n = Math.max(1, Math.round(m * 1.3 / 80)); return n < 60 ? `~${n} min` : `~${Math.floor(n / 60)} h ${String(n % 60).padStart(2, '0')}`; };

// --- État
let map, RAIL, POI = {}, me = null, heading = null, mode = 'free', target = null, view = null, watch = null, gpsWarned = false;
let theme = store.get('theme') || (matchMedia('(prefers-color-scheme: light)').matches ? 'day' : 'night');
const active = { wc: '', atm: 'f', konbini: '' };
const nearTokyo = p => dist(p, [139.76, 35.68]) < 60000;
function origin() { if (me && nearTokyo(me)) return { p: me, from: 'depuis ta position' }; const c = map.getCenter(); return { p: [c.lng, c.lat], from: 'depuis le centre de la carte' }; }

// --- Fenêtres
let toastT;
function toast(msg, ms = 5000) { $('toast').textContent = msg; $('toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => $('toast').hidden = true, ms); }
$('toast').onclick = () => $('toast').hidden = true;
function head(title, sub) {
  const x = h('button', { class: 'x', 'aria-label': 'Fermer', onclick: closePanel }, sprite('close', 24));
  return h('div', { class: 'head' }, h('h2', {}, title, sub ? h('small', {}, sub) : null), x);
}
function show(v, ...kids) {
  view = v; $('panel').replaceChildren(...kids.filter(Boolean)); $('panel').hidden = false;
  for (const b of $('menu').children) b.setAttribute('aria-pressed', String(b.dataset.k === v.k));
}
function closePanel() { view = null; $('panel').hidden = true; for (const b of $('menu').children) b.setAttribute('aria-pressed', 'false'); $('panel').replaceChildren(); filterPoi(); }
function fly(p, z = 16.5) {
  setMode('free');
  const bottom = $('bottom').offsetHeight + 20, reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  map.easeTo({ center: p, zoom: Math.max(map.getZoom(), z), offset: [0, -(bottom - 90) / 2], duration: reduce ? 0 : 600 });
}

// --- Points d'intérêt
function filterPoi() {
  const c = view && CATS[view.k] ? view.k : null;
  if (!map.getLayer('poi')) return;
  const f = c && active[c];
  map.setFilter('poi', c ? ['all', ['==', ['get', 't'], c], ...(f ? [['in', f, ['get', 'f']]] : [])] : null);
  map.setLayerZoomRange('poi', c ? 13 : 14.7, 24);
}
const nearest = (list, p, n) => list.map(o => [dist(p, o.p), o]).sort((a, b) => a[0] - b[0]).slice(0, n);
function facts(o) {
  const f = o.f || '', a = [];
  if (o.t === 'wc') {
    if (f.includes('g')) a.push('Gratuit'); if (f.includes('p')) a.push('Payant'); if (f.includes('c')) a.push('Réservé aux clients');
    if (f.includes('w')) a.push('Accessible fauteuil'); if (f.includes('b')) a.push('Table à langer');
    if (o.lv) a.push(levelName(o.lv));
  }
  if (o.t === 'atm') { a.push(f.includes('f') ? 'Accepte en général les cartes étrangères' : 'Cartes étrangères non garanties'); if (f.includes('k')) a.push('Dans le 7-Eleven'); }
  if (o.t === 'konbini' && f.includes('a')) a.push('ATM Seven Bank à l\'intérieur');
  if (f.includes('h')) a.push('Ouvert 24 h/24');
  return a;
}
// OSM : 0 = rez-de-chaussée. Au Japon, le rez-de-chaussée est le 1F.
function levelName(l) { const n = Number(l); return Number.isInteger(n) ? (n < 0 ? `Sous-sol B${-n}` : `Étage ${n + 1}F`) : ''; }
const title = o => o.n || CATS[o.t]?.one || '';
function row(o, d, icon, sub) {
  return h('button', { class: 'row', onclick: () => select(o) }, icon, h('span', { class: 'main' }, h('b', {}, title(o)), sub), h('span', { class: 'd' }, fmt(d), h('span', {}, walk(d))));
}
function openCat(k) {
  const c = CATS[k], { p, from } = origin(), f = active[k];
  const list = nearest(POI[k].filter(o => !f || o.f.includes(f)), p, 12);
  const far = !list.length || list[0][0] > 5000;
  show({ k, list: true }, head(c.label, 'Les plus proches ' + from),
    h('div', { class: 'filters' }, c.filters.map(([key, label]) => h('button', { 'aria-pressed': String(f === key), onclick: () => { active[k] = f === key ? '' : key; openCat(k); } }, label))),
    h('div', { class: 'scroll' }, far ? h('p', { class: 'empty' }, 'Rien à moins de 5 km. La carte couvre le centre de Tokyo : déplace-la vers la ville, puis rouvre cette liste.')
      : list.map(([d, o]) => { const s = facts(o).filter(x => !(f === 'f' && x.startsWith('Accepte'))).join(', '); return row(o, d, sprite(k, 32), s ? h('span', { class: 'sub' }, s) : null); })));
  filterPoi();
  if (!far) { // Cadre l'origine et les trois premiers résultats
    const b = new maplibregl.LngLatBounds(p, p); list.slice(0, 3).forEach(([, o]) => b.extend(o.p)); setMode('free');
    map.fitBounds(b, { padding: { top: 110, left: 50, right: 80, bottom: $('bottom').offsetHeight + 40 }, maxZoom: 17, duration: 500 });
  }
}
function gmaps(o, transit) {
  const q = new URLSearchParams({ api: 1, destination: o.p[1] + ',' + o.p[0], travelmode: transit ? 'transit' : 'walking' });
  return h('a', { class: 'act quiet', target: '_blank', rel: 'noopener', href: 'https://www.google.com/maps/dir/?' + q }, transit ? 'Trajet en train (Google Maps)' : 'Trajet à pied (Google Maps)');
}
function followBtn(o) {
  const on = target && target.p[0] === o.p[0] && target.p[1] === o.p[1];
  return h('button', { class: 'act', onclick: () => { setTarget(on ? null : o); if (on) select(o, true); else closePanel(); } }, on ? 'Arrêter le guidage' : 'Me guider');
}
let cursor;
function pin(p) {
  if (!cursor) cursor = new maplibregl.Marker({ element: h('div', { class: 'cursor' }, sprite('cursor', 32)), anchor: 'bottom', offset: [0, -14] });
  cursor.setOffset([0, p[0] === HOTEL.p[0] && p[1] === HOTEL.p[1] ? -46 : -14]).setLngLat(p).addTo(map);
}
function select(o, stay) {
  if (o.t === 'station') return openStation(o, stay);
  const { p, from } = origin(), d = dist(p, o.p), info = o.sub ? [o.sub] : facts(o);
  show({ k: o.t, o }, head(title(o), `${fmt(d)}, ${walk(d)} à pied ${from}`),
    h('div', { class: 'scroll' }, info.length ? h('p', { class: 'facts' }, info.join('. ') + '.') : null,
      h('div', { class: 'acts' }, followBtn(o), gmaps(o)), o.t === 'hotel' ? h('div', { class: 'acts', style: 'grid-template-columns:1fr' }, gmaps(o, true)) : null));
  filterPoi(); pin(o.p); if (!stay) fly(o.p);
}

// --- Métro
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9\u3040-\u9fff]/g, '').replace(/ou/g, 'o').replace(/uu/g, 'u').replace(/oo/g, 'o');
const dots = s => h('span', { class: 'dots' }, s.l.map(i => h('i', { style: 'background:' + RAIL.lines[i].c })));
function openMetro() {
  const { p, from } = origin(), box = h('div', { class: 'scroll' });
  const fill = q => {
    const n = norm(q);
    const list = n ? RAIL.st.filter(s => s.key.includes(n) || s.j.includes(q.trim())).sort((a, b) => (b.key.startsWith(n) - a.key.startsWith(n)) || b.l.length - a.l.length).slice(0, 15).map(s => [dist(p, s.p), s]) : nearest(RAIL.st, p, 8);
    box.replaceChildren(...(list.length ? list.map(([d, s]) => row(s, d, sprite('metro', 32), dots(s))) : [h('p', { class: 'empty' }, 'Aucune station à ce nom. Essaie en lettres latines, par exemple « Shinjuku ».')]));
  };
  const q = h('input', { id: 'q', type: 'search', placeholder: 'Chercher une station', 'aria-label': 'Chercher une station', autocomplete: 'off', autocorrect: 'off', enterkeyhint: 'search', oninput: e => fill(e.target.value), onkeydown: e => { if (e.key === 'Enter') e.target.blur(); } });
  show({ k: 'metro', list: true }, head('Métro et trains', 'Stations proches ' + from), q, box); fill(''); filterPoi();
}
function openStation(s, stay) {
  const { p, from } = origin(), d = dist(p, s.p);
  const lines = s.l.map(i => {
    const L = RAIL.lines[i], at = L.s.indexOf(s.i), n = L.s.length;
    const g = k => { if (L.l) k = (k + n) % n; return L.s[k] != null && L.s[k] !== s.i ? RAIL.st[L.s[k]].n : null; };
    const nb = [g(at - 1), g(at + 1)].filter(Boolean);
    return h('div', { class: 'line' }, h('i', { style: 'background:' + L.c }), h('div', {}, h('b', {}, L.n + (OPS[L.o] ? `, ${OPS[L.o]}` : '')), h('span', {}, 'Vers ' + nb.join(' ou '))));
  });
  show({ k: 'metro', o: s }, head(`${s.n} ${s.j}`, `${fmt(d)}, ${walk(d)} à pied ${from}`), h('div', { class: 'scroll' }, h('div', { class: 'acts' }, followBtn(s), gmaps(s, true)), lines));
  filterPoi(); pin(s.p); if (!stay) fly(s.p, 15.5);
}

// --- Guidage : flèche et pointillés à vol d'oiseau, fonctionne hors ligne
function setTarget(o) { target = o; store.set('target', o); if (!o && cursor) cursor.remove(); if (o) { pin(o.p); if (me && nearTokyo(me)) { setMode('free'); map.fitBounds(new maplibregl.LngLatBounds(me, me).extend(o.p), { padding: { top: 110, left: 60, right: 80, bottom: 130 }, maxZoom: 17.5 }); } } tracker(); }
function tracker() {
  const o = target || HOTEL, { p } = origin(), d = dist(p, o.p), here = me && nearTokyo(me);
  $('t-name').textContent = target ? title(o) : 'Hôtel';
  $('t-dist').textContent = here && d < 25 ? 'Tu y es' : `${fmt(d)}  ${walk(d)}`;
  $('arrow').style.transform = `rotate(${bearing(p, o.p) - map.getBearing()}deg)`;
  map.getSource('guide')?.setData(target && here ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [me, o.p] } } : empty());
}

// --- Position et boussole
let meM, coneM;
function setMode(m) { mode = m; $('locate').dataset.mode = m; $('locate').replaceChildren(sprite('target', 28, m === 'free' ? '#fff' : '#1a1e63')); }
function onPos(e) {
  const first = !me; me = [e.coords.longitude, e.coords.latitude];
  if (!meM) meM = new maplibregl.Marker({ element: h('div', { class: 'me' }, sprite('hero', 44)), anchor: 'center' }).setLngLat(me).addTo(map);
  meM.setLngLat(me); coneM?.setLngLat(me);
  if (first && !nearTokyo(me)) { setMode('free'); toast('Tu n\'es pas à Tokyo : les distances partent du centre de la carte.'); }
  else if (first && mode === 'free' && !view) { setMode('follow'); }
  if (mode !== 'free' && nearTokyo(me)) map.easeTo({ center: me, zoom: first ? 16 : map.getZoom(), duration: 500 });
  tracker();
}
function onPosErr(e) {
  if (e.code === 1) { stopGps(); setMode('free'); toast('Position refusée. Sur iPhone : Réglages > Confidentialité et sécurité > Service de localisation > Safari (Sites web), puis « Lorsque l\'app est active ».', 11000); }
  else if (!gpsWarned) { gpsWarned = true; toast('Signal GPS introuvable. Rapproche-toi d\'une sortie ou d\'une fenêtre ; la recherche continue.'); }
}
function stopGps() { if (watch != null) navigator.geolocation.clearWatch(watch); watch = null; }
function startGps() {
  if (!navigator.geolocation) return toast('Ce navigateur ne donne pas accès à la position.');
  if (watch == null) watch = navigator.geolocation.watchPosition(onPos, onPosErr, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
}
let compassOn = false, lastTurn = 0;
function onHeading(e) {
  const hd = e.webkitCompassHeading ?? (e.absolute && e.alpha != null ? 360 - e.alpha : null);
  if (hd == null || !me) return;
  heading = (hd + (screen.orientation?.angle ?? window.orientation ?? 0) + 360) % 360;
  if (!coneM) coneM = new maplibregl.Marker({ element: h('div', { class: 'cone' }), rotationAlignment: 'map' }).setLngLat(me).addTo(map);
  coneM.setRotation(heading);
  if (mode === 'compass' && Date.now() - lastTurn > 120) { lastTurn = Date.now(); map.easeTo({ bearing: heading, center: me, duration: 150 }); }
}
async function startCompass() { // iOS exige un geste de l'utilisateur
  if (compassOn) return;
  try {
    const D = window.DeviceOrientationEvent; if (!D) return;
    if (D.requestPermission && await D.requestPermission() !== 'granted') return;
    compassOn = true;
    addEventListener('ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation', onHeading);
  } catch {}
}
$('locate').onclick = () => {
  startCompass(); startGps();
  if (!me) { setMode('follow'); return toast('Recherche de ta position…', 2500); }
  if (!nearTokyo(me)) return toast('Tu n\'es pas à Tokyo pour l\'instant.');
  if (mode === 'follow' && heading != null) { setMode('compass'); return; }
  if (mode === 'compass') map.easeTo({ bearing: 0 });
  setMode('follow'); map.easeTo({ center: me, zoom: Math.max(map.getZoom(), 16), duration: 500 });
};

// --- Thème
function applyTheme() {
  $('theme').replaceChildren(sprite(theme === 'night' ? 'sun' : 'moon', 28));
  if (map) for (const l of buildStyle(theme, null, null, null).layers) for (const [k, v] of Object.entries(l.paint || {})) map.setPaintProperty(l.id, k, v);
}
$('theme').onclick = () => { theme = theme === 'night' ? 'day' : 'night'; store.set('theme', theme); applyTheme(); };

// --- Démarrage
const net = () => $('offline').hidden = navigator.onLine;
addEventListener('online', () => { net(); map?.getSource('base')?.setUrl(TILES); }); addEventListener('offline', net); net();

function tap(e) {
  const r = 20, f = map.queryRenderedFeatures([[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]], { layers: ['poi', 'st', 'st-name'] });
  if (!f.length) { if (view && !view.list) closePanel(); return; }
  const near = f.map(x => { const o = x.properties.t ? POI[x.properties.t][x.properties.i] : RAIL.st[x.properties.i], q = map.project(o.p); return [Math.hypot(q.x - e.point.x, q.y - e.point.y), o]; }).sort((a, b) => a[0] - b[0]);
  select(near[0][1], true);
}
async function boot() {
  applyTheme(); setMode('free');
  $('arrow').innerHTML = '<svg viewBox="0 0 10 10" width="30" height="30" shape-rendering="crispEdges" fill="#ffd447"><path d="M4 0h2v1h1v1h1v1h1v1h1v2H7v4H3V6H0V4h1V3h1V2h1V1h1z"/></svg>';
  $('menu').append(...[['wc', 'Toilettes'], ['atm', 'ATM'], ['konbini', 'Konbini'], ['metro', 'Métro'], ['hotel', 'Hôtel']].map(([k, l]) =>
    h('button', { 'data-k': k, 'aria-pressed': 'false', onclick: () => { if (!map || !RAIL) return; if (view?.k === k && (view.list || k === 'hotel')) return closePanel(); k === 'hotel' ? select(HOTEL) : k === 'metro' ? openMetro() : openCat(k); } }, sprite(k, 32), l)));
  const get = async u => { const r = await fetch(u); if (!r.ok) throw Error(u); return r.json(); };
  // Les étiquettes de la carte sont dessinées avec nos polices : elles doivent être prêtes avant.
  const [poi, rail] = await Promise.all([get('data/poi.json'), get('data/rail.json'), document.fonts.load('16px QuestMap').catch(() => {}), document.fonts.load('16px "QuestMap Bold"').catch(() => {})]);
  for (const k in CATS) POI[k] = poi[k].map(([x, y, n, f, lv]) => ({ t: k, p: [x, y], n, f, lv }));
  RAIL = rail; RAIL.st = rail.stations.map(([x, y, n, j, l], i) => ({ t: 'station', i, p: [x, y], n, j, l, key: norm(n) }));
  const pt = (p, properties) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: p } });
  const poiG = { type: 'FeatureCollection', features: Object.entries(POI).flatMap(([t, a]) => a.map((o, i) => pt(o.p, { t, i, f: o.f, s: t === 'wc' ? 0 : t === 'konbini' ? 1 : 2 }))) };
  const stG = { type: 'FeatureCollection', features: RAIL.st.map(s => pt(s.p, { i: s.i, e: s.n, j: s.j, k: s.l.length })) };
  map = new maplibregl.Map({ container: 'map', style: buildStyle(theme, rail.geo, stG, poiG), center: HOTEL.p, zoom: 15, minZoom: 9, maxZoom: 19.5, maxPitch: 0,
    maxBounds: [[138.9, 35.2], [140.6, 36.2]], attributionControl: false, localIdeographFontFamily: '"Hiragino Maru Gothic ProN","Hiragino Sans",sans-serif', fadeDuration: 100 });
  map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
  map.touchPitch.disable(); window.tqm = map;
  for (const k in CATS) map.on('styleimagemissing', e => { if (e.id === k && !map.hasImage(k)) map.addImage(k, drawSprite(k, 4).getContext('2d').getImageData(0, 0, 64, 64), { pixelRatio: 2 }); });
  map.on('error', e => console.warn(e.error?.message || e));
  map.once('style.load', tracker);
  map.once('idle', () => document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
  map.on('dragstart', () => setMode('free')); map.on('rotate', tracker);
  map.on('moveend', () => { if (!me || !nearTokyo(me)) tracker(); });
  map.on('click', tap);
  const inn = h('button', { 'aria-label': 'Hôtel', onclick: e => { e.stopPropagation(); select(HOTEL, true); } }, sprite('hotel', 48));
  new maplibregl.Marker({ element: inn, anchor: 'bottom' }).setLngLat(HOTEL.p).addTo(map);
  target = store.get('target'); if (target) pin(target.p);
  $('tracker').onclick = () => select(target || HOTEL);
  welcome();
}
function welcome() {
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  $('install').hidden = !!standalone;
  const done = () => { $('intro').hidden = true; store.set('started', 1); };
  if (!store.get('started')) {
    $('intro').hidden = false;
    $('start').onclick = () => { done(); startCompass(); startGps(); }; $('skip').onclick = done;
  } else startGps();
}
boot().catch(e => { console.error(e); toast('Chargement impossible. Vérifie ta connexion, puis relance l\'app.', 60000); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
