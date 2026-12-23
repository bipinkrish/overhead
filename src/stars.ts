/**
 * The stars, each at its measured distance. Positions are light-years from the Sun in the page's own axes (ecliptic, y north).
 * The catalogue is HYG; stars whose distance was never measured are left out rather than guessed.
 */
import * as THREE from 'three';
import { loadFigures, loadNames, loadPlanets, loadStars, type System } from './data.ts';
import { clamp, smooth } from './scales.ts';

const V = THREE.Vector3;
type V3 = THREE.Vector3;
export const LY_KM = 9.4607304725808e12;
const PC10 = 32.6156; // ten parsecs in light-years
/** Colour index to temperature (Ballesteros). */
export const tempOf = (ci: number) => 4600 * (1 / (0.92 * ci + 1.7) + 1 / (0.92 * ci + 0.62));
/** The tint a star of this temperature has beside its neighbours, in linear light. */
function tintOf(T: number, o = new THREE.Color()): THREE.Color {
  const k = clamp((T - 3500) / 8000, 0, 1),
    cool = clamp((3600 - T) / 1500, 0, 1);
  return o.setRGB(1 - 0.34 * k * k, 0.84 + 0.05 * k - 0.24 * cool, 0.66 + 0.34 * Math.min(1, k * 1.8) - 0.36 * cool);
}

const PLACE = /* glsl */ `uniform vec3 uPivot,uCam;vec3 rel(vec3 p){return (p-uPivot)-uCam;}vec4 put(vec3 r){vec4 q=projectionMatrix*vec4(mat3(viewMatrix)*normalize(r),1.);q.z=q.w*.9999995;return q;}`;
const starVert = /* glsl */ `${PLACE}attribute vec2 k;attribute vec3 tint;uniform float uPx,uGain,uLim,uBoost,uA,uOnly,uHide,uSat;varying vec3 vC;varying float vA;
void main(){vec3 r=rel(position);float d=length(r),m=max(k.x+5.*log2(max(d,1e-4)/${PC10})*.30103-uBoost,-3.5),host=k.y;
 float lim=uLim+host*uOnly*3.;if(m>lim||(uHide>=0.&&distance(position,uPivot)<uHide)){gl_Position=vec4(9.,9.,9.,1.);gl_PointSize=1.;return;}gl_Position=put(r);
 float f=pow(2.512,-(m-1.6)),s=clamp(1.15+1.45*pow(f,.36),1.2,7.5)*uPx,w=max(s,3.2);gl_PointSize=w;
 vA=pow(clamp(.10+.82*pow(f,.45),.05,1.)*uGain,1.35)*1.7*pow(s/w,1.5)*uA*mix(1.,.16+host*1.1,uOnly)*(1.-smoothstep(lim-1.2,lim,m)*.8)*(1.+1.6*smoothstep(.5,-3.,m));vC=pow(tint,vec3(uSat));}`;
const starFrag = /* glsl */ `varying vec3 vC;varying float vA;void main(){float r=length(gl_PointCoord-.5)*2.;float a=exp(-r*r*3.2)*(1.-smoothstep(.8,1.,r));gl_FragColor=vec4(vC*a*vA,1.);}`;
const lineVert = /* glsl */ `${PLACE}attribute float c;varying float vS;uniform float uSel;void main(){vS=abs(c-uSel)<.5?1.:0.;gl_Position=put(rel(position));}`;
const lineFrag = /* glsl */ `varying float vS;uniform float uA,uB;void main(){gl_FragColor=vec4(vec3(.50,.68,.95)*uA+vec3(.22,.40,.85)*vS*uB,1.);}`;
const shellFrag = /* glsl */ `varying float vS;uniform float uA;void main(){gl_FragColor=vec4(vec3(.20,.36,.80)*uA,1.);}`;
const ringVert = /* glsl */ `${PLACE}attribute float k;uniform float uPx,uA,uSize,uFar;varying float vA;void main(){vec3 r=rel(position);gl_Position=put(r);gl_PointSize=uSize*uPx;vA=uA*mix(1.,.35,smoothstep(uFar*.6,uFar*2.2,length(r)));if(uA<.01)gl_Position=vec4(9.,9.,9.,1.);}`;
const ringFrag = /* glsl */ `uniform vec3 uCol;varying float vA;void main(){float r=length(gl_PointCoord-.5)*2.;float a=smoothstep(.62,.74,r)*(1.-smoothstep(.86,1.,r));gl_FragColor=vec4(uCol*a*vA,1.);}`;

