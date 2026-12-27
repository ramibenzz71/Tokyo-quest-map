"""Génère data/poi.json et data/rail.json.
Usage : python build_data.py <dossier raw> <dossier data>
raw : infrastructure.parquet + place.parquet (Overture), railways/stations/coordinates.json (mini-tokyo-3d)"""
import sys, re, json, math, collections
import pyarrow.parquet as pq
from shapely.geometry import LineString, Point, box
from shapely import transform
from shapely.ops import substring
raw, out = sys.argv[1:3]
W, S, E, N = 139.55, 35.53, 139.93, 35.82
def dist(a, b):
    return math.hypot((a[0]-b[0])*90500, (a[1]-b[1])*111000)
def pos(r):
    b = r['bbox']; return (round((b['xmin']+b['xmax'])/2, 5), round((b['ymin']+b['ymax'])/2, 5))
class Near:
    """Déduplication par grille."""
    def __init__(s): s.g = collections.defaultdict(list)
    def add(s, p, key, r):
        c = (int(p[0]*1000), int(p[1]*1000))
        for i in (-1, 0, 1):
            for j in (-1, 0, 1):
                for q, k in s.g[(c[0]+i, c[1]+j)]:
                    if k == key and dist(p, q) < r: return False
        s.g[c].append((p, key)); return True

infra = pq.read_table(f'{raw}/infrastructure.parquet', columns=['class', 'names', 'source_tags', 'bbox']).to_pylist()
place = pq.read_table(f'{raw}/place.parquet', columns=['names', 'brand', 'basic_category', 'confidence', 'operating_status', 'bbox']).to_pylist()
place = [p for p in place if p['basic_category'] in ('convenience_store', 'atm', 'public_restroom')
         and p['confidence'] >= .6 and p['operating_status'] in (None, 'open')]
place.sort(key=lambda p: -p['confidence'])
label = lambda r: ' '.join(filter(None, [(r['names'] or {}).get('primary'), (((r.get('brand') or {}).get('names')) or {}).get('primary')]))

BR = [('7-Eleven', r'7.?-?eleven|seven.?eleven|セブン.?イレブン'), ('FamilyMart', r'family ?mart|ファミリーマート'),
      ('Natural Lawson', r'natural ?lawson|ナチュラルローソン'), ('Lawson Store 100', r'store ?100|ストア100'),
      ('Lawson', r'lawson|ローソン'), ('MiniStop', r'mini ?stop|ミニストップ'), ('NewDays', r'new ?days|ニューデイズ'),
      ('Daily Yamazaki', r'daily ?yamazaki|デイリーヤマザキ'), ('Seicomart', r'seico|セイコーマート')]
BANK = [('Seven Bank', r'seven ?bank|セブン銀行'), ('Japan Post Bank', r'post|ゆうちょ|郵便|郵貯'),
        ('Lawson Bank', r'lawson|ローソン'), ('Aeon Bank', r'aeon|イオン'), ('E-net', r'e-?net|イーネット'),
        ('MUFG', r'mufg|三菱'), ('SMBC', r'smbc|sumitomo mitsui|三井住友'), ('Mizuho', r'mizuho|みずほ'),
        ('Resona', r'resona|りそな'), ('Kiraboshi', r'kiraboshi|きらぼし')]
FOREIGN = {'Seven Bank', 'Japan Post Bank', 'Lawson Bank', 'Aeon Bank', 'E-net'}
def brand(s, table):
    return next((n for n, rx in table if re.search(rx, s, re.I)), None)

# Format d'un point : [lng, lat, nom, infos]  infos = lettres (voir app.js)
wc, atm, kon = [], [], []
nw, na, nk = Near(), Near(), Near()
for r in infra:
    if r['class'] not in ('toilets', 'atm'): continue
    t = dict(r['source_tags'] or []); p = pos(r)
    if t.get('access') in ('private', 'no', 'employees', 'residents', 'permit'): continue
    if r['class'] == 'toilets':
        if not nw.add(p, 0, 8): continue
        f = ''
        if t.get('wheelchair') in ('yes', 'designated'): f += 'w'
        if t.get('changing_table') == 'yes': f += 'b'
        if t.get('fee') not in (None, 'no'): f += 'p'
        if t.get('fee') == 'no': f += 'g'
        if t.get('access') == 'customers': f += 'c'
        if t.get('opening_hours') == '24/7': f += 'h'
        n = (r['names'] or {}).get('primary') or ''
        wc.append([*p, n, f] + ([t['level']] if t.get('level') else []))
    else:
        s = ' '.join([label(r), *(t.get(k, '') for k in ('operator', 'brand', 'brand:en', 'network'))])
        b = brand(s, BANK)
        if na.add(p, b, 25): atm.append([*p, b or (r['names'] or {}).get('primary') or '', ('f' if b in FOREIGN else '') + ('h' if t.get('opening_hours') == '24/7' else '')])
for r in place:
    p, s = pos(r), label(r)
    if r['basic_category'] == 'public_restroom':
        if nw.add(p, 0, 40): wc.append([*p, r['names']['primary'] or '', ''])
    elif r['basic_category'] == 'convenience_store':
        b = brand(s, BR)
        if b and nk.add(p, b, 60):
            kon.append([*p, b, 'a' if b == '7-Eleven' else ''])
            # Chaque 7-Eleven (sauf rares exceptions) abrite un ATM Seven Bank.
            if b == '7-Eleven' and na.add(p, 'Seven Bank', 40): atm.append([*p, 'Seven Bank', 'fk'])
