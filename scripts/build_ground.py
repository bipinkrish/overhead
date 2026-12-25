"""Real ground for the Moon and Mars, from what spacecraft measured in orbit. Run once; the files it makes are kept in public/moon/ and public/mars/.

    pip install numpy scipy pillow rasterio
    python scripts/build_ground.py CACHE moon|mars [globe] [apollo-11 ...]

globe    relief.webp  how steep the ground is, eastward in the top half and northward in the bottom half
         height.webp  how high it is, coarsely, for the edge of the disc
         tone.png     the two picture maps that load as you zoom, much reduced, so that they can take the tone of our own
<site>   near.webp and mid.webp   heights within 1 km and 30 km
         near.jpg, close.jpg, mid.jpg   the ground from above, as light against its surroundings

Heights are metres from a sphere of 1737.4 km for the Moon, and from the Martian "sea level" for Mars. Each square is seen straight down on
the middle of its site, north up.
"""
import io, json, math, os, re, sys, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

Image.MAX_IMAGE_PIXELS = None
cache, WORLD = sys.argv[1:3]
R = {'moon': 1737400.0, 'mars': 3396190.0}[WORLD]
DEG = math.radians(1) * R  # metres in a degree
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public')
OUT = os.path.join(ROOT, WORLD)
TREK = {'moon': 'https://trek.nasa.gov/tiles/Moon/EQ/', 'mars': 'https://trek.nasa.gov/tiles/Mars/EQ/'}[WORLD]
NAC = 'https://pds.mcp.nasa.gov/data/store/img/lunar_reconnaissance_orbiter/pds4/lroc/lro-l-lroc-5-rdr/LROLRC_2001/DATA/SDP/NAC_DTM/'
SLDEM = 'http://imbrium.mit.edu/DATA/SLDEM2015/TILES/FLOAT_IMG/'
SOUTH = 'https://imbrium.mit.edu/DATA/LOLA_GDR/POLAR/FLOAT_IMG/LDEM_60S_60M_FLOAT.LBL'  # the other stops 60 degrees from the equator
KIT = 'https://assets.science.nasa.gov/content/dam/science/cds/svs/a000000/a004700/a004720/'
MOLA = 'https://pds-geosciences.wustl.edu/mgs/mgs-m-mola-5-megdr-l3-v1/mgsl_300x/meg016/megt90n000eb.img'
USGS = '/vsicurl/https://planetarymaps.usgs.gov/mosaic/'
MURRAY = 'https://astro.arcgis.com/arcgis/rest/services/OnMars/CTX1/MapServer/tile/'  # nearly all of Mars at 5 m a dot, by Caltech's Murray Lab
HIRISE = 'https://hirise-pds.lpl.arizona.edu/PDS/DTM/'
# the two maps of the whole world that load as you zoom
WIDE = {
    'moon': [('LRO_WAC_Mosaic_Global_303ppd_v02', 'jpg'), ('Kaguya_TCortho_Mosaic_Global_4096ppd', 'png')],
    'mars': [('Mars_Viking_MDIM21_ClrMosaic_global_232m', 'jpg'), ('THEMIS_DayIR_ControlledMosaics_100m_v2_oct2018', 'png')],
}[WORLD]
# where the lander stands (as in src/missions.ts), its height map and its photograph
MOON = {
    'apollo-11': (0.67416, 23.47314, 'APOLLO11/NAC_DTM_APOLLO11', '_M150361817_50CM'),
    'apollo-12': (-3.0128, 336.5781, 'APOLLO12/NAC_DTM_APOLLO12', '_M120005333_50CM'),
    'apollo-14': (-3.64589, 342.52806, 'APOLLO14/NAC_DTM_APOLLO14', '_M150633128_50CM'),
    'apollo-15': (26.13239, 3.6333, 'APOLLO15/NAC_DTM_APOLLO15', '_M111571816_50CM'),
    'apollo-16': (-8.9734, 15.5011, 'APOLLO16/NAC_DTM_APOLLO16', '_MOSAIC_50CM'),
    'apollo-17': (20.1911, 30.7723, 'APOLLO17/NAC_DTM_APOLLO17', '_MOSAIC_120CM'),
    'chandrayaan-3': (-69.3741, 32.32, 'VIKRAMSITE1/NAC_DTM_VIKRAMSITE1', '_M1442997156_100CM'),
}
# the same for Mars: heights, close photograph and wide photograph, from Mars Trek or Murray Lab, and how many metres east and north the
# heights have to move to lie on the photograph, measured by matching the craters in both. The last three
# photographs move as well, to bring the craft to where it landed. Zhurong and Phoenix can be seen in theirs; Pathfinder is put 860 m and 1 km from the
# Twin Peaks, as NASA gives the distances
ZHURONG = 'ESP/ORB_069600_069699/ESP_069665_2055_ESP_069731_2055/'
trek = lambda layer: (layer, 'png')
MARS = {
    'perseverance': (18.4447, 77.4508, USGS + 'mars2020_trn/HiRISE/JEZ_hirise_soc_006_DTM_MOLAtopography_DeltaGeoid_1m_Eqc_latTs0_lon0_blend40.tif', trek('JEZ_hirise_soc_006_orthoMosaic_25cm_Eqc_latTs0_lon0_first_dd'), trek('Jezero_CTX_BlockAdj_dd'), (0, 0)),
    'curiosity': (-4.5895, 137.4417, USGS + 'MSL_Gale_DEM_Mosaic_1m_v3.tif', trek('curiosity_hirise_mosaic'), trek('Gale_CTX_BlockAdj_dd'), (0, 0)),
    'insight': (4.5024, 135.6235, 'ESP/ORB_037200_037299/ESP_037262_1845_ESP_036761_1845/DTEEC_037262_1845_036761_1845_U01.IMG', trek('ESP_058005_1845_RED_spline_rect'), trek('InSightCTXMosaic_112917'), (275, 0)),
    'opportunity': (-1.9481, 354.4745, 'ESP/ORB_021700_021799/ESP_021747_1780_ESP_022380_1780/DTEEC_021747_1780_022380_1780_U01.IMG', trek('opportunity_hirise_mosaic'), trek('S_Meridiani_Sinus_Planium_CTX_BlockAdj_dd'), (-24, -12)),
    'spirit': (-14.5684, 175.4726, 'PSP/ORB_001500_001599/PSP_001513_1655_PSP_001777_1650/DTEEC_001513_1655_001777_1650_U01.IMG', trek('spirit_hirise_mosaic'), trek('Gusev_CTX_BlockAdj_dd'), (166, -212)),
    'viking-1': (22.27, 312.05, 'PSP/ORB_001500_001599/PSP_001521_2025_PSP_001719_2025/DTEEC_001521_2025_001719_2025_U01.IMG', trek('PSP_001521_2025_RED'), trek('Viking_CTX_BlockAdj_dd'), (-40, -57)),
    'viking-2': (47.6673, 134.2809, 'PSP/ORB_002000_002099/PSP_002055_2280_PSP_001976_2280/DTEEC_002055_2280_001976_2280_A01.IMG', trek('PSP_001501_2280_RED'), trek('b16_015887_2280_xn_48n225w'), (-58, -118)),
    'pathfinder': (19.086, 326.763, 'PSP/ORB_002300_002399/PSP_002391_1995_PSP_001890_1995/DTEEC_002391_1995_001890_1995_A01.IMG', trek('sojourner_hirise_mosaic'), MURRAY, (1093, 650), (828, -735)),
    'zhurong': (25.066, 109.925, ZHURONG + 'DTEEC_069665_2055_069731_2055_A01.IMG', ZHURONG + 'ESP_069665_2055_RED_A_01_ORTHO.JP2', MURRAY, (-93, -75), (-93, -75)),
    'phoenix': (68.22, 234.25, 'PSP/ORB_008500_008599/PSP_008591_2485_PSP_008644_2485/DTEPC_008591_2485_008644_2485_U01.IMG', trek('phoenix_hirise_mosaic'), MURRAY, (2, 131), (102, 89)),
}


