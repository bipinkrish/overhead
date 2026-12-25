/**
 * Plain models of four landers that NASA has no free model of, built from their published sizes and from photographs. Run once; the files are
 * kept in public/models/.
 *
 *     node scripts/build_landers.mjs [vikram ...]
 *
 * Metres, with x to the east, y up and z to the south, standing on y = 0.
 */
import fs from 'node:fs';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// the exporter writes through the browser's FileReader
globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};

const PAINT = {
  gold: { color: 0xc08a2e, metalness: 0.75, roughness: 0.42 },
  white: { color: 0xd9d9d4, roughness: 0.7 },
  grey: { color: 0x8c8e90, metalness: 0.5, roughness: 0.5 },
  black: { color: 0x1a1b1d, roughness: 0.6 },
  solar: { color: 0x141d3c, metalness: 0.1, roughness: 0.65 },
  line: { color: 0x70788c, metalness: 0.2, roughness: 0.7 },
  bag: { color: 0xb9a88c, roughness: 0.95 },
  red: { color: 0xb3261e, roughness: 0.7 },
};
const V = (x, y, z) => new THREE.Vector3(x, y, z),
  UP = V(0, 1, 0);

/** Parts of one paint are joined, so that a model draws in a handful of calls. */
class Kit {
  parts = {};
  at = new THREE.Matrix4();
  add(paint, shape, m = new THREE.Matrix4()) {
    const g = shape.index ? shape.toNonIndexed() : shape;
    g.deleteAttribute('uv');
    (this.parts[paint] ??= []).push(g.applyMatrix4(m).applyMatrix4(this.at));
    return this;
  }
  /** Build the parts that `make` adds in a frame of their own: moved, then turned about the vertical and about their own side. */
  in(x, y, z, turn, tilt, make) {
    const was = this.at;
    this.at = was.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));
    this.at.multiply(new THREE.Matrix4().makeRotationY(turn)).multiply(new THREE.Matrix4().makeRotationX(tilt));
    make();
    this.at = was;
    return this;
  }
  box(paint, w, h, d, x = 0, y = 0, z = 0) {
    return this.add(paint, new THREE.BoxGeometry(w, h, d), new THREE.Matrix4().makeTranslation(x, y, z));
  }
  /** A round bar between two places, narrowing from r to s. */
  bar(paint, a, b, r, s = r, sides = 10) {
    const d = b.clone().sub(a),
      m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize()));
    return this.add(
      paint,
      new THREE.CylinderGeometry(s, r, d.length(), sides),
      m.setPosition(a.clone().add(b).multiplyScalar(0.5)),
    );
  }
  /** A flat plate with the given corners, x and z, whose top is at y. */
  plate(paint, corners, y, thick) {
    const s = new THREE.Shape(corners.map(([x, z]) => new THREE.Vector2(x, -z)));
    return this.add(
      paint,
      new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false }),
      new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(0, y - thick, 0),
    );
  }
  ball(paint, r, x, y, z, flat = 1) {
    return this.add(paint, new THREE.IcosahedronGeometry(r, 2), new THREE.Matrix4().makeScale(1, flat, 1).setPosition(x, y, z));
  }
  /** A solar panel lying in x and z, its cells marked off by thin lines. */
  panel(w, d, across, down, y = 0) {
    this.box('solar', w, 0.03, d, 0, y);
    for (let i = 0; i <= across; i++) this.box('line', 0.012, 0.036, d, (i / across - 0.5) * w, y);
    for (let i = 0; i <= down; i++) this.box('line', w, 0.036, 0.012, 0, y, (i / down - 0.5) * d);
    return this;
  }
  async save(name) {
    const scene = new THREE.Scene();
    for (const [paint, list] of Object.entries(this.parts)) {
      const mat = new THREE.MeshStandardMaterial({ name: paint, metalness: 0, side: THREE.DoubleSide, ...PAINT[paint] });
      scene.add(new THREE.Mesh(mergeGeometries(list), mat));
    }
    const b = new THREE.Box3().setFromObject(scene),
      f = new URL(`../public/models/${name}.glb`, import.meta.url);
    fs.writeFileSync(f, Buffer.from(await new GLTFExporter().parseAsync(scene, { binary: true })));
    const s = b.getSize(V(0, 0, 0));
    console.log(
      `${name}: ${[s.x, s.y, s.z].map((v) => v.toFixed(2)).join(' x ')} m, lowest ${b.min.y.toFixed(2)}, ${Math.round(fs.statSync(f).size / 1024)} KB`,
    );
  }
}
const ring = (n, r, from = 0) =>
  Array.from({ length: n }, (_, i) => [r * Math.sin(from + (i * 2 * Math.PI) / n), r * Math.cos(from + (i * 2 * Math.PI) / n)]);

