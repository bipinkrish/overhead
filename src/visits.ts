/**
 * What passes by and what people have sent: asteroids going past the Earth, places on the Moon and Mars where something landed, craft circling them, and flights to the Moon.
 * Every path is a table of time, place and speed measured from the world in the middle, in kilometres on ecliptic axes.
 */
import * as THREE from 'three';
import { loadClose, loadOrbiters, loadTrips, type Pass, type Track, type Trip } from './data.ts';
import { dirOf } from './globe.ts';
import { DAY, J2000, bodyAu, days } from './ephem.ts';
import { along, motion, title, type N3 } from './paths.ts';
import { LANDERS, WORLDS } from './landers.ts';
import { HOSTS, MISSIONS, missionOf, type Mission } from './missions.ts';
import { U, clamp, smooth } from './scales.ts';
import type { Label, Space } from './space.ts';
import type { Spot } from './trail.ts';
import type { Voyage } from './voyages.ts';

const V = THREE.Vector3;
type V3 = THREE.Vector3;
/** How hard each world pulls, in km³/s². */
const GM: Record<string, number> = { moon: 4902.8, mars: 42828.4, mercury: 22031.9, ceres: 62.63 };
const CAP = 200,
  N = 1500,
  SIDE = 480,
  SAND = [1.25, 0.86, 0.5],
  BLUE = [0.45, 0.78, 1.7];

const turn = (k: ArrayLike<number>) => new V(k[0], k[2], -k[1]);

