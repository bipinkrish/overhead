/** The Earth and everything around it. Units are Earth radii in axes fixed to the ground, y through the north pole; the group is then turned, moved and scaled into the Solar System. */
import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { D2R, E2, R2D, RE, ecef, geodetic, gmst, hermite, sunEcef } from './astro.ts';
import { facing } from './attitude.ts';
import type { Ring } from './geo.ts';
import { CONFIG } from './config.ts';
import { NASA_MODELS, PURPOSES, type Sat } from './catalog.ts';
import { batch, generic, kindOf, nasa, type Kind } from './models.ts';
import { E, clamp, smooth } from './scales.ts';
import { moonAt, sunAt } from './eclipses.ts';
import { airFrag, airVert, auroraFrag, glowFrag, cloudFrag, earthFrag, earthVert, pointFrag, pointVert } from './shaders.ts';
import { Tiles, across, levelFor, toneOf, type Piece } from './tiles.ts';
import { hexLight } from './tone.ts';

const V = THREE.Vector3;
const UP = new V(0, 0, 1); // in the frame of attitude.ts
export const world = (p: ArrayLike<number>, o = new V()) => o.set(p[0] / RE, p[2] / RE, -p[1] / RE);
export const dirOf = (lat: number, lon: number, o = new V()) =>
  o.set(Math.cos(lat * D2R) * Math.cos(lon * D2R), Math.sin(lat * D2R), -Math.cos(lat * D2R) * Math.sin(lon * D2R));
const KINDS: Kind[] = ['comms', 'nav', 'earth', 'station', 'cube', 'flat'],
  CAP = 160;
/** Our own maps have four thousand dots round the world. */
const HAVE = 4096 / 360,
  GRID = 320;
export type Mode = 'orbit' | 'follow' | 'sky';
export interface Pose {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  fov: number;
}
const colour = (h: string) => new THREE.Color().fromArray(hexLight(h));

