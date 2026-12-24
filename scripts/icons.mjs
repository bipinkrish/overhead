// Draws the app's icons from the logo below: public/icon.png and public/icons/. Run it again after changing the logo.
//   npm run icons
//
// Uses Chrome to draw them. Set CHROME to its path if it isn't found.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const chrome = [
  process.env.CHROME,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
].find((f) => f && fs.existsSync(f));
if (!chrome) throw new Error('Chrome wasn’t found. Set CHROME to its path.');

/** `round` is the corner, out of 32, for systems that show the picture as it is. `size` shrinks the logo for those that cut their own shape out of it. */
const logo = (round, size) => `<svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="sky" cx="16" cy="33" r="25" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#1d4a8c"/><stop offset=".42" stop-color="#0d2347"/><stop offset="1" stop-color="#04070f"/>
    </radialGradient>
    <linearGradient id="arc" x1="5" y1="0" x2="27" y2="0" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#6ea6ff"/><stop offset="1" stop-color="#b4d4ff"/>
    </linearGradient>
    <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.1"/></filter>
  </defs>
  <rect width="32" height="32" rx="${round}" fill="url(#sky)"/>
  <g transform="translate(16 16.4) scale(${size}) translate(-16 -14.6)" fill="none" stroke-linecap="round">
    <path d="M5 22a11 11 0 0 1 22 0" stroke="#4d8dff" stroke-width="2.6" opacity=".55" filter="url(#glow)"/>
    <path d="M5 22a11 11 0 0 1 22 0" stroke="url(#arc)" stroke-width="2.4"/>
    <circle cx="22.2" cy="6.9" r="2.8" fill="#9cc4ff" opacity=".6" filter="url(#glow)"/>
    <circle cx="22.2" cy="6.9" r="2.4" fill="#fff"/>
  </g>
</svg>`;
const ICONS = [
  ['public/icon.png', 192, 7.2, 1],
  ['public/icons/512.png', 512, 7.2, 1],
  ['public/icons/mask-512.png', 512, 0, 0.82], // Android cuts out a circle or a square, and only the middle is sure to stay
  ['public/icons/apple.png', 180, 0, 0.94], // Apple rounds the corners itself
];

fs.mkdirSync('public/icons', { recursive: true });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'icons-'));
try {
  for (const [out, px, round, size] of ICONS) {
    const page = path.join(dir, 'icon.html');
    fs.writeFileSync(
      page,
      `<body><canvas id="c" width="${px}" height="${px}"></canvas><script>
          const i = new Image();
          i.onload = () => { c.getContext('2d').drawImage(i, 0, 0, ${px}, ${px}); document.body.dataset.png = c.toDataURL(); };
          i.src = 'data:image/svg+xml,' + encodeURIComponent(${JSON.stringify(logo(round, size)).replaceAll('</', '<\\/')});
        </script>`,
    );
    const { stdout } = await promisify(execFile)(
      chrome,
      [
        '--headless=new',
        '--no-first-run',
        `--user-data-dir=${path.join(dir, 'profile')}`,
        '--virtual-time-budget=2000',
        '--dump-dom',
        `file://${page}`,
      ],
      { maxBuffer: 1e8 },
    );
    fs.writeFileSync(out, Buffer.from(stdout.match(/data-png="data:image\/png;base64,([^"]+)"/)[1], 'base64'));
    console.log(`${out}, ${Math.round(fs.statSync(out).size / 1024)} KB`);
  }
} finally {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
}
