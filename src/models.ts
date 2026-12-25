/** Spacecraft models: generic ones built here, NASA ones loaded on demand. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { PURPOSES, type Sat } from './catalog.ts';

export type Kind = 'comms' | 'nav' | 'earth' | 'station' | 'cube' | 'flat' | 'probe';
export const KIND_NAME: Record<Kind, string> = {
  comms: 'communications satellite',
  nav: 'navigation satellite',
  earth: 'Earth observation satellite',
  station: 'space station',
  cube: 'CubeSat',
  flat: 'flat-panel internet satellite',
  probe: 'deep-space probe',
};

export function kindOf(s: Sat): Kind {
  const p = PURPOSES[s.purpose].id;
  if (p === 'stations') return 'station';
  if (p === 'navigation') return 'nav';
  if (p === 'internet') return 'flat';
  if (s.constel === 'Spire' || /^FLOCK|CUBE|SAT-1U|^FOSSA|^SWIFT-/.test(s.name)) return 'cube';
  if (p === 'earth' || p === 'science') return 'earth';
  if (p === 'tech' && s.orbit === 'LEO') return 'cube';
  return s.orbit === 'LEO' && p === 'none' ? 'earth' : 'comms';
}

// ---------- materials ----------
const canvas = (w: number, h: number, f: (c: CanvasRenderingContext2D) => void) => {
  const e = document.createElement('canvas');
  e.width = w;
  e.height = h;
  f(e.getContext('2d')!);
  const t = new THREE.CanvasTexture(e);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
};
let mats: Record<string, THREE.MeshStandardMaterial> | undefined;
function materials() {
  if (mats) return mats;
  const cells = canvas(256, 128, (c) => {
    c.fillStyle = '#10204f';
    c.fillRect(0, 0, 256, 128);
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 8; x++) {
        const g = c.createLinearGradient(x * 32, y * 32, x * 32 + 32, y * 32 + 32),
          v = ((x * 7 + y * 13) % 5) * 4;
        g.addColorStop(0, `rgb(${18 + v},${38 + v},${98 + v})`);
        g.addColorStop(1, `rgb(${10 + v},${22 + v},${66 + v})`);
        c.fillStyle = g;
        c.fillRect(x * 32 + 1.5, y * 32 + 1.5, 29, 29);
        c.fillStyle = 'rgba(190,205,235,.35)';
        for (let k = 1; k < 4; k++) c.fillRect(x * 32 + 1.5, y * 32 + k * 8, 29, 0.6);
      }
  });
  cells.colorSpace = THREE.SRGBColorSpace;
  // Crinkled foil: a normal map from random facets.
  const N = 256,
    hgt = new Float32Array(N * N),
    rnd = (() => {
      let s = 7;
      return () => (s = (s * 16807) % 2147483647) / 2147483647;
    })();
  const seeds = Array.from({ length: 260 }, () => [rnd() * N, rnd() * N, rnd() - 0.5, rnd() - 0.5, rnd()]);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let d = 1e9,
        b = seeds[0];
      for (const s of seeds) {
        const dx = Math.min(Math.abs(x - s[0]), N - Math.abs(x - s[0])),
          dy = Math.min(Math.abs(y - s[1]), N - Math.abs(y - s[1])),
          q = dx * dx + dy * dy;
        if (q < d) {
          d = q;
          b = s;
        }
      }
      hgt[y * N + x] = b[4] * 6 + (x - b[0]) * b[2] * 0.7 + (y - b[1]) * b[3] * 0.7;
    }
  const foil = canvas(N, N, (c) => {
    const im = c.createImageData(N, N);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const at = (a: number, b: number) => hgt[((b + N) % N) * N + ((a + N) % N)],
          dx = Math.max(-1, Math.min(1, (at(x - 1, y) - at(x + 1, y)) * 0.35)),
          dy = Math.max(-1, Math.min(1, (at(x, y - 1) - at(x, y + 1)) * 0.35)),
          i = (y * N + x) * 4;
        im.data[i] = 128 + dx * 90;
        im.data[i + 1] = 128 + dy * 90;
        im.data[i + 2] = 235;
        im.data[i + 3] = 255;
      }
    c.putImageData(im, 0, 0);
  });
  const m = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p);
  mats = {
    gold: m({ color: 0xd9a24a, metalness: 0.95, roughness: 0.34, normalMap: foil, normalScale: new THREE.Vector2(0.9, 0.9) }),
    silver: m({ color: 0xc3cad4, metalness: 0.9, roughness: 0.36, normalMap: foil, normalScale: new THREE.Vector2(0.6, 0.6) }),
    white: m({ color: 0xe4e8ee, metalness: 0.05, roughness: 0.62 }),
    grey: m({ color: 0x7e8794, metalness: 0.6, roughness: 0.45 }),
    dark: m({ color: 0x1c222b, metalness: 0.5, roughness: 0.4 }),
    cells: m({ map: cells, metalness: 0.45, roughness: 0.26, side: THREE.DoubleSide }),
    lens: m({ color: 0x0b1630, metalness: 0.9, roughness: 0.08 }),
    dish: m({ color: 0xeef1f5, metalness: 0.1, roughness: 0.5, side: THREE.DoubleSide }),
  };
  return mats;
}

// ---------- parts ----------
type M = THREE.Material;
/** Share of the usual number of sides on round parts. */
let round = 1;
const sides = (n: number, least: number) => Math.max(least, Math.round(n * round));
const at = (o: THREE.Object3D, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
  o.position.set(x, y, z);
  o.rotation.set(rx, ry, rz);
  return o;
};
const box = (w: number, h: number, d: number, m: M, uv = 1) => {
  const g = new THREE.BoxGeometry(w, h, d),
    a = g.attributes.uv as THREE.BufferAttribute;
  if (uv !== 1) for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * uv, a.getY(i) * uv);
  return new THREE.Mesh(g, m);
};
const cyl = (r: number, h: number, m: M, r2 = r, n = 40) =>
  new THREE.Mesh(new THREE.CylinderGeometry(r, r2, h, n > 8 ? sides(n, 10) : n), m);
