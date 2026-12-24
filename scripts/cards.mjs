// Makes the share pictures of the pages in pages/list.ts: public/cards/<at>.jpg, 1200 × 630.
//   npm run cards                  those that have none yet
//   npm run cards -- iss starlink  these ones again
//
// Opens each page in a Chrome of its own, away from your profile. Set CHROME to its path if it isn't found.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'vite';
import { PAGES } from '../pages/list.ts';

const OUT = 'public/cards',
  AT_ONCE = 3,
  STILL = 200, // frames with the camera at rest, so that the sharper maps and models, which come last, are in too
  wait = (ms) => new Promise((r) => setTimeout(r, ms)),
  file = (at) => path.join(OUT, `${at}.jpg`),
  asked = process.argv.slice(2),
  odd = asked.filter((a) => !PAGES.some((p) => p.at === a)),
  todo = PAGES.filter((p) => (asked.length ? asked.includes(p.at) : !fs.existsSync(file(p.at)))),
  chrome = [
    process.env.CHROME,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ].find((f) => f && fs.existsSync(f));

/** Runs in the page: everything goes but the scene, and the title takes the panel's place. */
const dress = (title) => {
  const { app } = window.app,
    s = document.createElement('style'),
    e = document.createElement('div');
  app.space.showCon = app.cosmos.constellations = false;
  // held there, or the page moves the view back beside its panel when it next lays itself out
  Object.defineProperty(app.cosmos, 'offTo', { get: () => ({ x: 265, y: 0 }), set() {} });
  s.textContent = `body > :not(#gl, #labels, #card) { display: none !important; }
    #card { position: fixed; inset: 0; z-index: 9; padding: 0 0 0 60px; display: flex; flex-direction: column; justify-content: center; color: #fff;
      background: linear-gradient(90deg, #04070f 22%, #04070fd9 40%, #04070f00 62%); }
    #card div { display: flex; align-items: center; gap: 16px; font-size: 34px; font-weight: 500; }
    #card svg { width: 50px; height: 50px; fill: none; stroke: #8fbcff; stroke-width: 2.4; stroke-linecap: round; }
    #card circle { fill: #fff; stroke: none; }
    #card h1 { margin: 26px 0 22px; max-width: 540px; font-size: 68px; font-weight: 600; line-height: 1.06; text-wrap: balance; }
    #card p { margin: 0; max-width: 430px; font-size: 29px; line-height: 1.3; color: #becde6; }`;
  e.id = 'card';
  e.innerHTML = `<div>${document.querySelector('#brand svg').outerHTML}Overhead</div><h1></h1><p>Explore from the edge of the universe to the satellites overhead</p>`;
  e.querySelector('h1').textContent = title;
  document.head.append(s);
  document.body.append(e);
};
/** Runs in the page: waits until the flight is over. Counted in drawn frames, because a window that isn't drawing looks at rest. */
const rest = (still) =>
  new Promise((ok) => {
    let n = 0;
    const look = () => {
      n = window.app.app.cosmos.flying ? 0 : n + 1;
      if (n > still) ok();
      else requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
/** Speaks Chrome's debugging protocol. */
async function wire(url) {
  const ws = new WebSocket(url),
    wants = new Map();
  let n = 0;
  await new Promise((ok, no) => {
    ws.onopen = ok;
    ws.onerror = no;
  });
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data),
      w = wants.get(d.id);
    if (w) d.error ? w[1](new Error(d.error.message)) : w[0](d.result);
  };
  return (method, params = {}) =>
    new Promise((ok, no) => {
      wants.set(++n, [ok, no]);
      ws.send(JSON.stringify({ id: n, method, params }));
    });
}

if (odd.length) throw new Error(`Not in pages/list.ts: ${odd.join(', ')}`);
if (todo.length && !chrome) throw new Error('Chrome wasn’t found. Set CHROME to its path.');
if (!todo.length) console.log('Every page has its picture.');
else {
  fs.mkdirSync(OUT, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cards-')),
    site = await createServer({ server: { port: 5199 }, logLevel: 'error' });
  await site.listen();
  const url = site.resolvedUrls.local[0],
    c = spawn(
      chrome,
      ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--hide-scrollbars', '--no-first-run'].concat(
        [
          '--disable-background-timer-throttling',
          '--disable-renderer-backgrounding',
          '--disable-backgrounding-occluded-windows',
          '--ignore-gpu-blocklist',
        ],
        process.platform === 'darwin' ? ['--use-angle=metal'] : [],
      ),
      { stdio: 'ignore' },
    ),
    over = new Promise((r) => c.once('exit', r));
  try {
    const note = path.join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 100 && !fs.existsSync(note); i++) await wait(100);
    const [port, id] = fs.readFileSync(note, 'utf8').split('\n'),
      at = `ws://127.0.0.1:${port}`,
      browser = await wire(at + id),
      one = async (p) => {
        // a window each, because Chrome stops drawing tabs that are behind another
        const { targetId } = await browser('Target.createTarget', { url: 'about:blank', newWindow: true }),
          send = await wire(`${at}/devtools/page/${targetId}`),
          run = async (js) =>
            (await send('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true })).result.value;
        await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false });
        await send('Page.navigate', { url: `${url}${p.at}/` });
        for (let i = 0; !(await run(`!!window.app && !!document.querySelector('#view[data-k] #words')`)); i++) {
          if (i > 150) throw new Error(`/${p.at}/ didn’t open`);
          await wait(200);
        }
        if (p.card) await run(p.card);
        await run(`(${dress})(${JSON.stringify(p.title)})`);
        await run(`(${rest})(${STILL})`);
        const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 86 });
        fs.writeFileSync(file(p.at), Buffer.from(shot.data, 'base64'));
        console.log(`${file(p.at)}, ${Math.round(fs.statSync(file(p.at)).size / 1024)} KB`);
        await browser('Target.closeTarget', { targetId });
      };
    await Promise.all(
      Array.from({ length: AT_ONCE }, async () => {
        for (let p; (p = todo.shift());) await one(p);
      }),
    );
  } finally {
    c.kill();
    await over;
    await site.close();
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  }
}
