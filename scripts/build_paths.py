"""Where people and rovers went on the Moon and Mars, from the published maps. Run once; the files it makes are kept in public/paths/.

    pip install numpy pillow scikit-image pymupdf
    python scripts/build_paths.py CACHE [apollo-11 ...]

The rovers that are still driving, and the helicopter, come from scripts/fetch-drives.mjs instead, which runs with the other live data.

A file holds legs. Each has how it was covered (walk or drive), its longitudes and latitudes one after the other in p, and where the source
gives dates, when it began and ended in t.
"""
import csv, io, json, math, os, re, struct, sys, urllib.request, zipfile
import numpy as np

cache, only = sys.argv[1], sys.argv[2:]
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'public', 'paths')
MOON, MARS = (math.radians(1) * r for r in (1737400.0, 3396190.0))  # metres in a degree
SOL, DAY = 88775244, 86400000  # ms
LROC = 'https://pds.lroc.im-ldi.com/data/LRO-L-LROC-5-RDR-V1.0/LROLRC_2001/EXTRAS/SHAPEFILE/'
NOTEBOOK = 'https://anms.rsl.wustl.edu/arcgis/rest/services/Apollo/'
MER = 'https://an.rsl.wustl.edu/mera/AN/meri/MER/traverse/'
LUNOKHOD_1 = 'https://asc-planetarynames-data.s3.us-west-2.amazonaws.com/Lunar/Lunokhod-1_traverse_map_Luna_17.pdf'
LUNOKHOD_2 = 'http://www.geokhi.ru/Lists/List1/Attachments/7549/2017_Karachevtseva_ea_Cartography_Luna_21_Icarus.pdf'
ZHURONG = 'https://azmth.space/data/mars-traverses/zhurong.json'


# how far each of those with dates went, by its own count
KM = {'spirit': 7.73, 'opportunity': 45.16, 'zhurong': 1.92, 'chandrayaan-3': 0.1014}


def get(url, name):
    f = os.path.join(cache, name)
    if not os.path.exists(f):
        with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Overhead (once)'}), timeout=120) as r:
            data = r.read()
        with open(f, 'wb') as o:
            o.write(data)
    with open(f, 'rb') as o:
        return o.read()


def site(id):
    """The landing place, as in src/missions.ts."""
    t = open(os.path.join(HERE, '..', 'src', 'missions.ts')).read()
    m = re.search(rf"'{id}',\s+'[^\n]*',\s+'[^\n]*',\s+'[\d-]+',\s+(-?[\d.]+),\s+(-?[\d.]+),", t)
    return float(m[1]), float(m[2])


def thin(p, off):
    """Leave out the points that lie within `off` metres of the line without them."""
    p = np.asarray(p, float)
    if len(p) < 3:
        return p
    a, d = p[0], p[-1] - p[0]
    k = np.clip((p - a) @ d / max(d @ d, 1e-9), 0, 1)
    e = np.hypot(*(p - a - k[:, None] * d).T)
    i = int(e.argmax())
    return np.vstack([thin(p[: i + 1], off)[:-1], thin(p[i:], off)]) if e[i] > off else p[[0, -1]]


def save(id, how, legs, deg, off):
    """`legs` are pairs of points as (lon, lat) and dates, or None."""
    lat = site(id)[0]
    k = np.array([deg * math.cos(math.radians(lat)), deg])
    out, m = [], 0
    for p, t in legs:
        p = np.asarray(p, float) * k
        m += np.hypot(*np.diff(p, axis=0).T).sum()
        if not np.ptp(p, axis=0).any():
            continue  # it stood still
        p = thin(p, off) / k
        p[:, 0] = (p[:, 0] + 180) % 360 - 180
        out.append({'how': how, **({'t': t} if t else {}), 'p': [round(v, 6) for v in p.ravel().tolist()]})
    os.makedirs(OUT, exist_ok=True)
    f = os.path.join(OUT, f'{id}.json')
    with open(f, 'w') as o:
        json.dump({**({'km': {how: KM[id]}} if id in KM else {}), 'legs': out}, o, separators=(',', ':'))
    print(f'{id}: {m / 1000:.2f} km drawn, {len(out)} legs, {sum(len(l["p"]) // 2 for l in out)} points, {os.path.getsize(f) // 1024} KB')