const strut = (a: number[], b: number[], r: number, m: M) => {
  const A = new THREE.Vector3(...(a as [number, number, number])),
    B = new THREE.Vector3(...(b as [number, number, number])),
    o = cyl(r, A.distanceTo(B), m, r, 8);
  o.position.copy(A).add(B).multiplyScalar(0.5);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  return o;
};
function dish(r: number, depth: number): THREE.Group {
  const m = materials(),
    g = new THREE.Group(),
    pts: THREE.Vector2[] = [],
    N = sides(18, 5);
  for (let i = 0; i <= N; i++) {
    const x = (i / N) * r;
    pts.push(new THREE.Vector2(x, depth * (x / r) ** 2));
  }
  g.add(new THREE.Mesh(new THREE.LatheGeometry(pts, sides(56, 16)), m.dish));
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.018, sides(8, 3), sides(56, 16)), m.grey);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = depth;
  g.add(rim);
  const f = depth * 2.1;
  g.add(at(cyl(r * 0.07, r * 0.16, m.dark), 0, f, 0));
  for (let k = 0; k < 3; k++) {
    const q = (k / 3) * Math.PI * 2;
    g.add(
      strut(
        [Math.cos(q) * r * 0.92, depth * 0.86, Math.sin(q) * r * 0.92],
        [Math.cos(q) * r * 0.05, f, Math.sin(q) * r * 0.05],
        r * 0.012,
        m.grey,
      ),
    );
  }
  return g;
}
/** A wing of panels that starts at the origin and runs along +x. Named so it can be turned to the Sun. */
function wing(n: number, w: number, h: number, sign: number): THREE.Group {
  const m = materials(),
    g = new THREE.Group();
  g.name = 'wing';
  g.add(strut([0, 0, 0], [sign * w * 0.35, 0, 0], h * 0.03, m.grey));
  for (let i = 0; i < n; i++) {
    const x = sign * (w * 0.35 + (i + 0.5) * w * 1.03),
      p = box(w, h, h * 0.022, m.cells);
    (p.geometry.attributes.uv as THREE.BufferAttribute).needsUpdate = true;
    p.position.x = x;
    g.add(p, at(box(w, h * 0.012, h * 0.034, m.grey), x, h / 2, 0), at(box(w, h * 0.012, h * 0.034, m.grey), x, -h / 2, 0));
  }
  return g;
}