export const SHELLS = [10, 30, 100, 300, 1000];
export interface StarLabel {
  i: number;
  text: string;
  dir: V3;
  cls: string;
  rank: number;
}

export class Stars {
  ready = false;
  count = 0;
  pos = new Float32Array(3);
  M = new Float32Array([4.85]);
  ci = new Float32Array([0.65]);
  hip = new Uint32Array(1);
  names = new Map<number, { n: string[]; sp: string; con: string; proper: boolean }>();
  systems: System[] = [];
  sysOf = new Map<number, System>();
  updated = '';
  facilities: string[] = [];
  planets = 0;
  figures: { name: string; seg: number[]; stars: number[] }[] = [];
  cons: Record<string, string> = {};
  leftOut = 0;
  /** 0 beside the Sun, 1 out among the stars. */
  stage = 0;
  /** Falls to 0 where the Sun's whole neighbourhood is a speck in the Galaxy. */ fade = 1;
  only = false;
  lines = true;
  figure = -1;
  selected = -1;
  onChange = () => {};
  readonly pivot = { value: new V() };
  readonly cam = { value: new V() };
  private shared = { uPivot: this.pivot, uCam: this.cam, uPx: { value: 1 } };
  private pts: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private figs: THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private hosts: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private mark!: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private shells!: THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private loading: Promise<void> | null = null;
  private onlyK = 0;
  private dim = 1;
  private crew: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private crewOf = -1;
  private lim = 8;
  private boost = 0;

