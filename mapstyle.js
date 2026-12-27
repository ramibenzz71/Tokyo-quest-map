// Fond de carte OpenFreeMap (schéma OpenMapTiles), deux ambiances « overworld ».
const THEMES = {
  night: { land:'#262d63', green:'#235a5e', wood:'#1f5057', water:'#121845', build:'#323a78', buildLine:'#434c92', minor:'#424b8e', main:'#5a64ad', big:'#7a80c9',
    path:'#4f8a86', text:'#eef0ff', soft:'#b9c0f2', halo:'#1a2052', blue:'#7fb6f0', case:'#161b4b', st:'#ffffff', guide:'#ffd447' },
  day: { land:'#d5ebc0', green:'#a5d88c', wood:'#8ccb7b', water:'#7cc6f0', build:'#bcd3b4', buildLine:'#9dbb98', minor:'#ffffff', main:'#ffffff', big:'#ffe48f',
    path:'#8a9f74', text:'#1a1e63', soft:'#43507a', halo:'#f4fbee', blue:'#12528a', case:'#ffffff', st:'#ffffff', guide:'#d6262f' },
};
const TILES = 'https://tiles.openfreemap.org/planet';
const FONT = ['QuestMap'], FONTB = ['QuestMap Bold'];
const empty = () => ({ type: 'FeatureCollection', features: [] });