def kept(url):
    """The whole file, for a photograph too tightly packed to be read in parts."""
    to = os.path.join(cache, os.path.basename(url))
    if not os.path.exists(to):
        urllib.request.urlretrieve(url, to + '.part')
        os.rename(to + '.part', to)
    return to


def grab(url):
    for i in range(9):
        try:
            return urllib.request.urlopen(url, timeout=60).read()
        except Exception as e:
            if i == 8 or getattr(e, 'code', 0) == 404:
                raise
            time.sleep(1 + i)


def fine(h, step, lo=None):
    """A height map as red (high byte) and green (low byte), without loss. Blue is unused."""
    lo = float(np.floor(h.min())) if lo is None else lo
    q = np.round((h - lo) / step).astype(np.uint32)
    assert q.max() < 65536
    return Image.fromarray(np.dstack([q >> 8, q & 255, q * 0]).astype(np.uint8)), {'low': lo, 'step': step}


def save(img, path, **k):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path, **k)
    print(f'{os.path.relpath(path, OUT):24} {os.path.getsize(path) / 1024:7.0f} KB', flush=True)


# ---------- a square of ground round a site ----------
def square(lat, lon, half, n):
    """Latitude and longitude of the middle of each dot."""
    a, o = math.radians(lat), math.radians(lon)
    c = np.array([math.cos(a) * math.cos(o), math.cos(a) * math.sin(o), math.sin(a)])
    e = np.array([-math.sin(o), math.cos(o), 0])
    u = np.array([-math.sin(a) * math.cos(o), -math.sin(a) * math.sin(o), math.cos(a)])
    k = ((np.arange(n) + 0.5) / n * 2 - 1) * half / R
    x, y = np.meshgrid(k, -k)
    p = x[..., None] * e + y[..., None] * u + np.sqrt(1 - x * x - y * y)[..., None] * c
    return np.degrees(np.arcsin(p[..., 2])), np.degrees(np.arctan2(p[..., 1], p[..., 0]))