  constructor(private scene: THREE.Scene) {}
  set px(v: number) {
    this.shared.uPx.value = v;
  }
  load(): Promise<void> {
    return (this.loading ??= this.fetch().catch((e) => {
      this.loading = null;
      throw e;
    }));
  }
  private async fetch(): Promise<void> {
    const [s, n, p, f] = await Promise.all([loadStars(), loadNames(), loadPlanets(), loadFigures()]);
    const raw = Uint8Array.from(atob(s.b64), (c) => c.charCodeAt(0)),
      u = new Uint16Array(raw.buffer),
      N = (this.count = s.count + 1);
    this.pos = new Float32Array(N * 3);
    this.M = new Float32Array(N);
    this.ci = new Float32Array(N);
    this.hip = new Uint32Array(N);
    this.M[0] = 4.85;
    this.ci[0] = 0.65;
    for (let i = 1, j = 0; i < N; i++, j += 6) {
      let x = (u[j] / 65535) * 2 - 1,
        z = (u[j + 1] / 65535) * 2 - 1;
      const y = 1 - Math.abs(x) - Math.abs(z);
      if (y < 0) {
        const a = (1 - Math.abs(z)) * (x >= 0 ? 1 : -1),
          b = (1 - Math.abs(x)) * (z >= 0 ? 1 : -1);
        x = a;
        z = b;
      }
      const d = Math.exp(s.d0 + (u[j + 2] / 65535) * (s.d1 - s.d0)) / Math.hypot(x, y, z);
      this.pos[3 * i] = x * d;
      this.pos[3 * i + 1] = y * d;
      this.pos[3 * i + 2] = z * d;
      this.M[i] = (u[j + 3] - 20000) / 1000;
      this.hip[i] = u[j + 4] | ((u[j + 5] & 255) << 16);
      this.ci[i] = ((u[j + 5] >> 8) / 255) * 2.9 - 0.5;
    }
    for (const [i, a, sp, con, proper] of n.names) this.names.set(i, { n: a, sp, con, proper: !!proper });
    this.systems = p.systems;
    this.updated = p.updated;
    this.facilities = p.facilities;
    for (const q of p.systems) {
      this.planets += q.p.length;
      if (q.i > 0) this.sysOf.set(q.i, q);
    }
    this.cons = f.cons;
    this.leftOut = f.left_out;
    this.figures = f.figures.map(([name, , seg]) => ({ name, seg, stars: [...new Set(seg)] }));
    this.build();
    this.ready = true;
    this.onChange();
  }
  private build(): void {
    const N = this.count,
      k = new Float32Array(N * 2),
      tint = new Float32Array(N * 3),
      c = new THREE.Color();
    for (let i = 0; i < N; i++) {
      k[2 * i] = this.M[i];
      k[2 * i + 1] = i === 0 || this.sysOf.has(i) ? 1 : 0;
      tintOf(this.sysOf.get(i)?.T ?? tempOf(this.ci[i]), c);
      tint.set([c.r, c.g, c.b], 3 * i);
    }
    const add = <T extends THREE.Object3D>(o: T, order: number): T => {
        o.frustumCulled = false;
        o.renderOrder = order;
        o.visible = false;
        this.scene.add(o);
        return o;
      },
      mat = (v: string, f: string, u: object) =>
        new THREE.ShaderMaterial({
          uniforms: { ...this.shared, ...u },
          vertexShader: v,
          fragmentShader: f,
          transparent: false,
          depthTest: false,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('k', new THREE.BufferAttribute(k, 2));
    g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
    this.pts = add(
      new THREE.Points(
        g,
        mat(starVert, starFrag, {
          uGain: { value: 1.5 },
          uLim: { value: 8 },
          uBoost: { value: 0 },
          uA: { value: 0 },
          uOnly: { value: 0 },
          uHide: { value: -1 },
          uSat: { value: 1 },
        }),
      ),
      -9,
    );
    const lp: number[] = [],
      lc: number[] = [];
    this.figures.forEach((f, j) => {
      for (const i of f.seg) {
        lp.push(this.pos[3 * i], this.pos[3 * i + 1], this.pos[3 * i + 2]);
        lc.push(j);
      }
    });
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
    lg.setAttribute('c', new THREE.Float32BufferAttribute(lc, 1));
    this.figs = add(
      new THREE.LineSegments(lg, mat(lineVert, lineFrag, { uA: { value: 0 }, uB: { value: 0 }, uSel: { value: -1 } })),
      -8,
    );
    const hp: number[] = [];
    for (const i of this.sysOf.keys()) hp.push(this.pos[3 * i], this.pos[3 * i + 1], this.pos[3 * i + 2]);
    const hg = new THREE.BufferGeometry();
    hg.setAttribute('position', new THREE.Float32BufferAttribute(hp, 3));
    this.hosts = add(
      new THREE.Points(
        hg,
        mat(ringVert, ringFrag, {
          uA: { value: 0 },
          uSize: { value: 11 },
          uFar: { value: 1 },
          uCol: { value: new V(0.1, 0.34, 0.3) },
        }),
      ),
      -7,
    );
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3));
    this.mark = add(
      new THREE.Points(
        mg,
        mat(ringVert, ringFrag, {
          uA: { value: 0 },
          uSize: { value: 24 },
          uFar: { value: 1e9 },
          uCol: { value: new V(0.5, 0.85, 1.8) },
        }),
      ),
      -6,
    );
    const sp: number[] = [];
    for (const r of SHELLS)
      for (let i = 0; i < 180; i++)
        for (const q of [i, i + 1]) {
          const a = (q / 180) * Math.PI * 2;
          sp.push(Math.cos(a) * r, 0, Math.sin(a) * r);
        }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    sg.setAttribute('c', new THREE.BufferAttribute(new Float32Array(sp.length / 3), 1));
    this.shells = add(new THREE.LineSegments(sg, mat(lineVert, shellFrag, { uA: { value: 0 }, uSel: { value: -9 } })), -8);
  }