for r in place:
    if r['basic_category'] == 'atm':
        p = pos(r); b = brand(label(r), BANK)
        if b and na.add(p, b, 40): atm.append([*p, b, 'f' if b in FOREIGN else ''])
json.dump({'wc': wc, 'atm': atm, 'konbini': kon}, open(f'{out}/poi.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print('wc', len(wc), 'atm', len(atm), 'dont cartes étrangères', sum('f' in a[3] for a in atm), 'konbini', len(kon), collections.Counter(k[2] for k in kon))

# --- Rail
rw = json.load(open(f'{raw}/railways.json')); st = {s['id']: s for s in json.load(open(f'{raw}/stations.json'))}
co = {c['id']: c for c in json.load(open(f'{raw}/coordinates.json'))['railways']}
SKIP = re.compile(r'Freight|Connection|SotetsuDirect|\.S-|OsakiBranch|Joetsu|MusashinoOmiya|MusashinoKunitachi|MusashinoNishi|KeiyoKoya|KeiyoFutamata')
bb = box(W, S, E, N); inside = lambda c: W < c[0] < E and S < c[1] < N
# Un tronçon « sub » longe une autre ligne : seules ses extrémités sont fiables, on recopie le tracé de référence.
to_m = lambda g: transform(g, lambda a: a * [90500, 111000])
to_d = lambda g: transform(g, lambda a: a / [90500, 111000])
cache = {}
def resolve(rid):
    if rid in cache: return cache[rid]
    cache[rid] = []; res = []
    for sub in co[rid]['sublines']:
        k = [c[:2] for c in sub.get('coords', [])]
        if len(k) < 2: continue
        ref = (sub.get('start') or {}).get('railway')
        if sub['type'] == 'sub' and ref and ref == (sub.get('end') or {}).get('railway') and max(dist(a, b) for a, b in zip(k, k[1:])) > 300:
            base = [c for part in resolve(ref) for c in part]
            if len(base) > 1:
                b = to_m(LineString(base)); ends = [to_m(Point(k[0])), to_m(Point(k[-1]))]
                a, z = (b.project(e) for e in ends)
                cut = substring(b, a, z)
                if co[ref].get('loop') and abs(z-a) > b.length/2:  # boucle : passer par l'autre côté
                    x, y = (substring(b, a, b.length), substring(b, 0, z)) if a > z else (substring(b, a, 0), substring(b, b.length, z))
                    cut = LineString(list(x.coords) + list(y.coords))
                off = sub['start'].get('offset', 0)
                if off:
                    o = cut.simplify(3).offset_curve(-14*off)
                    if o.geom_type == 'LineString' and not o.is_empty: cut = o
                if max(b.distance(e) for e in ends) > 400: print('! éloigné', rid, ref)
                k = [k[0], *(list(c) for c in to_d(cut).coords), k[-1]]
        res.append(k)
    cache[rid] = res; return res
lines, feats, groups = [], [], []
for r in rw:
    if SKIP.search(r['id']): continue
    ss = [s for s in r['stations'] if s in st and 'coord' in st[s]]
    if not any(inside(st[s]['coord']) for s in ss): continue
    li = len(lines); op = r['id'].split('.')[0]
    lines.append({'n': r['title'].get('fr') or r['title']['en'], 'j': r['title']['ja'], 'c': r['color'], 'o': op, 's': [], 'l': bool(co[r['id']].get('loop'))})
    segs = []
    for part in resolve(r['id']):
        g = LineString(part).simplify(.00003).intersection(bb)
        for q in getattr(g, 'geoms', [g]):
            if q.geom_type == 'LineString' and not q.is_empty: segs.append([[round(x, 5), round(y, 5)] for x, y, *_ in q.coords])
    feats.append({'type': 'Feature', 'properties': {'i': li, 'c': r['color'], 'm': int(op in ('TokyoMetro', 'Toei'))}, 'geometry': {'type': 'MultiLineString', 'coordinates': segs}})
    for s in ss:
        x = st[s]; c = x['coord']
        g = next((g for g in groups if g['e'] == x['title']['en'] and dist(g['p'][0], c) < 700), None)
        if not g: g = {'e': x['title']['en'], 'j': x['title']['ja'], 'p': [], 'l': []}; groups.append(g)
        g['p'].append(c)
        if li not in g['l']: g['l'].append(li)
        lines[li]['s'].append(groups.index(g))
stations = [[round(sum(c[0] for c in g['p'])/len(g['p']), 5), round(sum(c[1] for c in g['p'])/len(g['p']), 5), g['e'], g['j'], g['l']] for g in groups]
json.dump({'lines': lines, 'stations': stations, 'geo': {'type': 'FeatureCollection', 'features': feats}}, open(f'{out}/rail.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print('lignes', len(lines), 'stations', len(stations))
for q in ('Ikebukuro', 'Shinjuku', 'Otemachi'): print([(s[2], [lines[i]['n'] for i in s[4]]) for s in stations if s[2] == q])