def sample(src, la, lo, order=1, blur=0.0, gaps=False):
    """Read what a map holds at these places. Only the part that is needed is fetched. With `gaps`, also how much of each value is measured."""
    import rasterio
    from rasterio.windows import Window

    env = dict(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_CHUNK_SIZE='262144', GDAL_HTTP_MAX_RETRY='5', GDAL_CACHEMAX=512)
    with rasterio.Env(**env), rasterio.open(src) as d:
        t = d.transform
        if d.crs is not None and d.crs.is_projected and 'stere' in d.crs.to_proj4():
            from rasterio.warp import transform

            x, y = (np.array(v).reshape(la.shape) for v in transform(rasterio.crs.CRS.from_proj4(f'+proj=longlat +R={R}'), d.crs, lo.ravel(), la.ravel()))
        elif d.crs is not None and d.crs.is_projected:
            w = d.crs.to_dict()
            ts, l0 = math.radians(w.get('lat_ts', 0)), w.get('lon_0', 0)
            r = w.get('R', w.get('a', R))  # HiRISE's maps count with the world's radius at their own latitude
            x = np.radians((lo - l0 + 540) % 360 - 180) * r * math.cos(ts)
            y = np.radians(la - w.get('lat_0', 0)) * r
        else:
            x, y = (lo - t.c) % 360 + t.c, la
        c, r = (x - t.c) / t.a - 0.5, (y - t.f) / t.e - 0.5
        c0, r0 = int(np.floor(c.min())) - 4, int(np.floor(r.min())) - 4
        c1, r1 = int(np.ceil(c.max())) + 5, int(np.ceil(r.max())) + 5
        print(f'  {os.path.basename(src)} {d.width}x{d.height}, reading {c1 - c0}x{r1 - r0} at {c0},{r0}', flush=True)
        a = d.read(1, window=Window(c0, r0, c1 - c0, r1 - r0), boundless=True, fill_value=np.nan if d.dtypes[0].startswith('float') else 0).astype(np.float32)
        bad = ~np.isfinite(a) | (np.abs(a) > 1e6)
        if d.nodata is not None:
            bad |= a == d.nodata
    if d.dtypes[0].startswith('uint'):
        bad |= a == 0
    return read(a, bad, r - r0, c - c0, order, blur, gaps)


def read(a, bad, r, c, order=1, blur=0.0, gaps=False):
    if bad.any():  # carry the nearest good value over the gaps, without hard edges
        from scipy.ndimage import distance_transform_edt
        print(f'  {bad.mean():.1%} missing', flush=True)
        a = a[tuple(distance_transform_edt(bad, return_distances=False, return_indices=True))]
        a = np.where(bad, gaussian_filter(a, 8), a)
    if blur:
        a = gaussian_filter(a, blur)
    v = map_coordinates(a, [r, c], order=order, mode='nearest')
    if not gaps:
        return v
    # full weight well inside the measured part, none at its edge
    good = np.clip(gaussian_filter(1 - bad.astype(np.float32), 30) * 2 - 1, 0, 1)
    return v, map_coordinates(good, [r, c], order=1, mode='constant')