  /** The chosen figure's own stars, drawn again and brighter over a dimmed sky. */
  private cast(): void {
    if (this.figure < 0 || this.figure === this.crewOf || !this.pts) return;
    this.crewOf = this.figure;
    const S = this.figures[this.figure].stars,
      src = this.pts.geometry.attributes,
      g = new THREE.BufferGeometry(),
      pick = (n: string, w: number) => {
        const a = src[n].array,
          o = new Float32Array(S.length * w);
        S.forEach((i, j) => {
          for (let q = 0; q < w; q++) o[j * w + q] = a[i * w + q];
        });
        g.setAttribute(n, new THREE.BufferAttribute(o, w));
      };
    pick('position', 3);
    pick('k', 2);
    pick('tint', 3);
    if (!this.crew) {
      const m = this.pts.material.clone();
      m.uniforms = {
        ...this.shared,
        uGain: { value: 2 },
        uLim: { value: 30 },
        uBoost: { value: 0 },
        uA: { value: 0 },
        uOnly: { value: 0 },
        uHide: { value: -1 },
        uSat: { value: 1.8 },
      };
      this.crew = new THREE.Points(g, m);
      this.crew.frustumCulled = false;
      this.crew.renderOrder = -7;
      this.scene.add(this.crew);
    } else {
      this.crew.geometry.dispose();
      this.crew.geometry = g;
    }
  }
  at(i: number, o = new V()): V3 {
    return o.set(this.pos[3 * i], this.pos[3 * i + 1], this.pos[3 * i + 2]);
  }
  ly(i: number): number {
    return Math.hypot(this.pos[3 * i], this.pos[3 * i + 1], this.pos[3 * i + 2]);
  }
  /** How bright it looks from the Earth. */
  mag(i: number): number {
    return this.M[i] + 5 * Math.log10(this.ly(i) / PC10);
  }
  name(i: number): string {
    if (!i) return 'Sun';
    const a = this.names.get(i)?.n,
      s = this.sysOf.get(i);
    return a?.[0] ?? s?.n ?? (this.hip[i] ? `HIP ${this.hip[i]}` : 'Unnamed star');
  }
  also(i: number): string[] {
    const a = this.names.get(i)?.n ?? [],
      s = this.sysOf.get(i),
      o = [...a, ...(s ? [s.n, ...s.alt] : []), ...(this.hip[i] ? [`HIP ${this.hip[i]}`] : [])];
    return [...new Set(o)].filter((x) => x !== this.name(i));
  }
  /** Where the catalogue's stars in a figure lie, and how far apart. */
  figureBox(j: number): { mid: V3; size: number; near: number; far: number } {
    const S = this.figures[j].stars,
      d = S.map((i) => this.ly(i)).sort((a, b) => a - b),
      cap = d[Math.floor(d.length * 0.85)] * 1.05,
      use = S.filter((i) => this.ly(i) <= cap),
      mid = new V(),
      p = new V();
    for (const i of use) mid.add(this.at(i, p));
    mid.divideScalar(use.length);
    let size = 0;
    for (const i of use) size = Math.max(size, this.at(i, p).distanceTo(mid));
    return { mid, size, near: d[0], far: d[d.length - 1] };
  }

