/** A picture of the view to keep or send on: the scene, its labels and the logo, without the panel and buttons. */
import { $, saveFile } from './dom.ts';
import { app, toast } from './app.ts';
import { placed, words } from './labels.ts';

const EDGE = 4096;

/** Write a label the way the page shows it, so the two can't drift apart. */
function label(g: CanvasRenderingContext2D, look: HTMLElement, t: ReturnType<typeof placed>[number]): void {
  look.className = t.cls;
  const s = getComputedStyle(look),
    mark = t.cls === 'craft',
    y = t.y + parseFloat(s.lineHeight) / 2;
  g.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
  g.fillStyle = s.color;
  g.textAlign = 'center';
  g.fillText(t.text, t.x + (mark ? 7 : 0), y);
  if (!mark) return;
  g.save();
  g.translate(t.x - g.measureText(t.text).width / 2 - 4, y);
  g.rotate(Math.PI / 4);
  g.strokeStyle = getComputedStyle(look, '::before').borderTopColor;
  g.lineWidth = 1;
  g.strokeRect(-3, -3, 6, 6);
  g.restore();
}
/** The logo and the name, where they sit on the page. */
function brand(g: CanvasRenderingContext2D): void {
  const mark = $('brand').querySelector('svg')!,
    name = $('brand').querySelector('span')!,
    m = mark.getBoundingClientRect(),
    n = name.getBoundingClientRect(),
    s = getComputedStyle(name),
    line = getComputedStyle(mark),
    dot = mark.querySelector('circle')!;
  g.save();
  g.translate(m.x, m.y);
  g.scale(m.width / 32, m.height / 32); // the drawing is 32 units wide
  g.strokeStyle = line.stroke;
  g.lineWidth = parseFloat(line.strokeWidth);
  g.lineCap = 'round';
  g.stroke(new Path2D(mark.querySelector('path')!.getAttribute('d')!));
  g.fillStyle = getComputedStyle(dot).fill;
  g.beginPath();
  g.arc(dot.cx.baseVal.value, dot.cy.baseVal.value, dot.r.baseVal.value, 0, 7);
  g.fill();
  g.restore();
  g.save();
  g.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
  g.fillStyle = s.color;
  g.textAlign = 'left';
  g.translate(n.x, n.y + n.height / 2);
  g.scale(n.width / g.measureText(name.textContent!).width, 1); // a canvas can't set the page's slightly wider letters
  g.fillText(name.textContent!, 0, 0);
  g.restore();
}
function draw(): HTMLCanvasElement {
  const c = app.cosmos,
    W = innerWidth,
    H = innerHeight,
    k = Math.min(Math.max(2, devicePixelRatio), EDGE / Math.max(W, H)),
    out = document.createElement('canvas'),
    g = out.getContext('2d')!,
    look = document.createElement('span');
  out.width = Math.round(W * k);
  out.height = Math.round(H * k);
  c.still(k, (drawn) => {
    g.drawImage(drawn, 0, 0, out.width, out.height);
    g.scale(k, k);
    g.textBaseline = 'middle';
    g.shadowColor = '#04070f';
    g.shadowBlur = 5 * k;
    brand(g);
    if (!words.on) return;
    look.style.visibility = 'hidden';
    $('labels').append(look);
    for (const t of placed(true)) label(g, look, t);
    look.remove();
  });
  return out;
}
export async function savePicture(): Promise<void> {
  try {
    const drawn = draw(),
      file = await new Promise<Blob | null>((ok) => drawn.toBlob(ok, 'image/jpeg', 0.94));
    if (!file) throw new Error('no picture');
    const what = ($('view').querySelector('h1')?.textContent ?? '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, ''),
      name = `overhead-${what || 'view'}.jpg`,
      sheet = { files: [new File([file], name, { type: file.type })] };
    // On an iPhone or iPad only the share sheet can put a picture in Photos.
    if (/iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) {
      if (navigator.canShare?.(sheet)) return await navigator.share(sheet);
    }
    saveFile(file, name);
    toast('Picture saved to your downloads.');
  } catch (e) {
    if ((e as Error).name === 'AbortError') return;
    toast('The picture couldn’t be saved. Try again.');
  }
}