def shapes(b):
    """The lines in a shapefile."""
    o = 100
    while o < len(b):
        size = struct.unpack('>i', b[o + 4 : o + 8])[0] * 2
        c = b[o + 8 : o + 8 + size]
        o += 8 + size
        if struct.unpack('<i', c[:4])[0]:
            parts, n = struct.unpack('<ii', c[36:44])
            cut = [*struct.unpack(f'<{parts}i', c[44 : 44 + 4 * parts]), n]
            p = np.frombuffer(c, '<f8', 2 * n, 44 + 4 * parts).reshape(-1, 2)
            yield from (p[a:z] for a, z in zip(cut, cut[1:]))


def joined(lines, gap):
    """Lines that carry on where the one before stopped, as one."""
    out = []
    for p in lines:
        if out and math.dist(out[-1][-1], p[0]) < gap:
            out[-1] = np.vstack([out[-1], p[1:]])
        elif len(p) > 1:
            out.append(np.asarray(p))
    return out


def walk(id):
    n = id[-2:]
    z = zipfile.ZipFile(io.BytesIO(get(f'{LROC}APOLLO_{n}/APOLLO_{n}.ZIP', f'a{n}.zip')))
    legs = []
    for f in z.namelist():
        if f.endswith('_PATHS.SHP'):
            level = float(re.search(r'Standard_Parallel_1",(-?[\d.]+)', z.read(f[:-3] + 'PRJ').decode())[1])
            for p in joined(shapes(z.read(f)), 0.3):
                legs.append((p / [MOON * math.cos(math.radians(level)), MOON] + [180, 0], None))
    save(id, 'walk', legs, MOON, 0.25)


def buggy(id):
    layer = {'apollo-15': 4, 'apollo-16': 6, 'apollo-17': 7}[id]
    u = f'{NOTEBOOK}Apollo{id[-2:]}_vec/MapServer/{layer}/query?where=1%3D1&outFields=*&returnGeometry=true&f=json'
    d = json.loads(get(u, f't{id[-2:]}.json'))
    save(id, 'drive', [(np.array(p) / MOON, None) for f in d['features'] for p in f['geometry']['paths'] if len(p) > 1], MOON, 1)


def mer(id):
    """Every row is a stop, in metres on a flat map. The first one is the lander."""
    f, down = {'spirit': ('MERA_traverse', 1073190360000), 'opportunity': ('MERB_traverse_5130', 1075006440000)}[id]
    lat, lon = site(id)
    rows = list(csv.DictReader(io.StringIO(get(f'{MER}{f}.csv', f'{f}.csv').decode())))
    k = np.array([MARS * math.cos(math.radians(lat)), MARS])
    at = np.array([[float(r['CORRECTED_X']), float(r['CORRECTED_Y'])] for r in rows])
    at = (at - at[0]) / k + [lon, lat]
    legs, last = [], at[0]
    for s in sorted({int(r['START_SOL']) for r in rows}):
        p = np.array([last, *at[[int(r['START_SOL']) == s for r in rows]]])
        if np.hypot(*((p - last) * k).T).max() > 0.5:
            t = down + (s - 1) * SOL
            legs.append((p, [t - 7200000, t]))
        last = p[-1]
    save(id, 'drive', legs, MARS, 1)


def zhurong(id):
    """From the labels of its photographs, moved so that it starts at the lander."""
    d = json.loads(get(ZHURONG, 'zhurong.json'))
    lat, lon = site(id)
    p = np.array([d['path']['lon'], d['path']['lat']]).T
    p += np.array([lon, lat]) - p[0]
    down = 1621034280000
    save(id, 'drive', [(p[a['i0'] : a['i1'] + 1], [down + (a['sol'] - 1) * SOL - 7200000, down + (a['sol'] - 1) * SOL]) for a in d['drives'] if a['i1'] > a['i0']], MARS, 0.5)


