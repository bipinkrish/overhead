"""Works out how bright the night sky is everywhere, from the city lights we already show: public/dark/sky.webp.

    python3 scripts/build_dark.py        (needs numpy and Pillow; only run again if the lights change)

Light spreads through the air, so a town brightens the sky far outside it. Each point adds up the lights within 200 km, each weakened
by its distance. The three numbers below were fitted to 1,251 places where people measured a clear, moonless sky for Globe at Night
between 2018 and 2025 (CC BY 4.0). Fitted on the Americas and tried on the rest of the world, and the other way round, the result was
typically 0.5 magnitudes off.

A pixel holds (22 - m) * 40, where m is in magnitudes per square arcsecond, as sky meters show it: 0 is as dark as it gets.
"""
import sys
import numpy as np
from PIL import Image

STRENGTH, HEIGHT, FALL, POWER = 62.92, 2.89, 2.31, 1.5
DARKEST, SCALE, REACH = 22.0, 40, 200.0
KM = 111.2  # in a degree of latitude

src, out = 'public/tex/earth-lights-8k.webp', 'public/dark/sky.webp'
light = (np.asarray(Image.open(src).convert('L')).astype(np.float32) / 255) ** POWER
H, W = light.shape
step = 360 / W
lat = 90 - (np.arange(H) + 0.5) * step
rows = int(REACH / KM / step)
lon = np.minimum(np.arange(W), W - np.arange(W)) * step
spread = np.fft.rfft(light * np.cos(np.radians(lat))[:, None], axis=1).astype(np.complex64)
glow = np.zeros((H, W), np.float32)
for y in range(int((90 - 78) / step), int((90 + 60) / step)):
    ys = np.arange(y - rows, y + rows + 1)
    d2 = ((lat[ys] - lat[y])[:, None] * KM) ** 2 + (lon[None] * KM * np.cos(np.radians(lat[ys]))[:, None]) ** 2
    near = np.where(d2 < REACH**2, (d2 + HEIGHT**2) ** (-FALL / 2), 0).astype(np.float32)
    glow[y] = np.fft.irfft((spread[ys] * np.fft.rfft(near, axis=1)).sum(0), W)
m = DARKEST - 2.5 * np.log10(1 + STRENGTH * np.maximum(glow, 0))
Image.fromarray(np.clip((DARKEST - m) * SCALE, 0, 255).round().astype(np.uint8)).convert('RGB').save(out, quality=82, method=6)
back = DARKEST - np.asarray(Image.open(out).convert('L')).astype(np.float32) / SCALE
print(f'saved; the file is off by at most {np.abs(back - np.clip(m, 15.63, 22)).max():.2f}, typically {np.abs(back - np.clip(m, 15.63, 22)).mean():.3f}')
for a in sys.argv[1:]:
    la, lo = map(float, a.split(','))
    print(a, round(float(back[int((90 - la) / step), int((lo + 180) / step)]), 2))