  readonly look = new V(0, 0, -1);
  update(dt: number, dly: number, base: number, inside: boolean, showCon: boolean): void {
    if (!this.pts || !this.figs || !this.hosts) return;
    const k = (r: number) => 1 - Math.exp(-dt * r),
      u = this.pts.material.uniforms,
      w = this.stage * this.fade,
      home = Math.hypot(
        this.pivot.value.x + this.cam.value.x,
        this.pivot.value.y + this.cam.value.y,
        this.pivot.value.z + this.cam.value.z,
      ),
      open = smooth(3, 40, dly);
    this.onlyK += ((this.only ? 1 : 0) * w - this.onlyK) * k(5);
    // Far out every star is faint, so the exposure lengthens with distance, as a camera's would.
    const past = Math.log10(Math.max(1, dly / 62));
    this.boost = Math.max(0, 5 * Math.log10(clamp(dly, 1, 62) / PC10) + 2.4 + 0.4 * past) * open;
    this.lim = 7.9 + 2.3 * open - 3.1 * past;
    this.dim += ((this.figure >= 0 ? 0.16 : 1) - this.dim) * k(4);
    u.uA.value = w * this.dim * (1 - 0.3 * Math.min(1, past));
    u.uGain.value = base * (1 + 0.35 * open);
    u.uBoost.value = this.boost;
    u.uSat.value = 1 + 1.3 * open;
    u.uLim.value = this.lim;
    u.uOnly.value = this.onlyK;
    u.uHide.value = inside ? 0.01 : -1;
    this.pts.visible = w > 0.003;
    const f = this.figs.material.uniforms,
      picked = this.figure >= 0;
    f.uSel.value = this.figure;
    f.uA.value += ((showCon ? 0.034 * w * (picked ? 0.25 : 1) * (1 - smooth(2, 9, home)) : 0) - f.uA.value) * k(4);
    f.uB.value += ((picked ? 0.9 * w : 0) - f.uB.value) * k(4);
    this.figs.visible = f.uA.value + f.uB.value > 0.001;
    this.cast();
    if (this.crew) {
      const c = this.crew.material.uniforms;
      c.uA.value += ((picked ? w : 0) - c.uA.value) * k(4);
      c.uGain.value = base * 1.5;
      c.uBoost.value = this.boost + 1.2;
      this.crew.visible = c.uA.value > 0.01;
    }
    const h = this.hosts.material.uniforms;
    h.uA.value = this.onlyK * smooth(0.5, 1, w);
    h.uFar.value = Math.max(20, dly);
    this.hosts.visible = h.uA.value > 0.01;
    const m = this.mark.material.uniforms;
    m.uA.value += ((this.selected > 0 && !inside ? w : 0) - m.uA.value) * k(7);
    this.mark.visible = m.uA.value > 0.01;
    if (this.selected >= 0) {
      const a = this.mark.geometry.attributes.position as THREE.BufferAttribute;
      a.setXYZ(0, this.pos[3 * this.selected], this.pos[3 * this.selected + 1], this.pos[3 * this.selected + 2]);
      a.needsUpdate = true;
    }
    const q = this.shells.material.uniforms;
    q.uA.value = inside ? 0 : 0.085 * smooth(5, 12, dly) * w * (picked ? 0.3 : 1);
    this.shells.visible = q.uA.value > 0.003;
  }

