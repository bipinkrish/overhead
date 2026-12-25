/**
 * One universe, one camera. The Earth with its satellites sits inside the Solar System, the Solar System among the stars, and zooming is a single unbroken movement between them.
 *
 * The camera hangs `exp(l)` units from a pivot, in the direction `D` (scene axes: ecliptic, y north). The pivot is whatever is in focus.
 * Far enough out it slides to the Sun, so the whole system is simply what you see when you keep zooming out, and zooming in brings you back.
 *
 * Further still the Solar System is a point and the ruler becomes light-years. The pivot is then a star, `sysI` (0 is the Sun), and zooming in arrives at that star.
 * The four light-years of nothing in between pass quickly: see `ly`.
 *
 * Beyond the stars the pivot slides to the centre of the Milky Way. A galaxy, and the black hole at the centre of ours, are places like a star is: `sysI` counts on past the
 * stars for them, each with a ruler of its own (a thousand light-years, and the hole's radius).
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { D2R, R2D, geodetic } from './astro.ts';
import { part } from './attitude.ts';
import { Globe, dirOf, type Mode, type Pose } from './globe.ts';
import { environment } from './models.ts';
import { E, clamp, ease, lightYears, smooth } from './scales.ts';
import { Space, type Label } from './space.ts';
import type { StarField } from './sky.ts';
import { SHELLS, Stars, tempOf } from './stars.ts';
import { Exo, reachOf } from './exo.ts';
import { G90, GAL, GC, GC_DIR, GN, HOLE, SPOT } from './galactic.ts';
import { Wonders } from './wonders.ts';
import type { Viewpoint } from './viewpoint.ts';
import { Ground, METRE } from './ground.ts';
import { LANDERS, WORLDS, axesAt, worldOf } from './landers.ts';
import type { extent } from './routes.ts';
import { Trail } from './trail.ts';
import { Visits } from './visits.ts';
import { Galaxies } from './galaxies.ts';
import { AXIS, Hole, RS_LY, SSTARS } from './hole.ts';

type V3 = THREE.Vector3;
const V = THREE.Vector3;
const FOV = 34,
  LE = Math.log(E);
/** Earth radii at which the satellite view gives way to the Solar System, going out and coming in. */
export const LEAVE = 48,
  RETURN = 42;
interface Fly {
  D0: V3;
  D1: V3 | null;
  /** What its directions turn with, when it goes to a place on the ground. */
  ground?: THREE.Quaternion;
  pan: V3;
  /** Where the middle of the view ends up, off the thing in focus. */
  pan1?: V3;
  l0: number;
  l1: number;
  from: string;
  t0: number;
  ms: number;
  apex: number;
  done?: () => void;
  /** Up from a lander, when the flight starts at one. */
  rise?: Rise;
  roll?: Roll;
}
/** The turn between north at the top, as from above, and a level horizon at a lander, spread over the whole flight. */
interface Roll {
  id: string;
  /** Which way over the ground the camera faces at the lander, on the axes of its world. */
  ahead: V3;
  down: boolean;
}
/** A straight way up from a lander, with the lander in view until the ground below the camera takes its place. On the axes of its world, from the middle. */
interface Rise {
  eye0: V3;
  eye1: V3;
  look0: V3;
  look1: V3;
}
/** A journey between stars: out until both are in view, across, and in. */
interface Hop {
  a: number;
  b: number;
  pa: V3;
  pb: V3;
  focus: string;
  D0: V3;
  D1: V3 | null;
  l0: number;
  l1: number;
  pan: V3;
  topA: number;
  topB: number;
  t0: number;
  ms: number;
  landed: boolean;
  done?: () => void;
}
/** Light-years from the star at which its system gives way to the stars, going out and coming in. */
export const OUT = 0.5,
  IN = 0.25;

