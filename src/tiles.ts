/**
 * Sharper pieces of a world map, asked for as the view comes near and dropped when it moves on. NASA serves them from a grid
 * of 512-dot squares that doubles at each level, so nothing has to be stored with the site.
 */
import * as THREE from 'three';

const SIZE = 512,
  PAGE = 20, // divides every level's number of squares, so neighbours across the date line never share a slot
  AT_ONCE = 6;
/** Squares round the world at a level. There are half as many from pole to pole. */
export const across = (z: number): number => 10 * 2 ** (z - 3);
/** The coarsest level that looks sharp at this many screen dots per degree, or 0 when a map with `have` dots per degree will do. */
export function levelFor(perDeg: number, have: number, most: number): number {
  const need = perDeg * 0.7;
  if (need <= have) return 0;
  return Math.min(most, Math.max(4, 3 + Math.ceil(Math.log2((need * 360) / (across(3) * SIZE)))));
}
export interface Piece {
  z: number;
  r: number;
  c: number;
}
/** The squares under a list of places, in the order the places are given. */
export function piecesAt(z: number, spots: [lat: number, lon: number][], most: number): Piece[] {
  const n = across(z),
    out = new Map<number, Piece>();
  for (const [lat, lon] of spots) {
    const c = Math.floor((((((lon + 180) / 360) % 1) + 1) % 1) * n) % n,
      r = Math.min(n / 2 - 1, Math.max(0, Math.floor(((90 - lat) / 180) * (n / 2))));
    if (!out.has(r * n + c)) out.set(r * n + c, { z, r, c });
    if (out.size >= most) return [...out.values()];
  }
  // on a slanted view a square can slip between the spots: one with both its neighbours in view is in view too
  for (const [dr, dc] of [
    [0, 1],
    [1, 0],
  ])
    for (const { r, c } of [...out.values()]) {
      const mid = { z, r: r + dr, c: (c + dc) % n };
      if (out.size < most && !out.has(mid.r * n + mid.c) && out.has((r + 2 * dr) * n + ((c + 2 * dc) % n)))
        out.set(mid.r * n + mid.c, mid);
    }
  return [...out.values()];
}

/** Where a square is written down in the list the graphics card reads: odd levels in one half, even ones in the other. */
export const slotOf = (p: Piece): number => (((p.z & 1) * PAGE + (p.r % PAGE)) * PAGE + (p.c % PAGE)) * 4;

export interface Source {
  url: (p: Piece) => string;
  /** False for squares with nothing to show, such as open sea. */
  worth: (p: Piece) => boolean;
  /** One channel is enough for clouds, at a quarter of the memory. */
  mono: boolean;
  /** How many squares to keep in memory. */
  keep: number;
}
interface Held extends Piece {
  layer: number;
  born: number;
  seen: number;
}
const id = (p: Piece) => `${p.z}/${p.r}/${p.c}`;

export class Tiles {
  /** Squares, where each one is kept, and for the two halves of that list how many squares go round the world; z is the strength. */
  readonly uniforms: { tex: { value: THREE.DataArrayTexture }; page: { value: THREE.DataTexture }; n: { value: THREE.Vector3 } };
  private page = new Float32Array(PAGE * PAGE * 2 * 4);
  private held = new Map<string, Held>();
  private asked = new Map<string, AbortController>();
  private ready: { p: Piece; im: ImageBitmap }[] = [];
  private wanted = new Set<string>();
  private none = new Set<string>();
  private misses = 0;
  private restTill = 0;
  private real = false;
  private renderer: THREE.WebGLRenderer;
  private src: Source;

  constructor(renderer: THREE.WebGLRenderer, src: Source) {
    this.renderer = renderer;
    this.src = src;
    const t = new THREE.DataTexture(this.page, PAGE, PAGE * 2, THREE.RGBAFormat, THREE.FloatType),
      blank = new THREE.DataArrayTexture(new Uint8Array(4), 1, 1, 1);
    t.needsUpdate = blank.needsUpdate = true;
    this.uniforms = { tex: { value: blank }, page: { value: t }, n: { value: new THREE.Vector3() } };
    renderer.domElement.addEventListener('webglcontextrestored', () => this.forget());
  }

