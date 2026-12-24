/**
 * Another star's planets, close up and to scale: star, planets and orbits all in proportion, on the same ruler as our own Solar System. From afar a planet is a dot with a name.
 * Where a planet's last transit is known well enough, it is drawn where it is now. Otherwise its starting point is arbitrary, and the page says so.
 */
import * as THREE from 'three';
import type { System } from './data.ts';
import { DAY, days } from './ephem.ts';
import { AUU, E, RKM, clamp, smooth } from './scales.ts';
import { NOISE } from './shaders.ts';
import { STAR_DIM, coronaFrag, sunFrag } from './space.ts';
import type { Label } from './space.ts';

type V3 = THREE.Vector3;
const V = THREE.Vector3;
/** Temperature in kelvin, then its colour in linear light. The Sun's is the true one. Cool stars are stronger than life, because the film look pales bright colours and would leave them white. */
const HUES: [number, number, number, number][] = [
  [2400, 1.0, 0.3, 0.07],
  [3200, 1.0, 0.42, 0.14],
  [4500, 1.0, 0.64, 0.33],
  [5772, 1.0, 0.88, 0.82],
  [7500, 0.96, 0.97, 1.0],
  [10000, 0.74, 0.88, 1.16],
  [20000, 0.56, 0.75, 1.28],
];
/** Colour of the star's own light. */
function hue(T: number, o = new V()): V3 {
  let i = 0;
  while (i < HUES.length - 2 && T > HUES[i + 1][0]) i++;
  const [a, b] = [HUES[i], HUES[i + 1]],
    k = clamp((T - a[0]) / (b[0] - a[0]), 0, 1);
  return o.set(a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k);
}
/** Sizes in words, by radius in Earths. */
export const kindOfPlanet = (r: number | null) =>
  r === null
    ? 'Planet of unknown size'
    : r < 1.25
      ? 'About Earth’s size'
      : r < 1.6
        ? 'Bigger than Earth, probably rocky'
        : r < 4
          ? 'Between Earth and Neptune'
          : r < 8
            ? 'About Neptune’s size'
            : r < 15
              ? 'About Jupiter’s size'
              : 'Bigger than Jupiter';
/** Distances where water could stay liquid on an Earth-like world: 0.95 to 1.67 AU for the Sun, scaled by the star's light. */
export const mild = (s: System): [number, number] | null => {
  if (!s.R || !s.T) return null;
  const l = s.R * (s.T / 5772) ** 2;
  return [0.95 * l, 1.67 * l];
};

/** Imagined faces: rock, haze or cloud bands according to size and warmth. The page says they are imagined. */
const ballVert = /* glsl */ `varying vec3 vN,vW,vP;void main(){vP=position;vN=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`;
const ballFrag = /* glsl */ `${NOISE} uniform vec3 uBase,uAlt,uHue,uS;uniform float uGas,uSeed,uHot;varying vec3 vN,vW,vP;
void main(){vec3 n=normalize(vN),l=normalize(uS-vW),v=normalize(cameraPosition-vW),p=vP+uSeed;vec3 al;
 if(uGas<.5){float c=fbm(p*2.1),f=fbm(p*7.+c*2.),g=noise(p*46.);al=mix(uBase,uAlt,smoothstep(.34,.66,c*.7+f*.35))*(.72+.5*f+.14*g);
  vec3 q=vec3(.012,0.,0.);float hx=fbm((p+q.xyy)*7.+c*2.)-f,hy=fbm((p+q.yxy)*7.+c*2.)-f,hz=fbm((p+q.yyx)*7.+c*2.)-f;vec3 gr=vec3(hx,hy,hz)/.012;gr-=n*dot(gr,n);n=normalize(n-gr*.034);}
 else{float w=fbm(vec3(p.x*1.6,p.y*2.2,p.z*1.6)),lat=vP.y+(.10*uGas-.03)*(w-.5)+.018*fbm(vec3(p.x*5.,p.y*14.,p.z*5.));float b=fbm(vec3(uSeed,lat*(uGas>1.5?7.5:4.),uSeed*1.7)),e=fbm(vec3(p.x*4.,lat*26.,p.z*4.)+w*2.);float k=uGas>1.5?1.:.38;al=mix(uBase,uAlt,clamp(.5+(b-.5)*3.2*k+(e-.5)*.7*k,0.,1.));}
 float g0=dot(normalize(vN),l),m=max(dot(n,l),0.),mu=max(dot(normalize(vN),v),1e-3),li=uGas<.5?mix(m,1.45*m/(m+mu),.5)*smoothstep(-.02,.06,g0):pow(max(g0,0.),.9)*pow(mu,.22)*1.1;
 vec3 c=al*uHue*li*1.5;float rim=pow(1.-mu,3.2);c+=mix(vec3(.25,.42,.75),uAlt,.45)*uHue*rim*smoothstep(-.28,.5,g0)*(uGas<.5?.28:.62);c+=al*.012;
 c+=vec3(.9,.16,.03)*uHot*(.10+.5*smoothstep(.45,.75,fbm(p*3.4)))*(1.-smoothstep(-.1,.5,g0))*.35;gl_FragColor=vec4(c,1.);}`;
