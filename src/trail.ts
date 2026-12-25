/** The path of the mission in view, drawn on the measured ground of its world, and marks where those who made it are at the moment on the clock. */
import * as THREE from 'three';
import { loadRoute } from './data.ts';
import { METRE, type Ground } from './ground.ts';
import { axesAt, worldOf } from './landers.ts';
import { missionOf } from './missions.ts';
import { ROUTES, steps, whereAt, type How, type Route } from './routes.ts';
import { smooth } from './scales.ts';
import type { Space } from './space.ts';

const V = THREE.Vector3,
  DAY = 86400000,
  /** Metres between points, so that the line follows the ground. */
  STEP = 40,
  /** Metres above the ground. */
  LIFT = 0.15;
/** One unbroken line: where it runs, in metres from its first place, and the day it got there. */
interface Run {
  how: How;
  dots: { q: THREE.Vector3; d: number }[];
}
/** A mark on the ground and its name. */
export interface Spot {
  id: string;
  text: string;
  pos: THREE.Vector3;
  kind: 'here' | 'air' | 'start';
}
const vert = /* glsl */ `
attribute vec3 b;attribute vec4 k;uniform vec2 uRes;uniform float uW;varying float vS,vT,vF;
// k: which edge, which end, the day, whether it flew
void main(){
 vec4 va=modelViewMatrix*vec4(position,1.),vb=modelViewMatrix*vec4(b,1.);float e=-1e-7;
 if(va.z>e&&vb.z>e){gl_Position=vec4(2.,2.,2.,1.);return;}
 if(va.z>e)va=mix(vb,va,(vb.z-e)/(vb.z-va.z));else if(vb.z>e)vb=mix(va,vb,(va.z-e)/(va.z-vb.z));
 vec4 A=projectionMatrix*va,B=projectionMatrix*vb,P=k.y<.5?A:B;vec2 d=(B.xy/B.w-A.xy/A.w)*uRes;d/=max(length(d),1e-6);
 // the sheet of ground is coarser far away than the line is, so the line counts as a little nearer than it lies
 vec4 q=projectionMatrix*vec4((k.y<.5?va:vb).xyz*.98,1.);P.z=q.z/q.w*P.w;
 P.xy+=vec2(-d.y,d.x)*k.x*uW*2./uRes*P.w;vS=k.x;vT=k.z;vF=k.w;gl_Position=P;}`,
  frag = /* glsl */ `
uniform float uNow,uSee;varying float vS,vT,vF;
void main(){float v=abs(vS),core=1.-smoothstep(.42,.66,v);vec3 c=mix(vec3(1.,.95,.86),vec3(.12,.5,1.9),vF);
 gl_FragColor=vec4(c*core,(1.-smoothstep(.7,1.,v))*mix(.4,1.,core)*uSee*(vT>uNow?.3:1.));}`;