  /** Say what is in view, nearest first. Only squares wanted twice running are asked for, so a passing view costs little. Gives the level used. */
  want(z: number, spots: [number, number][], now: number): number {
    const most = Math.floor(this.src.keep * 0.7);
    let list = z ? piecesAt(z, spots, most) : [];
    if (list.length >= most && z > 4) list = piecesAt(--z, spots, most); // a very large screen: one level coarser covers all of it
    list = list.filter(this.src.worth);
    const last = this.wanted;
    this.wanted = new Set(list.map(id));
    for (const [k, stop] of this.asked) if (!this.wanted.has(k) && !last.has(k)) stop.abort();
    if (!list.length) return z;
    const half = z & 1,
      n = this.uniforms.n.value;
    if (n.getComponent(half) !== across(z)) {
      for (const [k, h] of this.held) if ((h.z & 1) === half && h.z !== z) this.drop(k, h);
      n.setComponent(half, across(z));
    }
    for (const p of list) {
      const k = id(p),
        h = this.held.get(k);
      if (h) h.seen = now;
      else if (last.has(k) && now > this.restTill && this.asked.size < AT_ONCE && !this.asked.has(k) && !this.none.has(k))
        this.ask(p, k);
    }
    return z;
  }
  private ask(p: Piece, k: string): void {
    const stop = new AbortController();
    this.asked.set(k, stop);
    fetch(this.src.url(p), { signal: stop.signal })
      .then(async (r) => {
        if (r.status >= 400 && r.status < 500) this.none.add(k);
        if (!r.ok) throw new Error(k);
        const im = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
        this.misses = 0;
        this.ready.push({ p, im });
      })
      .catch(() => {
        // offline, or NASA is busy: the map underneath stays, and we try again in a while
        this.asked.delete(k);
        if (!stop.signal.aborted && ++this.misses >= 3) this.restTill = performance.now() + 30000;
      });
  }

  /** Once a frame: hand at most two new squares to the graphics card, and let the newest ones fade in. */
  step(now: number): void {
    const batch = this.ready.splice(0, 2);
    batch.forEach(({ p, im }, i) => {
      this.put(p, im, now, i === batch.length - 1);
      this.asked.delete(id(p)); // only now, or it would be asked for again while it waits here
      im.close();
    });
    let moved = false;
    for (const h of this.held.values()) {
      const j = slotOf(h) + 3,
        a = Math.min(1, (now - h.born) / 400);
      if (this.page[j] !== a) {
        this.page[j] = a;
        moved = true;
      }
    }
    if (moved) this.uniforms.page.value.needsUpdate = true;
  }
  private put(p: Piece, im: ImageBitmap, now: number, last: boolean): void {
    if (!this.real) this.make();
    const used = new Set([...this.held.values()].map((h) => h.layer));
    let layer = 0;
    while (used.has(layer)) layer++;
    if (layer >= this.src.keep) {
      const [k, old] = [...this.held].reduce((a, b) => (b[1].seen < a[1].seen ? b : a));
      layer = old.layer;
      this.drop(k, old);
    }
    // a square of another part of the world may sit in the same slot
    const j = slotOf(p);
    for (const [k, h] of this.held) if (slotOf(h) === j) this.drop(k, h);
    const one = new THREE.Texture(im),
      to = this.uniforms.tex.value;
    one.flipY = false;
    to.mipmapsAutoUpdate = last;
    this.renderer.copyTextureToTexture(one, to, null, new THREE.Vector3(0, 0, layer));
    one.dispose();
    this.held.set(id(p), { ...p, layer, born: now, seen: now });
    this.page.set([p.c, p.r, layer, 0], j);
  }
  private drop(k: string, h: Held): void {
    this.held.delete(k);
    this.page.fill(0, slotOf(h), slotOf(h) + 4);
    this.uniforms.page.value.needsUpdate = true;
  }
  private forget(): void {
    for (const [k, h] of this.held) this.drop(k, h);
  }
  /** Memory is only taken once there is something to put in it. */
  private make(): void {
    const t = new THREE.DataArrayTexture(null, SIZE, SIZE, this.src.keep);
    t.source.dataReady = false;
    t.format = this.src.mono ? THREE.RedFormat : THREE.RGBAFormat;
    if (!this.src.mono) t.colorSpace = THREE.SRGBColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    t.needsUpdate = true;
    this.uniforms.tex.value.dispose();
    this.uniforms.tex.value = t;
    this.real = true;
  }
}