const pathVert = /* glsl */ `attribute float f;varying float vF;void main(){vF=f;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const pathFrag = /* glsl */ `uniform vec3 uCol;uniform float uA,uPhase;varying float vF;void main(){float b=1.-fract(uPhase-vF);gl_FragColor=vec4(uCol*(.16+.84*pow(b,2.4))*uA,1.);}`;
const SUN = (695700 / RKM) * E; // one solar radius, in scene units
/** How far a star's system reaches, in scene units: its outermost planet, or a few times the star itself. */
export const reachOf = (s: System | null | undefined, R: number) =>
  Math.max(...(s?.p ?? []).map((p) => (p[5] ?? 0) * AUU), R * SUN * 7);
const dotVert = /* glsl */ `attribute vec4 c;uniform float uPx,uA;varying vec4 vC;void main(){gl_Position=c.a<.01?vec4(9.,9.,9.,1.):projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=(c.a>1.5?15.:7.)*uPx;vC=vec4(c.rgb,min(c.a,1.)*uA);}`;
const dotFrag = /* glsl */ `varying vec4 vC;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vC.rgb*(exp(-r*r*5.)+.9*exp(-r*r*26.))*vC.a*(1.-smoothstep(.8,1.,r)),1.);}`;
const zoneFrag = /* glsl */ `uniform float uA,uIn,uOut;varying float vR;void main(){float a=smoothstep(uIn,mix(uIn,uOut,.18),vR)*(1.-smoothstep(mix(uIn,uOut,.82),uOut,vR));gl_FragColor=vec4(vec3(.0040,.0400,.0290)*a*uA,1.);}`;

interface Ball {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  line: THREE.Line<THREE.BufferGeometry, THREE.ShaderMaterial>;
  r: number;
  R: number;
  P: number;
  t0: number;
  per: number;
  th0: number;
  known: boolean;
  pos: V3;
  px: number;
  tint: V3;
}

export class Exo {
  readonly group = new THREE.Group();
  sys: System | null = null;
  star = -1;
  name = '';
  R = 14;
  outer = 100;
  balls: Ball[] = [];
  showOrbits = true;
  /** Distances where an Earth-like world could keep liquid water; drawn only when asked for. */ zone: [number, number] | null =
    null;
  showZone = false;
  /** True when some planets' places along their orbits are made up. */ guessed = false;
  tilted = false;
  private u = new V(1, 0, 0);
  private w = new V(0, 0, -1);
  private n = new V(0, 1, 0);
  readonly normal = this.n;
  private T = { value: 0 };
  private G = { value: 0 };
  private hue = { value: new V(1, 1, 1) };
  private S = { value: new V() };
  private sr = { value: 1.95 };
  private see = { value: 1 };
  private ball: THREE.Mesh;
  private zoneMesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private sph = new THREE.SphereGeometry(1, 96, 64);
  private origin = new V();
  private dots: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private px0 = { value: 1 };
  constructor(scene: THREE.Object3D) {
    const su = { uT: this.T, uG: this.G, uHue: this.hue };
    this.ball = new THREE.Mesh(
      this.sph,
      new THREE.ShaderMaterial({
        uniforms: su,
        fragmentShader: sunFrag,
        vertexShader:
          'varying vec2 vUv;varying vec3 vN,vW,vT,vP;void main(){vUv=uv;vP=position;vN=normalize(mat3(modelMatrix)*normal);vT=vN;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
      }),
    );
    const cor = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: { ...su, uSR: this.sr, uO: this.S, uSee: this.see },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fragmentShader: coronaFrag,
        vertexShader:
          'uniform float uSR;uniform vec3 uO;varying vec2 vUv;void main(){vUv=uv;vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),u=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);gl_Position=projectionMatrix*viewMatrix*vec4(uO+(r*position.x+u*position.y)*uSR*5.2,1.);}',
      }),
    );
    cor.frustumCulled = false;
    cor.renderOrder = 1;
    const zg = new THREE.RingGeometry(0.02, 1, 128, 24);
    zg.rotateX(-Math.PI / 2);
    this.zoneMesh = new THREE.Mesh(
      zg,
      new THREE.ShaderMaterial({
        uniforms: { uA: { value: 0 }, uIn: { value: 0 }, uOut: { value: 1 } },
        vertexShader:
          'varying float vR;void main(){vR=length(position.xz);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: zoneFrag,
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.zoneMesh.renderOrder = 1;
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(48), 3));
    dg.setAttribute('c', new THREE.BufferAttribute(new Float32Array(64), 4));
    this.dots = new THREE.Points(
      dg,
      new THREE.ShaderMaterial({
        uniforms: { uPx: this.px0, uA: { value: 0 } },
        vertexShader: dotVert,
        fragmentShader: dotFrag,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.dots.frustumCulled = false;
    this.dots.renderOrder = 4;
    this.group.add(this.ball, cor, this.zoneMesh, this.dots);
    this.group.visible = false;
    scene.add(this.group);
  }
  /** `toSun` points from this star to the Sun: planets found by transit must cross that line. */
  build(star: number, sys: System | null, name: string, T: number, R: number, toSun: V3): void {
    if (star === this.star) return;
    for (const b of this.balls) {
      this.group.remove(b.mesh, b.line);
      b.mesh.material.dispose();
      b.line.geometry.dispose();
      b.line.material.dispose();
    }
    this.balls = [];
    this.star = star;
    this.sys = sys;
    this.name = name;
    hue(T, this.hue.value);
    this.R = Math.max(R, 0.008) * SUN;
    this.sr.value = this.R;
    this.ball.scale.setScalar(this.R);
    this.outer = reachOf(sys, R);
    this.guessed = false;
    this.zone = null;
    this.zoneMesh.visible = false;
    const P = sys?.p ?? [],
      transits = P.some((p) => p[2] === 'T');
    this.tilted = !transits;
    const y = new V(0, 1, 0);
    if (transits) {
      this.u.copy(toSun).normalize();
      this.n.copy(y).addScaledVector(this.u, -y.dot(this.u));
      if (this.n.lengthSq() < 0.02) this.n.set(1, 0, 0).addScaledVector(this.u, -this.u.x);
      this.n.normalize();
    } else {
      this.n.copy(y);
      this.u.copy(toSun).setY(0);
      if (this.u.lengthSq() < 0.01) this.u.set(1, 0, 0);
      this.u.normalize();
    }
    this.w.crossVectors(this.n, this.u);
    if (!P.length) return;
    let prev = this.R * 4;
    P.forEach((p, j) => {
      const R2 = E * (p[7] ?? 3),
        r = p[5] !== null ? p[5] * AUU : prev * 1.5;
      prev = r;
      const rad = p[7] ?? 3,
        hot = (p[11] ?? 300) > 1200,
        seed = ((star * 37 + j * 101) % 89) / 7 + 3,
        cold = (p[11] ?? 300) < 180,
        look: [number[], number[]] =
          rad < 1.7
            ? hot
              ? [
                  [0.16, 0.12, 0.11],
                  [0.34, 0.22, 0.16],
                ]
              : cold
                ? [
                    [0.52, 0.55, 0.6],
                    [0.3, 0.3, 0.34],
                  ]
                : [
                    [0.36, 0.25, 0.18],
                    [0.58, 0.47, 0.36],
                  ]
            : rad < 3.9
              ? [
                  [0.36, 0.48, 0.56],
                  [0.58, 0.64, 0.66],
                ]
              : rad < 8
                ? [
                    [0.13, 0.29, 0.62],
                    [0.34, 0.54, 0.8],
                  ]
                : hot
                  ? [
                      [0.17, 0.12, 0.13],
                      [0.46, 0.28, 0.2],
                    ]
                  : [
                      [0.46, 0.3, 0.19],
                      [0.8, 0.7, 0.56],
                    ],
        per = p[13] ?? p[4] ?? 365,
        known = p[12] !== null;
      if (!known) this.guessed = true;
      const mesh = new THREE.Mesh(
        this.sph,
        new THREE.ShaderMaterial({
          uniforms: {
            uBase: { value: new V(...(look[0] as [number, number, number])) },
            uAlt: { value: new V(...(look[1] as [number, number, number])) },
            uHue: this.hue,
            uS: this.S,
            uGas: { value: rad < 1.7 ? 0 : rad < 3.9 ? 1 : 2 },
            uSeed: { value: seed },
            uHot: { value: +((p[11] ?? 0) > 1500) },
          },
          vertexShader: ballVert,
          fragmentShader: ballFrag,
        }),
      );
      mesh.scale.setScalar(R2);
      mesh.quaternion.setFromUnitVectors(y, this.n);
      const n = 256,
        q = new Float32Array((n + 1) * 3),
        f = new Float32Array(n + 1);
      for (let i = 0; i <= n; i++) {
        const x = (i / n) * 2 - 1,
          t = Math.PI * Math.sign(x) * Math.abs(x) ** 3.2;
        /* closest together beside the planet, so the line runs through it at any zoom */ q.set(
          [
            (this.u.x * Math.cos(t) + this.w.x * Math.sin(t)) * r,
            (this.u.y * Math.cos(t) + this.w.y * Math.sin(t)) * r,
            (this.u.z * Math.cos(t) + this.w.z * Math.sin(t)) * r,
          ],
          3 * i,
        );
        f[i] = t / (2 * Math.PI);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(q, 3));
      g.setAttribute('f', new THREE.BufferAttribute(f, 1));
      const line = new THREE.Line(
        g,
        new THREE.ShaderMaterial({
          uniforms: { uCol: { value: new V(0.2, 0.36, 0.8) }, uA: { value: 0 }, uPhase: { value: 0 } },
          vertexShader: pathVert,
          fragmentShader: pathFrag,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      line.renderOrder = 3;
      line.frustumCulled = false;
      this.group.add(mesh, line);
      this.balls.push({
        mesh,
        line,
        r,
        R: R2,
        P: per,
        t0: p[12] ?? 0,
        per,
        th0: known ? 0 : (j * 0.381966 + (star % 97) / 97) % 1,
        known,
        pos: new V(),
        px: 0,
        tint: new V(0.35, 0.35, 0.35).addScaledVector(new V(...(look[1] as [number, number, number])), 1.1),
      });
    });
    const z = sys && mild(sys);
    if (z) {
      const i = z[0] * AUU,
        o = z[1] * AUU;
      if (i < this.outer * 6) {
        this.zone = [i, o];
        this.zoneMesh.scale.setScalar(o);
        this.zoneMesh.material.uniforms.uIn.value = i / o;
        this.zoneMesh.quaternion.setFromUnitVectors(y, this.n);
      }
    }
  }
  solve(ms: number): void {
    const d = days(ms);
    for (const b of this.balls) {
      const t = ((((d - b.t0) / b.per + b.th0) % 1) + 1) % 1,
        a = t * Math.PI * 2;
      b.pos
        .copy(this.u)
        .multiplyScalar(Math.cos(a) * b.r)
        .addScaledVector(this.w, Math.sin(a) * b.r);
      b.mesh.position.copy(b.pos);
      b.line.quaternion.setFromAxisAngle(this.n, a);
    }
    void DAY;
  }
  abs(j: number, o = new V()): V3 {
    return j >= 0 && this.balls[j] ? o.copy(this.balls[j].pos) : o.set(0, 0, 0);
  }
  size(j: number): number {
    return this.balls[j]?.R ?? this.R;
  }
  settle(origin: V3): void {
    this.origin.copy(origin);
    this.group.position.copy(origin).negate();
    this.S.value.copy(this.group.position);
  }
  update(cam: V3, pxk: number, now: number, focus: number, fade: number, dpr = 1): void {
    this.group.visible = this.star > 0 && fade > 0.003;
    if (!this.group.visible) return;
    this.T.value = now / 1000;
    const sd = cam.distanceTo(this.S.value);
    this.see.value = smooth(1.2, 4, (this.R / Math.max(sd, 1e-6)) * pxk) * fade;
    this.G.value = STAR_DIM * smooth(9, 5, sd / this.R) * +(focus < 0);
    this.ball.rotation.y = (now / 1000) * 0.004;
    for (let j = 0; j < this.balls.length; j++) {
      const b = this.balls[j],
        p = b.pos.clone().sub(this.origin);
      b.px = (b.R / Math.max(cam.distanceTo(p), 1e-6)) * pxk;
      b.mesh.visible = b.px > 0.35;
      b.line.material.uniforms.uA.value = this.showOrbits
        ? fade * (focus === j ? smooth(8, 40, cam.distanceTo(p) / b.R) : focus >= 0 ? 0.5 : 1)
        : 0;
    }
    // Too small to see at its true size, a world still gets a dot.
    const q = this.dots.geometry.attributes.position as THREE.BufferAttribute,
      c = this.dots.geometry.attributes.c as THREE.BufferAttribute,
      sp = (this.R / Math.max(sd, 1e-6)) * pxk,
      h = this.hue.value;
    q.setXYZ(0, 0, 0, 0);
    c.setXYZW(0, h.x * 1.6 + 0.4, h.y * 1.6 + 0.4, h.z * 1.6 + 0.4, 2 * smooth(5, 2, sp));
    for (let j = 0; j < 15; j++) {
      const b = this.balls[j];
      if (!b) {
        c.setXYZW(j + 1, 0, 0, 0, 0);
        continue;
      }
      q.setXYZ(j + 1, b.pos.x, b.pos.y, b.pos.z);
      c.setXYZW(j + 1, b.tint.x, b.tint.y, b.tint.z, smooth(3.2, 1.6, b.px));
    }
    q.needsUpdate = c.needsUpdate = true;
    this.dots.material.uniforms.uA.value = fade;
    this.px0.value = dpr;
    this.zoneMesh.visible = this.showZone && !!this.zone;
    this.zoneMesh.material.uniforms.uA.value = fade * (focus >= 0 ? 0.35 : 1);
  }
  rel(j: number, o = new V()): V3 {
    return this.abs(j, o).sub(this.origin);
  }
  labels(dist: number): Label[] {
    const o: Label[] = [{ id: 'x-1', text: this.name, pos: this.S.value, cls: 'big', rank: 300 }];
    this.balls.forEach((_, j) =>
      o.push({
        id: `x${j}`,
        text: this.sys!.p[j][0].startsWith(' ') ? this.sys!.p[j][0].trim() : this.sys!.p[j][0],
        pos: this.rel(j),
        cls: '',
        rank: 200 - j,
      }),
    );
    if (this.showZone && this.zone)
      o.push({
        id: '',
        text: 'Habitable zone',
        pos: this.w
          .clone()
          .multiplyScalar((this.zone[0] + this.zone[1]) / 2)
          .sub(this.origin),
        cls: 'shell',
        rank: 90,
      });
    void dist;
    return o;
  }
  px(id: string, cam: V3, pxk: number): number {
    const j = +id.slice(1);
    return j >= 0 ? this.balls[j].px : (this.R / Math.max(1e-6, cam.distanceTo(this.S.value))) * pxk;
  }
}