export class Visits {
  list: Pass[] = [];
  voyages: Voyage[] = [];
  /** Whether the page was reached from the list of all missions, to go back there. */
  listed = false;
  to = '';
  generated = '';
  ready = false;
  showPass = true;
  showSites = true;
  sel = '';
  /** Watching a flight to the Moon, or an arrival at Mars. */ trip = false;
  onChange = () => {};
  /** Marks along the path of the mission in view. */
  spots: Spot[] = [];
  readonly orbiters = new Map<string, Track>();
  readonly trips = new Map<string, Trip>();
  saved = '';
  private dots: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private line: THREE.Line<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private jobs = new Map<string, Promise<void>>();
  private tags: Label[] = [];
  private a = 0;
  private b = 0;
  private o = 0;
  private n = 0;
  constructor(
    scene: THREE.Object3D,
    private space: Space,
  ) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(CAP * 3), 3));
    g.setAttribute('c', new THREE.BufferAttribute(new Float32Array(CAP * 4), 4));
    g.setAttribute('s', new THREE.BufferAttribute(new Float32Array(CAP), 1));
    // c.w picks the shape: 0 a soft light, 1 a filled mark, 2 an open mark, 3 the ring round whatever is chosen
    this.dots = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        uniforms: { uPx: { value: 1 } },
        vertexShader:
          'attribute vec4 c;attribute float s;uniform float uPx;varying vec4 vC;void main(){vC=c;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);gl_PointSize=s*uPx;}',
        fragmentShader:
          'varying vec4 vC;void main(){float r=length(gl_PointCoord-.5)*2.,f=fwidth(r)*1.2,a=vC.w<.5?(exp(-r*r*3.)+exp(-r*r*14.))*(1.-smoothstep(.8,1.,r)):vC.w<1.5?1.-smoothstep(.62-f,.62,r):vC.w<2.5?smoothstep(.40-f,.40,r)*(1.-smoothstep(.70-f,.70,r)):smoothstep(.80-f,.80,r)*(1.-smoothstep(.94-f,.94,r));if(vC.w>.5&&vC.w<2.5){float k=1.-smoothstep(.94-f,.94,r);if(k<.01)discard;gl_FragColor=vec4(vC.rgb*a,k*.85);return;}gl_FragColor=vec4(vC.rgb*a,0.);}',
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
      }),
    );
    this.dots.frustumCulled = false;
    this.dots.renderOrder = 7;
    this.dots.visible = false;
    scene.add(this.dots);
    this.line = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.ShaderMaterial({
        uniforms: {
          uNow: { value: 0 },
          uK: { value: 1 },
          uCol: { value: new V() },
          uLow: { value: 0.2 },
          uMid: { value: new V() },
          uClear: { value: 0 },
        },
        vertexShader:
          'attribute float t;uniform vec3 uMid;uniform float uClear;varying float vT,vN;void main(){vT=t;vN=uClear>0.?mix(.16,1.,smoothstep(.15*uClear,uClear,distance(position,uMid))):1.;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
        fragmentShader:
          'uniform float uNow,uK,uLow;uniform vec3 uCol;varying float vT,vN;void main(){float b=uNow-vT;gl_FragColor=vec4(uCol*vN*(b<0.?uLow:max(uLow*1.5,.95*exp(-b*uK))),1.);}',
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.line.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array((N + 1) * 3), 3));
    this.line.geometry.setAttribute('t', new THREE.BufferAttribute(new Float32Array(N + 1), 1));
    this.line.frustumCulled = false;
    this.line.visible = false;
    this.line.renderOrder = 4;
    scene.add(this.line);
  }
  private once(k: string, f: () => Promise<void>): Promise<void> {
    let p = this.jobs.get(k);
    if (!p)
      this.jobs.set(
        k,
        (p = f()
          .then(() => this.onChange())
          .catch((e) => {
            this.jobs.delete(k);
            throw e;
          })),
      );
    return p;
  }
  load(): Promise<void> {
    return this.once('close', async () => {
      const c = await loadClose();
      this.list = c.rows;
      this.to = c.to;
      this.generated = c.generated;
      this.ready = true;
    });
  }
  loadOrbiters(): Promise<void> {
    return this.once('orb', async () => {
      const o = await loadOrbiters();
      for (const r of o.rows) this.orbiters.set(r.id, r);
      this.saved = o.generated;
    });
  }
  loadTrips(): Promise<void> {
    return this.once('trips', async () => {
      for (const r of (await loadTrips()).rows) this.trips.set(r.id, r);
    });
  }

  /** The missions that have no place on the map. */
  loadVoyages(): Promise<void> {
    return this.once('voyages', async () => {
      this.voyages = (await import('./voyages.ts')).VOYAGES.filter((v) => v.t);
    });
  }
  voyageOf(body: string): Voyage | undefined {
    return body.startsWith('flew:') ? this.voyages.find((v) => v.id === body) : undefined;
  }
  /** Pages with the whole Solar System behind them: the list of missions, and those to no world of ours. */
  wide(body: string): boolean {
    return body === 'missions' || (body.startsWith('flew:') && !HOSTS.has(this.voyageOf(body)?.at ?? ''));
  }

  /** Which world the view should be centred on for a page about one of these; empty when it isn't. */
  host(body: string): string {
    if (this.wide(body)) return 'sun';
    if (body.startsWith('flew:')) return this.voyageOf(body)!.at;
    return body === 'passes' || body.startsWith('near:')
      ? 'earth'
      : body.startsWith('sites:')
        ? body.slice(6)
        : missionOf(body)
          ? this.trip
            ? this.stage(body)
            : missionOf(body)!.at
          : '';
  }
  /** The world that a flight is counted from. */
  stage(id: string): string {
    return this.trips.get(id)?.round ?? 'earth';
  }
  choose(body: string): void {
    if (body !== this.sel) this.trip = false;
    this.sel = body;
  }
  passOf(body: string): Pass | undefined {
    return body.startsWith('near:') ? this.list.find((p) => `near:${p.id}` === body) : undefined;
  }
  /** The path being watched: an asteroid's, or a flight. */
  get path(): { track: Track; mid: number } | null {
    const p = this.passOf(this.sel),
      t = this.trip ? this.trips.get(this.sel) : undefined;
    return p?.pt && p.pv ? { track: p as Track, mid: p.t } : t ? { track: t, mid: (t.pt[0] + t.pt[t.pt.length - 1]) / 2 } : null;
  }
  /** From where to look so that the path lies flat in the picture, and how far from the middle it matters, in km. */
  face(tall = false): { dir: V3; km: number } | null {
    const w = this.path;
    if (!w) return null;
    const q = w.track;
    let at = w.mid,
      far = 0;
    if (this.trip)
      for (let i = 0; i < q.pt.length; i++) {
        const r = Math.hypot(q.pv[6 * i], q.pv[6 * i + 1], q.pv[6 * i + 2]);
        if (r > far) {
          far = r;
          at = q.pt[i];
        }
      }
    const a = along(q, at),
      b = along(q, Math.min(q.pt[q.pt.length - 1], at + 0.02));
    if (!a || !b) return null;
    const r = turn(a),
      v = turn(b).sub(r),
      n = new V().crossVectors(r, v),
      host = this.trip ? this.stage(this.sel) : 'earth',
      e = bodyAu(this.space.bodies.get(host)!.def.ae ?? 'Earth', J2000 + at * DAY);
    if (this.trip) {
      n.set(0, 0, 0);
      const p = new V(),
        s = new V();
      for (let i = 0; i < 400; i++) {
        const x = turn(along(q, q.pt[0] + ((q.pt[q.pt.length - 1] - q.pt[0]) * i) / 400)!);
        if (i) n.add(s.crossVectors(p, x));
        p.copy(x);
      }
    }
    n.normalize(); // a flight's plane is the one in which it sweeps the most
    if (n.dot(turn(e)) > 0) n.negate(); // the sunlit side
    // The nearest point goes to the right of the Earth on a wide screen and above it on a tall one.
    const h = tall
      ? r
          .clone()
          .setY(0)
          .multiplyScalar(n.y < 0 ? 1 : -1)
      : new V().crossVectors(r, new V(0, 1, 0));
    if (h.lengthSq() < 1e-9) h.set(1, 0, 0);
    return {
      dir: n.multiplyScalar(0.9).addScaledVector(h.normalize(), 0.42).normalize(),
      km: this.trip ? far : Math.hypot(...a),
    };
  }
  /** Where to stand to see a craft and its orbit: over it, and a little to one side. As a direction in the world's own longitudes. */
  over(m: Mission): { dir: V3; km: number } | null {
    const o = this.orbiters.get(m.id),
      d = days(this.ms),
      a = along(o, d),
      b = along(o, d + 0.003);
    if (!a || !b) return null;
    const r = turn(a).normalize(),
      n = new V().crossVectors(r, turn(b)).normalize();
    if (n.dot(this.space.sun.value.clone().sub(this.space.bodies.get(m.at)!.pos)) < 0) n.negate();
    let far = 0;
    for (let i = 0; i < 90; i++) {
      const p = along(o, d + (i - 45) / 60);
      if (p) far = Math.max(far, Math.hypot(...p));
    }
    const R = this.space.bodies.get(m.at)!.def.km,
      high = far > 1.6 * R;
    return {
      dir: (high ? n.addScaledVector(r, 0.3) : r.addScaledVector(n, 0.75))
        .normalize()
        .applyQuaternion(this.space.bodies.get(m.at)!.group.quaternion.clone().invert()),
      km: high ? far : 0,
    };
  }
  /** Over a landing place, or if it is night there, leaning far enough towards the day to see where on the world it is. */
  above(m: Mission): V3 {
    const b = this.space.bodies.get(m.at)!,
      d = dirOf(m.site![0], m.site![1]),
      s = this.space.sun.value.clone().sub(b.pos).normalize().applyQuaternion(b.group.quaternion.clone().invert()),
      c = d.dot(s);
    return c > 0.3 ? d : d.addScaledVector(s, 0.75 * smooth(0.3, -0.2, c)).normalize();
  }
  /** The side of the Moon that faces us, leaning towards the daylight. */
  nearSide(): V3 {
    const q = this.space.bodies.get('moon')!,
      s = this.space.sun.value.clone().sub(q.pos).normalize().applyQuaternion(q.group.quaternion.clone().invert());
    return new V(1, 0.05, 0).addScaledVector(s, 0.55).normalize();
  }
  private ms = 0;
  private spot(m: Mission, o = new V()): V3 {
    const p = this.space.onBody(m.at, dirOf(m.site![0], m.site![1], o)),
      l = LANDERS.get(m.id),
      c = this.space.bodies.get(m.at)!.pos;
    return l
      ? p
          .sub(c)
          .setLength(((l.on.m + l.ground) * U) / 1000)
          .add(c)
      : p;
  }
  /** The spot on the ground under a craft: latitude and longitude. */
  under(at: string, p: N3): { lat: number; lon: number } {
    const d = turn(p).normalize().applyQuaternion(this.space.bodies.get(at)!.group.quaternion.clone().invert());
    return { lat: (Math.asin(clamp(d.y, -1, 1)) * 180) / Math.PI, lon: (Math.atan2(-d.z, d.x) * 180) / Math.PI };
  }

  update(ms: number, dt: number, dpr: number, cam: V3, focus: string, dist: number): void {
    this.ms = ms;
    const d = days(ms),
      sp = this.space,
      k = 1 - Math.exp(-dt * 6),
      km = dist / U,
      host = HOSTS.has(focus) ? focus : '',
      R = host ? sp.size(host) : 1,
      high = WORLDS.has(host) ? smooth(25, 90, (cam.distanceTo(sp.rel(host)) - R) / U) : 1; // the marks make way for the ground itself
    this.a += ((this.showPass && focus === 'earth' ? smooth(2.2e5, 5e5, km) * (1 - smooth(3e7, 7e7, km)) : 0) - this.a) * k;
    this.b += ((this.showSites && host && !this.trip ? 1 - smooth(18, 34, dist / R) : 0) - this.b) * k;
    this.o += ((host && !this.trip ? 1 - smooth(90, 160, dist / R) : 0) - this.o) * k;
    const g = this.dots.geometry.attributes,
      P = g.position as THREE.BufferAttribute,
      C = g.c as THREE.BufferAttribute,
      S = g.s as THREE.BufferAttribute,
      tags = (this.tags = [] as Label[]),
      v = new V();
    this.n = 0;
    const dot = (p: V3, c: number[], a: number, kind: number, s: number) => {
        if (this.n >= CAP) return;
        P.setXYZ(this.n, p.x, p.y, p.z);
        C.setXYZW(this.n, c[0] * a, c[1] * a, c[2] * a, kind);
        S.setX(this.n++, s);
      },
      ring = (p: V3) => dot(p, [0.8, 1.05, 1.7], 1, 3, 26),
      chosen = missionOf(this.sel),
      pass = this.passOf(this.sel);
    // asteroids
    if (this.a > 0.01 || pass)
      for (const p of this.list) {
        const on = p === pass;
        if (!on && this.a < 0.01) continue;
        const q = along(p, d);
        if (!q) continue;
        const w = sp.beside('earth', q);
        if (sp.hidden(cam, w, '')) continue;
        dot(w, SAND, on ? 1.3 : 0.9 * this.a, 0, on ? 11 : 7);
        if (on || this.a > 0.4)
          tags.push({
            id: `near:${p.id}`,
            text: title(p).name,
            pos: w,
            cls: on ? 'big' : 'site',
            rank: on ? 330 : 78 - Math.log10(p.km),
          });
      }
    // landing places and craft in orbit
    if (this.b > 0.01 || this.o > 0.01)
      for (const m of MISSIONS) {
        const on = m === chosen;
        if (m.at !== host || (on && this.spots.length)) continue; // the marks on its path say more
        if (m.site) {
          if (this.b * high < 0.01) continue;
          const w = this.spot(m),
            n = w.clone().sub(sp.rel(host)).normalize(),
            c = n.dot(v.copy(cam).sub(w).normalize()),
            f = smooth(0.06, 0.24, c) * this.b * high;
          if (f < 0.02) continue;
          const crash = m.k === 'crash';
          dot(w, crash ? [0.62, 0.68, 0.8] : m.k === 'crew' ? [1.5, 1.5, 1.5] : BLUE, f, crash ? 2 : 1, crash ? 9 : 10);
          if (on) ring(w);
          if (f > 0.45)
            tags.push({
              id: m.id,
              text: short(m),
              pos: w,
              cls: on ? 'big' : 'site',
              dy: on ? 9 : 0,
              rank: on ? 330 : (crash ? 52 : m.k === 'crew' ? 90 : 72) + (m.by.startsWith('India') ? 12 : 0) + c,
            });
        } else {
          const q = along(this.orbiters.get(m.id), d);
          if (!q) continue;
          const w = sp.beside(host, q),
            h = sp.hidden(cam, w, '');
          if ((h && !on) || (!on && !this.showSites)) continue;
          dot(w, [0.35, 0.72, 1.9], (h ? 0.25 : 1) * this.o, 1, on ? 13 : 11);
          if (on && !h) ring(w);
          if (!h) tags.push({ id: m.id, text: short(m), pos: w, cls: on ? 'big' : 'site', dy: on ? 9 : 0, rank: on ? 330 : 95 });
        }
      }
    for (const { id, text, pos, kind } of this.spots) {
      const start = kind === 'start';
      dot(pos, start ? [0.9, 0.9, 0.9] : kind === 'air' ? BLUE : [1.5, 1.5, 1.5], 1, start ? 2 : 1, start ? 10 : 12);
      if (kind === 'here') ring(pos);
      tags.push({ id, text, pos, cls: start ? 'site' : 'big', dy: 9, rank: start ? 300 : kind === 'here' ? 330 : 320 });
    }
    // the path of whatever is chosen
    const w = this.path,
      orb = !w && chosen?.k === 'orbit' && chosen.at === host ? this.orbiters.get(chosen.id) : undefined,
      L = this.line.geometry.attributes,
      lp = L.position as THREE.BufferAttribute,
      lt = L.t as THREE.BufferAttribute,
      U1 = this.line.material.uniforms;
    let shown = 0;
    const put = (p: V3, t: number) => {
      lp.setXYZ(shown, p.x, p.y, p.z);
      lt.setX(shown++, t);
    };
    if (w && focus === (this.trip ? this.stage(this.sel) : 'earth')) {
      const t = w.track.pt,
        a = t[0],
        z = t[t.length - 1];
      if (this.trip) {
        const each = Math.max(1, Math.min(8, Math.floor(N / (t.length - 1))));
        for (let i = 0; i < t.length - 1 && shown < N; i++)
          for (let j = 0; j < each; j++)
            put(
              sp.beside(focus, along(w.track, t[i] + ((t[i + 1] - t[i]) * j) / each)!),
              t[i] + ((t[i + 1] - t[i]) * j) / each - w.mid,
            );
        put(sp.beside(focus, along(w.track, z)!), z - w.mid);
        const q = along(w.track, d);
        if (q) {
          const e = sp.beside(focus, q);
          dot(e, [1.1, 1.25, 1.7], 1.2, 0, 12);
          tags.push({ id: this.sel, text: chosen!.n, pos: e, cls: 'big', rank: 330 });
        }
      } else
        for (let i = 0; i <= SIDE; i++) {
          const u = (i / SIDE) * 2 - 1,
            q = Math.abs(u) ** 2.4,
            s = u < 0 ? w.mid - q * (w.mid - a) : w.mid + q * (z - w.mid);
          put(sp.beside('earth', along(w.track, clamp(s, a, z))!), s - w.mid);
        }
      U1.uNow.value = d - w.mid;
      U1.uK.value = this.trip ? 5 / (z - a) : 1.4;
      (U1.uCol.value as V3).set(...((this.trip ? [0.42, 0.68, 1.2] : [1.05, 0.74, 0.44]) as N3));
      U1.uLow.value = this.trip ? 0.3 : 0.24;
      (U1.uMid.value as V3).copy(sp.bodies.get(focus)!.pos);
      U1.uClear.value = this.trip ? dist * 0.055 : 0; // laps close to a world pile up into a glare
    } else if (orb && this.o > 0.05) {
      const m = motion(orb, d);
      if (m) {
        const mu = GM[host],
          P1 = (2 * Math.PI * Math.sqrt((1 / (2 / m.r - (m.v * m.v) / mu)) ** 3 / mu)) / 86400;
        const s0 = Math.max(orb.pt[0], d - P1),
          s1 = Math.min(orb.pt[orb.pt.length - 1], s0 + P1);
        for (let i = 0; i <= 300; i++) {
          const s = s0 + ((s1 - s0) * i) / 300;
          put(sp.beside(host, along(orb, s)!), s - d);
        }
        U1.uNow.value = 0;
        U1.uK.value = 1.6 / P1;
        (U1.uCol.value as V3).set(0.42, 0.68, 1.2).multiplyScalar(this.o);
        U1.uLow.value = 0.2;
        U1.uClear.value = 0;
      }
    }
    this.line.visible = shown > 1;
    if (shown) {
      this.line.geometry.setDrawRange(0, shown);
      lp.needsUpdate = lt.needsUpdate = true;
    }
    this.dots.geometry.setDrawRange(0, this.n);
    this.dots.visible = this.n > 0;
    P.needsUpdate = C.needsUpdate = S.needsUpdate = true;
    this.dots.material.uniforms.uPx.value = dpr;
  }
  labels(): Label[] {
    return this.tags;
  }
  /** Links drop everything but letters and digits. */
  fromLink(s: string): string {
    const p = (x: string) => x.replace(/[^a-z0-9]/gi, '').toLowerCase(),
      k = p(s);
    return k === 'passes' || k === 'missions'
      ? k
      : k.startsWith('sites') && HOSTS.has(k.slice(5))
        ? `sites:${k.slice(5)}`
        : (MISSIONS.find((m) => p(m.id) === k)?.id ??
          (k.startsWith('near')
            ? (this.list.map((x) => `near:${x.id}`).find((x) => p(x) === k) ?? 'passes')
            : k.startsWith('flew')
              ? (this.voyages.find((x) => p(x.id) === k)?.id ?? 'missions')
              : ''));
  }
  when(p: Pass): number {
    return J2000 + p.t * DAY;
  }
}
const short = (m: Mission) =>
  m.id === 'vikram-2' ? 'Chandrayaan-2 lander' : m.id === 'lro' ? 'LRO' : m.n.replace(/, Lunokhod.*/, '');