export class Trail {
  readonly routes = new Map<string, Route>();
  spots: Spot[] = [];
  private mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private traced = '';
  private runs: Run[] = [];
  private gap = -1;
  private from = 0;
  private jobs = new Map<string, Promise<Route | undefined>>();
  onChange = () => {};
  constructor(
    scene: THREE.Object3D,
    private space: Space,
    private grounds: Map<string, Ground>,
  ) {
    this.mesh = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.ShaderMaterial({
        uniforms: { uRes: { value: new THREE.Vector2() }, uW: { value: 3 }, uNow: { value: 0 }, uSee: { value: 0 } },
        vertexShader: vert,
        fragmentShader: frag,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.mesh.frustumCulled = this.mesh.visible = false;
    this.mesh.renderOrder = 5;
    this.mesh.scale.setScalar(METRE);
    scene.add(this.mesh);
  }
  /** The path of a mission, or nothing when there is none or it couldn't be had. */
  load(id: string): Promise<Route | undefined> {
    if (!ROUTES.has(id)) return Promise.resolve(undefined);
    let p = this.jobs.get(id);
    if (!p)
      this.jobs.set(
        id,
        (p = loadRoute(id).then(
          (r) => {
            this.routes.set(id, r);
            this.onChange();
            return r;
          },
          () => {
            this.jobs.delete(id);
            return undefined;
          },
        )),
      );
    return p;
  }
  /** A place on the ground in metres from the middle of its world, on that world's own axes. */
  private place(g: Ground, lat: number, lon: number, up: number): THREE.Vector3 {
    const d = new V(...axesAt(lat, lon).up);
    return d.multiplyScalar(g.world.m + g.height(d) + LIFT + up);
  }
  /** Lay the whole path on the ground. */
  private trace(r: Route, g: Ground): void {
    const [x0, y0] = r.legs[0].p,
      o = this.place(g, y0, x0, 0),
      far = (g.world.m * Math.PI) / 180;
    this.runs = [];
    this.from = r.legs.find((l) => l.t)?.t![0] ?? 0;
    for (const { how, t, up = 0, p } of r.legs) {
      const s = steps(p),
        all = s.reduce((a, c) => a + c, 0) || 1,
        day = (f: number) => (t ? (t[0] + (t[1] - t[0]) * f - this.from) / DAY : 0),
        dots: Run['dots'] = [];
      let gone = 0;
      const put = (lon: number, lat: number, h: number) => dots.push({ q: this.place(g, lat, lon, h).sub(o), d: day(gone / all) });
      put(p[0], p[1], 0);
      if (up) put(p[0], p[1], up);
      s.forEach((len, i) => {
        const n = Math.ceil((len * far) / STEP) || 1;
        for (let j = 1; j <= n; j++) {
          gone += len / n;
          const [u, v] = [2 * i, 2 * i + 1].map((c) => p[c] + ((p[c + 2] - p[c]) * j) / n);
          put(u, v, up);
        }
      });
      if (up) put(p[p.length - 2], p[p.length - 1], 0);
      const last = this.runs.findLast((l) => l.how === how);
      if (last && last.dots[last.dots.length - 1].q.distanceTo(dots[0].q) < STEP) last.dots.push(...dots);
      else this.runs.push({ how, dots });
    }
    this.mesh.userData.at = o;
    this.gap = -1;
  }
  /** Draw it with no two points nearer than `gap` metres: turns smaller than the line is wide would only fray it. */
  private draw(gap: number): void {
    const pos: number[] = [],
      b: number[] = [],
      k: number[] = [],
      ix: number[] = [];
    for (const { how, dots } of this.runs) {
      const kept = [dots[0]];
      for (const c of dots.slice(1, -1)) if (c.q.distanceTo(kept[kept.length - 1].q) >= gap) kept.push(c);
      kept.push(dots[dots.length - 1]);
      for (let i = 1; i < kept.length; i++) {
        const [a, c] = [kept[i - 1], kept[i]],
          at = pos.length / 3;
        for (const end of [0, 1])
          for (const side of [-1, 1]) {
            pos.push(a.q.x, a.q.y, a.q.z);
            b.push(c.q.x, c.q.y, c.q.z);
            k.push(side, end, end ? c.d : a.d, how === 'fly' ? 1 : 0);
          }
        ix.push(at, at + 1, at + 2, at + 2, at + 1, at + 3);
      }
    }
    const geo = this.mesh.geometry;
    geo.dispose();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('b', new THREE.Float32BufferAttribute(b, 3));
    geo.setAttribute('k', new THREE.Float32BufferAttribute(k, 4));
    geo.setIndex(ix);
    this.gap = gap;
  }
  /** `id` is the mission the page is about. */
  update(cam: THREE.Vector3, id: string, ms: number, w: number, h: number): void {
    this.spots = [];
    const g = this.grounds.get(worldOf(missionOf(id)?.at ?? '')),
      r = g && ROUTES.has(id) ? this.routes.get(id) : undefined,
      m = this.mesh,
      u = m.material.uniforms;
    m.visible = false;
    if (!g || !r || !g.shown) return;
    const { pos, group } = this.space.bodies.get(g.world.id)!,
      // km above the ground. Standing next to a lander, the lines would only be in the way
      high = g.above(cam.clone().sub(pos)) / METRE / 1000,
      see = smooth(0.05, 0.15, high) * (1 - smooth(300, 700, high));
    if (see <= 0) return;
    const now = `${id} ${g.stamp}`,
      // about seven dots of the screen, in steps of two so that it is seldom drawn again
      gap = 2 ** Math.round(Math.log2((high * 1000 * 7) / h));
    if (this.traced !== now) {
      this.trace(r, g);
      this.traced = now;
    }
    if (this.gap !== gap) this.draw(gap);
    m.visible = true;
    const set = (v: THREE.Vector3) => v.multiplyScalar(METRE).applyQuaternion(group.quaternion).add(pos);
    m.position.copy(set(m.userData.at.clone()));
    m.quaternion.copy(group.quaternion);
    u.uRes.value.set(w, h);
    u.uNow.value = this.from ? (ms - this.from) / DAY : 1;
    u.uSee.value = see;
    if (see < 0.5) return;
    const { n } = missionOf(id)!,
      [lon, lat] = r.legs[0].p;
    this.spots.push({ id: 'trail:start', text: 'Landing site', pos: set(this.place(g, lat, lon, 0)), kind: 'start' });
    for (const [how, text, kind] of [
      ['drive', n, 'here'],
      ['fly', 'Ingenuity', 'air'],
    ] as const) {
      const at = whereAt(r, how, ms);
      if (at) this.spots.push({ id: `trail:${how}`, text, pos: set(this.place(g, at.lat, at.lon, at.up)), kind });
    }
  }
}