# Pragyan's stops in metres east and north of the lander, by day, read off figures 2 and 3 of P. Stooke, LPSC 2025, abstract 1025. He leaves
# the stretch of 29 August open: its three points are the turns M-22, M-25 and M-28 in Iyer and others, Current Science 128, 558 (2025).
PRAGYAN = {
    25: [(0, -3.7), (-0.1, -6.05)],
    26: [(0.6, -9.1), (0.8, -10.5), (0.8, -12.1)],
    27: [(-0.1, -6.05)],
    28: [(0.2, -6.6), (3.5, -8.7), (1.2, -6.6), (-1.3, -6.2)],
    29: [(-1.7, -5.6), (-2.5, -6), (-5.8, -7.6), (-7.7, -7.3), (-10, -7.9), (-15.7, -7.2), (-22.1, -6.5)],
    30: [(-23.75, -4.6), (-25.7, -3.8), (-27.7, -3.55), (-29.6, -4.6), (-32.4, -4.9), (-36.2, -4.1), (-37.5, -2.5)],
    31: [(-38.5, -2.3), (-40.3, -0.2), (-40.2, 0.55), (-39.3, 1.1), (-39.85, 0.1), (-39.8, -0.7), (-38.9, -0.3), (-39, -1.1), (-37.8, -0.9), (-36.5, -0.8), (-36.3, -2.2)],
    32: [(-35.75, -3), (-35.2, -3.4), (-34.4, -3.4), (-33.6, -2.9), (-32.8, -1.9), (-32.7, -1.4), (-32.4, 0.3), (-28.9, 4.2)],
    33: [(-27.5, 5.9), (-26.55, 8.2), (-25.8, 11), (-24.6, 11.7)],
}  # fmt: skip