const light = Float32Array.from({ length: 256 }, (_, i) => (i <= 10 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4));
/**
 * How much brighter one map's land is than another's, region by region, for red, green and blue. Both are given as red, green,
 * blue, alpha, w by h; the answer has a quarter of the dots each way. Sea is left out, and a shore takes its tone from the land behind it.
 */
export function toneOf(ours: ArrayLike<number>, theirs: ArrayLike<number>, w: number, h: number): Float32Array {
  let sums = [{ a: new Float32Array(w * h * 7), w, h }];
  for (let i = 0; i < w * h; i++) {
    const t = [0, 1, 2].map((k) => light[theirs[i * 4 + k]]);
    if (t[0] + t[1] < 0.012 || ours[i * 4 + 2] > ours[i * 4] + 25) continue;
    for (let k = 0; k < 3; k++) {
      sums[0].a[i * 7 + k] = light[ours[i * 4 + k]];
      sums[0].a[i * 7 + 3 + k] = t[k];
    }
    sums[0].a[i * 7 + 6] = 1;
  }
  while (sums.at(-1)!.h > 4) {
    const q = sums.at(-1)!,
      n = { a: new Float32Array((q.w * q.h * 7) / 4), w: q.w / 2, h: q.h / 2 };
    for (let y = 0; y < q.h; y++)
      for (let x = 0; x < q.w; x++)
        for (let k = 0; k < 7; k++) n.a[((y >> 1) * n.w + (x >> 1)) * 7 + k] += q.a[(y * q.w + x) * 7 + k];
    sums.push(n);
  }
  sums = sums.slice(2);
  const { w: ow, h: oh } = sums[0],
    out = new Float32Array(ow * oh * 4).fill(1);
  for (let y = 0; y < oh; y++)
    for (let x = 0; x < ow; x++) {
      const at = (k: number) => ((y >> k) * sums[k].w + (x >> k)) * 7;
      let k = 0;
      while (k < sums.length - 1 && sums[k].a[at(k) + 6] < 3) k++;
      for (let c = 0; c < 3; c++)
        out[(y * ow + x) * 4 + c] = Math.min(6, Math.max(0.5, (sums[k].a[at(k) + c] + 1e-3) / (sums[k].a[at(k) + 3 + c] + 1e-3)));
    }
  return out;
}

/** Looks up the finest square held for a place, and in w how much of it to use. */
export const PIECES = /* glsl */ `
struct Piece{vec3 at;vec2 g;float w;};
Piece piece(highp sampler2D pg,float n,int h,vec2 uv){
  Piece o=Piece(vec3(0.),vec2(0.),0.);if(n<1.)return o;
  vec2 g=vec2(n,n*.5),t=vec2(fract(uv.x),1.-uv.y)*g,i=floor(t);vec4 p=texelFetch(pg,ivec2(mod(i,${PAGE}.))+ivec2(0,h*${PAGE}),0);
  if(p.w>0.&&p.xy==i)o=Piece(vec3(t-i,p.z),vec2(g.x,-g.y),p.w);return o;
}
// the coarser of the two levels first, then the finer
void pieces(highp sampler2D pg,vec3 n,vec2 uv,out Piece a,out Piece b){a=piece(pg,min(n.x,n.y),n.x<n.y?0:1,uv);b=piece(pg,max(n.x,n.y),n.x<n.y?1:0,uv);}
vec3 dots(sampler2DArray s,Piece p,vec2 dx,vec2 dy){return textureGrad(s,p.at,dx*p.g,dy*p.g).rgb;}`;