def hirise(path, la, lo):
    """The same from a height map of the HiRISE camera. Its server is slow and drops out, so only the lines needed are fetched, in pieces, and kept."""
    head = part(HIRISE + path, 0, 30000).decode('latin1')
    n = lambda k: float(re.search(rf'\b{k}\s*=\s*(-?[\d.]+)', head)[1])
    w, h = int(n('LINE_SAMPLES')), int(n('LINES'))
    if 'POLAR STEREOGRAPHIC' in head:  # the far north, seen from over the pole
        out = 2000 * n('C_AXIS_RADIUS') / n('MAP_SCALE') * np.tan(np.radians(45 - la / 2))
        r = out * np.cos(np.radians(lo)) + n('LINE_PROJECTION_OFFSET')
        c = out * np.sin(np.radians(lo)) + n('SAMPLE_PROJECTION_OFFSET')
    else:
        res = n('MAP_RESOLUTION')
        r = (n('MAXIMUM_LATITUDE') - la) * res - 0.5
        c = ((lo - n('WESTERNMOST_LONGITUDE') + 180) % 360 - 180) * res * math.cos(math.radians(n('CENTER_LATITUDE'))) - 0.5
    r0, r1 = max(0, int(r.min()) - 4), min(h, int(r.max()) + 5)
    start = int(re.search(r'\^IMAGE\s*=\s*(\d+)', head)[1])
    start = (start - 1) * int(n('RECORD_BYTES'))
    a = np.frombuffer(part(HIRISE + path, start + r0 * w * 4, (r1 - r0) * w * 4), '<f4').reshape(r1 - r0, w).copy()
    return read(np.pad(a, 40, constant_values=-1e30), np.pad(np.abs(a) > 1e6, 40, constant_values=True), r - r0 + 40, c + 40, 1, 0.8, True)


def part(url, at, size, piece=2 << 20):
    keep = os.path.join(cache, f'{os.path.basename(url)}.{at}.{size}')
    if not os.path.exists(keep):
        os.makedirs(keep + '.d', exist_ok=True)

        def one(o):
            to = f'{keep}.d/{o}'
            for i in range(40):
                if os.path.exists(to):
                    break
                try:
                    q = urllib.request.Request(url, headers={'Range': f'bytes={at + o}-{at + min(size, o + piece) - 1}'})
                    b = urllib.request.urlopen(q, timeout=90).read()
                    assert len(b) == min(size, o + piece) - o
                    open(to, 'wb').write(b)
                except Exception:
                    time.sleep(1 + i % 5)
            return open(to, 'rb').read()

        with ThreadPoolExecutor(4) as p:
            b = b''.join(p.map(one, range(0, size, piece)))
        open(keep, 'wb').write(b)
    return open(keep, 'rb').read()