def pragyan(id):
    """Its maps count from the lander, so the path hangs on where we put that. The days are known, the hours are not: each day's drive fills 12 of them."""
    lat, lon = site(id)
    at, legs = PRAGYAN[25][0], []
    for day, stops in PRAGYAN.items():
        noon = 1690848000000 + day * DAY - DAY // 2  # from 1 August 2023
        p = np.array([at, *stops]) / MOON / [math.cos(math.radians(lat)), 1] + [lon, lat]
        legs.append((p, [noon - DAY // 4, noon + DAY // 4]))
        at = stops[-1]
    save(id, 'drive', legs, MOON, 0.05)


def trace(mask, close):
    """The lines in a picture, as runs of dots from one end or fork to the next."""
    from skimage.measure import label
    from skimage.morphology import closing, disk, skeletonize

    m = closing(mask, disk(close))
    l = label(m, connectivity=2)
    m = l == np.bincount(l.ravel())[1:].argmax() + 1
    dots = {tuple(p) for p in np.argwhere(skeletonize(m))}
    ring = [(0, 1), (1, 0), (0, -1), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)]

    def beside(p):
        n = [(p[0] + a, p[1] + b) for a, b in ring if (p[0] + a, p[1] + b) in dots]
        # a corner is not a fork
        return [q for q in n if q[0] == p[0] or q[1] == p[1] or not {(q[0], p[1]), (p[0], q[1])} & dots]

    by = {p: beside(p) for p in dots}
    ends = [p for p in dots if len(by[p]) != 2]
    seen, out = set(), []
    for e in ends:
        for q in by[e]:
            if (e, q) in seen:
                continue
            run = [e, q]
            while len(by[run[-1]]) == 2:
                run.append(next(r for r in by[run[-1]] if r != run[-2]))
            seen |= {(run[0], run[1]), (run[-1], run[-2])}
            if len(run) > 2 * close or (len(by[run[0]]) > 1 and len(by[run[-1]]) > 1):
                out.append(np.array(run)[:, ::-1] + 0.0)
    return out


def smooth(p, n):
    """Even out the steps from dot to dot, ends left where they are."""
    q = np.pad(p, ((n, n), (0, 0)), mode='edge')
    s = np.array([q[i : i + 2 * n + 1].mean(0) for i in range(len(p))])
    s[0], s[-1] = p[0], p[-1]
    return s


def picture(pdf, name, page, i):
    import pymupdf

    d = pymupdf.open(stream=get(pdf, name))
    x = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.Pixmap(d, d[page].get_images()[i][0]))
    return np.frombuffer(x.samples, np.uint8).reshape(x.height, x.width, 3).astype(int)


def lunokhod_1(id):
    """The pink line on the map by MIIGAiK in Moscow. Its grid has a line every half minute: 198.95 dots down, 156.3 across."""
    r, g, b = np.moveaxis(picture(LUNOKHOD_1, 'lunokhod-1.pdf', 0, 0), -1, 0)
    m = (r > 150) & (g < 130) & (b > 100) & (r - g > 60) & (b - g > 30)
    m[:, :410] = m[:, 1815:] = m[:630] = False
    m[968:995, 1059:1086] |= (r > 200)[968:995, 1059:1086] & (g < 60)[968:995, 1059:1086]  # the mark on its last stop
    m[2820:2847, 1176:1204] = True  # and on the lander
    m[3110:3170, 1296:1346] |= ((b - r > 60) & (b > 150))[3110:3170, 1296:1346]  # and on the crossroad
    to = lambda p: np.array([-35 - (1221 - p[:, 0]) / 156.3 / 120, 38 + 19.5 / 60 - (p[:, 1] - 746) / 198.95 / 120]).T
    save(id, 'drive', [(to(smooth(p, 3)), None) for p in trace(m, 7)], MOON, 3)


def lunokhod_2(id):
    """The white line on figure 10b of Karachevtseva and others, 2017, held in place by the positions in their table 7."""
    a = picture(LUNOKHOD_2, 'lunokhod-2.pdf', 8, 0).min(-1)
    m = a > 135
    m[1030:1130, 604:630] = (a > 188)[1030:1130, 604:630]  # the sunlit wall of a trench is nearly as bright
    m[:842] = m[1165:] = m[:, :80] = m[:, 640:] = False
    legs = trace(m, 1)
    dots = np.vstack(legs)
    known = np.array([[30.40754, 25.99910], [30.43749, 25.97350], [30.45223, 25.90731], [30.45742, 25.87743], [30.45239, 25.73441], [30.48155, 25.79006], [30.54591, 25.80803],
        [30.61975, 25.79995], [30.72665, 25.80347], [30.84048, 25.82145], [30.89013, 25.78517], [30.92409, 25.78380], [30.92211, 25.83233]])  # fmt: skip
    # start from four that are easy to see, then let each known place find the nearest dot of the line
    fit = np.linalg.lstsq(np.c_[known[[0, 4, 11, 12]], np.ones(4)], np.array([[82, 843], [130, 1160], [636, 1101], [637, 1043]]), rcond=None)[0]
    for _ in range(12):
        at = np.c_[known, np.ones(len(known))] @ fit
        near = np.array([dots[np.hypot(*(dots - q).T).argmin()] for q in at])
        fit = np.linalg.lstsq(np.c_[known, np.ones(len(known))], near, rcond=None)[0]
    print('  known places lie', np.round(np.hypot(*(at - near).T) * 25.2).astype(int), 'm from the line')
    back = np.linalg.inv(fit[:2])
    save(id, 'drive', [((smooth(p, 2) - fit[2]) @ back, None) for p in legs], MOON, 8)


MAKE = {
    'apollo-11': walk, 'apollo-12': walk, 'apollo-14': walk, 'apollo-15': buggy, 'apollo-16': buggy, 'apollo-17': buggy,
    'luna-17': lunokhod_1, 'luna-21': lunokhod_2, 'spirit': mer, 'opportunity': mer, 'zhurong': zhurong,
    'chandrayaan-3': pragyan,
}  # fmt: skip
for id in only or MAKE:
    MAKE[id](id)
