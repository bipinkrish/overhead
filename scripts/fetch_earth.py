#!/usr/bin/env python3
"""NASA's newest full-day picture of the Earth, clouds and all: live/tex/today-{4,8}k.webp and today.json.

Two satellites (NOAA-20 and NOAA-21, VIIRS, true colour) by way of NASA GIBS, one request each, once a day. Where the Sun glares off
the sea in one, the other is used. Places with no daylight stay black, and the page shows its older picture there.
On any answer but 200 nothing is replaced.
  fetch_earth.py [OUT_DIR] [YYYY-MM-DD]
"""

import datetime as dt, json, os, sys, urllib.request
import cv2, numpy as np

out = sys.argv[1] if len(sys.argv) > 1 else "live/tex"
day = sys.argv[2] if len(sys.argv) > 2 else (dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=1)).strftime("%Y-%m-%d")
U = (
    "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&STYLES=&FORMAT=image/jpeg&CRS=EPSG:4326&BBOX=-90,-180,90,180&WIDTH=8192&HEIGHT=4096&LAYERS=VIIRS_%s_CorrectedReflectance_TrueColor&TIME="
    + day
)


def get(sat):
    with urllib.request.urlopen(
        urllib.request.Request(U % sat, headers={"User-Agent": "Overhead (daily, one picture per satellite)"}), timeout=240
    ) as r:
        if r.status != 200:
            raise SystemExit(f"{sat}: {r.status}, nothing replaced")
        return cv2.imdecode(np.frombuffer(r.read(), np.uint8), 1)


a, b = get("NOAA20"), get("NOAA21")
small = lambda m: cv2.GaussianBlur(cv2.resize(m, (1024, 512), interpolation=cv2.INTER_AREA), (0, 0), 7).astype(np.float32)
A, B = small(a), small(b)
ya, yb = A.mean(-1), B.mean(-1)
sea = (
    1
    - cv2.GaussianBlur(
        cv2.resize(
            cv2.imread(os.path.join(os.path.dirname(__file__), "../public/tex/earth-pack.jpg"))[..., 1],
            (1024, 512),
            interpolation=cv2.INTER_AREA,
        ),
        (0, 0),
        3,
    ).astype(np.float32)
    / 255
)
lat = 90 - (np.arange(512) + 0.5) / 512 * 180
warm = (np.clip((lat + 62) / 12, 0, 1) * np.clip((24 - lat) / 12, 0, 1))[:, None]
w = 1 / (1 + np.exp(-np.clip((ya - yb - 9) / 3, -30, 30))) * np.clip(sea * 1.6 - 0.5, 0, 1) * warm
hole = cv2.resize((a.max(-1) < 5).astype(np.uint8) * 255, (1024, 512), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
w = np.maximum(np.where(yb > 4, w, 0), hole)
w = cv2.resize((np.clip(w, 0, 1) * 255).astype(np.uint8), (8192, 4096), interpolation=cv2.INTER_CUBIC)
m = np.empty_like(a)
for y in range(0, 4096, 256):
    k = w[y : y + 256, :, None].astype(np.uint16)
    m[y : y + 256] = ((a[y : y + 256] * (255 - k) + b[y : y + 256] * k) // 255).astype(np.uint8)
dark = (m.max(-1) < 6).mean()
if dark > 0.32:
    raise SystemExit(f"{day} is not complete yet ({dark:.0%} dark), nothing replaced")
os.makedirs(out, exist_ok=True)
cv2.imwrite(out + "/today-8k.webp", m, [cv2.IMWRITE_WEBP_QUALITY, 74])
cv2.imwrite(out + "/today-4k.webp", cv2.resize(m, (4096, 2048), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_WEBP_QUALITY, 76])
json.dump(dict(date=day, source="NASA GIBS, VIIRS on NOAA-20 and NOAA-21"), open(out + "/today.json", "w"))
print(day, f"{dark:.1%} without daylight")