export function generic(kind: Kind): THREE.Group {
  const m = materials(),
    g = new THREE.Group();
  if (kind === 'comms') {
    g.add(
      box(1, 1.35, 1, m.gold, 1.5),
      at(box(1.03, 0.05, 1.03, m.white), 0, 0.68, 0),
      at(box(0.92, 0.3, 0.92, m.dark), 0, -0.76, 0),
    );
    for (const s of [-1, 1]) {
      g.add(at(wing(4, 1.05, 1.25, s), s * 0.5, 0.05, 0));
      const d = dish(0.72, 0.17);
      g.add(at(d, 0, -0.5, s * 1.18, Math.PI - s * 0.36, 0, 0), strut([0, -0.35, s * 0.5], [0, -0.48, s * 1.1], 0.03, m.grey));
    }
    g.add(at(dish(0.3, 0.08), 0.18, -1, 0.1, Math.PI, 0, 0), at(cyl(0.14, 0.3, m.grey, 0.22), 0, 0.85, 0));
  } else if (kind === 'nav') {
    g.add(box(0.95, 0.95, 1.05, m.silver, 1.5), at(cyl(0.44, 0.06, m.white), 0, -0.52, 0));
    for (let k = 0; k < 12; k++) {
      const r = k < 4 ? 0.14 : 0.33,
        a = k < 4 ? (k / 4) * 6.283 + 0.4 : (k / 8) * 6.283;
      g.add(at(cyl(0.045, 0.42, m.gold, 0.06, 18), Math.cos(a) * r, -0.74, Math.sin(a) * r));
    }
    for (const s of [-1, 1]) g.add(at(wing(3, 0.85, 0.95, s), s * 0.48, 0.05, 0));
    g.add(at(cyl(0.05, 0.6, m.grey), 0.3, 0.7, 0.25), at(cyl(0.16, 0.18, m.dark), -0.1, 0.55, 0));
  } else if (kind === 'earth') {
    const b = cyl(0.56, 1.5, m.gold, 0.56, 6);
    (b.material as any) = m.gold;
    b.rotation.x = Math.PI / 2;
    g.add(b);
    g.add(
      at(cyl(0.36, 0.85, m.dark, 0.4), 0, -0.72, 0.15),
      at(cyl(0.3, 0.02, m.lens), 0, -1.15, 0.15),
      at(cyl(0.41, 0.07, m.grey), 0, -1.12, 0.15),
    );
    g.add(at(box(0.55, 0.25, 0.4, m.silver), 0, -0.55, -0.55), at(dish(0.26, 0.07), 0, -0.86, -0.55, Math.PI, 0, 0));
    for (const s of [-1, 1])
      g.add(at(wing(3, 0.82, 1.0, s), s * 0.5, 0.1, 0), at(cyl(0.09, 0.26, m.dark), s * 0.22, 0.6, -0.4, 0.5, 0, s * 0.4));
    g.add(strut([0, 0.5, 0.7], [0, 1.0, 1.0], 0.015, m.grey));
  } else if (kind === 'station') {
    const mod = (l: number, r: number, x: number, y: number, z: number, ax: 'x' | 'y' | 'z') => {
      const o = new THREE.Group();
      o.add(
        cyl(r, l, m.white),
        at(cyl(r * 0.6, r * 0.5, m.grey, r), 0, l / 2 + r * 0.22, 0),
        at(cyl(r, r * 0.5, m.grey, r * 0.6), 0, -l / 2 - r * 0.22, 0),
      );
      for (const q of [-0.3, 0, 0.3]) o.add(at(cyl(r * 1.02, 0.025, m.grey), 0, l * q, 0));
      at(o, x, y, z, ax === 'z' ? Math.PI / 2 : 0, 0, ax === 'x' ? Math.PI / 2 : 0);
      g.add(o);
    };
    mod(1.9, 0.3, 0, 0, 1.15, 'z');
    mod(1.5, 0.26, 0, 0, -0.95, 'z');
    mod(1.4, 0.24, -1.05, 0, 0.05, 'x');
    mod(1.4, 0.24, 1.05, 0, 0.05, 'x');
    mod(0.9, 0.2, 0, -0.75, 0.05, 'y');
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.36, sides(32, 14), sides(20, 9)), m.white));
    for (const s of [-1, 1])
      g.add(at(wing(4, 0.62, 0.95, s), s * 0.25, 0.22, 1.9), at(wing(4, 0.62, 0.95, s), s * 1.7, 0.1, 0.05));
  } else if (kind === 'cube') {
    g.add(box(0.5, 1.5, 0.5, m.grey));
    for (const s of [-1, 1]) {
      for (const y of [-0.5, 0, 0.5]) g.add(at(box(0.44, 0.44, 0.02, m.cells), 0, y, s * 0.256));
      g.add(at(box(0.02, 1.4, 0.44, m.cells), s * 0.256, 0, 0), at(wing(2, 0.5, 1.4, s), s * 0.26, 0, 0));
    }
    g.add(at(cyl(0.16, 0.06, m.lens), 0, -0.77, 0));
    for (const q of [0, 1, 2, 3])
      g.add(
        strut(
          [0.2 * Math.cos(q * 1.57 + 0.78), 0.75, 0.2 * Math.sin(q * 1.57 + 0.78)],
          [1.0 * Math.cos(q * 1.57 + 0.78), 1.15, 1.0 * Math.sin(q * 1.57 + 0.78)],
          0.008,
          m.silver,
        ),
      );
  } else if (kind === 'flat') {
    g.add(box(1.5, 0.12, 2.9, m.silver, 2), at(box(1.42, 0.02, 2.8, m.dark), 0, -0.07, 0));
    for (let x = 0; x < 2; x++)
      for (let z = 0; z < 2; z++) g.add(at(box(0.6, 0.03, 0.62, m.white), -0.34 + x * 0.68, -0.085, -0.95 + z * 0.75));
    for (const x of [-0.4, 0.4]) g.add(at(dish(0.2, 0.05), x, -0.12, 1.05, Math.PI, 0, 0));
    const w = wing(5, 1.15, 1.35, 1);
    w.rotation.z = 0;
    const t = new THREE.Group();
    t.add(w);
    at(t, 0, 0.1, 1.45, 0, -Math.PI / 2, 0);
    g.add(t);
    g.add(at(box(0.3, 0.12, 0.3, m.grey), 0.4, 0.1, -1.1), at(cyl(0.07, 0.2, m.dark), -0.45, 0.13, -1.1));
  } else {
    const d = dish(1.05, 0.26);
    g.add(at(d, 0, 0.35, 0));
    g.add(cyl(0.5, 0.42, m.gold, 0.5, 8), at(cyl(0.3, 0.25, m.silver), 0, -0.32, 0));
    for (const s of [-1, 1]) g.add(at(wing(3, 0.95, 0.95, s), s * 0.5, 0, 0));
    g.add(strut([0, -0.1, 0.4], [0, -0.2, 2.6], 0.02, m.grey), at(box(0.12, 0.12, 0.3, m.white), 0, -0.2, 2.6));
  }
  return normalise(g);
}