def tiles(layer, z, la, lo):
    """The same from a map cut into squares: a layer of Trek's, or Murray Lab's map, whose squares are twice as big."""
    if layer == MURRAY:
        z, S, url = z - 1, 512, MURRAY + '{z}/{r}/{c}'
    else:
        S, url = 256, f'{TREK}{layer[0]}/1.0.0/default/default028mm/{{z}}/{{r}}/{{c}}.{layer[1]}'
    n = 2 ** (z + 1)
    x, y = (lo + 180) % 360 / 360 * n * S - 0.5, (90 - la) / 180 * n * S / 2 - 0.5
    c0, c1, r0, r1 = (int(v) // S for v in (x.min(), x.max() + 1, y.min(), y.max() + 1))
    big = np.zeros(((r1 - r0 + 1) * S, (c1 - c0 + 1) * S), np.float32)

    def one(rc):
        r, c = rc
        try:
            im = Image.open(io.BytesIO(grab(url.format(z=z, r=r, c=c))))
        except urllib.error.HTTPError as e:
            if e.code != 404:
                raise
            return  # beyond the edge of the photograph
        # the red of a coloured map, as the page reads it; all three are the same in a grey one
        big[(r - r0) * S : (r - r0 + 1) * S, (c - c0) * S : (c - c0 + 1) * S] = np.asarray(im.convert('RGB'))[..., 0]

    with ThreadPoolExecutor(8) as p:
        list(p.map(one, [(r, c) for r in range(r0, r1 + 1) for c in range(c0, c1 + 1)]))
    return map_coordinates(big, [y - r0 * S, x - c0 * S], order=1, mode='nearest')


def light(a):
    a = np.clip(a / 255, 0, 1)
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def detail(a, around):
    """How bright each spot is against its surroundings, 0 to 2, drawn as its square root so that dark ground keeps its detail."""
    k = a / np.maximum(gaussian_filter(a, around, mode='reflect'), 1e-4)
    return Image.fromarray(np.round(np.sqrt(np.clip(k, 0, 2) / 2) * 255).astype(np.uint8))


def patch(a, b, name):
    """Fill what one photograph leaves out from another, evened to the same brightness and blended at the edge."""
    out = (a < 2).astype(np.float32)
    if not out.any():
        return a
    print(f'  {name}: {out.mean():.0%} of the photograph filled from a wider one', flush=True)
    around = lambda x: gaussian_filter(x, 40)
    level = (around(a * (1 - out)) + 1e-3 * np.median(a[out < 1])) / (around(1 - out) + 1e-3)
    k = np.clip(gaussian_filter(1 - out, 8) * 2 - 1, 0, 1)
    return a * k + b * level / np.maximum(around(b), 1) * (1 - k)


def lunar(id):
    """Heights and photographs near a lander on the Moon, as functions of latitude and longitude."""
    lat, lon, dtm, pic = MOON[id]
    local = os.path.join(cache, os.path.basename(dtm) + '.TIF')
    e = lon % 360
    a, b = int(e // 45) * 45, int(lat // 30) * 30
    name = lambda v: f'{abs(v):02d}{"N" if v >= 0 else "S"}'
    band = f'{name(b)}_{name(b + 30)}' if b >= 0 else f'{name(b)}_{abs(b + 30):02d}S'
    return dict(
        at=(lat, lon),
        near=lambda la, lo, wide: sample(local if os.path.exists(local) else f'/vsicurl/{NAC}{dtm}.TIF', la, lo, blur=0.6),
        mid=lambda la, lo: sample(f'/vsicurl/{SOUTH if lat < -60 else f"{SLDEM}SLDEM2015_512_{band}_{a:03d}_{a + 45:03d}_FLOAT.LBL"}', la, lo) * 1000,
        photo=lambda la, lo: sample(f'/vsicurl/{NAC}{dtm}{pic}.IMG', la, lo),
        land=lambda la, lo: light(patch(tiles(WIDE[1], 10, la, lo), tiles(WIDE[0], 8, la, lo), id)),
    )


def martian(id):
    lat, lon, dtm, pic, land, heights, *shift = MARS[id]
    ctx = lambda z, la, lo: patch(tiles(land, z, la, lo), tiles(WIDE[1], 9, la, lo), id)

    moved = lambda la, lo, by: (la - by[1] / DEG, lo - by[0] / DEG / math.cos(math.radians(lat)))

    def near(la, lo, wide):
        la, lo = moved(la, lo, heights)
        z, good = sample(dtm, la, lo, blur=0.8, gaps=True) if dtm.startswith('/vsi') else hirise(dtm, la, lo)
        off = float(np.median((z - wide)[good > 0.9]))  # the maps count from slightly different levels
        print(f'  {id}: {off:.1f} m between the two maps, {np.mean(good > 0.5):.0%} measured closely', flush=True)
        return (z - off) * good + wide * (1 - good)

    def photo(la, lo):
        la, lo = moved(la, lo, *shift) if shift else (la, lo)
        a = tiles(pic, 16, la, lo) if isinstance(pic, tuple) else sample(kept(HIRISE + pic), la, lo)
        return light(patch(a, ctx(12, la, lo), id))

    return dict(at=(lat, lon), near=near, photo=photo, land=lambda la, lo: light(ctx(11, la, lo)), mid=lambda la, lo: sample(USGS + 'Mars/HRSC_MOLA_Blend/Mars_HRSC_MOLA_BlendDEM_Global_200mp_v2.tif', la, lo, order=3, blur=0.5))


def site(id):
    s = (lunar if WORLD == 'moon' else martian)(id)
    lat, lon = s['at']
    to = os.path.join(OUT, id)
    os.makedirs(to, exist_ok=True)
    note = {}
    la, lo = square(lat, lon, 30000, 1024)
    mid = s['mid'](la, lo)
    im, note['mid'] = fine(mid, 0.5)
    save(im, f'{to}/mid.webp', lossless=True, quality=100, method=6)

    la, lo = square(lat, lon, 1024, 1024)
    k = (np.arange(1024) + 0.5) / 1024 * 2 * 1024 / 60000 * 1024 + (0.5 - 1024 / 60000) * 1024 - 0.5
    wide = map_coordinates(mid, np.meshgrid(k, k, indexing='ij'), order=1)
    near = s['near'](la, lo, wide)
    im, note['near'] = fine(near, 0.05)
    save(im, f'{to}/near.webp', lossless=True, quality=100, method=6)
    note['ground'] = round(float(near[511:513, 511:513].mean()), 2)
    note['gap'] = round(float(np.median(near - wide)), 1)

    la, lo = square(lat, lon, 30000, 2048)
    save(detail(s['land'](la, lo), 160), f'{to}/mid.jpg', quality=82, optimize=True)
    for f, half, n in (('near', 1024, 2048), ('close', 256, 1024)):
        la, lo = square(lat, lon, half, n)
        save(detail(s['photo'](la, lo), n / 6), f'{to}/{f}.jpg', quality=84, optimize=True)
    json.dump(note, open(f'{to}/ground.json', 'w'))
    print(id, note, flush=True)


# ---------- the whole world ----------
def shrink(a, h, w):
    y, x = a.shape[0] // h, a.shape[1] // w
    return a[: h * y, : w * x].reshape(h, y, w, x).mean((1, 3))


def heights():
    if WORLD == 'mars':
        path = os.path.join(cache, os.path.basename(MOLA))
        if not os.path.exists(path):
            open(path, 'wb').write(grab(MOLA))
        return np.roll(np.fromfile(path, '>i2').reshape(2880, 5760).astype(np.float32), 2880, 1)  # from 180 degrees west, as ours are
    import rasterio

    path = os.path.join(cache, 'ldem_16_uint.tif')
    if not os.path.exists(path):
        open(path, 'wb').write(grab(KIT + 'ldem_16_uint.tif'))
    with rasterio.open(path) as d:
        return d.read(1).astype(np.float32) * 0.5 - 10000  # half metres above -10 km


def globe():
    h = heights()
    print('heights', h.shape, h.min(), h.max(), flush=True)
    H, W = h.shape
    la = np.radians(90 - (np.arange(H) + 0.5) / H * 180)[:, None]
    dy = -(np.vstack([h[1:], h[-1:]]) - np.vstack([h[:1], h[:-1]])) / (2 * math.pi * R / H)
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * 2 * math.pi * R / W * np.maximum(np.cos(la), 0.02))
    both = np.vstack([dx, dy])
    # square roots keep the gentle slopes of the plains from turning into steps
    q = np.sign(both) * np.sqrt(np.minimum(np.abs(both), 1))
    im = Image.fromarray(np.round(127.5 + 127.5 * q).astype(np.uint8))
    save(im, f'{OUT}/relief.webp', quality=62, method=6)
    im = Image.fromarray(np.vstack([np.asarray(Image.fromarray(np.float32(p)).resize((4096, 2048), Image.LANCZOS)) for p in (q[:H], q[H:])]))
    save(Image.fromarray(np.round(127.5 + 127.5 * np.clip(np.asarray(im), -1, 1)).astype(np.uint8)), f'{OUT}/relief-4k.webp', quality=62, method=6)
    low = np.asarray(Image.fromarray(h).resize((1440, 720), Image.BOX))
    im, note = fine(low, 10, -10000)
    save(im, f'{OUT}/height.webp', lossless=True, quality=100, method=6)
    la, lo = np.meshgrid(90 - (np.arange(256) + 0.5) / 256 * 180, (np.arange(512) + 0.5) / 512 * 360 - 180, indexing='ij')
    both = [gaussian_filter(light(tiles(l, 2, la, lo)), 1.2, mode=('nearest', 'wrap')) for l in WIDE]
    save(Image.fromarray(np.dstack([np.round(np.sqrt(np.clip(b, 0, 1)) * 255) for b in both + [both[0]]]).astype(np.uint8)), f'{OUT}/tone.png', optimize=True)


for what in sys.argv[3:]:
    globe() if what == 'globe' else site(what)