  /** Direction from the camera, and distance, in light-years. */
  see(i: number, o: V3): number {
    o.set(
      this.pos[3 * i] - this.pivot.value.x - this.cam.value.x,
      this.pos[3 * i + 1] - this.pivot.value.y - this.cam.value.y,
      this.pos[3 * i + 2] - this.pivot.value.z - this.cam.value.z,
    );
    const d = o.length();
    o.divideScalar(d || 1);
    return d;
  }
  private shown(i: number, d: number): number {
    const m = this.M[i] + 5 * Math.log10(Math.max(d, 1e-4) / PC10) - this.boost;
    return m > this.lim ? 99 : m;
  }
  /** The star under a point on the screen. `m` takes a direction to clip space. */
  pick(nx: number, ny: number, rx: number, ry: number, m: THREE.Matrix4): number {
    if (!this.ready || this.stage * this.fade < 0.3) return -1;
    const e = m.elements,
      cx = this.pivot.value.x + this.cam.value.x,
      cy = this.pivot.value.y + this.cam.value.y,
      cz = this.pivot.value.z + this.cam.value.z,
      P = this.pos;
    let best = -1,
      bs = 1e9;
    for (let i = 0; i < this.count; i++) {
      const x = P[3 * i] - cx,
        y = P[3 * i + 1] - cy,
        z = P[3 * i + 2] - cz,
        w = e[3] * x + e[7] * y + e[11] * z;
      if (w <= 0) continue;
      const dx = ((e[0] * x + e[4] * y + e[8] * z) / w - nx) / rx,
        dy = ((e[1] * x + e[5] * y + e[9] * z) / w - ny) / ry,
        q = dx * dx + dy * dy;
      if (q > 1) continue;
      const host = this.sysOf.has(i);
      if (this.only && !host && i) continue;
      const mg = this.shown(i, Math.sqrt(x * x + y * y + z * z));
      if (mg > 90 && !(this.only && host)) continue;
      const s = Math.sqrt(q) * 3 + mg * 0.35 - (this.names.has(i) ? 0.5 : 0) - (i === 0 ? 3 : 0);
      if (s < bs) {
        bs = s;
        best = i;
      }
    }
    return best;
  }
  /** Names worth showing: whatever is chosen, then the Sun, then the brightest named stars in view. */
  private pool: number[] = [];
  private poolAt = 0;
  labels(now: number): StarLabel[] {
    if (!this.ready || this.stage * this.fade < 0.3) return [];
    const o: StarLabel[] = [],
      v = new V(),
      add = (i: number, cls: string, rank: number) => {
        this.see(i, v);
        o.push({ i, text: this.name(i), dir: v.clone(), cls, rank });
      };
    if (this.figure >= 0) {
      for (const i of this.figures[this.figure].stars) if (this.names.has(i)) add(i, 'star', 150 - this.mag(i));
      add(0, 'big', 400);
      if (this.selected > 0) add(this.selected, 'big', 500);
      return o;
    }
    if (now - this.poolAt > 160) {
      this.poolAt = now;
      const c: [number, number][] = [];
      const src: Iterable<number> = this.only ? this.sysOf.keys() : this.names.keys();
      for (const i of src) {
        if (!this.only && !this.names.get(i)!.proper) continue;
        const d = this.see(i, v);
        if (v.dot(this.look) < 0.72) continue;
        const m = this.shown(i, d);
        if (m < 90 || this.only)
          c.push([
            Math.min(m, 20) +
              2 * Math.max(0, Math.log2(d / Math.max(1, 1.6 * this.cam.value.length()))) +
              (this.names.get(i)?.proper ? -1.5 : 0) +
              (this.only ? Math.log2(1 + d / Math.max(4, this.cam.value.length())) * 1.5 : 0),
            i,
          ]);
      }
      c.sort((a, b) => a[0] - b[0]);
      this.pool = c.slice(0, 46).map((q) => q[1]);
    }
    for (const i of this.pool) if (i !== this.selected) add(i, 'star', 100 - this.pool.indexOf(i));
    add(0, 'big', 400);
    if (this.selected > 0) add(this.selected, 'big', 500);
    return o;
  }
  find(q: string, plain: (s: string) => string, max: number): { i: number; name: string; sub: string; s?: System }[] {
    const hits: [number, number, { i: number; name: string; sub: string; s?: System }][] = [],
      seen = new Set<number>(),
      rank = (n: string) => (n === q ? 0 : n.startsWith(q) ? 1 : n.includes(' ' + q) ? 2 : n.includes(q) ? 3 : 9);
    const greek = (s: string) => plain(s).replace(/[¹²³⁴⁵⁶⁷⁸⁹]/g, '');
    for (const [i, e] of this.names) {
      let r = 9;
      for (const n of e.n) r = Math.min(r, rank(greek(n)));
      if (r < 9) {
        seen.add(i);
        hits.push([r, this.mag(i), { i, name: this.name(i), sub: this.also(i)[0] ?? '', s: this.sysOf.get(i) }]);
      }
    }
    for (const s of this.systems) {
      if (seen.has(s.i)) continue;
      let r = 9;
      for (const n of [s.n, ...s.alt]) r = Math.min(r, rank(plain(n)));
      if (r < 9 && s.i > 0) hits.push([r, 12, { i: s.i, name: this.name(s.i), sub: s.alt[0] ?? '', s }]);
    }
    const h = q.match(/^hip\s*(\d+)$/);
    if (h) {
      const i = this.hip.indexOf(+h[1]);
      if (i > 0 && !seen.has(i)) hits.push([0, 0, { i, name: this.name(i), sub: '', s: this.sysOf.get(i) }]);
    }
    return hits
      .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2].name.length - b[2].name.length)
      .slice(0, max)
      .map((x) => x[2]);
  }
}