/** A model with its own size, axes and feet on the ground, for one that stands somewhere. */
export const nasaAsIs = async (name: string): Promise<THREE.Group> =>
  (await loader.loadAsync(`./models/${name}.glb`)).scene;
/** Scales any model to a bounding radius of one around its own centre. */
function normalise(o: THREE.Object3D): THREE.Group {
  o.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(o),
    c = b.getCenter(new THREE.Vector3()),
    s = b.getSize(new THREE.Vector3()).length() / 2 || 1,
    g = new THREE.Group();
  o.position.sub(c);
  const k = new THREE.Group();
  k.add(o);
  k.scale.setScalar(1 / s);
  g.add(k);
  return g;
}

const loader = new GLTFLoader(),
  files = new Map<string, Promise<THREE.Group>>();
// Pictures inside a model load through <img>, which strict hosts allow where they refuse fetch() on blob: addresses.
loader.register((parser) => {
  (parser as any).textureLoader = new THREE.TextureLoader(parser.options.manager);
  return { name: 'img-textures' };
});
async function bytes(name: string): Promise<ArrayBuffer> {
  const r = await fetch(`./models/${name}.glb`);
  if (!r.ok) throw new Error(String(r.status));
  return r.arrayBuffer();
}
export function nasa(name: string): Promise<THREE.Group> {
  let p = files.get(name);
  if (!p) {
    p = bytes(name)
      .then((b) => loader.parseAsync(b, ''))
      .then((g) => {
        g.scene.traverse((o) => {
          const me = o as THREE.Mesh;
          if (me.isMesh && !me.geometry.attributes.normal) me.geometry = toCreasedNormals(me.geometry, 0.6);
          if (me.isMesh)
            for (const mt of [me.material].flat() as THREE.MeshStandardMaterial[]) {
              mt.side = THREE.DoubleSide;
              mt.flatShading = false;
              mt.needsUpdate = true;
              if (name === 'iss') {
                mt.metalness = 0.32;
                mt.roughness = 0.5;
              }
              if (mt.map) mt.map.anisotropy = 8;
              if (mt.isMeshStandardMaterial && mt.metalness > 0.95 && !mt.metalnessMap) mt.metalness = 0.6;
            }
        });
        return normalise(g.scene);
      });
    p.catch(() => files.delete(name));
    files.set(name, p);
  }
  return p.then((g) => g.clone(true));
}