function buildStyle(theme, rail, stations, poi) {
  const t = THEMES[theme], w = (...s) => ['interpolate', ['exponential', 1.5], ['zoom'], ...s];
  const nm = ['coalesce', ['get', 'name:latin'], ['get', 'name']];
  const nm2 = ['case', ['all', ['has', 'name:latin'], ['has', 'name:nonlatin'], ['!=', ['get', 'name:latin'], ['get', 'name:nonlatin']]],
    ['concat', ['get', 'name:latin'], '\n', ['get', 'name:nonlatin']], nm];
  const cls = (...c) => ['match', ['get', 'class'], c, true, false];
  const L = (id, type, sl, x) => ({ id, type, source: 'base', 'source-layer': sl, ...x });
  const text = (color, width = 1.6) => ({ 'text-color': color, 'text-halo-color': t.halo, 'text-halo-width': width });
  const round = { 'line-cap': 'round', 'line-join': 'round' };
  return {
    version: 8,
    sources: {
      base: { type: 'vector', url: TILES, attribution: '<a href="https://openfreemap.org">OpenFreeMap</a> © OpenMapTiles © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, Overture Maps, Mini Tokyo 3D' },
      rail: { type: 'geojson', data: rail }, stations: { type: 'geojson', data: stations },
      poi: { type: 'geojson', data: poi }, guide: { type: 'geojson', data: empty() },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': t.land } },
      L('green', 'fill', 'landcover', { filter: cls('grass', 'farmland'), paint: { 'fill-color': t.green, 'fill-opacity': .7 } }),
      L('wood', 'fill', 'landcover', { filter: cls('wood'), paint: { 'fill-color': t.wood } }),
      L('park', 'fill', 'park', { paint: { 'fill-color': t.green } }),
      L('landuse', 'fill', 'landuse', { filter: cls('cemetery', 'pitch', 'playground', 'zoo'), paint: { 'fill-color': t.green, 'fill-opacity': .6 } }),
      L('water', 'fill', 'water', { filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: { 'fill-color': t.water } }),
      L('river', 'line', 'waterway', { filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: { 'line-color': t.water, 'line-width': w(10, 1, 16, 5) } }),
      L('build', 'fill', 'building', { minzoom: 14, paint: { 'fill-color': t.build, 'fill-outline-color': t.buildLine, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 15, 1] } }),
      L('path', 'line', 'transportation', { minzoom: 15.5, filter: ['all', cls('path'), ['!=', ['get', 'subclass'], 'platform']], layout: round, paint: { 'line-color': t.path, 'line-width': w(15, 1, 19, 5), 'line-dasharray': [1, 2] } }),
      L('minor', 'line', 'transportation', { minzoom: 13, filter: cls('minor', 'service'), layout: round, paint: { 'line-color': t.minor, 'line-width': w(13, .6, 16, 4, 19, 20) } }),
      L('main', 'line', 'transportation', { minzoom: 10, filter: cls('secondary', 'tertiary'), layout: round, paint: { 'line-color': t.main, 'line-width': w(10, .5, 14, 3, 19, 28) } }),
      L('big', 'line', 'transportation', { filter: cls('motorway', 'trunk', 'primary'), layout: round, paint: { 'line-color': t.big, 'line-width': w(8, .7, 14, 4, 19, 32) } }),
      { id: 'rail-case', type: 'line', source: 'rail', layout: round, paint: { 'line-color': t.case, 'line-width': w(9, 1.6, 14, 6, 18, 10) } },
      { id: 'rail', type: 'line', source: 'rail', layout: round, paint: { 'line-color': ['get', 'c'], 'line-width': w(9, .9, 14, 3.4, 18, 6) } },
      { id: 'guide', type: 'line', source: 'guide', layout: round, paint: { 'line-color': t.guide, 'line-width': 5, 'line-dasharray': [.1, 2] } },
      L('road-name', 'symbol', 'transportation_name', { minzoom: 14.5, layout: { 'symbol-placement': 'line', 'text-field': nm, 'text-font': FONT, 'text-size': 12 }, paint: text(t.soft) }),
      L('water-name', 'symbol', 'water_name', { layout: { 'text-field': nm, 'text-font': FONT, 'text-size': 13 }, paint: text(t.blue) }),
      L('base-poi', 'symbol', 'poi', { minzoom: 15.5, filter: ['all', ['!', cls('railway', 'bus', 'toilets', 'bicycle_rental', 'parking', 'atm')], ['<=', ['get', 'rank'], ['step', ['zoom'], 12, 17, 60]]],
        layout: { 'text-field': nm, 'text-font': FONT, 'text-size': 12, 'text-max-width': 8, 'text-padding': 6 }, paint: text(t.soft) }),
      { id: 'st', type: 'circle', source: 'stations', minzoom: 11.5, paint: { 'circle-color': t.st, 'circle-stroke-color': '#1a1e63',
        'circle-radius': w(11.5, ['case', ['>', ['get', 'k'], 2], 2.5, 1.2], 15, ['case', ['>', ['get', 'k'], 2], 8, 6]), 'circle-stroke-width': w(11.5, 1, 15, 3) } },
      { id: 'poi', type: 'symbol', source: 'poi', minzoom: 14.7, layout: { 'icon-image': ['get', 't'], 'icon-size': ['interpolate', ['linear'], ['zoom'], 13, .7, 17, 1.1], 'icon-padding': 1, 'symbol-sort-key': ['get', 's'] } },
      { id: 'st-name', type: 'symbol', source: 'stations', minzoom: 11.5, filter: ['>=', ['get', 'k'], ['step', ['zoom'], 5, 12.5, 3, 13.5, 1]],
        layout: { 'text-field': ['format', ['get', 'e'], {}, '\n', {}, ['get', 'j'], { 'font-scale': .8 }], 'text-font': FONTB, 'text-size': w(12, 12, 16, 17), 'text-variable-anchor': ['top', 'bottom', 'left', 'right'],
          'text-radial-offset': .8, 'text-justify': 'auto', 'symbol-sort-key': ['-', ['get', 'k']] }, paint: text(t.text, 2) },
      L('place', 'symbol', 'place', { maxzoom: 14.5, filter: cls('city', 'town', 'suburb', 'quarter'), layout: { 'text-field': nm2, 'text-font': FONTB, 'text-size': w(9, 12, 14, 16) }, paint: text(t.soft, 2) }),
    ],
  };
}