/** WGS84 ellipsoid mesh with geodetic normals, so textures and borders sit where maps say they do. */
function ellipsoid(w: number, h: number): THREE.BufferGeometry {
  const pos: number[] = [],
    nor: number[] = [],
    uv: number[] = [],
    idx: number[] = [],
    v = new V();
  for (let j = 0; j <= h; j++)
    for (let i = 0; i <= w; i++) {
      const lat = 90 - (j / h) * 180,
        lon = -180 + (i / w) * 360;
      world(ecef(lat, lon), v);
      pos.push(v.x, v.y, v.z);
      dirOf(lat, lon, v);
      nor.push(v.x, v.y, v.z);
      uv.push(i / w, 1 - j / h);
      if (i < w && j < h) {
        const a = j * (w + 1) + i,
          b = a + w + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

export class Globe {
  readonly root = new THREE.Group();
  /** The view in Earth units, kept in step with the real camera. Used for picking and projecting. */
  readonly camera = new THREE.PerspectiveCamera(34, 1, 0.01, 400);
  readonly uSun = { value: new V(1, 0, 0) };
  readonly uC = { value: this.root.position };
  /** The Moon and the Sun in the Earth's own axes and radii, for the Moon's shadow. */
  private uMoon = { value: new THREE.Vector4() };
  private uStar = { value: new V() };
  private shadeAt = NaN;
  sats: Sat[] = [];
  mode: Mode = 'orbit';
  reduced = false;
  selected = -1;
  satPos = new Float64Array(3);
  satVel = new Float64Array(3);
  onChange = () => {};
  px = 1;
  width = 1;
  height = 1;
  dist = 9;

  private earth: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private clouds: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private aurora: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private shadowLine: Line2;
  private glow: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private air: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private borders: THREE.LineSegments | null = null;
  private outline: LineSegments2;
  private hoverLine: LineSegments2;
  private hoverKey = '';
  private hoverA = 0;
  private points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private bufs: THREE.InterleavedBuffer[] = [];
  private frames: { k: number; stride: number; a: Float32Array | null; b: Float32Array | null } = {
    k: 0,
    stride: 1,
    a: null,
    b: null,
  };
  emph = new Float32Array(0);
  emphTo = new Float32Array(0);
  /** Nearby satellites: each kind's pieces share one set of places and wing angles. */
  private inst: { pieces: THREE.InstancedMesh[]; at: THREE.InstancedBufferAttribute; turn: THREE.InstancedBufferAttribute }[] =
    [];
  private nearTick = 0;
  private model: THREE.Group | null = null;
  private modelToken = 0;
  private modelIn = 0;
  modelExact = false;
  private orbit: Line2;
  private trackPast: Line2;
  private trackNext: Line2;
  private plumb: THREE.Line;
  private orbitGmst = 0;
  private marker: THREE.Sprite;
  private markerPos: [number, number] | null = null;
  private focus = 0;
  private focusTo = 0;
  private rangeNow = 0;
  private rangeTo = 0;
  private ground: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private born = 0;
  private land: Tiles;
  private veil: Tiles;
  ready = false;
  /** Set while the clock is jumping: the satellites step aside and come back in the right place. */
  away = false;
  /** Set when the clock is too far from now for the satellites' orbits to mean anything. */
  stale = false;
  /** How much of the satellite layer shows, from 0 far away to 1 close in. */
  fade = 0;
  follow = { yaw: 0.5, pitch: 0.3, d: 0.075, vy: 0, vp: 0, dTo: 0.075 };
  look = { az: 180, el: 38, fov: 78, va: 0, ve: 0 };
  /** Set while a phone is held up as a window: which way it points, as in attitude.ts, and that brought to the screen without the shake. */
  held: {
    to: THREE.Quaternion;
    now: THREE.Quaternion;
    /** degrees added by hand where the compass is off */ trim: number;
  } | null = null;
  /** The ground is only a tint, so what is below the horizon shows, and you can look down at it. */
  clear = false;
  /** The widest view of the sky, in degrees from top to bottom. */
  widest = 100;
  /** The camera shows the real ground, so the drawn one only dims what is behind it. */
  filmed = false;
  private trim = new THREE.Quaternion();
  place: { lat: number; lon: number } | null = null;
  bordersOn = false;

  constructor(
    scene: THREE.Object3D,
    private tex: (u: string, s?: boolean, mono?: boolean) => Promise<THREE.Texture>,
    readonly fine: boolean,
    renderer: THREE.WebGLRenderer,
  ) {
    const px1 = (c: number[]) => {
        const t = new THREE.DataTexture(new Uint8Array(c), 1, 1);
        t.needsUpdate = true;
        return t;
      },
      dark = px1([0, 0, 0, 255]);
    const far = new THREE.DataTexture(
      new Uint16Array([THREE.DataUtils.toHalfFloat(9999)]),
      1,
      1,
      THREE.RedFormat,
      THREE.HalfFloatType,
    );
    far.needsUpdate = true;
    const square = (path: string, ext: string) => (p: Piece) => `${CONFIG.tiles}${path}/${p.z}/${p.r}/${p.c}.${ext}`;
    this.land = new Tiles(renderer, {
      url: square(CONFIG.tilesLand, 'jpeg'),
      worth: (p) => this.hasLand(p),
      mono: false,
      keep: fine ? 40 : 24,
    });
    this.veil = new Tiles(renderer, {
      url: square(CONFIG.tilesCloud, 'jpg'),
      worth: (p) => this.hasCloud(p),
      mono: true,
      keep: fine ? 40 : 24,
    });
    const shared = {
        uSun: this.uSun,
        tCloud: { value: dark as THREE.Texture },
        uCloudRot: { value: 0 },
        uClouds: { value: 0 },
        tToday: { value: dark as THREE.Texture },
        uToday: { value: 0 },
        uMoon: this.uMoon,
        uStar: this.uStar,
      },
      geo = ellipsoid(224, 112);
    this.earth = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        vertexShader: earthVert,
        fragmentShader: earthFrag,
        uniforms: {
          ...shared,
          tDay: { value: dark },
          tPack: { value: dark },
          tLights: { value: dark },
          tNormal: { value: px1([128, 128, 255, 255]) },
          tField: { value: far },
          tTone: { value: dark },
          tLand: this.land.uniforms.tex,
          tLandPage: this.land.uniforms.page,
          uLand: this.land.uniforms.n,
          uPole: { value: new V(0, 1, 0) },
          uL8: { value: 0 },
          uWin: { value: new THREE.Vector4(0, -90, 360, 180) },
          uFocus: { value: 0 },
          uRange: { value: 500 },
          uPlace: { value: 0 },
          uReady: { value: 0 },
        },
      }),
    );
    this.clouds = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        vertexShader: earthVert,
        fragmentShader: cloudFrag,
        uniforms: {
          ...shared,
          uThin: { value: 1 },
          tVeil: this.veil.uniforms.tex,
          tVeilPage: this.veil.uniforms.page,
          uVeil: this.veil.uniforms.n,
        },
        transparent: true,
        depthWrite: false,
      }),
    );
    this.clouds.scale.setScalar(1.0022);
    this.clouds.renderOrder = 1;
    this.air = new THREE.Mesh(
      new THREE.SphereGeometry(1.4, 96, 64),
      new THREE.ShaderMaterial({
        vertexShader: airVert,
        fragmentShader: airFrag,
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uSun: this.uSun, uC: this.uC, uR: { value: E } },
      }),
    );
    this.air.renderOrder = 1;
    this.aurora = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        vertexShader: earthVert,
        fragmentShader: auroraFrag,
        uniforms: { uSun: this.uSun, tChance: { value: dark }, uA: { value: 0 }, uT: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.glow = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        vertexShader: earthVert,
        fragmentShader: glowFrag,
        uniforms: { tGlow: { value: dark }, uA: { value: 0 } },
        transparent: true,
        depthWrite: false,
      }),
    );
    this.glow.scale.setScalar(1.0026); // just over the clouds
    this.glow.renderOrder = 2;
    this.glow.visible = false;
    this.aurora.scale.setScalar(1.017); // some 110 km up
    this.aurora.renderOrder = 2;
    this.aurora.visible = false;
    const lm = (color: THREE.ColorRepresentation, w: number, o: number, vc = true) =>
      new LineMaterial({
        color,
        linewidth: w,
        transparent: true,
        opacity: o,
        vertexColors: vc,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
    this.orbit = new Line2(new LineGeometry(), lm(0xffffff, 1.7, 0.95));
    this.shadowLine = new Line2(new LineGeometry(), lm(0xffb35c, 1.6, 0.7, false));
    this.shadowLine.visible = false;
    this.trackPast = new Line2(new LineGeometry(), lm(0xffffff, 1.3, 0.8));
    this.trackNext = new Line2(new LineGeometry(), lm(0xffffff, 1.7, 0.9));
    this.outline = new LineSegments2(new LineSegmentsGeometry(), lm(0xffffff, 1.5, 0, false));
    {
      const m = this.outline.material as LineMaterial;
      m.color.copy(colour('#c3dbff')).multiplyScalar(0.8);
      m.blending = THREE.NormalBlending;
    }
    this.hoverLine = new LineSegments2(new LineSegmentsGeometry(), lm(0xffffff, 1.3, 0, false));
    {
      const m = this.hoverLine.material as LineMaterial;
      m.color.copy(colour('#c3dbff')).multiplyScalar(0.8);
      m.blending = THREE.NormalBlending;
    }
    for (const l of [this.outline, this.hoverLine]) {
      l.renderOrder = 3;
      l.visible = false;
      l.frustumCulled = false;
    }
    for (const l of [this.orbit, this.trackPast, this.trackNext]) {
      l.visible = false;
      l.frustumCulled = false;
      l.renderOrder = 4;
    }
    this.plumb = new THREE.Line(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6), 3)),
      new THREE.LineBasicMaterial({ color: 0xbcd6ff, transparent: true, opacity: 0.55 }),
    );
    this.plumb.visible = false;
    this.plumb.frustumCulled = false;
    this.plumb.renderOrder = 4;
    this.marker = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: ringTexture(),
        color: new THREE.Color(1.5, 1.5, 1.5),
        transparent: true,
        depthWrite: false,
        sizeAttenuation: false,
      }),
    );
    this.marker.visible = false;
    this.marker.renderOrder = 6;
    this.marker.scale.setScalar(0.028 / E);
    // Ground for the "look up" view: everything below the horizon is quiet earth.
    this.ground = new THREE.Mesh(
      new THREE.SphereGeometry(1, 64, 32),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        uniforms: { uUp: { value: new V(0, 1, 0) }, uSun: this.uSun, uA: { value: 0 }, uSee: { value: 0 }, uFilm: { value: 0 } },
        vertexShader:
          'varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position.z=0.;}',
        fragmentShader:
          'uniform vec3 uUp,uSun;uniform float uA,uSee,uFilm;varying vec3 v;vec3 L(vec3 c){c=pow(max(c,0.),vec3(2.2));return c*(1.05+1.5*exp(-c*14.));}void main(){vec3 d=normalize(v);float e=dot(d,uUp),w=fwidth(e);float g=1.-smoothstep(-w,w,e);float s=dot(uUp,uSun),az=max(dot(normalize(d-uUp*e),normalize(uSun-uUp*s)),0.);float tw=smoothstep(-.32,-.02,s)*(1.-smoothstep(.1,.5,s)*.4);vec3 low=vec3(.022,.034,.058)+vec3(.02,.04,.07)*exp(e*26.);vec3 glow=vec3(.06,.12,.22)*exp(-max(e,0.)*7.)*.75+vec3(.62,.30,.12)*tw*pow(az,3.)*exp(-max(e,0.)*9.)*.6+vec3(.10,.22,.44)*smoothstep(-.1,.4,s)*exp(-max(e,0.)*1.2)*.8;gl_FragColor=vec4(L(mix(glow,low,g))*(1.-uFilm),mix(clamp(max(glow.r,glow.b)*1.9,0.,.90)*(1.-uFilm),1.-.42*uSee,g)*uA);}',
      }),
    );
    this.ground.renderOrder = 8;
    this.ground.visible = false;
    this.ground.frustumCulled = false;
    this.root.add(
      this.earth,
      this.clouds,
      this.air,
      this.glow,
      this.aurora,
      this.shadowLine,
      this.outline,
      this.hoverLine,
      this.orbit,
      this.trackPast,
      this.trackNext,
      this.plumb,
      this.marker,
    );
    scene.add(this.root, this.ground);
  }

  // ---------- loading ----------
  /** Four thousand dots round. Close up, sharpen() fetches more. */
  async loadEarth(): Promise<void> {
    const u = this.earth.material.uniforms;
    const cloud = this.tex('./tex/earth-clouds.jpg', false, true)
      .then((t) => {
        u.tCloud.value = t;
        this.clouds.material.uniforms.tCloud.value = t;
        this.tween((k) => (u.uClouds.value = k), 900);
      })
      .catch(() => {});
    void this.tex('./tex/earth-pack.jpg')
      .then((t) => (u.tPack.value = t))
      .catch(() => {});
    u.tDay.value = await this.tex('./tex/earth-day.webp', true);
    this.ready = true;
    this.tween((k) => (u.uReady.value = k), 900);
    await cloud;
  }
  /** NASA's newest whole day, clouds included: the date it was taken, or '' until it is here. */
  today = '';
  private todayOn = false;
  get showToday(): boolean {
    return this.todayOn;
  }
  set showToday(v: boolean) {
    this.todayOn = v;
    if (this.today) {
      const u = this.earth.material.uniforms,
        a = u.uToday.value as number;
      this.tween((k) => {
        u.uToday.value = this.clouds.material.uniforms.uToday.value = a + (+v - a) * k;
      }, 700);
    }
  }
  async loadToday(url: string, date: string): Promise<void> {
    const t = await this.tex(url, true),
      u = this.earth.material.uniforms,
      c = this.clouds.material.uniforms,
      old = u.tToday.value as THREE.Texture,
      had = !!this.today;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    u.tToday.value = c.tToday.value = t;
    if (had) old.dispose();
    this.today = date;
    if (!had) this.showToday = this.todayOn;
  }
  /** Hills and city lights, once everything else is in. The first maps stay if these don't come. */
  async loadFine(): Promise<void> {
    const u = this.earth.material.uniforms;
    void this.tex('./tex/earth-normal.webp')
      .then((t) => (u.tNormal.value = t))
      .catch(() => {});
    if (!this.fine) return;
    await this.tex('./tex/earth-lights-8k.webp', false, true)
      .then((t) => {
        u.tLights.value = t;
        this.tween((k) => (u.uL8.value = k), 600);
      })
      .catch(() => {});
  }
  // ---------- sharper squares, close up ----------
  /** Which parts of a map have anything in them, a little over a degree at a time. */
  private grid(t: THREE.Texture, channel: number): Uint8Array {
    const c = new OffscreenCanvas(GRID, GRID / 2),
      x = c.getContext('2d', { willReadFrequently: true })!,
      out = new Uint8Array((GRID * GRID) / 2);
    x.imageSmoothingQuality = 'high';
    x.scale(1, -1); // the maps are held upside down
    x.drawImage(t.image as ImageBitmap, 0, -GRID / 2, GRID, GRID / 2);
    const d = x.getImageData(0, 0, GRID, GRID / 2).data;
    for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + channel];
    return out;
  }
  private any(g: Uint8Array | null, p: Piece, over: number): boolean {
    if (!g) return false;
    const w = GRID / across(p.z);
    for (let y = Math.floor(p.r * w); y < (p.r + 1) * w; y++)
      for (let x = Math.floor(p.c * w); x < (p.c + 1) * w; x++) if (g[y * GRID + x] > over) return true;
    return false;
  }
  private landGrid: Uint8Array | null = null;
  private cloudGrid: Uint8Array | null = null;
  private hasLand = (p: Piece) => this.any(this.landGrid, p, 3);
  private hasCloud = (p: Piece) => this.any(this.cloudGrid, p, 14);
  private toning = false;
  /** NASA's land is darker and redder than ours, by a different amount in each region. This works out how much, from its smallest map. */
  private async tone(): Promise<void> {
    const u = this.earth.material.uniforms,
      day = u.tDay.value.image as ImageBitmap,
      w = 512,
      h = 256,
      dots = (draw: (x: OffscreenCanvasRenderingContext2D) => void) => {
        const x = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
        x.imageSmoothingQuality = 'high';
        draw(x);
        return x.getImageData(0, 0, w, h).data;
      },
      flat = await Promise.all(
        [0, 1].map(async (c) => {
          const r = await fetch(`${CONFIG.tiles}${CONFIG.tilesLand}/0/0/${c}.jpeg`);
          if (!r.ok) throw new Error('tone');
          return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none' });
        }),
      ),
      ours = dots((x) => x.drawImage(day, 0, 0, w, h)),
      theirs = dots((x) => {
        // the whole world is 640 by 320 dots at this level, over two squares
        x.translate(0, h);
        x.scale(w / 640, -h / 320);
        flat.forEach((b, i) => x.drawImage(b, i * 512, 0));
      });
    const t = new THREE.DataTexture(
      Uint16Array.from(toneOf(ours, theirs, w, h), THREE.DataUtils.toHalfFloat),
      w / 4,
      h / 4,
      THREE.RGBAFormat,
      THREE.HalfFloatType,
    );
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.wrapS = THREE.RepeatWrapping;
    t.needsUpdate = true;
    u.tTone.value = t;
    this.toned = true;
  }
  private toned = false;
  private lookAgain = 0;
  /** Asks for the squares in view, once the map we already have stops looking sharp. */
  private sharpen(now: number, sunE: THREE.Vector3): void {
    this.land.step(now);
    this.veil.step(now);
    if (now < this.lookAgain) return;
    this.lookAgain = now + 160;
    const u = this.earth.material.uniforms,
      cam = this.camera,
      dot = (this.height * this.px) / (2 * Math.tan((cam.fov * D2R) / 2)),
      off = this.mode === 'sky' || u.uToday.value > 0.5 || !u.uReady.value || (navigator as any).connection?.saveData;
    const spots: { d: number; lat: number; lon: number }[] = [];
    if (!off && cam.position.length() < 4)
      for (let j = 0; j <= 14; j++)
        for (let i = 0; i <= 16; i++) {
          const g = this.ground2((i / 16) * this.width, (j / 14) * this.height);
          if (!g) continue;
          const p = dirOf(g.lat, g.lon);
          const d = p.distanceTo(cam.position),
            facing = (p.dot(cam.position) - 1) / d;
          // neither the night side nor the far edge would show the difference
          if (p.dot(sunE) > -0.1 && facing > 0.2) spots.push({ d, lat: g.lat, lon: g.lon });
        }
    spots.sort((a, b) => a.d - b.d);
    const near = spots.length ? (dot * D2R) / spots[0].d : 0,
      z = levelFor(near, HAVE, 7),
      k = smooth(HAVE * 1.4, HAVE * 2.2, near);
    this.land.uniforms.n.value.z = this.toned ? k : 0;
    this.veil.uniforms.n.value.z = k;
    if (z && !this.toning) {
      this.toning = true;
      this.landGrid = this.grid(u.tPack.value, 1);
      this.cloudGrid = this.grid(u.tCloud.value, 0);
      this.tone().catch(() => setTimeout(() => (this.toning = false), 30000));
    }
    const turn = u.uCloudRot.value * 360;
    const used = this.land.want(
      z,
      spots.map((s) => [s.lat, s.lon]),
      now,
    );
    this.veil.want(
      used && Math.max(4, used - 1), // clouds are soft, and their squares are the heaviest
      spots.map((s) => [s.lat, s.lon + turn]),
      now,
    );
  }
  setBorders(arcs: number[][][]): void {
    const p: number[] = [],
      v = new V();
    for (const a of arcs)
      for (let i = 0; i + 1 < a.length; i++) {
        if (Math.abs(a[i][0]) > 179.99 && Math.abs(a[i + 1][0]) > 179.99) continue;
        if (a[i][1] < -89.9) continue;
        for (const q of [a[i], a[i + 1]]) {
          world(ecef(q[1], q[0], 2.5), v);
          p.push(v.x, v.y, v.z);
        }
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    const c = [0.6, 0.72, 0.95];
    this.borders = new THREE.LineSegments(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { uA: { value: 0 }, uC: this.uC },
        vertexShader:
          'uniform vec3 uC;varying float f;void main(){vec4 w=modelMatrix*vec4(position,1.);f=dot(normalize(w.xyz-uC),normalize(cameraPosition-w.xyz));gl_Position=projectionMatrix*viewMatrix*w;}',
        fragmentShader: `uniform float uA;varying float f;void main(){gl_FragColor=vec4(${c.map((k) => k.toFixed(4)).join(',')},uA*smoothstep(.02,.45,f));}`,
      }),
    );
    this.borders.renderOrder = 2;
    this.borders.visible = false;
    this.root.add(this.borders);
  }

  setSats(sats: Sat[]): void {
    this.sats = sats;
    const n = sats.length,
      g = new THREE.BufferGeometry();
    this.born = 0;
    this.bufs = [0, 1].map(() => {
      const b = new THREE.InterleavedBuffer(new Float32Array(n * 6), 6);
      b.setUsage(THREE.DynamicDrawUsage);
      return b;
    });
    this.emph = new Float32Array(n);
    this.emphTo = new Float32Array(n).fill(1);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.bufs.forEach((b, k) => {
      g.setAttribute('p' + k, new THREE.InterleavedBufferAttribute(b, 3, 0));
      g.setAttribute('v' + k, new THREE.InterleavedBufferAttribute(b, 3, 3));
    });
    g.setAttribute(
      'aP',
      new THREE.BufferAttribute(
        Float32Array.from(sats, (s) => s.purpose),
        1,
      ),
    );
    const e = new THREE.BufferAttribute(this.emph, 1);
    e.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aE', e);
    if (this.points) {
      this.root.remove(this.points);
      this.points.geometry.dispose();
      this.points.material.dispose();
    }
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        vertexShader: pointVert,
        fragmentShader: pointFrag,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uS: { value: 0 },
          uH: { value: 120 },
          uPx: { value: this.px },
          uFade: { value: 0 },
          uSky: { value: 0 },
          uInv: { value: 1 / E },
          uPal: {
            value: PURPOSES.map((p) => {
              const c = new THREE.Color(p.color).lerp(new THREE.Color(1, 1, 1), 0.1);
              return new V(...hexLight('#' + c.getHexString()));
            }),
          },
        },
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.root.add(this.points);
  }
  /** Hand over the two states that bracket the current time. */
  setFrames(k: number, stride: number, a: Float32Array, b: Float32Array): void {
    this.frames = { k, stride, a, b };
    this.bufs[0].array.set(a);
    this.bufs[1].array.set(b);
    this.bufs[0].needsUpdate = this.bufs[1].needsUpdate = true;
  }
  get bracket() {
    return this.frames;
  }
  /** Earth-fixed position (km) of one satellite from the current states. */
  at(i: number, ms: number, out: Float64Array | number[]): boolean {
    const { a, b, k, stride } = this.frames;
    if (!a || !b) return false;
    const j = i * 6;
    if (!a[j] || !b[j]) return false;
    hermite(a, j, b, j, (ms / 120000 - k) / stride, 120 * stride, out);
    return true;
  }

  // ---------- focus ----------
  setField(
    m: { w: number; h: number; lon0: number; span: number; lat0: number; lat1: number; data: Float32Array },
    place: boolean,
  ): void {
    const u = this.earth.material.uniforms,
      h = new Uint16Array(m.data.length);
    for (let i = 0; i < h.length; i++) h[i] = THREE.DataUtils.toHalfFloat(clamp(m.data[i], -9000, 20000));
    const t = new THREE.DataTexture(h, m.w, m.h, THREE.RedFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    if (m.span >= 360) t.wrapS = THREE.RepeatWrapping;
    t.needsUpdate = true;
    const old = u.tField.value as THREE.Texture;
    u.tField.value = t;
    if ((old.image as any).width > 1) old.dispose();
    u.uWin.value.set(m.lon0, m.lat0, m.span, m.lat1 - m.lat0);
    u.uPlace.value = place ? 1 : 0;
    this.focus = 0;
    this.focusTo = 1;
  }
  setRange(km: number, now = false): void {
    this.rangeTo = km;
    if (now) this.rangeNow = km;
  }
  private hasOutline = false;
  setOutline(rings: Ring[] | null): void {
    this.hasOutline = !!rings;
    if (!rings) {
      this.focusTo = 0;
      return;
    }
    this.outline.geometry.dispose();
    this.outline.geometry = lineOf(rings);
  }
  /** The line along which an eclipse is seen best, or none. */
  setShadowLine(points: [lat: number, lon: number][]): void {
    const l = this.shadowLine;
    l.visible = points.length > 1;
    if (!l.visible) return;
    l.geometry.dispose();
    l.geometry = new LineGeometry().setPositions(points.flatMap(([a, o]) => world(ecef(a, o, 12)).toArray()));
  }
  /** Whether the northern and southern lights are drawn, once their picture is here. */
  showAurora = false;
  /** Their chance for each degree, as in aurora.ts. */
  setAurora(chance: Uint8Array<ArrayBuffer>): void {
    const t = new THREE.DataTexture(chance, 360, 181, THREE.RedFormat),
      u = this.aurora.material.uniforms.tChance;
    t.wrapS = THREE.RepeatWrapping;
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    if (this.hasAurora) (u.value as THREE.Texture).dispose();
    this.hasAurora = true;
    u.value = t;
  }
  hasAurora = false;
  /** Whether the glow of towns is drawn, once its map is here. */
  showGlow = false;
  hasGlow = false;
  setGlow(map: ImageBitmap): void {
    const t = new THREE.Texture(map);
    t.flipY = false;
    t.format = THREE.RedFormat;
    t.wrapS = THREE.RepeatWrapping;
    t.needsUpdate = true;
    this.glow.material.uniforms.tGlow.value = t;
    this.hasGlow = true;
  }
  /** Tell the ground where the Moon is while its shadow may be on it. */
  private shade(ms: number): void {
    if (Math.abs(ms - this.shadeAt) < 900) return;
    this.shadeAt = ms;
    const m = moonAt(ms),
      s = sunAt(ms),
      apart = Math.acos((m[0] * s[0] + m[1] * s[1] + m[2] * s[2]) / Math.hypot(...m) / Math.hypot(...s));
    this.uMoon.value.w = +(apart < 0.03); // no further apart than that can it touch the Earth
    if (!this.uMoon.value.w) return;
    const v = world(m, new V());
    this.uMoon.value.set(v.x, v.y, v.z, 1);
    world(s, this.uStar.value);
  }
  setMarker(lat?: number, lon?: number): void {
    this.markerPos = lat === undefined ? null : [lat, lon!];
    this.marker.visible = !!this.markerPos;
    if (this.markerPos) world(ecef(lat!, lon!, 6), this.marker.position);
  }

  // ---------- selection ----------
  select(i: number, nasaName?: string): void {
    this.selected = i;
    const token = ++this.modelToken;
    if (this.model) {
      this.root.remove(this.model);
      this.model = null;
    }
    this.orbit.visible = this.trackPast.visible = this.trackNext.visible = this.plumb.visible = false;
    this.modelExact = false;
    if (i < 0) return;
    const put = (g: THREE.Group, exact: boolean) => {
      if (token !== this.modelToken) return;
      if (this.model) this.root.remove(this.model);
      this.model = g;
      this.modelExact = exact;
      this.modelIn = 0;
      g.traverse((o) => {
        o.renderOrder = 6;
      });
      this.root.add(g);
      this.onChange();
    };
    if (nasaName)
      nasa(nasaName)
        .then((g) => put(g, true))
        .catch(() => put(generic(kindOf(this.sats[i])), false));
    else put(generic(kindOf(this.sats[i])), false);
  }
  /** Orbit ring (fixed in space, drawn at the current sidereal angle) and ground track. Points run one lap back to one lap ahead. */
  setPaths(ring: Float64Array, ringGmst: number, past: number[], next: number[]): void {
    const build = (l: Line2, pts: ArrayLike<number>, col: (f: number) => number, tint: [number, number, number]) => {
      const n = pts.length / 3;
      if (n < 2) {
        l.visible = false;
        return;
      }
      const p = new Float32Array(n * 3),
        c = new Float32Array(n * 3),
        v = new V();
      for (let k = 0; k < n; k++) {
        world([pts[3 * k], pts[3 * k + 1], pts[3 * k + 2]], v);
        p.set([v.x, v.y, v.z], 3 * k);
        const a = col(k / (n - 1));
        c.set([tint[0] * a, tint[1] * a, tint[2] * a], 3 * k);
      }
      const g = new LineGeometry();
      g.setPositions(p);
      g.setColors(c);
      l.geometry.dispose();
      l.geometry = g;
      l.visible = true;
    };
    build(this.orbit, ring, (f) => (f < 0.5 ? 0.05 + 0.32 * (f * 2) ** 2 : 0.95 - 0.62 * (f - 0.5) * 2), [0.42, 0.78, 1.7]);
    build(this.trackPast, past, (f) => 0.02 + 0.3 * f * f, [0.55, 0.9, 1.7]);
    build(this.trackNext, next, (f) => 0.72 - 0.5 * f, [0.55, 0.9, 1.7]);
    this.orbitGmst = ringGmst;
    this.plumb.visible = true;
  }

  /** The country under the pointer, outlined faintly so it is clear a tap will pick it. */
  setHover(key: string, rings: Ring[] | null): void {
    if (key === this.hoverKey) return;
    this.hoverKey = key;
    if (!rings) return;
    this.hoverLine.geometry.dispose();
    this.hoverLine.geometry = lineOf(rings);
    this.hoverA = 0;
  }

  // ---------- poses close to the Earth ----------
  /** Where the camera sits when following a satellite or looking up from the ground, in Earth units. */
  pose(): Pose | null {
    const pos = new V(),
      m = new THREE.Matrix4(),
      q = new THREE.Quaternion();
    if (this.mode === 'follow') {
      const S = world(this.satPos),
        r = S.clone().normalize(),
        v = new V(this.satVel[0], this.satVel[2], -this.satVel[1]);
      if (v.lengthSq() < 0.05) v.set(-S.z, 0, S.x);
      v.addScaledVector(r, -v.dot(r)).normalize();
      const n = new V().crossVectors(v, r),
        f = this.follow,
        cp = Math.cos(f.pitch);
      pos
        .copy(S)
        .addScaledVector(v, -Math.cos(f.yaw) * cp * f.d)
        .addScaledVector(n, Math.sin(f.yaw) * cp * f.d)
        .addScaledVector(r, Math.sin(f.pitch) * f.d);
      if (pos.length() < 1.004) pos.setLength(1.004);
      m.lookAt(pos, S, r);
      q.setFromRotationMatrix(m);
      return { pos, quat: q, fov: 34 };
    }
    if (this.mode === 'sky' && this.place) {
      const { lat, lon } = this.place;
      world(ecef(lat, lon, 0.4), pos);
      const [e, nn, u] = this.axes();
      if (this.held) {
        this.level(q).multiply(this.held.now);
        return { pos, quat: q, fov: this.look.fov };
      }
      const az = this.look.az * D2R,
        el = this.look.el * D2R;
      const d = new V()
        .addScaledVector(nn, Math.cos(az) * Math.cos(el))
        .addScaledVector(e, Math.sin(az) * Math.cos(el))
        .addScaledVector(u, Math.sin(el));
      const upv = this.look.el > 89 ? nn.clone().multiplyScalar(-Math.cos(az)).addScaledVector(e, -Math.sin(az)) : u;
      m.lookAt(new V(), d, upv);
      q.setFromRotationMatrix(m);
      return { pos, quat: q, fov: this.look.fov };
    }
    return null;
  }
  /** East, north and up at the place on the ground, in the Earth's own axes. */
  axes(): [THREE.Vector3, THREE.Vector3, THREE.Vector3] {
    const { lat, lon } = this.place!,
      u = dirOf(lat, lon),
      e = new V(-Math.sin(lon * D2R), 0, -Math.cos(lon * D2R));
    return [e, new V().crossVectors(u, e), u];
  }
  /** Turns directions as attitude.ts counts them, from the place on the ground, into the Earth's own. */
  level(out = new THREE.Quaternion()): THREE.Quaternion {
    return out.setFromRotationMatrix(new THREE.Matrix4().makeBasis(...this.axes()));
  }
  /** The lowest and highest the sky view can look. */
  get tilts(): [number, number] {
    return this.clear ? [-89, 89] : [-8, 90];
  }
  startFollow(): void {
    const r = Math.hypot(...this.satPos) / RE,
      dip = Math.acos(clamp(1 / r, 0, 1));
    this.follow = { yaw: 0.55, pitch: clamp(dip * 0.72, 0.16, 1.15), d: 0.074, vy: 0, vp: 0, dTo: 0.074 };
  }
  resize(w: number, h: number, dpr: number): void {
    this.width = w;
    this.height = h;
    this.px = dpr;
    if (this.points) this.points.material.uniforms.uPx.value = dpr;
  }
  private tweens: { f: (k: number) => void; t0: number; ms: number }[] = [];
  tween(f: (k: number) => void, ms: number): void {
    this.tweens.push({ f, t0: performance.now(), ms: this.reduced ? 1 : ms });
  }

  /** Called once the camera is settled for this frame. `sun` is the direction to the Sun in scene axes; `steady` is false while the view is changing mode. */
  update(
    ms: number,
    dt: number,
    now: number,
    sun: THREE.Vector3,
    steady: boolean,
    hemi: THREE.HemisphereLight,
    scene: THREE.Scene,
  ): void {
    this.tweens = this.tweens.filter((t) => {
      const k = clamp((now - t.t0) / t.ms, 0, 1); // a fade can be asked for just after this frame's own time
      t.f(1 - (1 - k) ** 3);
      return k < 1;
    });
    const kd = 1 - Math.exp(-dt * 9),
      decay = Math.exp(-dt * 3.4),
      f = this.follow,
      L = this.look,
      u = this.earth.material.uniforms,
      qe = this.root.quaternion,
      cam = this.camera;
    f.yaw += f.vy * dt * 0.017;
    f.pitch = clamp(f.pitch + f.vp * dt * 0.02, -1.2, 1.5);
    f.vy *= decay;
    f.vp *= decay;
    f.d += (f.dTo - f.d) * kd;
    if (this.held) {
      const { to, now: q, trim } = this.held,
        aim = this.trim.setFromAxisAngle(UP, -trim * D2R).multiply(to);
      // quick to follow a real turn, slow to follow a shaking hand
      q.slerp(aim, 1 - Math.exp(-dt * (5 + 5 * Math.min(6, q.angleTo(aim) * R2D))));
      Object.assign(L, facing(q));
    }
    L.az = (L.az + L.va * dt + 360) % 360;
    L.el = clamp(L.el + L.ve * dt, ...this.tilts);
    L.va *= decay;
    L.ve *= decay;
    this.uSun.value.copy(sun);
    this.shade(ms);
    const au = this.aurora.material.uniforms;
    // NOAA's picture is of the present, so it goes when the clock does
    au.uA.value +=
      ((this.showAurora && this.hasAurora && Math.abs(ms - Date.now()) < 36e5 ? 1 : 0) - au.uA.value) * (1 - Math.exp(-dt * 4));
    au.uT.value = (now / 1000) % 6283;
    (u.uPole.value as THREE.Vector3).set(0, 1, 0).applyQuaternion(qe);
    u.uCloudRot.value = ((ms / 86400000) * 0.02) % 1;
    this.orbit.rotation.y = -(gmst(ms) - this.orbitGmst);
    const su = sunEcef(ms),
      sunE = new V(su[0], su[2], -su[1]);
    this.sharpen(now, sunE);

    const inSky = this.mode === 'sky',
      closeUp = 1 - smooth(9, 30, this.dist);
    this.focus += (this.focusTo - this.focus) * (1 - Math.exp(-dt * 5));
    this.rangeNow += (this.rangeTo - this.rangeNow) * (1 - Math.exp(-dt * 10));
    u.uFocus.value = this.focus * closeUp;
    u.uRange.value = this.rangeNow;
    (this.outline.material as LineMaterial).opacity = this.focus * closeUp * 0.95;
    this.born =
      this.away || this.stale ? Math.max(0, this.born - dt * 5) : Math.min(1, this.born + (this.frames.a ? dt * 1.1 : 0));
    this.fade = this.born * (1 - smooth(14, 30, this.dist));
    if (this.points) {
      const e = this.emph,
        t = this.emphTo,
        k = this.reduced ? 1 : 1 - Math.exp(-dt * 8);
      let ch = false;
      for (let i = 0; i < e.length; i++) {
        const d = t[i] - e[i];
        if (d) {
          e[i] = Math.abs(d) < 0.01 ? t[i] : e[i] + d * k;
          ch = true;
        }
      }
      if (ch) (this.points.geometry.attributes.aE as THREE.BufferAttribute).needsUpdate = true;
      const q = this.points.material.uniforms,
        fr = this.frames;
      q.uS.value = clamp((ms / 120000 - fr.k) / fr.stride, -0.4, 1.4);
      q.uH.value = 120 * fr.stride;
      q.uFade.value = fr.a ? this.fade * (1 - this.glow.material.uniforms.uA.value) : 0;
      const wide =
        this.mode === 'orbit'
          ? clamp(this.height / (2 * Math.tan((cam.fov * D2R) / 2)) / Math.max(0.6, this.dist) / 330, 0.6, 1)
          : 1;
      q.uPx.value = this.px * wide;
      this.points.visible = this.fade > 0.003;
      q.uSky.value += ((inSky ? 1 : 0) - q.uSky.value) * (1 - Math.exp(-dt * 6));
    }

    // looking up: the ground takes over from the globe
    const gu = this.ground.material.uniforms;
    gu.uA.value += ((inSky ? 1 : 0) - gu.uA.value) * (1 - Math.exp(-dt * 7));
    gu.uSee.value = this.clear ? 1 : 0;
    gu.uFilm.value += ((this.filmed ? 1 : 0) - gu.uFilm.value) * (1 - Math.exp(-dt * 5));
    this.ground.visible = gu.uA.value > 0.01;
    if (this.place) dirOf(this.place.lat, this.place.lon, gu.uUp.value).applyQuaternion(qe);
    const show = !(inSky && steady);
    this.earth.visible = this.air.visible = this.clouds.visible = show;
    this.aurora.visible = show && au.uA.value > 0.01;
    const gl = this.glow.material.uniforms.uA;
    gl.value += ((this.showGlow && this.hasGlow ? 1 : 0) - gl.value) * (1 - Math.exp(-dt * 4));
    this.glow.visible = show && gl.value > 0.01;
    if (this.markerPos) this.marker.visible = show && this.dist < 24;
    this.outline.visible = show && this.focus * closeUp > 0.02 && u.uPlace.value < 0.5 && this.hasOutline;
    this.clouds.material.uniforms.uThin.value = 1 - 0.55 * smooth(1.55, 1.12, cam.position.length());
    const h = this.hoverA + ((this.hoverKey ? 0.5 : 0) - this.hoverA) * (1 - Math.exp(-dt * 9));
    this.hoverA = h;
    (this.hoverLine.material as LineMaterial).opacity = h;
    this.hoverLine.visible = show && h > 0.01;
    if (this.borders) {
      const m = (this.borders.material as THREE.ShaderMaterial).uniforms.uA,
        want = this.mode === 'follow' ? 0 : (this.bordersOn ? 0.17 : 0.24 * smooth(2.7, 1.8, this.dist)) * closeUp;
      m.value += (want - m.value) * (1 - Math.exp(-dt * 5));
      this.borders.visible = show && m.value > 0.004;
    }

    // selected spacecraft
    if (this.selected >= 0 && this.model) {
      const S = world(this.satPos),
        dcam = S.distanceTo(cam.position);
      this.modelIn = Math.min(1, this.modelIn + dt * 2.4);
      const size = this.mode === 'follow' ? 0.0118 : clamp(dcam * 0.032, 0.006, 0.12),
        s = size * (0.6 + 0.4 * (1 - (1 - this.modelIn) ** 3));
      this.model.position.copy(S);
      this.model.scale.setScalar(s);
      this.orient(this.model, S, sunE);
      this.model.visible = !inSky && this.fade > 0.3;
      const pl = this.plumb.geometry.attributes.position as THREE.BufferAttribute,
        gd = S.clone().setLength(1.001);
      pl.setXYZ(0, S.x, S.y, S.z);
      pl.setXYZ(1, gd.x, gd.y, gd.z);
      pl.needsUpdate = true;
      this.plumb.visible = this.orbit.visible && !inSky;
      scene.environmentRotation.setFromRotationMatrix(
        new THREE.Matrix4().makeRotationFromQuaternion(qe.clone().multiply(this.model.quaternion)),
      );
      hemi.position.copy(S).normalize().applyQuaternion(qe);
    } else {
      // the blue light of the Earth comes from below, wherever the camera is
      const r = cam.position.clone().normalize(),
        z = new V(-r.z, 0, r.x);
      if (z.lengthSq() < 1e-6) z.set(1, 0, 0);
      z.normalize();
      if (this.dist > 3) scene.environmentRotation.set(0, 0, 0);
      else
        scene.environmentRotation.setFromRotationMatrix(
          new THREE.Matrix4()
            .makeRotationFromQuaternion(qe)
            .multiply(new THREE.Matrix4().makeBasis(new V().crossVectors(r, z), r, z)),
        );
      hemi.position.copy(cam.position).normalize().applyQuaternion(qe);
    }

    if (now - this.nearTick > 120) {
      this.nearTick = now;
      this.pickNear(ms);
    }
    this.placeNear(ms, sunE);
  }

  private orient(o: THREE.Object3D, S: THREE.Vector3, sun: THREE.Vector3): void {
    const r = S.clone().normalize(),
      v = new V(this.satVel[0], this.satVel[2], -this.satVel[1]);
    if (v.lengthSq() < 0.05) v.set(-S.z, 0, S.x);
    v.addScaledVector(r, -v.dot(r)).normalize();
    const x = new V().crossVectors(r, v);
    o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, r, v));
    // Turn the wings about their long axis until they face the Sun.
    const a = Math.atan2(-sun.dot(r), sun.dot(v));
    o.traverse((c) => {
      if (c.name === 'wing') c.rotation.x = c.parent?.name === 'fixed' ? 0 : a;
    });
  }

  // ---------- nearby satellites ----------
  private nearSet: { i: number; k: number }[] = [];
  showSats = true;
  showNear = true;
  /** How many get a model rather than a dot. */ nearMost = CAP;
  /** NASA's own models of those that have one, fetched when they come close. Null while loading. */
  private exact = new Map<number, THREE.Group | null>();
  /** Build the models ahead of time, one kind at a time, so nothing stalls when the first satellite comes close. */
  readyNear(): void {
    if (this.inst.length >= KINDS.length) return;
    const at = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 16), 16),
      turn = new THREE.InstancedBufferAttribute(new Float32Array(CAP), 1);
    at.setUsage(THREE.DynamicDrawUsage);
    turn.setUsage(THREE.DynamicDrawUsage);
    this.inst.push({
      at,
      turn,
      pieces: batch(KINDS[this.inst.length]).map(({ geometry, material }) => {
        geometry.setAttribute('aTurn', turn);
        const m = new THREE.InstancedMesh(geometry, material, CAP);
        m.instanceMatrix = at;
        m.count = 0;
        m.frustumCulled = false;
        m.renderOrder = 5;
        this.root.add(m);
        return m;
      }),
    });
  }
  private pickNear(ms: number): void {
    this.nearSet = [];
    const want = new Set<number>();
    if (
      this.points &&
      this.showNear &&
      !this.showGlow &&
      this.mode !== 'sky' &&
      (this.mode !== 'orbit' || this.dist <= 1.95) &&
      this.fade >= 0.6
    ) {
      while (this.inst.length < KINDS.length) this.readyNear();
      const p = [0, 0, 0],
        v = new V(),
        c = this.camera.position,
        best: [number, number][] = [],
        lim = this.mode === 'follow' ? 0.5 : 0.62;
      for (let i = 0; i < this.sats.length; i++) {
        if (this.emphTo[i] < 0.5 || (i === this.selected && this.model) || !this.at(i, ms, p)) continue;
        const d = world(p, v).distanceTo(c);
        if (d < lim) best.push([d, i]);
      }
      best.sort((a, b) => a[0] - b[0]);
      this.nearSet = best.slice(0, this.nearMost).map(([, i]) => ({ i, k: KINDS.indexOf(kindOf(this.sats[i])) }));
      for (const [d, i] of best) {
        if (d > 0.45 || want.size >= (this.fine ? 4 : 2)) break;
        if (NASA_MODELS[this.sats[i].id]) want.add(i);
      }
    }
    for (const [i, g] of this.exact)
      if (!want.has(i)) {
        if (g) this.root.remove(g);
        this.exact.delete(i);
      }
    for (const i of want)
      if (!this.exact.has(i)) {
        this.exact.set(i, null);
        nasa(NASA_MODELS[this.sats[i].id])
          .then((g) => {
            if (this.exact.get(i) !== null) return;
            g.traverse((o) => {
              o.renderOrder = 5;
            });
            this.exact.set(i, g);
            this.root.add(g);
          })
          .catch(() => {});
      }
  }
  private placeNear(ms: number, sun: THREE.Vector3): void {
    const cnt = this.inst.map(() => 0),
      p = [0, 0, 0],
      q = [0, 0, 0],
      S = new V(),
      T = new V(),
      m = new THREE.Matrix4(),
      x = new V(),
      r = new V(),
      v = new V();
    for (const { i, k } of this.nearSet) {
      if ((i === this.selected && this.model) || !this.at(i, ms, p) || !this.at(i, ms + 500, q)) {
        const g = this.exact.get(i);
        if (g) g.visible = false;
        continue;
      }
      world(p, S);
      world(q, T);
      r.copy(S).normalize();
      v.copy(T).sub(S).addScaledVector(r, -v.dot(r)).normalize();
      x.crossVectors(r, v);
      // The nearer, the larger on screen, up to the size of a chosen one.
      const d = S.distanceTo(this.camera.position),
        s = d * (0.021 + 0.012 * smooth(0.36, 0.08, d)) * clamp((0.62 - d) * 9, 0, 1),
        g = this.exact.get(i);
      m.makeBasis(x, r, v);
      if (g) {
        g.visible = true;
        g.quaternion.setFromRotationMatrix(m);
        g.position.copy(S);
        g.scale.setScalar(s * 1.15);
        continue;
      }
      const n = this.inst[k];
      m.scale(new V(s, s, s)).setPosition(S);
      m.toArray(n.at.array, 16 * cnt[k]);
      n.turn.array[cnt[k]++] = Math.atan2(-sun.dot(r), sun.dot(v));
    }
    this.inst.forEach((n, k) => {
      for (const b of n.pieces) {
        b.count = cnt[k];
        b.visible = cnt[k] > 0;
      }
      if (cnt[k]) n.at.needsUpdate = n.turn.needsUpdate = true;
    });
  }

  // ---------- picking ----------
  /** Screen position of a world point, or null if hidden. */
  project(p: THREE.Vector3): { x: number; y: number } | null {
    const v = p.clone().project(this.camera);
    if (v.z > 1 || v.z < -1) return null;
    if (this.mode === 'sky') {
      if (this.place && p.clone().sub(this.camera.position).normalize().dot(dirOf(this.place.lat, this.place.lon)) < 0)
        return null;
    } else {
      const o = this.camera.position,
        d = p.clone().sub(o),
        L = d.length();
      d.normalize();
      const b = o.dot(d),
        c = o.lengthSq() - 0.997,
        h = b * b - c;
      if (h > 0 && -b - Math.sqrt(h) > 0 && -b - Math.sqrt(h) < L - 0.004) return null;
    }
    return { x: ((v.x + 1) / 2) * this.width, y: ((1 - v.y) / 2) * this.height };
  }
  /** Nearest satellite to a point, and how many share the space around it. */
  crowd = 0;
  pick(x: number, y: number, r: number, ms: number): number {
    this.crowd = 0;
    if (!this.points || this.fade < 0.4) return -1;
    const p = [0, 0, 0],
      v = new V(),
      m = new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse),
      nx = (x / this.width) * 2 - 1,
      ny = 1 - (y / this.height) * 2,
      rx = (r / this.width) * 2,
      ry = (r / this.height) * 2;
    let best = -1,
      bd = 1;
    for (let i = 0; i < this.sats.length; i++) {
      if (this.emphTo[i] < 0.5 || !this.at(i, ms, p)) continue;
      world(p, v).applyMatrix4(m);
      if (v.z > 1) continue;
      const dx = (v.x - nx) / rx,
        dy = (v.y - ny) / ry,
        d = dx * dx + dy * dy - (this.emphTo[i] - 1) * 0.12;
      if (dx * dx + dy * dy < 1 && (d < bd || this.crowd < 3) && this.project(world(p, new V()))) {
        this.crowd++;
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
    }
    return best;
  }
  /** Latitude and longitude under a screen point. */
  ground2(x: number, y: number): { lat: number; lon: number } | null {
    const d = new V((x / this.width) * 2 - 1, 1 - (y / this.height) * 2, 0.5)
        .unproject(this.camera)
        .sub(this.camera.position)
        .normalize(),
      o = this.camera.position,
      k = 1 / (1 - E2);
    const a = d.x * d.x + d.z * d.z + d.y * d.y * k,
      b = o.x * d.x + o.z * d.z + o.y * d.y * k,
      c = o.x * o.x + o.z * o.z + o.y * o.y * k - 1,
      h = b * b - a * c;
    if (h < 0) return null;
    const t = (-b - Math.sqrt(h)) / a;
    if (t < 0) return null;
    const p = o.clone().addScaledVector(d, t),
      g = geodetic(p.x * RE, -p.z * RE, p.y * RE);
    return { lat: g[0] * R2D, lon: g[1] * R2D };
  }
}

function lineOf(rings: Ring[]): LineSegmentsGeometry {
  const p: number[] = [],
    v = new V();
  for (const r of rings)
    for (let i = 0; i + 3 < r.length; i += 2) {
      if ((Math.abs(r[i]) > 179.99 && Math.abs(r[i + 2]) > 179.99) || (r[i + 1] < -89.9 && r[i + 3] < -89.9)) continue;
      for (const o of [0, 2]) {
        world(ecef(r[i + 1 + o], r[i + o], 4), v);
        p.push(v.x, v.y, v.z);
      }
    }
  const g = new LineSegmentsGeometry();
  g.setPositions(p);
  return g;
}
function ringTexture(): THREE.Texture {
  const e = document.createElement('canvas');
  e.width = e.height = 96;
  const c = e.getContext('2d')!;
  c.strokeStyle = '#cfe2ff';
  c.lineWidth = 5;
  c.beginPath();
  c.arc(48, 48, 36, 0, 7);
  c.stroke();
  c.fillStyle = '#fff';
  c.beginPath();
  c.arc(48, 48, 12, 0, 7);
  c.fill();
  const t = new THREE.CanvasTexture(e);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