/** Studio light for metal: black space, a broad blue Earth below, one hard warm source. */
export function environment(r: THREE.WebGLRenderer): THREE.Texture {
  const s = new THREE.Scene(),
    p = new THREE.PMREMGenerator(r);
  s.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(10, 32, 24),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        vertexShader:
          'varying vec3 v;void main(){v=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:
          'varying vec3 v;void main(){vec3 d=normalize(v);float e=smoothstep(.15,-.5,d.y);vec3 c=mix(vec3(.012,.017,.03),vec3(.16,.33,.62),e);c+=vec3(.5,.6,.75)*exp(-pow(d.y/.09,2.))*.35;float a=max(dot(d,normalize(vec3(.6,.7,.4))),0.);c+=vec3(1.,.95,.86)*(pow(a,60.)*9.+pow(a,6.)*.25);gl_FragColor=vec4(c,1.);}',
      }),
    ),
  );
  const t = p.fromScene(s, 0.02).texture;
  p.dispose();
  return t;
}

/** The same models for drawing by the hundred: one piece per material, with fewer sides on the round parts, which can't be told apart at this size. */
export function batch(kind: Kind): { geometry: THREE.BufferGeometry; material: THREE.Material }[] {
  round = 0.36;
  let g: THREE.Group;
  try {
    g = generic(kind);
  } finally {
    round = 1;
  }
  g.updateMatrixWorld(true);
  const by = new Map<THREE.Material, THREE.BufferGeometry[]>();
  g.traverse((o) => {
    const me = o as THREE.Mesh;
    if (!me.isMesh) return;
    let w: THREE.Object3D | null = me;
    while (w && w.name !== 'wing') w = w.parent;
    const q = me.geometry.clone().applyMatrix4(me.matrixWorld),
      n = q.attributes.position.count,
      P = new Float32Array(n * 3),
      A = new Float32Array(n * 3),
      p = w ? w.getWorldPosition(new THREE.Vector3()) : null,
      a = w ? new THREE.Vector3(1, 0, 0).transformDirection(w.matrixWorld) : null;
    if (p && a)
      for (let k = 0; k < n; k++) {
        P.set([p.x, p.y, p.z], 3 * k);
        A.set([a.x, a.y, a.z], 3 * k);
      }
    q.setAttribute('aPiv', new THREE.BufferAttribute(P, 3));
    q.setAttribute('aAxis', new THREE.BufferAttribute(A, 3));
    const m = me.material as THREE.Material;
    if (!by.has(m)) by.set(m, []);
    by.get(m)!.push(q);
  });
  return [...by].map(([m, l]) => ({ geometry: mergeGeometries(l)!, material: turning(m) }));
}
/** A copy of a material whose solar wings turn about their own axis, each satellite by its own angle. */
const turned = new Map<THREE.Material, THREE.Material>();
function turning(m: THREE.Material): THREE.Material {
  let t = turned.get(m);
  if (t) return t;
  t = m.clone();
  t.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        'attribute vec3 aPiv,aAxis;attribute float aTurn;vec3 wingTurn(vec3 p){float c=cos(aTurn),s=sin(aTurn);return p*c+cross(aAxis,p)*s+aAxis*dot(aAxis,p)*(1.-c);}\n#include <common>',
      )
      .replace(
        '#include <beginnormal_vertex>',
        '#include <beginnormal_vertex>\nif(dot(aAxis,aAxis)>.5)objectNormal=wingTurn(objectNormal);',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nif(dot(aAxis,aAxis)>.5)transformed=aPiv+wingTurn(transformed-aPiv);',
      );
  };
  t.customProgramCacheKey = () => 'wing';
  turned.set(m, t);
  return t;
}