export class Cosmos {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 2e9);
  readonly globe: Globe;
  readonly space: Space;
  readonly stars: Stars;
  readonly exo: Exo;
  readonly gal: Galaxies;
  readonly hole: Hole;
  readonly won: Wonders;
  readonly visits: Visits;
  /** The worlds with measured ground. */
  readonly grounds: Map<string, Ground>;
  readonly trail: Trail;
  sky: StarField | null = null;
  private solar = new THREE.Group();
  /** The star everything hangs from. */
  sysI = 0;
  private hop: Hop | null = null;
  private pivotLy = new V();
  private dly = 0;
  width = 1;
  height = 1;
  px = 1;
  reduced = false;
  offTo = { x: 0, y: 0 };
  private off = { x: 0, y: 0 };
  /** What the camera belongs to. Stays put while the pivot slides out to the Sun. */
  focus = 'earth';
  /** Turn with the ground. On when a country or a place is chosen, so it holds still under you. */
  lock = false;
  /** Keep the chosen satellite in the middle until someone takes hold of the globe. */
  track = false;
  constellations = true; // near the Earth; further out the Solar System switch decides
  private D = new V(0, 0, 1);
  private l = Math.log(9 * E);
  private lTo = this.l;
  private vy = 0;
  private vp = 0;
  private fly: Fly | null = null;
  private slide = 0;
  /** How far the middle of the view has been moved off the thing in focus: in scene units, and in light-years out among the stars. */
  private pan = new V();
  private panLy = new V();
  /** How fast it still glides once let go: sideways and up, in view distances per second. */
  private drift = { x: 0, y: 0 };
  /** Fingers or buttons down on the picture. */
  private hands = 0;
  /** Someone has turned the view at a landing place, so it no longer tilts by itself on the way down. */
  private turned = false;
  /** What zooming in does to `pan`: bring the thing in focus to the middle, or keep the point under the pointer where it is. */
  private pull: 'none' | 'home' | V3 = 'none';
  /** Which way was up before the view took hold of something else, so the horizon eases over. */
  private tip: { from: V3; t0: number } | null = null;
  private qPrev = new THREE.Quaternion();
  private hasPrev = false;
  private landPrev = { on: '', q: new THREE.Quaternion() };
  private blend: { from: Pose; t0: number; ms: number } | null = null;
  private last: Pose = { pos: new V(0, 0, 4), quat: new THREE.Quaternion(), fov: FOV };
  /** Glowing volumes are soft, so they are drawn at a lower resolution and laid over the picture. */
  private soft = new THREE.Scene();
  private softRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
  private softQuad: THREE.Mesh;
  private phone = false;
  private sunLy = 0;
  private gcLy = 1e9;
  private gup = new V(0, 1, 0);
  private composer: EffectComposer;
  /** The phone's camera under the sky. Black lets it through, as two slides in one projector would. */
  private film = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, t: { value: null }, part: { value: new THREE.Vector2(1, 1) }, k: { value: 0 } },
    vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `uniform sampler2D tDiffuse,t;uniform vec2 part;uniform float k;varying vec2 u;
void main(){vec3 s=clamp(texture2D(tDiffuse,u).rgb,0.,1.),v=texture2D(t,.5+(u-.5)*part).rgb;gl_FragColor=vec4(1.-(1.-v*.72*k)*(1.-s),1.);}`,
  });
  private bloom: UnrealBloomPass;
  private light = new THREE.PointLight(0xffffff, 1, 0, 0);
  private hemi = new THREE.HemisphereLight(0x3a4f78, 0x6f9fe6, 0.8);
  onTap = (_x: number, _y: number, _touch: boolean) => {};
  onHover = (_x: number, _y: number) => {};
  onHand = () => {};

  constructor(
    readonly canvas: HTMLCanvasElement,
    phone: boolean,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: phone ? 2 : 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.24, 0.62, 1.3);
    // The brightest real light here is about 32. Capping what the glow sees keeps one bad pixel from whitening the whole picture.
    const high = this.bloom.materialHighPassFilter;
    high.fragmentShader = high.fragmentShader.replace('65504.0', '64.0');
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.film.enabled = false;
    this.composer.addPass(this.film);
    this.scene.environment = environment(this.renderer);
    this.scene.environmentIntensity = 1;
    this.scene.add(this.light, this.hemi);
    const tex = (u: string, s = false, mono = false) => this.texture(u, s, mono);
    this.scene.add(this.solar);
    this.linkLine.frustumCulled = false;
    this.linkLine.renderOrder = 3;
    this.solar.add(this.linkLine);
    this.globe = new Globe(this.solar, tex, !phone && this.renderer.capabilities.maxTextureSize >= 8192, this.renderer);
    this.globe.root.scale.setScalar(E);
    this.space = new Space(this.solar, this.globe.root, tex);
    this.stars = new Stars(this.scene);
    this.exo = new Exo(this.scene);
    this.phone = phone;
    this.visits = new Visits(this.solar, this.space);
    this.grounds = new Map(
      [...WORLDS].map(([id, w]) => [id, new Ground(w, this.solar, this.space, tex, this.renderer, this.globe.fine)]),
    );
    this.trail = new Trail(this.solar, this.space, this.grounds);
    this.gal = new Galaxies(this.scene, this.soft, (u) => this.texture(u), phone);
    this.hole = new Hole(this.scene, this.soft, phone);
    this.won = new Wonders(this.scene, this.soft, (u) => this.texture(u), phone);
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.softQuad = new THREE.Mesh(
      tri,
      new THREE.ShaderMaterial({
        uniforms: { t: { value: this.softRT.texture } },
        vertexShader: 'varying vec2 u;void main(){u=position.xy*.5+.5;gl_Position=vec4(position.xy,.9999995,1.);}',
        fragmentShader: 'uniform sampler2D t;varying vec2 u;void main(){gl_FragColor=vec4(texture2D(t,u).rgb,1.);}',
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.softQuad.frustumCulled = false;
    this.softQuad.renderOrder = -9.5;
    this.scene.add(this.softQuad); // after the sky, which covers everything
    this.controls();
  }
  texture(url: string, srgb = false, mono = false): Promise<THREE.Texture> {
    return fetch(url).then(async (r) => {
      if (!r.ok) throw new Error(url);
      const im = await createImageBitmap(await r.blob(), {
        imageOrientation: 'flipY',
        colorSpaceConversion: 'none',
        premultiplyAlpha: 'none',
      });
      const t = new THREE.Texture(im);
      t.flipY = false;
      t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      t.wrapS = THREE.RepeatWrapping;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      if (mono) t.format = THREE.RedFormat;
      t.needsUpdate = true;
      return t;
    });
  }
  /** Eight thousand pixels of sky on a desk, four on a phone. */
  async loadSkyFine(): Promise<void> {
    if (this.sky) this.sky.sharpen(await this.texture(`./tex/milkyway-${this.globe.fine ? 8 : 4}k.webp`, false, true));
  }
  setStars(s: StarField): void {
    this.sky = s;
    s.group.rotation.set(-23.4392911 * D2R, 0, 0);
    this.scene.add(s.group);
  }

  // ---------- where are we ----------
  /** Camera distance from the Earth's centre in Earth radii, while the Earth is in focus. */
  get distR(): number {
    return Math.exp(this.l - LE);
  }
  get dist(): number {
    return Math.exp(this.l);
  }
  get flying(): boolean {
    return !!this.fly || !!this.hop;
  }
  /** Light-years between the camera and the star it hangs from. */
  get lightYears(): number {
    return this.dly;
  }
  /** 0 beside the thing in focus, 1 looking at the whole system. */
  get out(): number {
    return this.slide;
  }
  /** Where the stars' ruler begins and where it takes over, as log distances. */
  private ends(sys = this.sysI): [number, number] {
    if (sys) {
      const x = Math.log(this.reach(sys));
      return [x + 1.54, x + 3.47];
    }
    return [Math.log(9e5), Math.log(6.2e6)];
  }
  /** Light-years for a log distance. A smooth join: slow inside a system, about four times faster through the empty gap, then slow again. */
  ly(l: number, sys = this.sysI): number {
    return sys >= SPOT
      ? Math.exp(l) * this.won.unit(sys - SPOT)
      : sys >= HOLE
        ? Math.exp(l) * RS_LY
        : sys >= GAL
          ? Math.exp(l) * 1000
          : lightYears(l, ...this.ends(sys));
  }
  /** Log distance for so many light-years, 2.2 or more. */
  private lOf(ly: number, sys = this.sysI): number {
    return sys >= SPOT
      ? Math.log(ly / this.won.unit(sys - SPOT))
      : sys >= HOLE
        ? Math.log(ly / RS_LY)
        : sys >= GAL
          ? Math.log(ly / 1000)
          : this.ends(sys)[1] + Math.log(Math.max(ly, 2.2) / 2.2);
  }
  overviewDist(): number {
    return this.width > this.height ? 2.1e5 : 2.903e5;
  }
  /** The size of a star's system, in scene units. */
  private reach(i: number): number {
    if (i !== this.reachI) {
      this.reachI = i;
      const st = this.stars;
      this.reachV = st.ready ? reachOf(st.sysOf.get(i), st.sysOf.get(i)?.R ?? this.radius(i)) : 100;
    }
    return this.reachV;
  }
  private reachI = -1;
  private reachV = 100;
  private slideAt(l: number): number {
    if (this.sysI && this.sysI < GAL) {
      const x = Math.log(this.reach(this.sysI));
      return smooth(x - 1.2, x + 0.3, l);
    }
    return this.sysI >= GAL ? 0 : smooth(Math.log(2.2e4), Math.log(1.1e5), l);
  }
  private minDist(id: string): number {
    return this.sysI >= SPOT
      ? this.won.least(this.sysI - SPOT)
      : this.sysI >= HOLE
        ? 3.2
        : this.sysI >= GAL
          ? (this.gal.radius(this.sysI - GAL) / 1000) * 0.14
          : this.sysI
            ? this.exo.size(this.ball(id)) * 1.3
            : id === 'earth'
              ? 1.11 * E
              : LANDERS.has(id)
                ? LANDERS.get(id)!.craft.size * 1.7 * METRE
                : id
                  ? this.space.size(id) *
                    (id === 'saturn' ? 1.5 : this.space.craft.some((c) => c.id === id) ? 1.6 : WORLDS.has(id) ? 1.06 : 1.3)
                  : 3;
  }

  /** Planet index for a focus such as 'x2'; -1 is the star itself. */
  private ball(id: string): number {
    return id[0] === 'x' ? +id.slice(1) : -1;
  }
  private absOf(id: string): V3 {
    return this.sysI >= GAL
      ? new V()
      : this.sysI
        ? this.exo.abs(this.ball(id))
        : LANDERS.has(id)
          ? this.siteOf(id)
          : this.space.abs(id);
  }
  /** The middle of a lander. */
  private siteOf(id: string): V3 {
    const { on, ground, craft } = LANDERS.get(id)!;
    return this.siteUp(id)
      .multiplyScalar((on.m + ground + craft.mid) * METRE)
      .add(this.space.abs(on.id));
  }
  private siteUp(id: string): V3 {
    const l = LANDERS.get(id)!;
    return new V(...axesAt(l.lat, l.lon).up).applyQuaternion(this.groundOf(id));
  }
  /** The measured ground of the world in focus, once it is drawn. */
  private get ground(): Ground | undefined {
    const g = this.sysI ? undefined : this.grounds.get(worldOf(this.focus));
    return g?.shown ? g : undefined;
  }
  private sizeOf(id: string): number {
    return this.sysI >= SPOT
      ? this.won.least(this.sysI - SPOT) * 0.6
      : this.sysI >= HOLE
        ? 2.6
        : this.sysI >= GAL
          ? (this.gal.radius(this.sysI - GAL) / 1000) * 0.25
          : this.sysI
            ? this.exo.size(this.ball(id))
            : LANDERS.has(id)
              ? LANDERS.get(id)!.craft.size * 0.7 * METRE
              : this.space.size(id);
  }
  /** What the view turns with while it belongs to a place on the ground. */
  private groundOf(id: string): THREE.Quaternion {
    const on = worldOf(id);
    return WORLDS.has(on) ? this.space.bodies.get(on)!.group.quaternion : this.globe.root.quaternion;
  }

  /** Where a place is, in light-years from the Sun. Seen from far enough away our own stars give way to the middle of the Galaxy. */
  private restAt(i: number, ly: number): V3 {
    return i >= SPOT
      ? this.won.at(i - SPOT)
      : i >= HOLE
        ? GC.clone()
        : i >= GAL
          ? this.gal.at(i - GAL)
          : this.stars.at(i).lerp(GC, smooth(Math.log(5000), Math.log(6e4), Math.log(Math.max(ly, 1))));
  }
  /** Light-years from the camera to the Sun. */
  get fromSun(): number {
    return this.sunLy;
  }

  // ---------- going places ----------
  /** Fit out a star with what is known about it. */
  private furnish(i: number): void {
    if (i >= SPOT) return this.won.furnish(i - SPOT);
    if (i >= HOLE) return;
    if (i >= GAL) return this.gal.furnish(i - GAL);
    if (!i || !this.stars.ready) return;
    const st = this.stars,
      q = st.sysOf.get(i) ?? null,
      T = q?.T ?? clamp(tempOf(st.ci[i]), 2300, 30000),
      R = q?.R ?? this.radius(i);
    this.exo.build(i, q, st.name(i), T, R, st.at(i).negate());
  }
  /** A star's size in Suns, worked out from its brightness and colour. */
  radius(i: number): number {
    const st = this.stars,
      T = clamp(st.sysOf.get(i)?.T ?? tempOf(st.ci[i]), 2300, 30000),
      x = Math.log10(T) - 4,
      bc =
        T > 3300
          ? Math.max(-4, -8.499 * x ** 4 + 13.421 * x ** 3 - 8.131 * x ** 2 - 3.901 * x - 0.438)
          : -2.2 - (3300 - T) * 0.0036;
    return Math.sqrt(10 ** (0.4 * (4.74 - st.M[i] - bc))) / (T / 5772) ** 2;
  }
  private hopTo(b: number, focus: string, D1: V3 | null, l1: number, done?: () => void, ms = 0): void {
    if (this.globe.mode !== 'orbit') this.setMode('orbit', 1);
    this.track = false;
    const pa = this.pivotLy.clone(),
      pb = this.restAt(b, this.ly(l1, b)),
      gap = pa.distanceTo(pb),
      l0 = this.l,
      peak = b === this.sysI && gap < 0.01 ? 0 : Math.max(2.4, gap * 0.62);
    this.fly = null;
    this.vy = this.vp = 0;
    if (b) this.furnish(b);
    if (this.reduced) {
      this.sysI = b;
      this.focus = focus;
      this.pivotLy.copy(pb);
      this.l = this.lTo = l1;
      if (D1) this.D.copy(D1);
      this.hop = null;
      this.recentre();
      done?.();
      return;
    }
    this.pull = 'none';
    this.panLy.set(0, 0, 0);
    // Already far enough out: take up the new star's ruler at once, nothing of the old system is in sight.
    const out = !peak || this.dly >= peak,
      a = this.sysI;
    if (out) this.hang(b);
    const start = out ? this.l : l0,
      topA = out ? start : this.lOf(peak, a),
      topB = out ? start : this.lOf(peak, b);
    if (out) this.focus = focus;
    this.hop = {
      a,
      b,
      pa,
      pb,
      focus,
      D0: this.D.clone(),
      D1,
      pan: this.pan.clone(),
      l0: start,
      l1,
      topA,
      topB,
      t0: performance.now(),
      ms: ms || clamp(1500 + (Math.min(12, Math.abs(topA - start)) + Math.min(12, Math.abs(topB - l1))) * 300, 1800, 6500),
      landed: out,
      done,
    };
  }
  /** Hang from another star without moving: same light-years, its own ruler. */
  private hang(i: number): void {
    if (i === this.sysI) return;
    if (i >= GAL || this.sysI >= GAL) {
      const y = this.ly(this.l),
        z = this.ly(this.lTo);
      this.sysI = i;
      this.l = this.lOf(y);
      this.lTo = this.lOf(z);
      return;
    }
    const d = this.ends(i)[1] - this.ends(this.sysI)[1];
    this.l += d;
    this.lTo += d;
    this.sysI = i;
  }
  /** Out among the stars, centred on the Sun or on whichever star we came from. */
  toStars(ly = 0, centre = 0): void {
    const d = ly || (this.width > this.height ? 62 : 92),
      yaw = Math.atan2(this.D.x, this.D.z),
      p = 0.42;
    this.hopTo(
      centre,
      centre ? 'x-1' : this.sysI ? 'earth' : this.focus,
      new V(Math.sin(yaw) * Math.cos(p), Math.sin(p), Math.cos(yaw) * Math.cos(p)),
      this.lOf(d, centre),
    );
  }
  /** Arrive at a star, on the side from which our own Sun is in the picture behind it. */
  toStar(i: number, planet = -1): void {
    if (!i) return this.overview();
    this.furnish(i);
    const x = this.exo,
      n = x.normal,
      back = this.stars.at(i).normalize(),
      side = back.clone().addScaledVector(n, -back.dot(n));
    if (side.lengthSq() < 0.05) side.set(1, 0, 0).addScaledVector(n, -n.x);
    side.normalize();
    const tall = this.width < this.height;
    if (planet >= 0 && i === this.sysI && this.dly < IN) {
      x.solve(this.ms);
      const p = x.abs(planet),
        s = p.clone().negate().normalize(),
        D1 = s.applyAxisAngle(n, 0.75).addScaledVector(n, 0.2).normalize(),
        l1 = Math.log(x.size(planet) * (tall ? 6.2 : 5));
      return this.start(`x${planet}`, D1, l1, clamp(1500 + Math.abs(l1 - this.l) * 330, 1600, 3800));
    }
    const D1 = side.multiplyScalar(Math.cos(0.3)).addScaledVector(n, Math.sin(0.3)).applyAxisAngle(n, 0.16).normalize(),
      l1 = Math.log(x.balls.length ? Math.max(x.outer * (tall ? 4.0 : 2.75), x.R * 5) : x.R * (tall ? 7.5 : 6));
    this.hopTo(i, 'x-1', D1, l1, planet >= 0 ? () => this.toStar(i, planet) : undefined);
  }
  /** The Milky Way from above the Sun's side of it. */
  toMilkyWay(): void {
    const sun = GC_DIR.clone().negate(),
      D1 = sun.applyAxisAngle(GN, 0.5).multiplyScalar(Math.cos(0.72)).addScaledVector(GN, Math.sin(0.72)).normalize();
    this.stars.figure = -1;
    this.off3 = null;
    this.hopTo(0, 'earth', D1, this.lOf(this.width > this.height ? 1.62e5 : 2.5e5, 0));
  }
  /** All of them, or with a smaller distance our own neighbourhood. */
  toGalaxies(ly = 4.2e8): void {
    const d = this.width > this.height ? ly : ly * 1.5,
      h = this.D.clone().addScaledVector(GN, -this.D.dot(GN));
    if (h.lengthSq() < 0.05) h.copy(G90);
    h.normalize();
    this.stars.figure = -1;
    this.off3 = null;
    this.hopTo(0, 'earth', h.multiplyScalar(Math.cos(0.42)).addScaledVector(GN, Math.sin(0.42)).normalize(), this.lOf(d, 0));
  }
  /** The Milky Way and Andromeda in one picture, with everything around them. */
  toLocal(): void {
    const g = this.gal,
      a = g.at(Math.max(0, g.id('NGC 224'))),
      m = a.clone().normalize(),
      D1 = GN.clone().addScaledVector(m, -GN.dot(m)).normalize().applyAxisAngle(m, 0.95).normalize(),
      mid = a.multiplyScalar(0.46);
    this.stars.figure = -1;
    this.off3 = null;
    this.hopTo(0, 'earth', D1, this.lOf(this.width > this.height ? 5.6e6 : 9.5e6, 0));
    if (this.hop) this.hop.pb = mid.clone();
    this.off3 = mid;
    if (this.reduced) this.pivotLy.copy(mid);
  }
  /** Arrive on the side we see from here, so a photographed galaxy looks like its photograph; one seen edge-on or full-face is tipped a little to show its shape. */
  toGalaxy(i: number): void {
    const g = this.gal,
      { n } = g.axes(i),
      e = g.at(i).normalize().negate(),
      k = g.list[i].k,
      flat = k !== 0 && k !== 8,
      s = e.dot(n),
      sg = s < 0 ? -1 : 1,
      el = clamp(Math.asin(clamp(Math.abs(s), 0, 1)), 0.5, 1.08),
      h = e.clone().addScaledVector(n, -s);
    if (h.lengthSq() < 1e-4) h.copy(GN).addScaledVector(n, -GN.dot(n));
    h.normalize();
    const D1 = flat
      ? h
          .multiplyScalar(Math.cos(el))
          .addScaledVector(n, sg * Math.sin(el))
          .normalize()
      : e;
    this.gup.copy(flat ? n.multiplyScalar(sg) : GN);
    this.stars.figure = -1;
    this.off3 = null;
    this.hopTo(GAL + i, 'x-1', D1, Math.log((g.radius(i) / 1000) * (flat ? 1 : 0.62) * (this.width > this.height ? 4.1 : 6.6)));
  }
  /** The hole itself, low over its glowing gas; or further back, the stars that circle it, from our side. */
  toHole(stars = false): void {
    const s = this.D.clone().addScaledVector(AXIS, -this.D.dot(AXIS));
    if (s.lengthSq() < 0.05) s.copy(GN).addScaledVector(AXIS, -GN.dot(AXIS));
    s.normalize();
    const up = GN.dot(AXIS) < 0 ? -1 : 1,
      D1 = stars
        ? GC_DIR.clone().negate().applyAxisAngle(GN, 0.35).addScaledVector(GN, 0.25).normalize()
        : s
            .multiplyScalar(Math.sin(1.42))
            .addScaledVector(AXIS, up * Math.cos(1.42))
            .normalize();
    this.stars.figure = -1;
    this.off3 = null;
    this.hopTo(HOLE, 'x-1', D1, Math.log((stars ? 7e4 : 34) * (this.width > this.height ? 1 : 1.55)));
  }
  /** A nebula, a cluster, a quasar: whatever it is, from a good distance and on our side of it. */
  toSpot(i: number): void {
    const a = this.won.arrive(i, this.width > this.height, this.D);
    this.stars.figure = -1;
    this.off3 = null;
    this.hopTo(SPOT + i, 'x-1', a.dir, Math.log(a.d));
  }
  /** Our corner of the Milky Way, with its nebulae and clusters round the Sun. */
  toNearby(): void {
    const D1 = GC_DIR.clone()
      .negate()
      .applyAxisAngle(GN, 0.5)
      .multiplyScalar(Math.cos(1.02))
      .addScaledVector(GN, Math.sin(1.02))
      .normalize();
    this.stars.figure = -1;
    this.off3 = new V();
    this.hopTo(0, 'earth', D1, this.lOf(this.width > this.height ? 26000 : 40000, 0));
    if (this.hop) this.hop.pb = new V();
    if (this.reduced) this.pivotLy.set(0, 0, 0);
  }
  /** A constellation from the side, where its flat picture falls apart. */
  toFigure(j: number): void {
    const b = this.stars.figureBox(j),
      a = b.mid.clone().normalize(),
      up = new V(0, 1, 0),
      side = new V().crossVectors(a, up);
    if (side.lengthSq() < 0.02) side.set(1, 0, 0);
    side.normalize();
    const D1 = side.multiplyScalar(0.82).addScaledVector(a, -0.42).addScaledVector(up, 0.38).normalize(),
      half = Math.max(b.size, b.mid.length() * 0.55),
      d = half * (this.width > this.height ? 3.4 : 5);
    this.stars.figure = j;
    const i = 0;
    this.hopTo(i, 'earth', D1, this.lOf(d, 0));
    this.hop && (this.hop.pb = b.mid.clone().multiplyScalar(0.55));
    this.off3 = b.mid.clone().multiplyScalar(0.55);
    if (this.reduced) this.pivotLy.copy(this.off3);
  }
  /** Where the pivot rests when it is between the Sun and a constellation rather than on a star. */
  private off3: V3 | null = null;
  /** Leave another star's system for our own, then do the rest. */
  private viaSun(then: () => void): boolean {
    this.off3 = null;
    if (!this.sysI && this.dly < 2) return false;
    if (this.sysI || this.pivotLy.lengthSq() > 0.01) {
      const e = this.space.abs('jupiter').addScaledVector(this.space.abs('saturn'), 0.9).negate(),
        yaw = Math.atan2(e.x, e.z);
      this.hopTo(
        0,
        'earth',
        new V(Math.sin(yaw) * 0.88, 0.48, Math.cos(yaw) * 0.88).normalize(),
        Math.log(this.overviewDist()),
        then,
      );
      return true;
    }
    return false;
  }
  private start(
    to: string,
    D1: V3 | null,
    l1: number,
    ms: number,
    ground?: THREE.Quaternion,
    done?: () => void,
    pan1?: V3,
  ): void {
    const same = to === this.focus || this.slide > 0.985,
      from = same ? to : this.focus;
    this.vy = this.vp = this.drift.x = this.drift.y = 0;
    this.pull = 'none';
    let apex = 0;
    if (!same) {
      apex = Math.log(Math.max(this.absOf(from).distanceTo(this.absOf(to)) * 0.85, 1e-3));
    }
    const rise = this.riseTo(to, D1, l1, ground),
      roll = rise
        ? {
            id: this.focus,
            ahead: new V(0, 1, -1).applyQuaternion(this.camera.quaternion).applyQuaternion(this.landPrev.q.clone().invert()),
            down: false,
          }
        : D1 && LANDERS.has(to)
          ? { id: to, ahead: D1.clone().negate(), down: true }
          : undefined;
    this.focus = to;
    this.turned = false;
    if (this.reduced) {
      if (D1) this.D.copy(ground ? D1.clone().applyQuaternion(ground) : D1);
      this.l = this.lTo = l1;
      this.fly = null;
      this.recentre();
      if (pan1) this.pan.copy(pan1);
      done?.();
      return;
    }
    const D0 = this.D.clone();
    if (ground) D0.applyQuaternion(ground.clone().invert());
    this.fly = {
      D0,
      D1,
      ground,
      pan: this.pan.clone(),
      pan1,
      l0: this.l,
      l1,
      from: rise ? to : from,
      t0: performance.now(),
      ms,
      apex,
      done,
      rise,
      roll,
    };
  }
  /** The way up, if a flight goes from a lander to somewhere above it. */
  private riseTo(to: string, D1: V3 | null, l1: number, ground?: THREE.Quaternion): Rise | undefined {
    const id = this.focus,
      l = LANDERS.get(id);
    if (!l || !D1 || to !== l.on.id) return;
    const up = new V(...axesAt(l.lat, l.lon).up),
      end = ground ? D1.clone() : D1.clone().applyQuaternion(this.groundOf(to).clone().invert());
    if (end.dot(up) < 0.6) return;
    // the clock may just have been set, but the view still belongs to the ground as it was last drawn
    const back = this.landPrev.q.clone().invert(),
      look0 = up.multiplyScalar((l.on.m + l.ground + l.craft.mid) * METRE).add(this.pan.clone().applyQuaternion(back));
    return {
      look0,
      eye0: this.D.clone().applyQuaternion(back).multiplyScalar(this.dist).add(look0),
      eye1: end.clone().multiplyScalar(Math.exp(l1)),
      look1: end.multiplyScalar(look0.length()),
    };
  }
  /** One frame of it. What the view hangs from is right at every moment, so a hand can stop it anywhere. */
  private climb(r: Rise, k: number, q: THREE.Quaternion): void {
    const [a, b] = [r.eye0.distanceTo(r.look0), r.eye1.distanceTo(r.look1)],
      part = (a * (b / a) ** ease(k) - a) / (b - a),
      eye = r.eye0.clone().lerp(r.eye1, part),
      look = r.look0.clone().lerp(r.look1, part);
    this.D.copy(eye).sub(look).normalize().applyQuaternion(q);
    this.l = this.lTo = Math.log(eye.length());
    this.pan.copy(eye).applyQuaternion(q).addScaledVector(this.D, -this.dist);
  }
  /** Glide over the ground to a place, or in from anywhere to the Earth. Distance in Earth radii. */
  toGround(lat: number, lon: number, distR: number, ms = 1500): void {
    if (this.viaSun(() => this.toGround(lat, lon, distR, ms))) return;
    if (this.globe.mode !== 'orbit') this.setMode('orbit');
    const D1 = dirOf(lat, lon),
      here = this.D.clone().applyQuaternion(this.globe.root.quaternion.clone().invert()),
      l1 = LE + Math.log(distR),
      span = Math.abs(l1 - this.l) + (this.focus === 'earth' ? 0 : 5);
    this.start(
      'earth',
      D1,
      l1,
      span > 1.6 ? clamp(1300 + span * 620, 2200, 5200) : ms * clamp(0.65 + here.angleTo(D1) * 0.35, 0.65, 1.35),
      this.globe.root.quaternion,
    );
  }
  /** Keep the direction, change only how far away we are from the Earth. */
  toEarth(distR: number, ms?: number): void {
    if (this.viaSun(() => this.toEarth(distR, ms))) return;
    if (this.globe.mode !== 'orbit') this.setMode('orbit');
    const l1 = LE + Math.log(distR),
      span = Math.abs(l1 - this.l) + (this.focus === 'earth' || this.slide > 0.98 ? 0 : 4);
    const D = this.D.clone();
    if (Math.abs(D.y) > 0.75) {
      D.y = Math.sign(D.y) * 0.5;
      D.normalize();
    }
    this.start('earth', this.focus === 'earth' && this.slide < 0.5 ? null : D, l1, ms ?? clamp(900 + span * 640, 1200, 5200));
  }
  toBody(id: string, ms = 0): void {
    if (this.viaSun(() => this.toBody(id, ms))) return;
    const sp = this.space,
      c = sp.craft.some((k) => k.id === id);
    if (!c && !sp.bodies.has(id)) return this.overview();
    if (this.globe.mode !== 'orbit') this.setMode('orbit', 1);
    if (id === 'earth') return this.toEarth(60);
    const R = sp.size(id),
      s = sp.abs(id).multiplyScalar(-1);
    if (id === 'moon') s.copy(sp.abs('moon')).negate();
    s.normalize();
    let yaw = Math.atan2(s.x, s.z),
      pitch = 0.16,
      d = R * (id === 'saturn' ? 7.6 : id === 'sun' ? 4.6 : id === 'ceres' || id === 'vesta' ? 7 : 4.7);
    if (id === 'sun') {
      yaw = Math.atan2(this.D.x, this.D.z);
      pitch = 0.1;
    } else if (c) {
      yaw += 0.8;
      pitch = 0.24;
      d = 0.075;
    } else if (id === 'saturn') {
      yaw += 0.72;
      pitch = 0.3;
    } else if (id === 'ceres' || id === 'vesta') {
      yaw += 1.2;
      pitch = 0.1;
    } else yaw += 0.78;
    if (this.width < this.height) d *= c ? 1.2 : id === 'saturn' ? 1.35 : 1.25;
    let l1 = Math.log(d),
      D1 = new V(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    // A moon is best seen with its planet behind it, as long as that leaves it in daylight.
    const par = sp.bodies.get(id)?.def.parent;
    if (par) {
      const a = sp.abs(id).sub(sp.abs(par)).normalize();
      if (a.dot(s) > -0.3) {
        D1 = a
          .applyAxisAngle(new V(0, 1, 0), -0.27)
          .addScaledVector(new V(0, 1, 0), 0.05)
          .normalize();
        l1 += 0.24;
      }
    }
    this.start(
      id,
      D1,
      l1,
      ms || clamp(1500 + Math.abs(l1 - this.l) * 330 + (id === this.focus || this.slide > 0.98 ? 0 : 1500), 1800, 5200),
    );
  }
  /** Two things in the Solar System that a line joins, while they are compared. */
  link: [string, string] | null = null;
  private linkLine = new THREE.Line(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(6, 3)),
    new THREE.LineBasicMaterial({ color: 0x8fbcff, transparent: true, opacity: 0.7, depthWrite: false }),
  );
  /** Both in the picture, from above the plane the planets move in. */
  toPair(a: string, b: string): void {
    if (this.viaSun(() => this.toPair(a, b))) return;
    if (this.globe.mode !== 'orbit') this.setMode('orbit', 1);
    const [p, q] = [this.absOf(a), this.absOf(b)],
      d = Math.max(p.distanceTo(q), 3 * Math.max(this.sizeOf(a), this.sizeOf(b))),
      l1 = Math.log(d * (this.width > this.height ? 1.9 : 3.4));
    this.start(
      a,
      this.dirAbove(),
      l1,
      clamp(1500 + Math.abs(l1 - this.l) * 330, 1800, 5200),
      undefined,
      undefined,
      p.add(q).multiplyScalar(0.5).sub(this.rest(a, l1)),
    );
  }
  /** The side we are on, but from well above the plane the planets move in. */
  dirAbove(): V3 {
    const h = Math.hypot(this.D.x, this.D.z) || 1;
    return new V((this.D.x / h) * 0.55, 0.835, (this.D.z / h) * 0.55).normalize();
  }
  /** Work out where everything is at a moment, so a journey that starts while the clock is jumping aims at where things will be. */
  foresee(ms: number): void {
    if (!this.sysI) this.space.solve(ms);
  }
  /** The Earth in the middle, seen from a chosen side and distance (scene units). */
  toView(dir: V3, d: number, ms = 0, on = 'earth'): void {
    if (this.viaSun(() => this.toView(dir, d, ms, on))) return;
    if (this.globe.mode !== 'orbit') this.setMode('orbit', 1);
    if (Math.abs(dir.y) > 0.93) {
      dir.y = Math.sign(dir.y) * 0.93;
      dir.setLength(1);
    }
    const l1 = Math.log(d);
    this.start(on, dir, l1, ms || clamp(1500 + Math.abs(l1 - this.l) * 330 + (this.focus === on ? 0 : 1500), 1800, 5200));
  }
  /** Over a place on the Moon or Mars. */
  toSite(id: string, dir: V3, span = 0): void {
    if (this.viaSun(() => this.toSite(id, dir, span))) return;
    if (this.globe.mode !== 'orbit') this.setMode('orbit', 1);
    const D1 = dir.clone().applyQuaternion(this.space.bodies.get(id)!.group.quaternion),
      h = Math.hypot(D1.x, D1.z) || 1e-6,
      y = clamp(D1.y, -0.92, 0.92),
      q = Math.sqrt(1 - y * y) / h;
    D1.set(D1.x * q, y, D1.z * q);
    const l1 = Math.log(this.space.size(id) * (this.width < this.height ? 5.2 : 4.1)),
      l2 = span ? Math.max(l1, Math.log(span * (this.width < this.height ? 5.8 : 4.6))) : l1;
    this.start(id, D1, l2, clamp(1500 + Math.abs(l2 - this.l) * 330 + (id === this.focus ? 0 : 1500), 1800, 5200));
  }
  /** Down to a lander on the Moon. */
  toLander(id: string): void {
    if (this.viaSun(() => this.toLander(id))) return;
    if (this.globe.mode !== 'orbit') this.setMode('orbit', 1);
    const { on, craft } = LANDERS.get(id)!;
    this.grounds.get(on.id)!.fetch(id);
    const q = this.groundOf(id),
      back = q.clone().invert(),
      down = () =>
        this.start(
          id,
          this.beside(id).applyQuaternion(back.copy(q).invert()),
          Math.log((this.width < this.height ? 8.6 : 5.4) * craft.size * METRE),
          7500,
          q,
        );
    this.descend(on.id, this.siteUp(id).applyQuaternion(back), down);
  }
  /** On to a place on a world: from its far side, round to above the place first. `up` is on the world's own axes. */
  private descend(id: string, up: V3, down: () => void): void {
    const q = this.groundOf(id);
    if (worldOf(this.focus) === id && this.D.dot(up.clone().applyQuaternion(q)) > 0.6) return down();
    this.start(id, up, Math.log(2.6 * this.space.size(id)), this.focus === id ? 2200 : 4600, q, down);
  }
  /** Over a whole path on the ground, high enough to see all of it. */
  toPath(id: string, on: string, e: ReturnType<typeof extent>): void {
    if (this.viaSun(() => this.toPath(id, on, e))) return;
    if (this.globe.mode !== 'orbit') this.setMode('orbit', 1);
    const land = this.grounds.get(on)!,
      up = new V(...axesAt(e.lat, e.lon).up),
      // the part of the picture that no panel or buttons cover, in half heights
      room = (whole: number, off: number, edge: number) => Math.max(0.2, (whole - 2 * Math.abs(off) - 2 * edge) / this.height),
      wide = e.across / room(this.width, this.offTo.x, this.width > 760 ? 130 : 20),
      reach =
        (Math.max(wide, e.up / room(this.height, this.offTo.y, 90)) * D2R * land.world.m * 1.08) / Math.tan((FOV * D2R) / 2);
    land.fetch(id);
    const over = () =>
      this.start(
        on,
        up,
        Math.log((land.world.m + land.height(up) + Math.max(reach, LANDERS.has(id) ? 250 : 9000)) * METRE),
        5000,
        this.groundOf(on),
      );
    if (this.focus === id) over();
    else this.descend(on, up, over);
  }
  /** The next moment with the Sun well up over a place, or the same moment if it is up already. */
  daylight(on: string, lat: number, lon: number, ms: number): number {
    const b = this.space.bodies.get(on)!,
      up = new V(...axesAt(lat, lon).up),
      high = (t: number) => {
        this.space.solve(t);
        return up.clone().applyQuaternion(b.group.quaternion).dot(b.abs.clone().negate().normalize());
      },
      day = (on === 'moon' ? 29.53 : 1.0275) * 86400000;
    let best = ms,
      most = high(ms);
    for (let i = 1; i <= 48 && most < 0.4; i++) {
      const t = ms + (day * i) / 48,
        k = high(t);
      if (k > most) [best, most] = [t, k];
    }
    return best;
  }
  /** Where to stand to see a lander well: low, with the Sun to one side, and on the side with the ladder if there is a choice. */
  private beside(id: string): V3 {
    const l = LANDERS.get(id)!,
      q = this.groundOf(id),
      a = axesAt(l.lat, l.lon),
      [e, n, up] = [a.east, a.north, a.up].map((v) => new V(...v).applyQuaternion(q)),
      sun = this.absOf(id).negate(),
      az = Math.atan2(sun.dot(n), sun.dot(e)),
      best = [1.05, -1.05].map((k) => az + k).reduce((x, y) => (Math.cos(y) < Math.cos(x) ? y : x));
    return e
      .multiplyScalar(Math.cos(best))
      .addScaledVector(n, Math.sin(best))
      .multiplyScalar(Math.cos(0.2))
      .addScaledVector(up, Math.sin(0.2));
  }
  /** A direction that shows a mostly sunlit Earth, as near as possible to a longitude we would like to see. */
  litDir(lon?: number, lat = 14): V3 {
    const s = this.space.sun.value
        .clone()
        .sub(this.globe.root.position)
        .normalize()
        .applyQuaternion(this.globe.root.quaternion.clone().invert()),
      sl = Math.atan2(-s.z, s.x) * R2D,
      d = lon === undefined ? -38 : clamp(((lon - sl + 540) % 360) - 180, -52, 52);
    return dirOf(lat, sl + d).applyQuaternion(this.globe.root.quaternion);
  }
  /** The whole Earth, lit, from any distance. */
  toWhole(distR: number, lon?: number, ms?: number): void {
    if (this.viaSun(() => this.toWhole(distR, lon, ms))) return;
    if (this.globe.mode !== 'orbit') this.setMode('orbit');
    const l1 = LE + Math.log(distR),
      span = Math.abs(l1 - this.l) + (this.focus === 'earth' || this.slide > 0.98 ? 0 : 4);
    this.start('earth', this.litDir(lon), l1, ms ?? clamp(1100 + span * 640, 1500, 5200));
  }
  /** Opening shot: somewhat further out than where we settle. */
  open(distR: number, lon: number): void {
    this.D.copy(this.litDir(lon));
    this.l = this.lTo = LE + Math.log(distR);
  }
  overview(ms = 0): void {
    if (
      this.viaSun(() => {
        /* arriving is enough */
      })
    )
      return;
    if (this.globe.mode !== 'orbit') this.setMode('orbit', 600); // Stand opposite the giants, so the Sun lights the faces we see.
    const e = new V();
    for (const [id, w] of [
      ['jupiter', 1],
      ['saturn', 0.9],
      ['uranus', 0.4],
      ['neptune', 0.3],
    ] as const)
      e.addScaledVector(this.space.abs(id).normalize(), -w);
    if (Math.hypot(e.x, e.z) < 0.35) e.copy(this.space.abs('earth'));
    const yaw = Math.atan2(e.x, e.z),
      pitch = this.width < this.height ? 0.74 : 0.5,
      l1 = Math.log(this.overviewDist());
    this.start(
      this.focus,
      new V(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)),
      l1,
      ms || clamp(1500 + Math.abs(l1 - this.l) * 560, 1800, 5000),
    );
  }
  setMode(m: Mode, ms = 1200): void {
    const g = this.globe;
    if (m === g.mode) return;
    this.recentre();
    this.blend =
      this.reduced || this.distR > 40
        ? null
        : { from: { pos: this.last.pos.clone(), quat: this.last.quat.clone(), fov: this.last.fov }, t0: performance.now(), ms };
    if (m === 'follow') g.startFollow();
    if (m === 'orbit') {
      this.fly = null;
      this.D.copy(this.last.pos).normalize();
      if (g.mode === 'follow') {
        const q = geodetic(g.satPos[0], g.satPos[1], g.satPos[2]);
        dirOf(clamp(q[0] * R2D, -80, 80), q[1] * R2D, this.D);
      }
      this.D.applyQuaternion(g.root.quaternion);
    }
    g.mode = m;
  }

  // ---------- moving freely ----------
  private recentre(): void {
    this.pan.set(0, 0, 0);
    this.panLy.set(0, 0, 0);
    this.drift.x = this.drift.y = 0;
    this.pull = 'none';
    this.tip = null;
  }
  private get panned(): boolean {
    return this.pan.lengthSq() > 0;
  }
  /** Moved so far that what the view belongs to is no longer in it. */
  get adrift(): boolean {
    return this.pan.length() > this.dist * 0.9;
  }
  /** Out here the stars are what moves past; nearer in it is the worlds of one system. */
  private get amongStars(): boolean {
    return this.sysI >= GAL || this.dly > OUT;
  }
  /** The worlds round the star we hang from. */
  private worlds(): { id: string; at: V3; R: number }[] {
    if (this.sysI >= GAL) return [];
    if (this.sysI) return [-1, ...this.exo.balls.keys()].map((j) => ({ id: `x${j}`, at: this.exo.abs(j), R: this.exo.size(j) }));
    return [...this.space.bodies.values()].map((b) => ({ id: b.def.id, at: b.abs, R: b.R }));
  }
  /** Where the middle of the view is when nobody has moved it. */
  private rest(id: string, l: number): V3 {
    return this.absOf(id).multiplyScalar(1 - this.slideAt(l));
  }
  /** The camera, counted from the black hole in its own widths. */
  private fromHole(): V3 {
    return this.D.clone()
      .multiplyScalar(this.dist)
      .addScaledVector(this.panLy, 1 / RS_LY);
  }
  private eye(): V3 {
    return this.rest(this.focus, this.l).add(this.pan).addScaledVector(this.D, this.dist);
  }
  /** Hang the view from something else, or from another depth, without the picture moving. */
  private hold(id: string, dist: number): void {
    const eye = this.eye(),
      up = this.up(),
      l = Math.log(dist);
    this.focus = id;
    this.l = this.lTo = l;
    this.pan.copy(eye).addScaledVector(this.D, -dist).sub(this.rest(id, l));
    this.tip = { from: up, t0: performance.now() };
    this.turned = false;
  }
  /** The world that carries what is in focus: too close to be a thing of its own. */
  private under(id: string): boolean {
    return id !== this.focus && id === worldOf(this.focus);
  }
  /** The world under a point on the screen, or the one nearest to it within `r` pixels. */
  private worldAt(x: number, y: number, r: number): { id: string; far: number } | null {
    const c = this.camera,
      eye = this.eye(),
      ray = new V((x / this.width) * 2 - 1, 1 - (y / this.height) * 2, 0.5).unproject(c).sub(c.position).normalize(),
      pxk = this.height / (2 * Math.tan((c.fov * D2R) / 2));
    let best: { id: string; far: number } | null = null,
      least = r;
    for (const w of this.worlds()) {
      if (this.under(w.id)) continue;
      const v = w.at.clone().sub(eye),
        far = v.length(),
        miss = Math.max(0, (v.angleTo(ray) - Math.asin(Math.min(1, w.R / far))) * pxk);
      if (miss < least || (best && miss === least && far < best.far)) {
        best = { id: w.id, far };
        least = miss;
      }
    }
    return best;
  }
  /** Slide the view sideways, in parts of the distance to its middle. */
  move(x: number, y: number): void {
    if (this.hop || this.globe.mode !== 'orbit') return;
    const d = new V(x, y, 0).applyQuaternion(this.camera.quaternion);
    this.track = false;
    this.pull = 'none';
    if (this.amongStars) {
      d.multiplyScalar(this.dly);
      this.panLy.add(d);
      this.pivotLy.add(d);
    } else this.pan.addScaledVector(d, this.dist);
  }
  /** Settle what the view hangs from after it has been moved: whichever world now looks clearly the biggest. */
  private adopt(): void {
    if (LANDERS.has(this.focus)) return; // everything else in the sky is bigger than a lander
    const eye = this.eye(),
      pxk = this.height / (2 * Math.tan((this.camera.fov * D2R) / 2));
    let best = '',
      most = 14 / pxk,
      far = 0;
    for (const w of this.worlds()) {
      if (this.under(w.id)) continue;
      const d = eye.distanceTo(w.at),
        size = w.R / d;
      if (w.id === this.focus) most = Math.max(most, size * 1.6);
      else if (size > most) {
        best = w.id;
        far = d;
        most = size;
      }
    }
    if (best && most > (this.sizeOf(this.focus) / eye.distanceTo(this.absOf(this.focus))) * 1.6) this.hold(best, far);
  }
  /** Free space between the camera and the nearest world. */
  private get clear(): number {
    const eye = this.eye();
    return this.worlds().reduce((m, w) => Math.min(m, this.over(w, eye.clone().sub(w.at))), 1e5);
  }
  /** Free space above a world for a camera at `v` from its middle. */
  private over(w: { id: string; R: number }, v: V3): number {
    const g = this.grounds.get(w.id);
    return g?.shown ? Math.max(g.floor(v), g.above(v)) : Math.max(w.R * 0.08, v.length() - w.R);
  }
  /** Never inside a world, however it was reached. */
  private keepOut(): void {
    const eye = this.eye();
    for (const w of this.worlds()) {
      const v = eye.clone().sub(w.at),
        d = v.length(),
        g = this.grounds.get(w.id),
        least = g?.shown ? d + g.floor(v) - g.above(v) : w.R * 1.08;
      if (d < least) this.pan.addScaledVector(v, (least - d) / Math.max(d, 1e-9));
    }
  }
  /** Decide where zooming in leads: to the world under the pointer, or on through empty space. */
  private head(x: number, y: number): void {
    if (LANDERS.has(this.focus)) return void (this.pull = 'home');
    const mid = Math.hypot(x - this.width / 2 - this.off.x, y - this.height / 2 - this.off.y) < 60,
      size = this.sizeOf(this.focus) / this.dist,
      rad = (2 * Math.tan((this.camera.fov * D2R) / 2)) / this.height;
    if (mid && !this.panned) return;
    const w = this.worldAt(x, y, size > 60 * rad ? 10 : 40);
    if (w) {
      if (w.id !== this.focus) this.hold(w.id, w.far);
      if (this.panned) this.pull = 'home';
    } else if (this.panned) {
      const room = this.clear * 0.6;
      if (this.dist < room) this.hold(this.focus, room);
      this.pull = new V(x - this.width / 2 - this.off.x, this.height / 2 + this.off.y - y, 0)
        .multiplyScalar(rad)
        .applyQuaternion(this.camera.quaternion);
    }
  }

  /** The place on measured ground that zooming in brings to the middle, on its world's own axes. */
  private bound: V3 | null = null;
  private aimed = { x: -99, y: -99 };
  private steer(x: number, y: number): void {
    // while the pointer rests, it stays the same place
    if (this.bound && WORLDS.has(this.focus) && Math.hypot(x - this.aimed.x, y - this.aimed.y) < 6) return;
    this.aimed = { x, y };
    this.bound =
      WORLDS.has(this.focus) && !this.panned && this.ground
        ? (this.groundUnder(x, y)?.applyQuaternion(this.groundOf(this.focus).clone().invert()) ?? null)
        : null;
  }
  /** The place on the world in focus under a point on the screen, as a direction from its middle. */
  private groundUnder(x: number, y: number): V3 | null {
    const c = this.camera,
      { pos, R } = this.space.bodies.get(this.focus)!,
      o = c.position.clone().sub(pos),
      ray = new V((x / this.width) * 2 - 1, 1 - (y / this.height) * 2, 0.5).unproject(c).sub(c.position).normalize(),
      b = o.dot(ray),
      k = b * b - o.lengthSq() + R * R;
    return k > 0 ? o.addScaledVector(ray, -b - Math.sqrt(k)).normalize() : null;
  }
  /** On the way in to a place with a lander, hang from that place instead of the middle of its world. */
  private land(x: number, y: number): void {
    const here = this.focus;
    if (!WORLDS.has(here) || !this.ground) return;
    const eye = this.eye();
    if (this.over({ id: here, R: 0 }, eye.clone().sub(this.absOf(here))) > this.space.size(here) * 0.3) return;
    let best = '',
      least = 110;
    for (const id of LANDERS.keys()) {
      if (worldOf(id) !== here) continue;
      const at = this.siteOf(id),
        s = this.project(at.clone().sub(eye).add(this.camera.position));
      if (!s || eye.clone().sub(at).dot(this.siteUp(id)) < 0) continue;
      const d = Math.min(
        Math.hypot(s.x - x, s.y - y),
        Math.hypot(s.x - this.width / 2 - this.off.x, s.y - this.height / 2 - this.off.y),
      );
      if (d < least) {
        least = d;
        best = id;
      }
    }
    if (!best) return;
    this.hold(best, eye.distanceTo(this.siteOf(best)));
    this.pull = 'home';
  }
  /** One frame at a landing place: tilt towards the horizon on the way down and back on the way up, and let go of it when it is left behind. */
  private stepLander(was: number, up: V3): void {
    const dl = Math.log(this.dist / was),
      km = this.dist / METRE / 1000;
    if (dl < 0 && km < 8 && km > 0.1 && !this.turned) this.D.lerp(this.beside(this.focus), 1 - Math.exp(dl * 0.9)).normalize();
    if (dl > 0 && km > 30) this.D.lerp(up, 1 - Math.exp(-dl * 1.2)).normalize();
    const id = worldOf(this.focus),
      mid = this.absOf(id),
      eye = this.eye().sub(mid),
      off = eye.clone().add(mid).distanceTo(this.absOf(this.focus)),
      R = this.space.size(id);
    if (this.dist > R * 0.4) {
      this.hold(id, eye.length());
      this.pull = 'home';
    } else if (off > 50000 * METRE && this.adrift && this.pull !== 'home')
      this.hold(id, Math.max(this.dist, this.over({ id, R }, eye)));
  }

  // ---------- the camera, for the code of an embedded map ----------
  /** Which way is right and up for a camera in this direction. Always counted from the same axis, so that it can be undone. */
  private sides(D: V3): [V3, V3] {
    const r = new V().crossVectors(new V(0, 1, 0), D);
    if (r.lengthSq() < 1e-8) r.set(1, 0, 0);
    r.normalize();
    return [r, new V().crossVectors(D, r)];
  }
  /** What angles are counted from here, and by how much that is turned. */
  private compassOf(id: string, l: number): { from: 'ground' | 'sun' | 'space'; by: number } {
    if (this.amongStars || this.slideAt(l) > 0.5) return { from: 'space', by: 0 };
    if (!this.sysI && id === 'earth' && l < LE + Math.log(40)) return { from: 'ground', by: 0 };
    if (LANDERS.has(id)) return { from: 'ground', by: 0 };
    const s = this.absOf(id).negate();
    return s.lengthSq() > 0 ? { from: 'sun', by: Math.atan2(s.x, s.z) } : { from: 'space', by: 0 };
  }
  /** Where the camera stands now, or null while it looks up from the ground. */
  viewpoint(): Viewpoint | null {
    const g = this.globe,
      f = g.follow;
    if (g.mode === 'sky') return null;
    if (g.mode === 'follow')
      return { from: 'craft', yaw: f.yaw, pitch: f.pitch, far: Math.log(f.dTo), pan: [0, 0, 0], focus: '' };
    const { from, by } = this.compassOf(this.focus, this.lTo),
      D = from === 'ground' ? this.D.clone().applyQuaternion(this.groundOf(this.focus).clone().invert()) : this.D,
      [r, u] = this.sides(this.D),
      p = this.amongStars ? this.panLy.clone().divideScalar(this.dly) : this.pan.clone().divideScalar(this.dist);
    return {
      from,
      yaw: Math.atan2(D.x, D.z) - by,
      pitch: Math.asin(clamp(D.y, -1, 1)),
      far: this.lTo,
      pan: [p.dot(r), p.dot(u), p.dot(this.D)],
      focus: this.focus,
    };
  }
  /** Go and stand there. `focus` is the world meant by the one in it. */
  stand(v: Viewpoint, focus = this.focus): void {
    const g = this.globe;
    if (v.from === 'craft') {
      if (g.mode === 'follow') Object.assign(g.follow, { yaw: v.yaw, pitch: v.pitch, dTo: Math.exp(v.far), vy: 0, vp: 0 });
      return;
    }
    if (g.mode !== 'orbit') return;
    const yaw = v.yaw + (v.from === 'sun' ? this.compassOf(focus, v.far).by : 0),
      D1 = new V(Math.sin(yaw) * Math.cos(v.pitch), Math.sin(v.pitch), Math.cos(yaw) * Math.cos(v.pitch)),
      ground = v.from === 'ground' ? this.groundOf(focus) : undefined,
      D = ground ? D1.clone().applyQuaternion(ground) : D1,
      [r, u] = this.sides(D),
      pan = new V().addScaledVector(r, v.pan[0]).addScaledVector(u, v.pan[1]).addScaledVector(D, v.pan[2]);
    if (this.amongStars) {
      this.hopTo(this.sysI, this.focus, D1, v.far);
      this.panLy.copy(pan).multiplyScalar(this.ly(v.far));
    } else this.start(focus, D1, v.far, 1200, ground, undefined, pan.multiplyScalar(Math.exp(v.far)));
  }

  // ---------- hands on ----------
  zoom(f: number, x = -1, y = -1): void {
    // Looking at the whole system, zooming in goes to whatever is under the pointer.
    if (f < 1 && x >= 0 && !this.flying && this.dly > 1.5) {
      const i = this.pickPlace(x, y, 60, true);
      if (i >= 0 && i !== this.sysI && (i >= GAL || this.stars.at(i).distanceTo(this.pivotLy) < this.dly * 2)) this.aim(i);
    } else if (f < 1 && x >= 0 && this.slide > 0.985 && !this.fly) {
      const id = this.pick(x, y, 70);
      if (id && (this.sysI ? id[0] === 'x' : this.space.bodies.has(id))) this.focus = id;
    } else if (f < 1 && x >= 0 && !this.fly && !this.hop && !this.amongStars && this.globe.mode === 'orbit') {
      this.land(x, y);
      this.head(x, y);
      this.steer(x, y);
    }
    if (f > 1) {
      this.pull = 'none';
      this.bound = null;
    }
    const g = this.globe;
    this.onHand();
    if (g.mode === 'follow') {
      const d = g.follow.dTo * f;
      if (d < 1.6) {
        g.follow.dTo = clamp(d, 0.03, 1.6);
        return;
      }
    } else if (g.mode === 'sky') {
      g.look.fov = clamp(g.look.fov * f, Math.min(24, g.widest / 4), g.widest);
      return;
    }
    if (this.hop) {
      this.settleHop();
      this.lTo = this.l;
    }
    this.fly = null;
    const far = this.stars.ready ? this.lOf(this.won.ready ? 2.4e11 : this.gal.ready ? 1.3e9 : 1500) : Math.log(1.2e6),
      miss = this.pivotLy.distanceTo(this.home());
    if (f > 1 && !this.stars.ready) void this.stars.load().catch(() => {});
    if (f > 1 && this.dly > 2 && !this.gal.ready) void this.gal.load().catch(() => {});
    // Most of the way out is empty: between the Moon and the planets, and between the planets and the stars, each turn of the wheel goes further.
    const r = this.lTo - Math.log(E),
      ly = this.ly(this.lTo),
      empty =
        ly > 100
          ? 0.9 * smooth(150, 500, ly) * (1 - smooth(4000, 9000, ly)) +
            0.6 * smooth(2.5e5, 6e5, ly) * (1 - smooth(2e10, 6e10, ly))
          : this.sysI
            ? 0
            : smooth(5, 6.5, r) * (1 - smooth(9.5, 11, r)) + smooth(15.2, 16.5, r) * (1 - smooth(19, 20.5, r));
    this.lTo = clamp(
      this.lTo + Math.log(f) * (1 + empty),
      Math.max(
        Math.log(this.panned && this.pull !== 'home' ? this.clear * 0.1 : this.minDist(this.focus)),
        miss > 0.01 ? this.lOf(miss * 1.6) : -99,
      ),
      far,
    );
  }
  /** Hang from another star without moving yet; the view glides across. */
  private aim(i: number): void {
    this.off3 = null;
    this.panLy.set(0, 0, 0);
    this.stars.figure = -1;
    this.hang(i);
    this.focus = i ? 'x-1' : 'earth';
    this.furnish(i);
  }
  private home(): V3 {
    return (this.off3?.clone() ?? this.restAt(this.sysI, this.dly)).add(this.panLy);
  }
  private settleHop(): void {
    const h = this.hop;
    if (!h) return;
    this.hop = null;
    if (!h.landed && this.stars.ready) {
      const near = this.pivotLy.distanceTo(h.pa) < this.pivotLy.distanceTo(h.pb) ? h.a : h.b;
      if (this.dly > 2.2) this.hang(near);
      else return;
      this.focus = near === h.b ? h.focus : near ? 'x-1' : 'earth';
      this.furnish(near);
    }
  }
  nudge(dx: number, dy: number): void {
    if (this.hop) return;
    const g = this.globe;
    if (g.mode === 'follow') {
      g.follow.vy += dx * 1.2;
      g.follow.vp += dy * 0.9;
    } else if (g.mode === 'sky') {
      if (g.held) return;
      g.look.va += dx * 60;
      g.look.ve += dy * 40;
    } else {
      this.fly = null;
      const s = clamp(this.dist / this.sizeOf(this.focus) - 1, 0.1, 2.2);
      this.vy += dx * 0.5 * s;
      this.vp += dy * 0.42 * s;
    }
  }
  private up(): V3 {
    const u = this.upright(),
      t = this.tip;
    if (!t) return u;
    const k = (performance.now() - t.t0) / 900;
    if (k >= 1) this.tip = null;
    return k >= 1
      ? u
      : t.from
          .clone()
          .lerp(u, ease(Math.max(0, k)))
          .normalize();
  }
  /** Set the view gliding sideways, for the keyboard. */
  push(x: number, y: number): void {
    if (this.hop) return;
    this.letGo();
    this.drift.x += x * 0.5;
    this.drift.y += y * 0.5;
  }
  private upright(): V3 {
    if (this.sysI >= SPOT) return this.won.up(this.sysI - SPOT, this.dly);
    if (this.sysI >= HOLE)
      return AXIS.clone()
        .multiplyScalar(GN.dot(AXIS) < 0 ? -1 : 1)
        .lerp(GN, smooth(Math.log(400), Math.log(9000), this.l))
        .normalize();
    if (this.sysI >= GAL) {
      const R = this.gal.radius(this.sysI - GAL);
      return this.gup
        .clone()
        .lerp(GN, smooth(Math.log(8 * R), Math.log(60 * R), Math.log(this.dly)))
        .normalize();
    }
    const u = this.up0(),
      k = smooth(Math.log(2500), Math.log(40000), Math.log(Math.max(this.dly, 1e-9)));
    return k > 0 ? u.lerp(GN, k).normalize() : u;
  }
  private up0(): V3 {
    const w = (id: string) => (!this.sysI && id === 'earth' ? 1 - smooth(Math.log(26 * E), Math.log(150 * E), this.l) : 0),
      f = this.fly,
      k = f && f.from !== this.focus ? this.shift(f) : 1,
      a = w(this.focus) * k + (f && k < 1 ? w(f.from) * (1 - k) : 0);
    if (this.sysI) {
      const [la, lb] = this.ends();
      return new V(0, 1, 0).lerp(this.exo.normal, 1 - smooth(la, lb, this.l)).normalize();
    }
    const on = worldOf(this.focus),
      north = new V(0, 1, 0);
    // near the ground of the Moon or Mars, north is that world's own
    if (WORLDS.has(on)) {
      const R = Math.log(this.space.size(on));
      north.lerp(this.space.bodies.get(on)!.spin, 1 - smooth(R + 0.26, R + 1.1, this.l)).normalize();
    }
    if (f?.roll) {
      const u = this.siteUp(f.roll.id),
        flat = (v: V3) => v.addScaledVector(u, -v.dot(u)).normalize(),
        a = flat(f.roll.ahead.clone().applyQuaternion(this.groundOf(on))),
        b = flat(north.clone()),
        gone = clamp((performance.now() - f.t0) / f.ms, 0, 1),
        k = smooth(0.1, 0.95, f.roll.down ? 1 - gone : gone);
      // the far end may lie to one side of the lander, where north is what it is for that place
      return a
        .applyAxisAngle(u, Math.atan2(new V().crossVectors(a, b).dot(u), a.dot(b)) * k)
        .addScaledVector(u, 1 - k)
        .lerp(north, smooth(0.5, 1, k))
        .normalize();
    }
    const place = [this.focus, f?.from ?? ''].find((id) => LANDERS.has(id));
    if (place) {
      // the horizon lies flat, but looking straight down north is up
      const u = this.siteUp(place),
        k = Math.max(smooth(Math.log(3e4 * METRE), Math.log(3e5 * METRE), this.l), smooth(0.97, 0.998, this.D.dot(u)));
      return u.lerp(north, k).normalize();
    }
    return north.lerp(this.space.bodies.get('earth')!.spin, a).normalize();
  }
  private turn(yaw: number, pitch: number): void {
    const u = this.up(),
      s = clamp(this.D.dot(u), -1, 1),
      p = clamp(Math.asin(s) + pitch, -1.52, 1.52),
      h = this.D.clone().addScaledVector(u, -s);
    if (h.lengthSq() < 1e-8) h.set(1, 0, 0);
    h.normalize().applyAxisAngle(u, yaw);
    this.D.copy(h).multiplyScalar(Math.cos(p)).addScaledVector(u, Math.sin(p)).normalize();
  }
  /** A hand on the view ends whatever was moving it. */
  private letGo(): void {
    if (this.fly) {
      this.fly = null;
      this.lTo = this.l;
    }
    this.track = false;
    this.bound = null;
    this.turned = true;
    this.onHand();
  }
  private controls(): void {
    const c = this.canvas,
      pts = new Map<number, { x: number; y: number }>(),
      g = this.globe;
    let pinch = 0,
      sliding = false,
      pinching = false,
      moved = 0,
      last = 0;
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.hands = pts.size;
      if (pts.size === 1) moved = 0;
      sliding = pts.size === 2 || e.button === 2 || e.shiftKey;
      this.vy = this.vp = this.drift.x = this.drift.y = 0;
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
        pinching = false;
        moved = 99;
      }
    });
    c.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId);
      if (!p) {
        this.onHover(e.clientX, e.clientY);
        return;
      }
      const dx = e.clientX - p.x,
        dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      moved += Math.abs(dx) + Math.abs(dy);
      const wait = Math.max(8, performance.now() - last);
      last = performance.now();
      const rad = (2 * Math.tan((this.camera.fov * D2R) / 2)) / this.height;
      if (sliding && g.mode === 'orbit' && !this.hop && (moved >= 4 || pts.size === 2)) {
        // each of two fingers carries the middle between them half of its way
        const x = (-dx * rad) / pts.size,
          y = (dy * rad) / pts.size;
        this.letGo();
        this.move(x, y);
        this.drift = { x: (x * 1000) / wait, y: (y * 1000) / wait };
        if (pts.size === 1) return;
      }
      if (pts.size === 2) {
        const [a, b] = [...pts.values()],
          d = Math.hypot(a.x - b.x, a.y - b.y);
        // two fingers moving together never stay quite as far apart
        if (!pinching && Math.abs(d / pinch - 1) < 0.08) return;
        if (pinching) this.zoom((pinch / d) ** 1.3, (a.x + b.x) / 2, (a.y + b.y) / 2);
        pinching = true;
        pinch = d;
        return;
      }
      if (moved < 4) return;
      if (g.mode === 'follow') {
        g.follow.yaw -= dx * 0.006;
        g.follow.pitch = clamp(g.follow.pitch + dy * 0.005, -1.2, 1.5);
        g.follow.vy = -dx * 0.36;
        g.follow.vp = dy * 0.3;
      } else if (g.mode === 'sky' && g.held) {
        // the phone decides where it looks; a finger only puts right where north is
        g.held.trim -= (dx * rad * R2D) / Math.max(0.3, Math.cos(g.look.el * D2R));
      } else if (g.mode === 'sky') {
        g.look.az -= dx * rad * R2D;
        g.look.el = clamp(g.look.el + dy * rad * R2D, ...g.tilts);
        g.look.va = -dx * rad * R2D * 60;
        g.look.ve = dy * rad * R2D * 60;
      } else {
        if (this.hop) return;
        this.letGo();
        const s =
            this.panned || LANDERS.has(this.focus)
              ? 0.005 * (WORLDS.has(this.focus) ? clamp((2 * this.clear) / this.dist, 0.02, 1) : 1) // there is no ground to keep under the finger
              : clamp((this.dist / Math.max(1e-6, this.sizeOf(this.focus)) - 1) * rad * 1.04, 0, 0.0065),
          k = s / Math.max(0.3, Math.sqrt(1 - Math.min(1, this.D.dot(this.up()) ** 2)));
        this.turn(-dx * k, dy * s);
        this.vy = -dx * k * 60;
        this.vp = dy * s * 60;
      }
    });
    const up = (e: PointerEvent) => {
      if (!pts.delete(e.pointerId)) return;
      this.hands = pts.size;
      if (performance.now() - last > 70) {
        this.vy = this.vp = this.drift.x = this.drift.y = g.look.va = g.look.ve = g.follow.vy = g.follow.vp = 0;
      }
      if (pinching) this.pull = 'none'; // the fingers have put it where it should be
      pinching = false;
      if (pts.size) sliding = false; // the finger that stays turns the view again
      if (!pts.size && moved < 7 && e.button !== 2 && e.type === 'pointerup')
        this.onTap(e.clientX, e.clientY, e.pointerType === 'touch');
    };
    c.addEventListener('contextmenu', (e) => e.preventDefault()); // the right button moves the view
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.onHover(-99, -99);
        this.zoom(
          Math.exp(clamp(e.deltaY * (e.deltaMode ? 16 : 1), -120, 120) * (e.ctrlKey ? 0.009 : 0.0021)),
          e.clientX,
          e.clientY,
        );
      },
      { passive: false },
    );
  }

  // ---------- every frame ----------
  /** How far a flight has moved its pivot from one body to the next. */
  private shift(f: Fly, now = performance.now()): number {
    const k = clamp((now - f.t0) / f.ms, 0, 1);
    return f.apex > f.l0 ? smooth(0.4, 0.6, k) : smooth(0, 0.5, k);
  }
  resize(w: number, h: number, dpr: number): void {
    this.width = w;
    this.height = h;
    this.px = dpr;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.bloom.setSize((w * dpr) / 2, (h * dpr) / 2);
    const q = Math.min(0.8, Math.sqrt((this.phone ? 4.2e5 : 1.15e6) / (w * h * dpr * dpr)));
    this.softRT.setSize(Math.max(4, Math.round(w * dpr * q)), Math.max(4, Math.round(h * dpr * q)));
    this.globe.resize(w, h, dpr);
    this.space['beltU'].uPx.value = dpr;
    this.stars.px = dpr;
    if (this.sky) this.sky.mat.uniforms.uPx.value = dpr;
  }

  update(ms: number, dt: number, now: number): void {
    this.ms = ms;
    if (this.hop) this.stepHop(now);
    const g = this.globe,
      sp = this.space,
      alien = this.sysI > 0,
      sys = alien && this.sysI < GAL;
    const was = this.dist;
    let shift = 1;
    let fl = this.fly;
    // distance
    if (this.hop || fl?.rise) {
      /* set by the journey, or below once the ground is in its place */
    } else if (fl) {
      const k = clamp((now - fl.t0) / fl.ms, 0, 1),
        top = Math.max(fl.apex, fl.l0);
      if (fl.from !== this.focus) shift = this.shift(fl, now);
      this.l =
        fl.from !== this.focus && top > fl.l1
          ? fl.l0 + (top - fl.l0) * smooth(0, 0.5, k) + (fl.l1 - top) * smooth(fl.apex > fl.l0 ? 0.5 : 0.2, 1, k)
          : fl.l0 + (fl.l1 - fl.l0) * ease(k);
      if (fl.ground && fl.D1)
        this.l += Math.sin(Math.PI * k) * Math.min(0.3, fl.D0.angleTo(fl.D1) * 0.12) * (Math.abs(fl.l1 - fl.l0) < 1 ? 1 : 0);
      this.lTo = this.l;
    } else this.l += (this.lTo - this.l) * (1 - Math.exp(-dt * 9));
    // everyone's position
    const from = fl && shift < 1 ? fl.from : this.focus;
    if (sys) this.exo.solve(ms);
    else if (!alien) sp.solve(ms);
    const qe = g.root.quaternion;
    // direction
    if (this.hasPrev && this.lock && !this.visits.sel && !alien && this.focus === 'earth' && g.mode === 'orbit' && !fl?.ground) {
      const dq = qe.clone().multiply(this.qPrev.clone().invert()),
        w = 1 - smooth(Math.log(12 * E), Math.log(30 * E), this.l);
      if (w > 0) {
        const d = this.D.clone().applyQuaternion(dq);
        this.D.lerp(d, w).normalize();
        this.pan.lerp(this.pan.clone().applyQuaternion(dq), w);
      }
    }
    this.qPrev.copy(qe);
    this.hasPrev = true;
    const on = worldOf(this.focus),
      qm = this.groundOf(on);
    // close to the ground of a world the view turns with it, however fast the clock runs
    if ((LANDERS.has(this.focus) || (on === this.focus && this.dist < 1.3 * sp.size(on))) && !fl && this.landPrev.on === on) {
      const dq = qm.clone().multiply(this.landPrev.q.clone().invert());
      this.D.applyQuaternion(dq);
      this.pan.applyQuaternion(dq);
    }
    this.landPrev.on = on;
    this.landPrev.q.copy(qm);
    if (fl?.rise) this.climb(fl.rise, clamp((now - fl.t0) / fl.ms, 0, 1), qm);
    else if (fl?.D1) {
      const k = clamp((now - fl.t0) / fl.ms, 0, 1),
        e = fl.from !== this.focus ? smooth(0.25, 0.8, k) : ease(k),
        a = fl.D0,
        b = fl.D1,
        ang = a.angleTo(b),
        d = a.clone();
      if (ang > 1e-4 && ang < 3.14) {
        const s = Math.sin(ang);
        d.multiplyScalar(Math.sin((1 - e) * ang) / s).addScaledVector(b, Math.sin(e * ang) / s);
      } else d.lerp(b, e);
      d.normalize();
      if (fl.ground) d.applyQuaternion(fl.ground);
      this.D.copy(d);
    } else if (!this.hop) {
      if (Math.abs(this.vy) + Math.abs(this.vp) > 1e-5) this.turn(this.vy * dt, this.vp * dt);
      const q = Math.exp(-dt * 3.3);
      this.vy *= q;
      this.vp *= q;
    }
    if (fl && now - fl.t0 >= fl.ms) {
      this.fly = null;
      fl.done?.();
    }
    if (this.track && !fl && g.selected >= 0 && g.mode === 'orbit' && this.focus === 'earth') {
      const d = new V(g.satPos[0], g.satPos[2], -g.satPos[1]).normalize();
      const y = clamp(d.y, -0.94, 0.94),
        h = Math.hypot(d.x, d.z) || 1,
        q = Math.sqrt(1 - y * y) / h;
      d.set(d.x * q, y, d.z * q).applyQuaternion(qe);
      this.D.lerp(d, 1 - Math.exp(-dt * 5)).normalize();
    }
    // pivot: the body, sliding to the Sun as the whole system comes into view
    this.slide = this.slideAt(this.l);
    this.stepPan(was, dt, now);
    if (LANDERS.has(this.focus) && !fl) this.stepLander(was, this.siteUp(this.focus));
    if (this.bound && WORLDS.has(this.focus) && !fl && !this.panned && this.dist < was) {
      // turn until the place is back under the pointer
      const at = this.groundUnder(this.aimed.x, this.aimed.y);
      if (at) this.D.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(at, this.bound.clone().applyQuaternion(qm)));
      this.D.setY(clamp(this.D.y, -0.97, 0.97)).normalize();
    }
    if (this.ground) this.stayUp(this.ground, shift < 1 ? null : this.absOf(this.focus));
    const pivot = this.absOf(shift < 1 ? from : this.focus)
      .lerp(this.absOf(this.focus), shift)
      .multiplyScalar(1 - this.slide)
      .add(this.pan);
    if (sys) this.exo.settle(pivot);
    else if (!alien) sp.settle(pivot);
    // among the stars
    const st = this.stars;
    if (!this.hop) {
      this.dly = this.ly(this.l);
      if (st.ready) {
        const to = this.home(),
          miss = this.pivotLy.distanceTo(to);
        if (miss > 1e-5) {
          if (this.dly > 1 && !this.reduced) {
            this.pivotLy.lerp(to, 1 - Math.exp(-dt * 5));
            if (miss > this.dly * 0.6) {
              this.l = Math.max(this.l, this.lOf(miss * 1.6));
              this.dly = this.ly(this.l);
            }
          } else this.pivotLy.copy(to);
        }
      }
    }
    st.pivot.value.copy(this.pivotLy);
    st.cam.value.copy(this.D).multiplyScalar(this.dly);
    st.look.copy(this.D).negate();
    st.stage = alien ? 1 : smooth(0.0045, 0.03, this.dly);
    const [la, lb] = this.ends(),
      fade = this.sysI >= GAL ? 0 : 1 - smooth(la + (lb - la) * 0.3, lb - (lb - la) * 0.18, this.l),
      here = this.dly < 0.2 && this.sysI < GAL;
    const eye = this.pivotLy.clone().add(st.cam.value);
    this.sunLy = eye.length();
    this.gcLy = eye.distanceTo(GC);
    if (this.sysI === HOLE && !this.hop) this.gcLy = this.dly;
    st.fade = (1 - smooth(2500, 14000, this.sunLy)) * (1 - this.won.near);

    // camera
    const cam = this.camera,
      m = new THREE.Matrix4(),
      dist = this.dist,
      tall = this.width / this.height,
      wideFov = 2 * Math.atan(Math.tan((FOV * D2R) / 2) * (tall < 0.95 ? Math.min(1.62, 0.95 / tall) : 1)) * R2D;
    cam.position.copy(this.D).multiplyScalar(dist);
    m.lookAt(cam.position, new V(), this.up());
    cam.quaternion.setFromRotationMatrix(m);
    cam.fov = wideFov;
    const iq = qe.clone().invert(),
      e0 = g.root.position;
    let p: Pose = {
      pos: cam.position.clone().sub(e0).divideScalar(E).applyQuaternion(iq),
      quat: iq.clone().multiply(cam.quaternion),
      fov: wideFov,
    };
    const special = g.pose();
    if (special) p = special;
    if (this.blend) {
      const k = clamp((now - this.blend.t0) / this.blend.ms, 0, 1),
        e = ease(k),
        a = this.blend.from,
        ang = a.pos.angleTo(p.pos),
        la = a.pos.length(),
        lb = p.pos.length(),
        d = a.pos.clone().normalize(),
        b = p.pos.clone().normalize();
      if (ang > 1e-4 && ang < 3.14) {
        const s = Math.sin(ang);
        d.multiplyScalar(Math.sin((1 - e) * ang) / s).addScaledVector(b, Math.sin(e * ang) / s);
      } else d.lerp(b, e);
      p = {
        pos: d.setLength(Math.exp(Math.log(la) * (1 - e) + Math.log(lb) * e)),
        quat: a.quat.clone().slerp(p.quat, e),
        fov: a.fov + (p.fov - a.fov) * e,
      };
      if (k >= 1) this.blend = null;
    }
    if (special || this.blend || g.mode !== 'orbit') {
      cam.position.copy(p.pos).applyQuaternion(qe).multiplyScalar(E).add(e0);
      cam.quaternion.copy(qe).multiply(p.quat);
      cam.fov = p.fov;
    }
    this.last = p;
    this.off.x += (this.offTo.x - this.off.x) * (1 - Math.exp(-dt * 6));
    this.off.y += (this.offTo.y - this.off.y) * (1 - Math.exp(-dt * 6));
    const er = p.pos.length();
    let near = Infinity;
    if (sys) {
      near = cam.position.distanceTo(this.exo.rel(-1)) - this.exo.R;
      this.exo.balls.forEach((b, j) => {
        near = Math.min(near, cam.position.distanceTo(this.exo.rel(j)) - b.R);
      });
    } else if (!alien)
      for (const b of sp.bodies.values()) {
        const land = this.grounds.get(b.def.id);
        near = Math.min(
          near,
          land?.shown ? land.above(cam.position.clone().sub(b.pos)) : cam.position.distanceTo(b.pos) - b.R * 1.001,
        );
      }
    cam.near =
      g.mode === 'sky'
        ? 0.0004 * E
        : g.mode === 'follow'
          ? Math.max(0.0015, g.follow.d * 0.12) * E
          : clamp(Math.min(near * 0.22, dist * 0.04), this.grounds.get(worldOf(this.focus))?.shown ? 0.1 * METRE : 0.00002, 30);
    cam.setViewOffset(this.width, this.height, -this.off.x, -this.off.y, this.width, this.height);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    const ec = g.camera;
    ec.position.copy(p.pos);
    ec.quaternion.copy(p.quat);
    ec.fov = cam.fov;
    ec.aspect = cam.aspect;
    ec.near = cam.near / E;
    ec.far = 5e5;
    ec.setViewOffset(this.width, this.height, -this.off.x, -this.off.y, this.width, this.height);
    ec.updateProjectionMatrix();
    ec.updateMatrixWorld();

    // layers
    this.solar.visible = !alien && fade > 0.002;
    this.linkLine.visible = !!this.link;
    if (this.link) {
      const ends = this.linkLine.geometry.attributes.position as THREE.BufferAttribute;
      this.link.forEach((id, i) => ends.setXYZ(i, ...sp.rel(id).toArray()));
      ends.needsUpdate = true;
    }
    const at = !alien && this.focus === 'earth' && (!fl || shift > 0.99) ? Math.min(er, 1e4) : 1e4;
    g.dist = g.mode === 'orbit' ? at : Math.min(at, er);
    const far = smooth(16, 40, g.dist);
    sp.far = far * fade;
    sp.fade = fade;
    const sun = sys ? this.exo.rel(-1) : sp.sun.value,
      dir = sun.clone().sub(e0).normalize();
    this.light.position.copy(sun);
    const deep = this.focus !== 'earth' || far > 0.6,
      dusty = LANDERS.get(this.focus)?.on.dust,
      lit = LANDERS.has(this.focus) ? (this.ground?.lit ?? 1) : 1;
    this.light.color.setHex(dusty ? 0xffd9b0 : 0xfff3e2);
    this.light.intensity = 4.4 * lit;
    this.hemi.color.setHex(dusty ? 0x8a6a4a : deep ? 0x24324a : 0x3a4f78);
    this.hemi.groundColor.setHex(dusty ? 0x5a3a22 : deep ? 0x0a0d14 : 0x6f9fe6);
    this.hemi.intensity = (deep ? 0.5 : 0.8) * Math.max(lit, 0.12);
    if (this.solar.visible) g.update(ms, dt, now, dir, !this.blend, this.hemi, this.scene);
    const close = this.slide > 0.5 ? '' : shift < 0.5 ? from : this.focus,
      pxk = this.height / (2 * Math.tan((cam.fov * D2R) / 2));
    this.exo.update(cam.position, pxk, now, sys && this.slide < 0.5 ? this.ball(this.focus) : -1, sys ? fade : 0, this.px);
    if (this.solar.visible) {
      sp.update(cam, this.height, dt, now, worldOf(close), this.sky);
      for (const land of this.grounds.values()) land.update(cam, this.focus, this.height * Math.min(this.px, 1.3), dt, now);
      this.trail.update(cam.position, close ? this.visits.sel : '', ms, this.width, this.height);
      this.visits.spots = this.trail.spots;
      this.visits.update(ms, dt, this.px, cam.position, this.slide > 0.6 ? '' : worldOf(shift < 0.5 ? from : this.focus), dist);
    }
    st.update(dt, this.dly, 1.5, here, sp.showCon);
    // the Galaxy from outside, the other galaxies, and the middle of our own
    const inner = 1 - smooth(60, 900, this.gcLy);
    this.gal.look.copy(st.look);
    this.gal.update(
      dt,
      this.pivotLy,
      st.cam.value,
      this.dly,
      pxk,
      this.px,
      smooth(3200, 11000, this.sunLy),
      smooth(5000, 4e4, this.sunLy) * (1 - inner) * (1 - 0.97 * smooth(1.1e9, 9e9, this.sunLy)) * (1 - this.won.near),
      (1 - inner) * (1 - this.won.near),
    );
    this.hole.update(
      ms,
      cam,
      this.sysI === HOLE && !this.hop ? this.fromHole() : eye.sub(GC).divideScalar(RS_LY),
      inner,
      1,
      this.px,
    );
    this.won.update(
      ms,
      dt,
      now,
      cam,
      this.pivotLy,
      st.cam.value,
      this.dly,
      this.sunLy,
      this.sysI >= SPOT && !this.hop ? this.sysI - SPOT : -1,
      pxk,
      this.px,
    );
    if (this.sky) {
      const s = g.mode === 'sky',
        k = 1 - Math.exp(-dt * 4),
        want = s
          ? this.constellations
            ? g.filmed
              ? 0.3
              : 0.085
            : 0
          : far > 0.5
            ? sp.showCon
              ? 0.034
              : 0
            : this.constellations
              ? 0.05
              : 0;
      this.sky.lineAlpha += (want * (1 - st.stage) - this.sky.lineAlpha) * (st.stage > 0.01 ? 1 : k);
      const gn = s ? 2.2 : 1.05 + 0.45 * far,
        mk = s ? (g.filmed ? 0.35 : 1.5) : (0.62 + 0.34 * far) * (1 - 0.35 * smooth(2, 300, this.dly));
      this.gain += (gn - this.gain) * k;
      this.sky.gain = this.gain;
      this.sky.alpha = 1 - st.stage;
      this.milky += (mk - this.milky) * k;
      this.sky.milkyGain = this.milky * (1 - smooth(2200, 9000, this.sunLy)) * (1 - this.won.near);
    }
  }
  /** Keep the camera out of the hills by raising it. */
  private stayUp(land: Ground, at: V3 | null): void {
    if (!at) return;
    const mid = this.absOf(land.world.id);
    for (let i = 0; i < 3; i++) {
      const v = this.eye().sub(mid),
        low = Math.min(land.floor(v), this.dist * 0.5) - land.above(v);
      if (low <= 0) return;
      this.D.addScaledVector(v.normalize(), low / this.dist).normalize();
    }
  }
  /** One frame of a view that has been moved off its middle. */
  private stepPan(was: number, dt: number, now: number): void {
    const j = this.hop ?? this.fly;
    if (this.fly?.rise) return;
    if (j) {
      const k = (now - j.t0) / j.ms;
      this.pan.copy(j.pan).multiplyScalar(1 - smooth(0, 0.6, k));
      if ('pan1' in j && j.pan1) this.pan.addScaledVector(j.pan1, smooth(0.2, 1, k));
      return;
    }
    const v = this.drift,
      q = Math.exp(-dt * 3.3);
    if (!this.hands && Math.abs(v.x) + Math.abs(v.y) > 1e-3) this.move(v.x * dt, v.y * dt);
    v.x *= q;
    v.y *= q;
    // Between the stars there is nowhere to stop, so coming in always leads back to one.
    if (this.dly > OUT) this.pan.set(0, 0, 0);
    if (this.panLy.lengthSq())
      this.panLy.clampLength(0, Math.max(this.dly * 0.7, this.sysI >= GAL ? this.ly(Math.log(this.sizeOf(this.focus) * 3)) : 0));
    if (this.amongStars || !this.panned) return;
    if (this.pull === 'home') this.pan.multiplyScalar(Math.min(1, this.dist / was) * (this.hands ? 1 : Math.exp(-dt * 1.6)));
    else if (this.pull !== 'none' && this.dist < was) this.pan.addScaledVector(this.pull, was - this.dist);
    if (this.pan.length() < this.dist * 1e-4) this.pan.set(0, 0, 0);
    this.keepOut();
    if (this.pull !== 'home') this.adopt();
  }
  private gain = 1;
  private milky = 0.6;
  private ms = 0;
  /** One step of a journey between stars. The old system goes and the new one appears while both are only points. */
  private stepHop(now: number): void {
    const h = this.hop!,
      k = clamp((now - h.t0) / h.ms, 0, 1),
      up = h.topA > h.l0 + 0.05,
      shift = up ? smooth(0.36, 0.64, k) : smooth(0, 0.55, k);
    if (up && !h.landed && k >= 0.5) {
      h.landed = true;
      this.sysI = h.b;
      this.focus = h.focus;
    }
    this.l = this.lTo = !up
      ? h.l0 + (h.l1 - h.l0) * smooth(0.12, 1, k)
      : k < 0.5
        ? h.l0 + (h.topA - h.l0) * smooth(0, 0.5, k)
        : h.topB + (h.l1 - h.topB) * smooth(0.5, 1, k);
    this.pivotLy.copy(h.pa).lerp(h.pb, shift);
    this.dly = this.ly(this.l);
    if (h.D1) {
      const e = smooth(0.15, 0.9, k),
        ang = h.D0.angleTo(h.D1),
        d = h.D0.clone();
      if (ang > 1e-4 && ang < 3.14) {
        const q = Math.sin(ang);
        d.multiplyScalar(Math.sin((1 - e) * ang) / q).addScaledVector(h.D1, Math.sin(e * ang) / q);
      } else d.lerp(h.D1, e);
      this.D.copy(d).normalize();
    }
    if (k >= 1) {
      this.hop = null;
      h.done?.();
    }
  }
  set glow(v: boolean) {
    this.bloom.enabled = v;
  }
  /** Draw one frame to keep: sharper, and in the middle of the picture rather than beside the panel. The screen never shows it. */
  still(dpr: number, use: (drawn: HTMLCanvasElement) => void): void {
    const { width, height, px, off, offTo } = this,
      frame = (r: number) => {
        this.resize(width, height, r);
        this.update(this.ms, 0, performance.now());
        this.render();
      };
    this.off = this.offTo = { x: 0, y: 0 };
    try {
      frame(dpr);
      use(this.renderer.domElement);
    } finally {
      this.off = off;
      this.offTo = offTo;
      frame(px);
    }
  }
  /** Put the camera's picture behind the sky, or take it away again. */
  screen(video: HTMLVideoElement | null): void {
    const t = this.film.uniforms.t;
    t.value?.dispose();
    t.value = video && new THREE.VideoTexture(video);
    this.film.uniforms.k.value = 0;
    this.film.enabled = this.globe.filmed = !!video;
  }
  render(): void {
    const v0 = this.film.uniforms.t.value?.image as HTMLVideoElement | undefined,
      k = this.film.uniforms.k;
    if (v0?.videoWidth) {
      const size = { w: v0.videoWidth, h: v0.videoHeight };
      this.film.uniforms.part.value.set(...part(size, { w: this.width, h: this.height }, this.camera.fov));
      // it waits until the flight down to the ground is over
      k.value += ((this.globe.mode === 'sky' && !this.blend ? 1 : 0) - k.value) * 0.12;
    }
    const v = this.soft.children.some((o) => o.visible);
    this.softQuad.visible = v;
    if (v) {
      this.renderer.setRenderTarget(this.softRT);
      this.renderer.render(this.soft, this.camera);
      this.renderer.setRenderTarget(null);
    }
    this.composer.render();
  }

  // ---------- picking ----------
  project(p: V3): { x: number; y: number } | null {
    const v = p.clone().project(this.camera);
    if (v.z > 1 || v.z < -1) return null;
    return { x: ((v.x + 1) / 2) * this.width, y: ((1 - v.y) / 2) * this.height };
  }
  /** Where something in that direction from the camera is on the screen, however far it is. */
  toward(d: V3): { x: number; y: number } | null {
    return this.project(d.clone().setLength(this.away).add(this.camera.position));
  }
  labels(): Label[] {
    const st = this.stars,
      cam = this.camera.position,
      out: Label[] = this.sysI
        ? this.exo.group.visible && this.space.fade > 0.35 && this.dly < 0.2
          ? this.exo.labels(this.dist)
          : []
        : this.solar.visible && this.space.fade > 0.35
          ? this.space
              .labels(cam, this.dist, this.globe.mode === 'sky')
              .concat(this.globe.mode === 'orbit' ? this.visits.labels() : [])
          : [],
      far = (d: V3) => d.multiplyScalar(this.away).add(cam);
    if (this.sysI === HOLE && this.dly < 40) {
      const c = this.fromHole(),
        rc = c.length();
      if (rc > 2500)
        out.push({ id: 'hole', text: 'Sagittarius A*', pos: far(c.clone().negate().normalize()), cls: 'big', rank: 500 });
      if (rc > 700 && rc < 3e6)
        SSTARS.forEach((s, i) => {
          const v = this.hole.at[i].clone().sub(c),
            d = v.length();
          if (s.a * (1 + s.e) > rc * 0.012 && d < rc * 6)
            out.push({
              id: `b${i}`,
              text: s.n,
              pos: far(v.normalize()),
              cls: i === this.hole.selected ? 'big' : 'star',
              rank: i === this.hole.selected ? 480 : 200 - s.K * 4,
            });
        });
      return out;
    }
    if (this.sysI >= SPOT || this.dly > 25)
      for (const l of this.won.labels(this.dly, this.sunLy, this.sysI >= SPOT ? this.sysI - SPOT : -1))
        out.push({ id: l.id, text: l.text, pos: far(l.dir), cls: l.cls, rank: l.rank });
    if (this.won.near > 0.5) return out;
    if (this.sunLy > 7000) {
      for (const l of this.gal.labels(performance.now(), this.dly, this.sysI >= GAL && this.sysI < HOLE ? this.sysI - GAL : -1))
        out.push({ id: l.id, text: l.text, pos: far(l.dir), cls: l.cls, rank: l.rank });
      if (this.sysI < GAL || this.dly > 1) return out;
    }
    if (st.ready && this.dly > 0.35)
      for (const l of st
        .labels(performance.now())
        .slice(0, this.dly > 1200 ? 12 : 99)
        .concat(this.dly > 1200 ? st.labels(performance.now()).filter((q) => !q.i) : []))
        out.push({ id: `s${l.i}`, text: l.text, pos: far(l.dir), cls: l.cls, rank: l.rank });
    else if (st.ready && this.sysI) {
      const v = new V();
      st.see(0, v);
      out.push({ id: 's0', text: 'Our Sun', pos: far(v), cls: 'star', rank: 150 });
    }
    return out;
  }
  /** How far out to hang a name that is only a direction: behind everything here, yet inside what the camera can see. */
  get away(): number {
    return Math.min(1e5 + this.dist * 10, this.camera.far * 0.9);
  }
  /** Rings drawn at round distances from the Sun, named where they pass nearest the right-hand side. */
  shellLabels(): { text: string; pos: V3 }[] {
    const st = this.stars;
    if (!st.ready || this.dly < 7 || this.sunLy > 5000 || st.figure >= 0) return [];
    const c = this.camera,
      right = new V(1, 0, 0).applyQuaternion(c.quaternion).setY(0).normalize(),
      o: { text: string; pos: V3 }[] = [];
    for (const r of SHELLS) {
      if (r < this.dly * 0.09 || r > this.dly * 1.1) continue;
      const v = right.clone().multiplyScalar(r).sub(st.pivot.value).sub(st.cam.value).normalize();
      o.push({ text: `${r.toLocaleString('en-GB')} light-years`, pos: v.multiplyScalar(this.away).add(c.position) });
    }
    return o;
  }
  pickStar(x: number, y: number, r: number): number {
    const c = this.camera,
      m = new THREE.Matrix4().extractRotation(c.matrixWorldInverse).premultiply(c.projectionMatrix);
    return this.dly < 0.35
      ? -1
      : this.stars.pick((x / this.width) * 2 - 1, 1 - (y / this.height) * 2, (r / this.width) * 2, (r / this.height) * 2, m);
  }
  /** Place number for a label: a star, a galaxy, the hole. */
  placeOf(id: string): number {
    return /^w\d+$/.test(id)
      ? SPOT + +id.slice(1)
      : id === 'hole'
        ? HOLE
        : id === 'mw' || id === 's0'
          ? 0
          : id[0] === 'g'
            ? GAL + +id.slice(1)
            : /^s\d+$/.test(id)
              ? +id.slice(1)
              : -1;
  }
  /** Whatever can be visited under a point. When zooming, only things about as near as what we are looking at: the far background doesn't pull. */
  pickPlace(x: number, y: number, r: number, near = false): number {
    const wo = (() => {
      const c = this.camera,
        m = new THREE.Matrix4().extractRotation(c.matrixWorldInverse).premultiply(c.projectionMatrix);
      return this.dly < 25 && this.sysI < SPOT
        ? -1
        : this.won.pick(
            (x / this.width) * 2 - 1,
            1 - (y / this.height) * 2,
            (r / this.width) * 2,
            (r / this.height) * 2,
            m,
            this.height / (2 * Math.tan((c.fov * D2R) / 2)),
            this.sysI >= SPOT ? this.sysI - SPOT : -1,
          );
    })();
    if (wo >= 0 && this.sysI !== HOLE) return SPOT + wo;
    if (this.sunLy < 7000) {
      const l = this.placeOf(this.pick(x, y, r * 0.7));
      return l >= SPOT && !near ? l : this.pickStar(x, y, r);
    }
    if (this.gcLy < 900) return -1;
    if (near && this.gcLy > 3e5) {
      const v = new V();
      this.gal.see(GC, v);
      const q = this.toward(v);
      if (q && Math.hypot(q.x - x, q.y - y) < r * 1.4) return 0;
    }
    const l = this.placeOf(this.pick(x, y, r * 0.7));
    if (l >= 0 && (!near || l < GAL || l >= HOLE)) return l;
    const c = this.camera,
      m = new THREE.Matrix4().extractRotation(c.matrixWorldInverse).premultiply(c.projectionMatrix),
      pxk = this.height / (2 * Math.tan((c.fov * D2R) / 2)),
      i = this.gal.pick(
        (x / this.width) * 2 - 1,
        1 - (y / this.height) * 2,
        (r / this.width) * 2,
        (r / this.height) * 2,
        m,
        pxk,
        this.sysI >= GAL && this.sysI < HOLE ? this.sysI - GAL : -1,
      );
    if (i < 0) return -1;
    if (near && this.gal.list[i].dw && this.gal.lum[i] < 7.4) return -1;
    if (near && this.gal.at(i).sub(this.pivotLy).distanceTo(this.stars.cam.value) > this.dly * 3) return -1;
    return GAL + i;
  }
  /** Radius on screen of whatever a label belongs to. */
  px2(id: string): number {
    return id[0] === 's' && id !== 'sun' && id !== 'saturn'
      ? 0
      : id[0] === 'x'
        ? this.exo.px(id, this.camera.position, this.height / (2 * Math.tan((this.camera.fov * D2R) / 2)))
        : (this.space.bodies.get(id)?.px ?? 0);
  }
  /** True when something nearer covers a point. */
  hides(p: V3, self: string): boolean {
    if (this.sysI >= GAL) return false;
    if (!this.sysI)
      return (
        this.solar.visible &&
        (this.space.hidden(this.camera.position, p, self) ||
          (LANDERS.has(this.focus) && !!this.ground?.between(this.camera.position, p)))
      );
    const o = this.camera.position,
      d = p.clone().sub(o),
      L = d.length();
    d.normalize();
    for (let j = -1; j < this.exo.balls.length; j++) {
      if (`x${j}` === self || !this.exo.group.visible) continue;
      const m = this.exo.rel(j).sub(o),
        t = m.dot(d),
        R = this.exo.size(j);
      if (t > 0 && t < L && m.lengthSq() - t * t < R * R) return true;
    }
    return false;
  }
  /** The planet, moon or spacecraft under a point. */
  pick(x: number, y: number, r: number): string {
    let best = '',
      bd = 1e9;
    for (const l of this.labels()) {
      if (!l.id || l.id.startsWith('trail:')) continue; // marks on the path of the page that is open
      const s = this.project(l.pos);
      if (!s || this.hides(l.pos, l.id)) continue;
      const d = Math.max(0, Math.hypot(s.x - x, s.y - y) - this.px2(l.id));
      if (d < r && d < bd) {
        bd = d;
        best = l.id;
      }
    }
    return best;
  }
}