/** A small rover on six wheels: length, width, how high its body floats, size of a wheel. */
function wheels(k, long, wide, r, paint = 'grey') {
  for (const side of [-1, 1]) {
    for (const z of [-1, 0, 1]) {
      const x = (side * wide) / 2,
        c = (z * (long - 2 * r)) / 2;
      k.bar(paint, V(x - 0.4 * r, r, c), V(x + 0.4 * r, r, c), r, r, 18);
      k.bar('line', V(x - side * 0.5 * r, r, c), V(x - side * 0.5 * r, 2.3 * r, c * 0.55), 0.13 * r);
    }
    k.bar(
      'line',
      V(side * (wide / 2 - 0.5 * r), 2.3 * r, -long * 0.25),
      V(side * (wide / 2 - 0.5 * r), 2.3 * r, long * 0.25),
      0.13 * r,
    );
  }
}

const MAKE = {
  /** The body is 2 x 2 x 1.17 m. Its rover, 0.92 x 0.75 m, has just come down the ramp on the south side. */
  vikram(k) {
    const y = 0.85,
      h = 1.17;
    k.plate('gold', [[-1, -0.7], [-0.7, -1], [0.7, -1], [1, -0.7], [1, 0.7], [0.7, 1], [-0.7, 1], [-1, 0.7]], y + h, h);
    k.plate('white', [[-0.95, -0.66], [-0.66, -0.95], [0.66, -0.95], [0.95, -0.66], [0.95, 0.66], [0.66, 0.95], [-0.66, 0.95], [-0.95, 0.66]], y + h + 0.03, 0.03);
    for (const t of [Math.PI / 2, Math.PI, -Math.PI / 2])
      k.in(0, y + h / 2, 0, t, 0, () => k.in(0, 0, 1.06, 0, Math.PI / 2 - 0.12, () => k.panel(1.5, 1.05, 6, 4)));
    for (const [x, z] of ring(4, 1, Math.PI / 4)) {
      const foot = V(x * 1.95, 0.05, z * 1.95);
      k.bar('grey', V(x * 1.15, y + 0.75, z * 1.15), foot, 0.06, 0.05);
      for (const s of [-1, 1]) k.bar('grey', V(x * 0.95 + s * z * 0.35, y + 0.04, z * 0.95 - s * x * 0.35), V(x * 1.7, 0.42, z * 1.7), 0.03);
      k.bar('grey', V(foot.x, 0, foot.z), V(foot.x, 0.08, foot.z), 0.26, 0.2, 20);
    }
    for (const [x, z] of ring(4, 0.42, Math.PI / 4)) k.bar('black', V(x, y - 0.32, z), V(x, y, z), 0.17, 0.07, 18);
    k.ball('gold', 0.36, 0.42, y + h, -0.4, 0.7).ball('white', 0.16, -0.5, y + h + 0.12, -0.45);
    k.bar('grey', V(-0.55, y + h, 0.4), V(-0.55, y + h + 0.75, 0.4), 0.02).box('black', 0.3, 0.02, 0.3, -0.55, y + h + 0.76, 0.4);
    k.box('black', 1, 0.72, 0.02, 0, y + 0.42, 1.005);
    k.in(0, y, 1, 0, Math.atan2(y - 0.12, 1.9), () => {
      for (const x of [-0.36, 0.36]) k.box('grey', 0.2, 0.04, 2.1, x, 0, 1.04);
      for (let i = 0; i < 8; i++) k.box('line', 0.9, 0.03, 0.03, 0, 0, 0.12 + i * 0.27);
    });
    // the ground climbs a little to the south
    k.in(0, 0.2, 3.75, 0, -0.04, () => {
      wheels(k, 0.9, 0.72, 0.09);
      k.box('gold', 0.52, 0.2, 0.7, 0, 0.32).in(0, 0.42, -0.34, 0, 0.12 - Math.PI / 2, () => k.panel(0.68, 0.8, 4, 4));
      for (const x of [-0.16, 0.16]) k.box('black', 0.06, 0.06, 0.05, x, 0.4, 0.37);
    });
  },
  /** A tetrahedron folded open, three petals of solar cells on let-down airbags. Its rover, 0.65 x 0.48 m, waits at the end of a ramp. */
  pathfinder(k) {
    const side = 0.95,
      near = side / Math.sqrt(3) / 1.35;
    k.plate('grey', ring(3, side, Math.PI), 0.42, 0.1);
    for (const t of [0, 1, 2].map((i) => (i * 2 * Math.PI) / 3))
      k.in(0, 0.36, 0, t, 0, () => {
        k.in(0, 0, near * 1.12, 0, 0.06, () => {
          const tri = (w, d, at = 0) => [[-w, at], [w, at], [w * 0.28, at + d], [-w * 0.28, at + d]];
          k.plate('grey', tri(0.86, 1.02), 0.03, 0.06).plate('solar', tri(0.76, 0.9, 0.06), 0.05, 0.02);
          for (let i = 0; i < 6; i++) k.box('line', (0.76 - i * 0.09) * 1.96, 0.008, 0.012, 0, 0.052, 0.12 + i * 0.15);
          for (let i = -2; i <= 2; i++) k.box('line', 0.012, 0.008, 0.84 - Math.abs(i) * 0.2, i * 0.24, 0.052, 0.49 - Math.abs(i) * 0.1);
        });
        for (const [x, z, r] of [[-0.72, 0.62, 0.3], [-0.5, 1.15, 0.29], [0, 1.6, 0.32], [0.48, 1.18, 0.3], [0.74, 0.6, 0.28]]) k.ball('bag', r, x, -0.24, z, 0.52);
      });
    k.box('gold', 0.55, 0.26, 0.5, 0, 0.55, -0.05).box('black', 0.5, 0.02, 0.45, 0, 0.69, -0.05);
    k.bar('white', V(0, 0.68, -0.1), V(0, 1.38, -0.1), 0.05).box('white', 0.24, 0.13, 0.13, 0, 1.45, -0.1).box('black', 0.2, 0.07, 0.02, 0, 1.45, -0.03);
    k.bar('white', V(0.36, 0.42, -0.22), V(0.36, 0.78, -0.22), 0.02).bar('white', V(0.36, 0.76, -0.22), V(0.36, 0.79, -0.22), 0.15, 0.15, 24);
    k.bar('grey', V(-0.62, 0.4, -0.85), V(-0.62, 1.45, -0.85), 0.012);
    k.in(0.1, 0.4, 1.35, 0.12, 0.3, () => {
      for (const x of [-0.19, 0.19]) k.box('grey', 0.1, 0.02, 1.3, x, 0, 0.62);
    });
    k.in(0.3, 0, 3.05, 0.12, 0, () => {
      wheels(k, 0.63, 0.44, 0.065, 'line');
      k.box('gold', 0.34, 0.1, 0.44, 0, 0.21).box('white', 0.3, 0.02, 0.4, 0, 0.26);
      k.in(0, 0.285, 0, 0, 0, () => k.panel(0.4, 0.56, 6, 7)).bar('white', V(-0.2, 0.28, 0.22), V(-0.2, 0.62, 0.22), 0.008);
    });
  },
  /** A deck 1.5 m wide between two round solar wings, 5.5 m from tip to tip, with its arm down at the trench on the north side. */
  phoenix(k) {
    const y = 1.02;
    k.plate('white', ring(8, 0.8, Math.PI / 8), y, 0.06).plate('gold', ring(8, 0.68, Math.PI / 8), y - 0.05, 0.36);
    for (const s of [-1, 1]) {
      k.in(s * 1.83, y + 0.02, 0, 0, 0, () => {
        k.bar('solar', V(0, -0.012, 0), V(0, 0.012, 0), 0.93, 0.93, 40);
        for (let i = 0; i < 10; i++) k.in(0, 0, 0, (i * Math.PI) / 10, 0, () => k.box('line', 0.012, 0.03, 1.86));
        k.bar('grey', V(0, -0.02, 0), V(0, 0.03, 0), 0.1);
      });
      k.bar('grey', V(s * 0.7, y - 0.05, 0), V(s * 0.95, y, 0), 0.04);
    }
    for (const [x, z] of ring(3, 1)) {
      k.bar('grey', V(x * 0.62, y - 0.12, z * 0.62), V(x * 1.12, 0.06, z * 1.12), 0.045);
      for (const s of [-1, 1]) k.bar('grey', V(x * 0.5 + s * z * 0.4, y - 0.35, z * 0.5 - s * x * 0.4), V(x * 0.95, 0.38, z * 0.95), 0.022);
      k.bar('grey', V(x * 1.12, 0, z * 1.12), V(x * 1.12, 0.07, z * 1.12), 0.17, 0.13, 20);
    }
    for (const [x, z] of ring(6, 0.6, 0.3)) k.bar('black', V(x, 0.5, z), V(x, 0.68, z), 0.07, 0.03);
    k.box('white', 0.34, 0.26, 0.28, -0.32, y + 0.13, 0.1).box('gold', 0.3, 0.2, 0.34, 0.25, y + 0.1, 0.25).box('white', 0.24, 0.2, 0.2, 0.36, y + 0.1, -0.2);
    for (let i = 0; i < 4; i++) k.box('black', 0.03, 0.16, 0.2, -0.44 + i * 0.08, y + 0.32, 0.1);
    k.bar('white', V(0.05, y, -0.35), V(0.05, y + 0.86, -0.35), 0.04).box('white', 0.26, 0.16, 0.16, 0.05, y + 0.92, -0.35).box('black', 0.2, 0.08, 0.02, 0.05, y + 0.93, -0.44);
    k.bar('white', V(-0.5, y, 0.42), V(-0.5, y + 1.18, 0.42), 0.014).box('grey', 0.1, 0.03, 0.1, -0.5, y + 1.18, 0.42);
    k.bar('white', V(0.42, y, 0.05), V(0.42, y + 0.5, 0.05), 0.02);
    const [a, b, c] = [V(0.15, y + 0.08, -0.62), V(0.35, y + 0.52, -1.4), V(0.5, 0.18, -2.05)];
    k.ball('grey', 0.08, ...a).bar('white', a, b, 0.04).ball('grey', 0.065, ...b).bar('white', b, c, 0.035).box('grey', 0.18, 0.14, 0.2, 0.51, 0.1, -2.1);
  },
  /** The platform that stayed behind, its two ramps down, and the rover a few metres off, as they stood for their portrait. */
  zhurong(k) {
    const y = 1.02;
    k.plate('white', ring(8, 1.12, Math.PI / 8), y, 0.08).plate('gold', ring(8, 1, Math.PI / 8), y - 0.07, 0.42);
    for (const [x, z] of ring(4, 1, Math.PI / 4)) {
      k.bar('white', V(x * 0.95, y - 0.12, z * 0.95), V(x * 1.75, 0.07, z * 1.75), 0.065);
      for (const s of [-1, 1]) k.bar('grey', V(x * 0.8 + s * z * 0.45, y - 0.42, z * 0.8 - s * x * 0.45), V(x * 1.5, 0.38, z * 1.5), 0.03);
      k.bar('white', V(x * 1.75, 0, z * 1.75), V(x * 1.75, 0.09, z * 1.75), 0.28, 0.2, 20);
    }
    k.bar('black', V(0, 0.32, 0), V(0, 0.6, 0), 0.3, 0.14, 24).box('red', 0.5, 0.34, 0.012, 0.35, y - 0.26, -0.965);
    k.in(0, y - 0.02, 0.98, 0, Math.atan2(y, 2.2), () => {
      for (const x of [-0.62, 0.62]) {
        k.box('white', 0.34, 0.05, 2.4, x, 0, 1.18);
        for (let i = 0; i < 9; i++) k.box('grey', 0.34, 0.02, 0.03, x, 0.032, 0.15 + i * 0.26);
      }
    });
    // the ground is lower beside the platform
    k.in(0.6, -0.42, 5.4, 0.5, 0, () => {
      wheels(k, 2, 1.5, 0.15);
      k.box('gold', 0.95, 0.38, 1.35, 0, 0.66).box('white', 1, 0.04, 1.4, 0, 0.87);
      for (const x of [-0.26, 0.26]) k.bar('black', V(x, 0.88, -0.35), V(x, 0.91, -0.35), 0.17, 0.17, 24);
      for (const s of [-1, 1]) {
        k.in(s * 0.98, 0.94, 0.42, -s * 0.22, 0, () => k.panel(1, 0.86, 5, 4));
        k.in(s * 0.98, 0.94, -0.5, s * 0.22, 0, () => k.panel(1, 0.86, 5, 4));
      }
      k.bar('white', V(0, 0.88, 0.55), V(0, 1.66, 0.55), 0.05).box('white', 0.5, 0.16, 0.18, 0, 1.75, 0.55);
      for (const x of [-0.17, 0.17]) k.bar('black', V(x, 1.75, 0.6), V(x, 1.75, 0.66), 0.055, 0.055, 16);
      k.bar('white', V(0.38, 0.88, -0.05), V(0.38, 1.22, -0.05), 0.025).bar('white', V(0.38, 1.21, -0.05), V(0.38, 1.26, -0.05), 0.2, 0.2, 24);
    });
  },
}; // prettier-ignore

const only = process.argv.slice(2);
for (const [name, make] of Object.entries(MAKE)) {
  if (only.length && !only.includes(name)) continue;
  const k = new Kit();
  make(k);
  await k.save(name);
}
