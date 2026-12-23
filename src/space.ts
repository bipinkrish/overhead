/**
 * The Solar System layer: Sun, planets, moons, asteroids, spacecraft and their paths.
 * Everything is placed around a floating origin (whatever the camera is looking at), at a scale set by `tau` (see scales.ts).
 * Every number shown comes from the real positions, never from the drawing.
 */
import * as THREE from 'three';
import { Body } from 'astronomy-engine';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { BODIES, type BodyDef } from './bodies.ts';
import { CRAFT_MODEL } from './deep-meta.ts';
import { D2R, gmst } from './astro.ts';
import { axes, earthTurn } from './turn.ts';
import { loadAsteroids, loadBelt, loadCraft, loadMoons, type Craft } from './data.ts';
import { AU, DAY, J2000, bodyAu, craftAu, days, kepler, moonAu, type V3n } from './ephem.ts';
import { generic, nasa } from './models.ts';
import { AUU, E, K, RKM, clamp, helioLen, localLen, mixLog, smooth, squeeze } from './scales.ts';
import { NOISE } from './shaders.ts';
import type { StarField } from './sky.ts';

type V3 = THREE.Vector3;
const V = THREE.Vector3;

// ---------- shaders (linear light) ----------
const bodyVert = /* glsl */ `varying vec2 vUv;varying vec3 vN,vW,vT;void main(){vUv=uv;vN=normalize(mat3(modelMatrix)*normal);vT=normalize(mat3(modelMatrix)*vec3(-normal.z,0.,normal.x)+1e-6);vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`;
const bodyFrag = /* glsl */ `
uniform sampler2D tMap,tRing;uniform vec3 uTint,uAir,uC,uRingN,uS;uniform float uGain,uFill,uGas,uBump,uAirK,uRing,uR,uHaze,uTexel;varying vec2 vUv;varying vec3 vN,vW,vT;
void main(){
 vec3 n=normalize(vN),v=normalize(cameraPosition-vW),l=normalize(uS-vW);
 vec3 al=texture2D(tMap,vUv).rgb*uTint;
 if(uGas<.5){vec2 q=vec2(uTexel,uTexel*2.);vec3 k=vec3(.3,.6,.1);float hx=dot(texture2D(tMap,vUv+vec2(q.x,0.)).rgb-texture2D(tMap,vUv-vec2(q.x,0.)).rgb,k),hy=dot(texture2D(tMap,vUv+vec2(0.,q.y)).rgb-texture2D(tMap,vUv-vec2(0.,q.y)).rgb,k);vec3 t=normalize(vT-n*dot(n,vT)),b=cross(n,t);n=normalize(n-(t*hx+b*hy)*uBump);}
 float mu0=dot(n,l),mu=clamp(dot(normalize(vN),v),1e-3,1.),g0=dot(normalize(vN),l);
 float soft=uGas>.5?.10:.025,day=smoothstep(-soft,soft*2.2,g0),m0=max(mu0,0.);
 float rock=mix(m0,1.45*m0/(m0+mu),.55),gas=pow(m0,.92)*pow(mu,.24)*1.14;
 float li=mix(rock,gas,uGas)*day;
 float sh=0.;
 if(uRing>.5){float dn=dot(l,uRingN),h=dot(vW-uC,uRingN);if(-h/dn>0.){vec3 p=vW-uC+l*(-h/dn);float r=length(p)/uR,u=(r-1.236)/(2.327-1.236);if(u>0.&&u<1.)sh=texture2D(tRing,vec2(u,.5)).a;}li*=1.-.86*sh;}
 vec3 col=al*li*uGain;
 col=mix(col,uTint*pow(max(g0,0.),.8)*.72,uHaze);
 float f=pow(1.-mu,3.2),a=smoothstep(-.30,.45,g0);col+=uAir*uAirK*f*a*.62;col+=uAir*vec3(1.,.55,.36)*uAirK*f*exp(-pow((g0+.02)/.16,2.))*.36;
 col+=al*vec3(.55,.75,1.)*uFill;
 gl_FragColor=vec4(col,1.);
}`;
const airV = /* glsl */ `varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`;
const airF = /* glsl */ `uniform vec3 uAir,uC,uS;uniform float uR,uAirK;varying vec3 vW;uniform vec3 uRingN;uniform float uF;vec3 rnd(vec3 p){return p+uRingN*dot(p,uRingN)*uF;}void main(){vec3 o=rnd(cameraPosition-uC),d=normalize(rnd(vW-cameraPosition)),l=normalize(uS-uC);float t=max(-dot(o,d),0.);vec3 p=o+d*t;float h=length(p)/uR-.996;if(h<-.01)discard;h=max(h,0.);float g=dot(normalize(p),l);float day=smoothstep(-.35,.35,g),back=pow(max(dot(d,l),0.),6.);vec3 c=uAir*(exp(-h/.010)*.46+exp(-h/.034)*.17)*day;c+=mix(uAir,vec3(1.,.52,.24),.6)*exp(-h/.018)*back*exp(-g*g*9.)*1.1;gl_FragColor=vec4(c*uAirK,1.);}`;
export const sunFrag = /* glsl */ `${NOISE} uniform float uT,uG,uK;uniform vec3 uHue;varying vec2 vUv;varying vec3 vN,vW,vT;varying vec3 vP;void main(){vec3 n=normalize(vN),v=normalize(cameraPosition-vW);float mu=max(dot(n,v),0.);vec3 p=vP;
 vec3 q=p*5.+vec3(0.,uT*.03,0.);float w=fbm(q),w2=fbm(q*1.7+w*2.4+4.),g=fbm(p*26.+w2*3.4+uT*.05),fine=noise(p*120.+g*4.+uT*.12);float cell=clamp(smoothstep(.30,.72,g)*.62+fine*.24+smoothstep(.42,.66,w2)*.34-.06,0.,1.2);float band=exp(-pow((abs(p.y)-.32)/.17,2.));float spot=smoothstep(.615,.68,fbm(p*4.3+11.))*band;float fac=smoothstep(.50,.66,fbm(p*6.2+w2*1.5+3.))*(.35+band);
 float limb=.34+.66*pow(mu,.55);vec3 c=mix(vec3(1.75,.50,.085),vec3(4.7,2.45,.80),cell)*limb;c+=vec3(1.9,1.05,.42)*fac*(1.-mu*.7);c*=1.-spot*.72;c+=vec3(1.9,.45,.08)*pow(1.-mu,3.)*.8;c*=mix(vec3(1.),mix(vec3(.40,.27,.16),vec3(.26),uK),uG);c=mix(c,uHue*dot(c,vec3(.36,.46,.18))*1.25,uK);gl_FragColor=vec4(c,1.);}`;
export const coronaFrag = /* glsl */ `${NOISE} uniform float uT,uG,uSee,uK;uniform vec3 uHue;varying vec2 vUv;void main(){vec2 p=(vUv-.5)*2.;float r=length(p)*5.2;if(r>5.2)discard;vec2 d=p/max(length(p),1e-4);float st=fbm(vec3(d*2.6,uT*.012))*.75+fbm(vec3(d*8.,r*.25-uT*.02))*.42;float e=max(r-1.,0.);float a=exp(-e*2.9)*.95+exp(-e*.92)*.16*(.35+st*1.5);a*=uSee*smoothstep(.93,1.02,r)*(1.-smoothstep(3.6,5.2,r));gl_FragColor=vec4(mix(mix(vec3(1.,.66,.36),vec3(1.,.42,.14)*.62,uG),uHue*mix(.60,.24,uG),uK)*a*.62,1.);}`;
const ringFrag = /* glsl */ `uniform sampler2D tRing;uniform vec3 uS;uniform vec3 uC;uniform float uR;varying vec3 vW;varying float vR;uniform vec3 uRingN;uniform float uF;vec3 rnd(vec3 p){return p+uRingN*dot(p,uRingN)*uF;}void main(){float u=(vR-1.236)/(2.327-1.236);vec4 t=texture2D(tRing,vec2(u,.5));vec3 l=normalize(uS-vW),v=normalize(cameraPosition-vW),p=vW-uC;
 vec3 ps=rnd(p),ls=normalize(rnd(l));float b=dot(ps,ls),d2=dot(ps,ps)-b*b,pr=sqrt(max(d2,0.))/uR;float sh=b<0.?smoothstep(.955,1.0,pr):1.;
 float same=dot(uRingN,l)*dot(uRingN,v)>0.?1.:0.;float inc=clamp(abs(dot(uRingN,l))*4.5,.35,1.);float phase=.75+.6*pow(max(dot(l,v),0.),8.);float back=pow(max(dot(-l,v),0.),4.);
 vec3 c=t.rgb*(same>.5?1.02*phase:.26+(1.-t.a)*.7+back*1.2)*inc;gl_FragColor=vec4(c*mix(.05,1.,sh),clamp(t.a*1.06,0.,1.));}`;

/** Lines that know both rulers. Planet paths carry AU from the Sun, moon paths kilometres from their planet. */
const RULE = `uniform float uTau,uAuu;float hl(float r){if(uTau>.9995)return r*uAuu;if(uTau<.0005)return ${K.toFixed(6)}*log(1.+r/.3);return exp(mix(log(${K.toFixed(6)}*log(1.+r/.3)),log(r*uAuu),uTau));}`;
const pathVert = /* glsl */ `${RULE}attribute float f;uniform vec3 uO;uniform float uLocal,uR,uKm,uIn,uU;varying float vF;varying float vD;
void main(){float r=length(position);vec3 d=position/r;float s=uLocal>.5?uTau>.9995?r*uU:exp(mix(log(uR*(uIn+1.15*log(1.+r/(4.*uKm)))),log(r*uU),uTau)):hl(r);vec4 mv=viewMatrix*vec4(d*s+uO,1.);vF=f;vD=-mv.z;gl_Position=projectionMatrix*mv;}`;
const pathFrag = /* glsl */ `uniform vec3 uCol;uniform float uA,uPhase,uNear;varying float vF,vD;void main(){float b=1.-fract(uPhase-vF);gl_FragColor=vec4(uCol*(.10+.90*pow(b,2.6))*uA*smoothstep(uNear*.4,uNear*2.2,vD),1.);}`;
const trailVert = /* glsl */ `attribute float t;varying float vT;varying vec3 vP;void main(){vT=t;vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`;
const trailFrag = /* glsl */ `uniform vec3 uCol,uHere;uniform float uNow,uSpan;varying float vT;varying vec3 vP;void main(){float b=clamp(1.-(uNow-vT)/uSpan,0.,1.);gl_FragColor=vec4(uCol*(.10+.75*pow(b,1.6))*smoothstep(.017,.045,distance(vP,uHere)),1.);}`;
const beamFrag = /* glsl */ `uniform vec3 uHere;varying vec3 vP;varying float vT;void main(){gl_FragColor=vec4(vec3(.045,.11,.27)*smoothstep(.017,.05,distance(vP,uHere))+vT*0.,1.);}`;

export interface Live {
  def: BodyDef;
  au: V3n;
  abs: V3;
  pos: V3;
  R: number;
  R0: number;
  R1: number;
  px: number;
  mesh?: THREE.Mesh;
  mat?: THREE.ShaderMaterial;
  group: THREE.Group;
  loaded: boolean;
  spin: V3;
}
export interface Label {
  id: string;
  text: string;
  pos: V3;
  cls: string;
  rank: number;
  dy?: number;
}
export interface Facts {
  sun: number;
  earth: number;
  speed: number;
  ended: number | null;
}
const YEARS: Record<string, number> = {
  mercury: 87.969,
  venus: 224.701,
  earth: 365.256,
  mars: 686.98,
  jupiter: 4332.59,
  saturn: 10759.2,
  uranus: 30688.5,
  neptune: 60182,
  pluto: 90560,
};
/** Lines that end at a spacecraft take ever shorter steps on the way in, measured from the craft itself, so they stay sharp however far it is from the Sun. */
const NEAR = 26;
/** Which planets hold spacecraft closely enough that the squeezed ruler must follow the planet, with the distance in AU. */
const HOLD = [
  ['earth', 0.03],
  ['jupiter', 0.14],
  ['saturn', 0.12],
  ['mars', 0.01],
  ['venus', 0.01],
] as const;
export const isPast = (c: Craft) => c.end < days(Date.parse(c.generated + 'T00:00:00Z'));
export const lastDay = (c: Craft) => Math.min(c.end, c.t[c.t.length - 1]);

export class Space {
  readonly bodies = new Map<string, Live>();
  craft: Craft[] = [];
  ready = false;
  reduced = false;
  showCon = true;
  showOrbits = true;
  showBelt = true;
  target = '';
  modelExact = false;
  onChange = () => {};
  readonly sun = { value: new V() }; // where the Sun is, relative to the origin
  private origin = new V();
  private tau = 1;
  private tauL = 1;
  private ms = 0;
  private sunT = { value: 0 };
  private sunG = { value: 0 };
  private fill = { value: 0.01 };
  private sunR = { value: 1 };
  private sunSee = { value: 1 };
  private ringMesh!: THREE.Mesh;
  private rule = { uTau: { value: 1 }, uAuu: { value: AUU } };
  private paths: { line: THREE.Line; id: string; P: number; t0: number; mat: THREE.ShaderMaterial; moon: boolean }[] = [];
  private beltU = { ...this.rule, uD: { value: 0 }, uPx: { value: 1 }, uA: { value: 0 }, uO: this.sun };
  private rocks: THREE.InstancedMesh[] = [];
  private rockSrc: Float64Array | null = null;
  private rockEpoch = 0;
  private rockTick = 0;
  private here = { value: new V() };
  private trail: THREE.Line<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private trailPts: { au: V3n; t: number; hold: { id: string; au: V3n; w: number } | null }[] = [];
  private trailTau = -1;
  private trailAbs = new Float64Array(0);
  private beam: THREE.Line;
  private pulse: THREE.Points;
  private marks: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private dots: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private model: THREE.Group | null = null;
  private token = 0;
  private moons: Awaited<ReturnType<typeof loadMoons>>['moons'] | null = null;
  private small = new Map<string, any[]>();
  private loading = false;
  /** How far the view has left the Earth, 0 to 1. Paths, spacecraft and the asteroid belt fade with it. */
  far = 0;
  /** Falls to 0 as the whole system shrinks to a single star. */
  fade = 1;

  constructor(
    readonly scene: THREE.Object3D,
    readonly earth: THREE.Group,
    private tex: (u: string, s?: boolean) => Promise<THREE.Texture>,
  ) {
    const blank = new THREE.DataTexture(new Uint8Array([128, 124, 120, 255]), 1, 1);
    blank.colorSpace = THREE.SRGBColorSpace;
    blank.needsUpdate = true;
    const sph = new THREE.SphereGeometry(1, 128, 80),
      sphS = new THREE.SphereGeometry(1, 64, 40); // u=0 is 180 W, u=.5 is longitude 0 on +x
    for (const def of BODIES) {
      const R1 = (E * def.km) / RKM,
        R0 = def.id === 'sun' ? 1.95 : def.id === 'ceres' || def.id === 'vesta' ? 0.03 : Math.max(R1, 0.0045),
        group = def.id === 'earth' ? earth : new THREE.Group();
      const live: Live = {
        def,
        au: [0, 0, 0],
        abs: new V(),
        pos: group.position,
        R: R1,
        R0,
        R1,
        px: 0,
        group,
        loaded: def.kind === 'star' || !def.tex || def.id === 'earth',
        spin: new V(0, 1, 0),
      };
      this.bodies.set(def.id, live);
      if (def.id === 'earth') continue;
      scene.add(group);
      const u = {
        tMap: { value: blank },
        tRing: { value: blank },
        uS: this.sun,
        uTint: { value: new THREE.Color(def.tint && !def.tex ? def.tint : 0xffffff) },
        uAir: { value: new V(...((def.air ?? [0, 0, 0, 0]).slice(0, 3) as V3n)) },
        uAirK: { value: def.air?.[3] ?? 0 },
        uC: { value: group.position },
        uRingN: { value: live.spin },
        uGas: { value: +!!def.gas },
        uBump: { value: def.id === 'titan' ? 0.4 : def.kind === 'moon' || def.id === 'mercury' ? 2.6 : 1.5 },
        uRing: { value: 0 },
        uR: { value: R1 },
        uHaze: { value: def.id === 'titan' ? 0.86 : 0 },
        uTexel: { value: 1 / 2048 },
        uGain: { value: 1.18 },
        uFill: this.fill,
      };
      if (def.id === 'titan') u.uTint.value.set(def.tint!);
      const mat = (live.mat =
        def.kind === 'star'
          ? new THREE.ShaderMaterial({
              uniforms: {
                uT: this.sunT,
                uG: this.sunG,
                uK: { value: 0 },
                uHue: { value: new V(1, 1, 1) },
                uR: u.uR,
                uC: u.uC,
                uRingN: u.uRingN,
              },
              vertexShader: bodyVert.replace('void main(){', 'varying vec3 vP;void main(){vP=position;'),
              fragmentShader: sunFrag,
            })
          : new THREE.ShaderMaterial({ uniforms: u, vertexShader: bodyVert, fragmentShader: bodyFrag }));
      const mesh = (live.mesh = new THREE.Mesh(def.kind === 'moon' ? sphS : sph, mat)),
        f = 1 - (def.flat ?? 0);
      mesh.scale.y = f;
      group.add(mesh);
      if (def.air) {
        const a = new THREE.Mesh(
          new THREE.SphereGeometry(1.3, 64, 40),
          new THREE.ShaderMaterial({
            uniforms: {
              uAir: u.uAir,
              uAirK: u.uAirK,
              uR: u.uR,
              uC: u.uC,
              uS: this.sun,
              uRingN: u.uRingN,
              uF: { value: 1 / f - 1 },
            },
            vertexShader: airV,
            fragmentShader: airF,
            side: THREE.BackSide,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          }),
        );
        a.scale.y = f;
        a.renderOrder = 2;
        group.add(a);
      }
    }
    const cor = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: {
          uT: this.sunT,
          uG: this.sunG,
          uK: { value: 0 },
          uHue: { value: new V(1, 1, 1) },
          uSR: this.sunR,
          uO: this.sun,
          uSee: this.sunSee,
        },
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
    scene.add(cor);
    // rings
    const rg = new THREE.BufferGeometry(),
      rp: number[] = [],
      ri: number[] = [],
      N = 256;
    for (let i = 0; i <= N; i++)
      for (const q of [1.236, 2.327]) {
        const a = (i / N) * Math.PI * 2;
        rp.push(Math.cos(a) * q, 0, Math.sin(a) * q);
      }
    for (let i = 0; i < N; i++) {
      const a = i * 2;
      ri.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
    rg.setIndex(ri);
    const sat = this.bodies.get('saturn')!;
    this.ringMesh = new THREE.Mesh(
      rg,
      new THREE.ShaderMaterial({
        uniforms: {
          tRing: { value: blank },
          uS: this.sun,
          uC: sat.mat!.uniforms.uC,
          uRingN: sat.mat!.uniforms.uRingN,
          uR: sat.mat!.uniforms.uR,
          uF: { value: 1 / (1 - 0.098) - 1 },
        },
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        vertexShader:
          'varying vec3 vW;varying float vR;void main(){vR=length(position.xz);vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
        fragmentShader: ringFrag,
      }),
    );
    this.ringMesh.visible = false;
    this.ringMesh.renderOrder = 3;
    sat.group.add(this.ringMesh);
    this.trail = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.ShaderMaterial({
        uniforms: { uCol: { value: new V(0.32, 0.55, 1) }, uHere: this.here, uNow: { value: 0 }, uSpan: { value: 1 } },
        vertexShader: trailVert,
        fragmentShader: trailFrag,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.beam = new THREE.Line(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((NEAR + 1) * 3), 3)),
      new THREE.ShaderMaterial({
        uniforms: { uHere: this.here },
        vertexShader: trailVert,
        fragmentShader: beamFrag,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.beam.geometry.setAttribute('t', new THREE.Float32BufferAttribute(new Float32Array(NEAR + 1), 1));
    const pts = (n: number) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      g.setAttribute('tint', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
      g.setAttribute('sz', new THREE.BufferAttribute(new Float32Array(n), 1));
      return new THREE.Points(
        g,
        new THREE.ShaderMaterial({
          uniforms: { uPx: this.beltU.uPx },
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          vertexShader:
            'attribute vec3 tint;attribute float sz;uniform float uPx;varying vec3 vC;void main(){vC=tint;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=sz*uPx;if(sz<.05)gl_Position=vec4(9.,9.,9.,1.);}',
          fragmentShader:
            'varying vec3 vC;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vC*(1.-smoothstep(.30,1.,r)),1.);}',
        }),
      );
    };
    this.pulse = pts(1);
    this.marks = pts(64);
    this.dots = pts(BODIES.length);
    (this.pulse.geometry.attributes.sz as THREE.BufferAttribute).setX(0, 9);
    this.pulse.visible = false;
    this.trail.visible = this.beam.visible = false;
    const tints: Record<string, number> = {
        sun: 0xffe2b0,
        mercury: 0xb8aba0,
        venus: 0xffe9c4,
        earth: 0x9cc4ff,
        mars: 0xff9a66,
        jupiter: 0xf2d9b8,
        saturn: 0xf3dda6,
        uranus: 0xa9e6ee,
        neptune: 0x7ea6ff,
        pluto: 0xd8c2a8,
      },
      c = new THREE.Color();
    BODIES.forEach((b, i) => {
      c.set(tints[b.id] ?? 0xb9b6b0);
      (this.dots.geometry.attributes.tint as THREE.BufferAttribute).setXYZ(i, c.r * 1.3, c.g * 1.3, c.b * 1.3);
    });
    for (const [o, r] of [
      [this.trail, 4],
      [this.beam, 4],
      [this.pulse, 5],
      [this.marks, 4],
      [this.dots, 4],
    ] as const) {
      o.frustumCulled = false;
      o.renderOrder = r;
      scene.add(o);
    }
    this.drawPlanetPaths(Date.now());
  }

  /** Small things first, so the way out of Earth orbit is never empty. Maps follow in order of who you meet. */
  async load(): Promise<void> {
    if (this.loading) return;
    this.loading = true;
    const get = async (id: string) => {
      const b = this.bodies.get(id)!;
      if (!b.def.tex || b.loaded) return;
      const t = await this.tex(`./tex/${b.def.tex}.webp`, true);
      b.mat!.uniforms.tMap.value = t;
      b.mat!.uniforms.uTexel.value = 1 / (t.image as any).width;
      b.loaded = true;
    };
    const moon = get('moon').catch(() => {});
    void loadMoons()
      .then((m) => {
        this.moons = m.moons;
        this.drawMoonPaths();
      })
      .catch(() => {});
    void this.tex('./tex/saturn-ring.png', true)
      .then((t) => {
        t.wrapS = THREE.ClampToEdgeWrapping;
        (this.ringMesh.material as THREE.ShaderMaterial).uniforms.tRing.value = t;
        const s = this.bodies.get('saturn')!.mat!.uniforms;
        s.tRing.value = t;
        s.uRing.value = 1;
        this.ringMesh.visible = true;
      })
      .catch(() => {});
    void loadAsteroids()
      .then((a) => this.asteroids(a.data))
      .catch(() => {});
    void loadBelt()
      .then((b) => this.field(b))
      .catch(() => {});
    const c = await loadCraft().catch(() => null);
    if (c) this.craft = c.craft;
    this.ready = true;
    this.onChange();
    await moon;
    await Promise.all(BODIES.filter((b) => b.kind !== 'moon' && b.tex).map((b) => get(b.id).catch(() => {})));
    for (const b of BODIES.filter((x) => x.kind === 'moon' && x.tex)) await get(b.id).catch(() => {});
  }

  // ---------- positions ----------
  private moonKm(d: BodyDef, ms: number): V3n {
    if (d.id === 'moon') {
      const m = moonAu(ms);
      return [m[0] * AU, m[1] * AU, m[2] * AU];
    }
    const e = this.moons?.[d.name];
    if (!e) return [d.km * 1e2, 0, 0];
    // Shape, tilt and phase from Horizons at its epoch; mean motion from the published sidereal period.
    const dt = ms / DAY + 2440587.5 - e.ep;
    return kepler(e.a, e.e, e.i, e.om, e.w, e.ma + (360 / Math.abs(d.period!)) * dt);
  }
  /** Heliocentric scene position for a real one. */
  private put(p: ArrayLike<number>, tau: number, o = new V()): V3 {
    const r = Math.hypot(p[0], p[1], p[2]) || 1e-9,
      s = helioLen(r, tau) / r;
    return o.set(p[0] * s, p[2] * s, -p[1] * s);
  }
  private local(par: Live, km: V3n, tau: number, o: V3): V3 {
    const r = Math.hypot(...km),
      s = localLen(par.R, par.def.km, r, tau, par.def.id === 'saturn') / r;
    return o.set(km[0] * s, km[2] * s, -km[1] * s);
  }
  /** Work out where everything is, relative to the Sun. Nothing is drawn yet: the camera decides the origin first. */
  solve(ms: number, tau: number, tauL: number): void {
    this.ms = ms;
    this.tau = tau;
    this.tauL = tauL;
    const date = new Date(ms),
      n = new V(),
      x = new V(),
      z = new V(),
      M = new THREE.Matrix4(),
      g = gmst(ms);
    for (const b of this.bodies.values()) {
      const d = b.def;
      b.R = mixLog(b.R0, b.R1, d.parent ? tauL : tau);
      if (d.kind === 'star') {
        this.sunR.value = b.R;
        b.group.quaternion.setFromAxisAngle(n.set(0, 1, 0), ((ms / DAY / 25.38) % 1) * Math.PI * 2);
        continue;
      }
      if (d.parent) {
        const p = this.bodies.get(d.parent)!,
          k = this.moonKm(d, ms);
        b.au = [p.au[0] + k[0] / AU, p.au[1] + k[1] / AU, p.au[2] + k[2] / AU];
        this.local(p, k, tauL, b.abs);
        x.copy(b.abs).multiplyScalar(-1).normalize();
        b.abs.add(p.abs);
        // The Moon turns as measured, nodding a little from side to side. The others are taken to keep one face to their planet.
        if (d.id === 'moon') axes(Body.Moon, date, n, x);
        else {
          n.copy(p.spin);
          n.addScaledVector(x, -n.dot(x)).normalize();
        }
        z.crossVectors(x, n);
        b.spin.copy(n);
        b.group.quaternion.setFromRotationMatrix(M.makeBasis(x, n, z));
      } else if (d.id === 'earth') {
        b.au = bodyAu('Earth', ms);
        this.put(b.au, tau, b.abs);
        earthTurn(ms, b.group.quaternion, g);
        b.spin.set(0, 1, 0).applyQuaternion(b.group.quaternion);
      } else {
        if (d.ae) {
          b.au = bodyAu(d.ae, ms);
          axes(Body[d.ae as keyof typeof Body], date, n, x);
        } else {
          const a = this.small.get(d.id);
          if (a) b.au = kepler(a[2], a[3], a[4], a[5], a[6], a[7] + (0.9856076686 / a[2] ** 1.5) * (ms / DAY + 40587 - a[8]));
          else b.au = [2.7, 0, 0];
          const W = (ms / DAY) * (d.id === 'ceres' ? 2.6457 : 4.4939) * Math.PI * 2;
          n.set(0.1, 0.99, 0.05).normalize();
          x.set(Math.cos(W), 0, -Math.sin(W));
          x.addScaledVector(n, -x.dot(n)).normalize();
        }
        this.put(b.au, tau, b.abs);
        b.group.quaternion.setFromRotationMatrix(M.makeBasis(x, n, z.crossVectors(x, n)));
        b.spin.copy(n);
      }
    }
  }
  private craftAbs(p: V3n, tau: number, hold: { id: string; au: V3n; w: number } | null, now: boolean, o = new V()): V3 {
    this.put(p, tau, o);
    if (!hold) return o;
    const b = this.bodies.get(hold.id)!,
      km: V3n = [(p[0] - hold.au[0]) * AU, (p[1] - hold.au[1]) * AU, (p[2] - hold.au[2]) * AU];
    return o.lerp(this.local(b, km, this.tauL, new V()).add(now ? b.abs : this.put(hold.au, tau)), hold.w);
  }
  private holdOf(p: V3n, ms: number, now: boolean) {
    for (const [id, T] of HOLD) {
      const b = this.bodies.get(id)!;
      const au = now ? b.au : bodyAu(b.def.ae!, ms),
        r = Math.hypot(p[0] - au[0], p[1] - au[1], p[2] - au[2]);
      if (r < 2 * T) return { id, au, w: 1 - smooth(T, 2 * T, r) };
    }
    return null;
  }
  /** Where something is right now, relative to the Sun. Craft without data for this date stay at their last saved point. */
  abs(id: string, o = new V()): V3 {
    const c = this.craft.find((k) => k.id === id);
    if (c) {
      const p = craftAu(c, Math.min(days(this.ms), lastDay(c))),
        past = days(this.ms) > lastDay(c);
      return this.craftAbs(
        p,
        this.tau,
        past ? this.holdOf(p, J2000 + lastDay(c) * DAY, false) : this.holdOf(p, this.ms, true),
        !past,
        o,
      );
    }
    const b = this.bodies.get(id);
    return b ? o.copy(b.abs) : o.set(0, 0, 0);
  }
  kin(a: string, b: string): boolean {
    const home = (id: string) => this.bodies.get(id)?.def.parent ?? id;
    return home(a) === home(b);
  }
  /** Distance between two bodies' neighbourhoods at a given scale. Things in the same neighbourhood use where they are now. */
  gap(a: string, b: string, tau: number): number {
    if (this.kin(a, b)) return this.abs(a).distanceTo(this.abs(b));
    const at = (id: string) => {
      const c = this.craft.find((k) => k.id === id);
      return this.put(c ? craftAu(c, Math.min(days(this.ms), lastDay(c))) : (this.bodies.get(id)?.au ?? [0, 0, 0]), tau);
    };
    return at(a).distanceTo(at(b));
  }
  /** Something so many km from a world's centre, where it is in the scene now. */
  beside(id: string, km: V3n): V3 {
    const b = this.bodies.get(id)!;
    return this.local(b, km, this.tauL, new V()).add(b.pos);
  }
  /** A place on a world's ground, given as a direction from its centre in its own longitudes. */
  onBody(id: string, dir: V3): V3 {
    const b = this.bodies.get(id)!;
    dir.y *= 1 - (b.def.flat ?? 0);
    return dir
      .applyQuaternion(b.group.quaternion)
      .multiplyScalar(b.R * 1.0012)
      .add(b.pos);
  }
  size(id: string): number {
    return this.bodies.get(id)?.R ?? 0.02;
  }
  /** Size on arrival: true for everything but the Sun and the two small worlds kept large among the rocks. */
  sizeAt(id: string, trueOn: boolean): number {
    const b = this.bodies.get(id);
    return !b ? 0.02 : trueOn || !(id === 'sun' || id === 'ceres' || id === 'vesta') ? b.R1 : b.R0;
  }
  rel(id: string, o = new V()): V3 {
    return this.abs(id, o).sub(this.origin);
  }
  known(c: Craft): boolean {
    const d = days(this.ms);
    return d >= c.t[0] - 0.001 && d <= lastDay(c) + 0.001;
  }

  /** Put everything where the camera's origin says it goes. */
  settle(origin: V3): void {
    this.origin.copy(origin);
    this.sun.value.copy(origin).multiplyScalar(-1);
    this.rule.uTau.value = this.tau;
    this.beltU.uD.value = days(this.ms);
    for (const b of this.bodies.values()) {
      b.pos.copy(b.abs).sub(origin);
      if (!b.mesh) continue;
      const f = 1 - (b.def.flat ?? 0);
      b.group.scale.setScalar(b.R);
      b.mesh.scale.y = f;
      b.mat!.uniforms.uR.value = b.R;
    }
  }

  facts(id: string, ms: number): Facts | null {
    const c = this.craft.find((k) => k.id === id),
      b = this.bodies.get(id),
      dd = days(ms);
    let t = ms,
      ended: number | null = null,
      f: (t: number) => V3n;
    if (c) {
      if (dd < c.t[0]) {
        t = J2000 + c.t[0] * DAY + 2e6;
        ended = t;
      } else if (lastDay(c) < dd) {
        t = J2000 + lastDay(c) * DAY - 6e4;
        ended = J2000 + lastDay(c) * DAY;
      }
      f = (q) => craftAu(c, days(q));
    } else if (!b) return null;
    else if (b.def.kind === 'star') f = () => [0, 0, 0];
    else if (b.def.parent) {
      const p = this.bodies.get(b.def.parent)!;
      f = (q) => {
        const a = bodyAu(p.def.ae!, q),
          k = this.moonKm(b.def, q);
        return [a[0] + k[0] / AU, a[1] + k[1] / AU, a[2] + k[2] / AU];
      };
    } else if (b.def.ae) f = (q) => bodyAu(b.def.ae!, q);
    else {
      const a = this.small.get(id);
      if (!a) return null;
      f = (q) => kepler(a[2], a[3], a[4], a[5], a[6], a[7] + (0.9856076686 / a[2] ** 1.5) * (q / DAY + 40587 - a[8]));
    }
    const h = 1800e3,
      hi = Math.min(t + h, c ? J2000 + lastDay(c) * DAY : Infinity),
      p = f(t),
      q0 = f(t - h),
      q1 = f(hi),
      span = (hi - t + h) / 1000,
      e = bodyAu('Earth', t);
    let earth = Math.hypot(p[0] - e[0], p[1] - e[1], p[2] - e[2]) * AU;
    if (id === 'moon') earth = Math.hypot(...moonAu(t)) * AU;
    if (id === 'earth') earth = 0;
    return {
      sun: Math.hypot(...p) * AU,
      earth,
      speed: (Math.hypot(q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]) * AU) / span,
      ended,
    };
  }

  // ---------- drawing ----------
  private path(id: string, P: number, t0: number, pts: ArrayLike<number>[], moon: boolean, par?: Live): void {
    const p = new Float32Array(pts.length * 3),
      f = new Float32Array(pts.length);
    pts.forEach((v, i) => {
      p.set([v[0], v[2], -v[1]], 3 * i);
      f[i] = i / (pts.length - 1);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('f', new THREE.BufferAttribute(f, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTau: moon ? { value: 0 } : this.rule.uTau,
        uAuu: this.rule.uAuu,
        uO: { value: moon ? par!.pos : this.sun.value },
        uLocal: { value: +moon },
        uR: { value: 1 },
        uKm: { value: par?.def.km ?? 1 },
        uIn: { value: par?.def.id === 'saturn' ? 2.05 : 1.4 },
        uU: { value: E / RKM },
        uCol: { value: new V(0.2, 0.36, 0.8) },
        uA: { value: 0 },
        uPhase: { value: 0 },
        uNear: { value: 0.1 },
      },
      vertexShader: pathVert,
      fragmentShader: pathFrag,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const line = new THREE.Line(g, mat);
    line.frustumCulled = false;
    line.renderOrder = 3;
    line.visible = false;
    this.scene.add(line);
    this.paths.push({ line, id, P, t0, mat, moon });
  }
  private drawPlanetPaths(ms: number): void {
    for (const [id, P] of Object.entries(YEARS)) {
      const n = id === 'mercury' || id === 'earth' ? 512 : 360,
        ae = BODIES.find((b) => b.id === id)!.ae!,
        a0 = bodyAu(ae, ms),
        pts = Array.from({ length: n + 1 }, (_, i) => (i === n ? a0 : bodyAu(ae, ms - P * DAY * (1 - i / n))));
      this.path(id, P, ms - P * DAY, pts, false);
    }
  }
  private drawMoonPaths(): void {
    for (const b of this.bodies.values()) {
      if (!b.def.parent) continue;
      const par = this.bodies.get(b.def.parent)!,
        P = Math.abs(b.def.period!);
      if (b.def.id === 'moon') {
        const t0 = Date.now() - P * DAY;
        this.path(
          'moon',
          P,
          t0,
          Array.from({ length: 257 }, (_, i) => this.moonKm(b.def, t0 + (i / 256) * P * DAY)),
          true,
          par,
        );
        continue;
      }
      const e = this.moons?.[b.def.name];
      if (!e) continue;
      const ep = (e.ep - 2440587.5) * DAY,
        sgn = 1;
      this.path(
        b.def.id,
        P * sgn,
        ep - (e.ma / 360) * P * DAY,
        Array.from({ length: 193 }, (_, i) => kepler(e.a, e.e, e.i, e.om, e.w, (i / 192) * 360)),
        true,
        par,
      );
    }
  }
  private asteroids(all: any[][]): void {
    const data = all.filter((a) => a[2] > 0 && a[3] < 1),
      n = data.length,
      P = new Float32Array(n * 3),
      Q = new Float32Array(n * 3),
      K1 = new Float32Array(n * 4);
    data.forEach((a, k) => {
      if (a[0] === '1 Ceres') this.small.set('ceres', a);
      if (a[0] === '4 Vesta') this.small.set('vesta', a);
      const p = kepler(1, 0, a[4], a[5], a[6], 0),
        q = kepler(1, 0, a[4], a[5], a[6], 90),
        b = Math.sqrt(1 - a[3] ** 2);
      for (let j = 0; j < 3; j++) {
        P[3 * k + j] = p[j] * a[2];
        Q[3 * k + j] = q[j] * a[2] * b;
      }
      K1.set(
        [
          a[3],
          (a[7] - (0.9856076686 / a[2] ** 1.5) * (a[8] - 51544.5)) * D2R,
          (0.9856076686 / a[2] ** 1.5) * D2R,
          clamp(3.1 - (a[9] - 5) * 0.16, 1.1, 3.2),
        ],
        4 * k,
      );
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('q', new THREE.BufferAttribute(Q, 3));
    g.setAttribute('k', new THREE.BufferAttribute(K1, 4));
    this.addBelt(
      g,
      'attribute vec3 q;attribute vec4 k;',
      'float M=mod(k.y+k.z*uD,6.2831853),E=M+k.x*sin(M);for(int i=0;i<6;i++)E-=(E-k.x*sin(E)-M)/(1.-k.x*cos(E));vec3 p=position*(cos(E)-k.x)+q*sin(E);float sz=k.w;',
      '.80',
    );
    this.onChange();
  }
  private field(b: { epoch: number; count: number; b64: string }): void {
    const raw = Uint8Array.from(atob(b.b64), (c) => c.charCodeAt(0)),
      u = new Uint16Array(raw.buffer),
      p = new Float32Array(b.count * 3);
    for (let i = 0; i < b.count; i++) {
      p[3 * i] = (u[3 * i] / 65535) * Math.PI * 2;
      p[3 * i + 1] = (u[3 * i + 1] / 65535 - 0.5) * Math.PI;
      p[3 * i + 2] = (u[3 * i + 2] / 65535) * 8;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.addBelt(
      g,
      '',
      `float l=position.x+.01720209895*(uD-${(b.epoch - 2451545).toFixed(4)})/pow(position.z,1.5);vec3 p=position.z*vec3(cos(position.y)*cos(l),cos(position.y)*sin(l),sin(position.y));float sz=.95+fract(position.x*917.)*.55;`,
      '.34',
    );
    // the same points feed the rocks you meet up close
    this.rockSrc = new Float64Array(b.count * 3);
    this.rockSrc.set(p);
    this.rockEpoch = b.epoch - 2451545;
    this.makeRocks();
  }
  private addBelt(g: THREE.BufferGeometry, attr: string, body: string, a: string): void {
    const m = new THREE.ShaderMaterial({
      uniforms: this.beltU,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `${RULE}uniform float uD,uPx;uniform vec3 uO;varying float vA;${attr}void main(){${body}float r=length(p);p*=hl(r)/r;vec4 mv=viewMatrix*vec4(vec3(p.x,p.z,-p.y)+uO,1.);gl_Position=projectionMatrix*mv;float d=-mv.z*mix(1.,.0012,uTau);float q=sz*uPx*clamp(pow(22./max(d,.1),.4),.8,2.1),w2=max(q,2.6);gl_PointSize=w2;vA=${a}*pow(q/w2,1.6)*smoothstep(.12,.7,d)*clamp(40./max(d,1.),.35,1.);}`,
      fragmentShader:
        'uniform float uA;varying float vA;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vec3(.80,.70,.58)*(1.-smoothstep(.2,1.,r)),vA*uA);}',
    });
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;
    p.renderOrder = 2;
    this.belts.push(p);
    this.scene.add(p);
  }
  private belts: THREE.Points[] = [];
  private makeRocks(): void {
    const n3 = (x: number, y: number, z: number) =>
      Math.sin(x * 1.7 + y * 2.3 + z * 0.9) * 0.5 +
      Math.sin(x * 3.1 - z * 2.7 + 1.3) * 0.28 +
      Math.sin(y * 4.3 + z * 3.9 + x * 1.1) * 0.22;
    for (let k = 0; k < 4; k++) {
      const g0 = new THREE.IcosahedronGeometry(1, 22);
      g0.deleteAttribute('normal');
      g0.deleteAttribute('uv');
      const g = mergeVertices(g0),
        p = g.attributes.position as THREE.BufferAttribute,
        v = new V(),
        s = [1, 0.72 + k * 0.05, 0.62 + ((k * 7) % 4) * 0.07];
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).normalize();
        const o = k * 9.7;
        let r =
          1 +
          0.26 * n3(v.x * 1.5 + o, v.y * 1.5, v.z * 1.5) +
          0.09 * n3(v.x * 4.6, v.y * 4.6 + o, v.z * 4.6) +
          0.035 * n3(v.x * 13 + o, v.y * 13, v.z * 13);
        for (let c = 0; c < 7; c++) {
          const a = c * 2.4 + o,
            h = Math.sin(c * 1.9 + o),
            d = Math.acos(
              clamp(v.x * Math.cos(a) * Math.sqrt(1 - h * h) + v.y * h + v.z * Math.sin(a) * Math.sqrt(1 - h * h), -1, 1),
            ),
            w = 0.2 + 0.2 * Math.abs(Math.sin(c * 3.3 + o));
          if (d < w * 1.35) r += d < w ? -0.13 * w * 3 * (1 - (d / w) ** 2) : 0.035 * (1 - Math.abs(d - w * 1.15) / (w * 0.2));
        }
        p.setXYZ(i, v.x * r * s[0], v.y * r * s[1], v.z * r * s[2]);
      }
      g.computeVertexNormals();
      const m = new THREE.InstancedMesh(
        g,
        new THREE.MeshStandardMaterial({
          color: [0x8b7f72, 0x6f6a66, 0x9a8a76, 0x5d5a59][k],
          roughness: 0.96,
          metalness: 0.02,
          envMapIntensity: 0.12,
        }),
        90,
      );
      m.count = 0;
      m.frustumCulled = false;
      this.rocks.push(m);
      this.scene.add(m);
    }
  }
  private updateRocks(cam: V3): void {
    if (!this.rockSrc || !this.rocks.length) return;
    const c = cam.clone().add(this.origin),
      r = c.length(),
      home = this.target === 'ceres' || this.target === 'vesta' || this.target === '';
    if (!this.showBelt || this.tau > 0.02 || !home || r < 12.5 || r > 19 || Math.abs(c.y) > 4) {
      for (const m of this.rocks) m.count = 0;
      return;
    }
    const s = this.rockSrc,
      d = days(this.ms) - this.rockEpoch,
      best: [number, number, number, number, number][] = [],
      lim = 2.4;
    for (let i = 0; i < s.length; i += 3) {
      const l = s[i] + (0.01720209895 * d) / s[i + 2] ** 1.5,
        q = squeeze(s[i + 2]),
        cb = Math.cos(s[i + 1]),
        x = q * cb * Math.cos(l),
        y = q * Math.sin(s[i + 1]),
        z = -q * cb * Math.sin(l),
        D = (x - c.x) ** 2 + (y - c.y) ** 2 + (z - c.z) ** 2;
      if (D < lim * lim && D > 0.02) best.push([D, x, y, z, i / 3]);
    }
    best.sort((a, b) => a[0] - b[0]);
    const cnt = [0, 0, 0, 0],
      M = new THREE.Matrix4(),
      Q = new THREE.Quaternion(),
      ax = new V(),
      o = this.origin;
    for (const [D, x, y, z, i] of best.slice(0, 340)) {
      const k = i % 4;
      if (cnt[k] >= 90) continue;
      const h = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1,
        sz = (0.006 + 0.015 * h ** 3) * smooth(lim, lim * 0.7, Math.sqrt(D));
      ax.set(Math.sin(i), Math.cos(i * 1.7), Math.sin(i * 2.3)).normalize();
      Q.setFromAxisAngle(ax, i + (this.ms / 3.6e6) * (0.4 + h));
      M.compose(new V(x - o.x, y - o.y, z - o.z), Q, new V(sz, sz, sz));
      this.rocks[k].setMatrixAt(cnt[k]++, M);
    }
    this.rocks.forEach((m, k) => {
      m.count = cnt[k];
      m.instanceMatrix.needsUpdate = true;
    });
  }

  // ---------- choosing a spacecraft ----------
  choose(id: string): void {
    if (id === this.target) return;
    this.target = id;
    this.token++;
    if (this.model) {
      this.scene.remove(this.model);
      this.model = null;
    }
    this.trail.visible = this.beam.visible = this.pulse.visible = false;
    this.trailPts = [];
    const c = this.craft.find((k) => k.id === id);
    if (!c) return;
    const tok = this.token,
      add = (g: THREE.Group, exact: boolean) => {
        if (tok !== this.token) return;
        this.model = g;
        this.modelExact = exact;
        g.traverse((o) => {
          o.renderOrder = 6;
        });
        this.scene.add(g);
        this.onChange();
      },
      nm = CRAFT_MODEL[id];
    if (nm)
      nasa(nm)
        .then((g) => add(g, true))
        .catch(() => add(generic('probe'), false));
    else add(generic('probe'), false);
    // Laps would pile up, so orbiters keep only their recent months.
    this.trail.material.uniforms.uSpan.value =
      id === 'parker-solar-probe' ? 150 : id === 'juno' ? 260 : Math.max(1, Math.min(days(Date.now()), lastDay(c)) - c.t[0]);
    const from = id === 'parker-solar-probe' || id === 'juno' ? days(Date.now()) - 900 : -1e9,
      each = c.v ? 8 : 1,
      ts: number[] = [];
    for (let i = 0; i < c.t.length; i++)
      if (c.t[i] > from)
        for (let j = 0; j < (i < c.t.length - 1 ? each : 1); j++)
          ts.push(c.t[i] + ((((c.t[i + 1] ?? 0) - c.t[i]) * j) / each) * +(j > 0));
    this.trailPts = ts.map((t) => {
      const au = craftAu(c, t);
      return { au, t, hold: this.holdOf(au, J2000 + t * DAY, false) };
    });
    this.trailTau = -1;
  }

  private drawTrail(here: V3, dd: number): void {
    const P = this.trailPts,
      A = this.trailAbs,
      o = this.origin,
      g = this.trail.geometry;
    let n = 0;
    while (n < P.length && P[n].t < dd) n++;
    if (!g.attributes.position || g.attributes.position.count !== P.length + NEAR + 1) {
      g.dispose();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((P.length + NEAR + 1) * 3), 3));
      g.setAttribute('t', new THREE.BufferAttribute(new Float32Array(P.length + NEAR + 1), 1));
    }
    const p = g.attributes.position as THREE.BufferAttribute,
      t = g.attributes.t as THREE.BufferAttribute;
    for (let i = 0; i < n; i++) {
      p.setXYZ(i, A[3 * i] - o.x, A[3 * i + 1] - o.y, A[3 * i + 2] - o.z);
      t.setX(i, P[i].t);
    }
    let m = n;
    if (n && n < P.length) {
      const x = p.getX(n - 1) - here.x,
        y = p.getY(n - 1) - here.y,
        z = p.getZ(n - 1) - here.z,
        dt = dd - P[n - 1].t;
      for (let k = 1; k <= NEAR + 1; k++) {
        const f = k > NEAR ? 0 : 2 ** -k;
        p.setXYZ(m, here.x + x * f, here.y + y * f, here.z + z * f);
        t.setX(m++, dd - dt * f);
      }
    }
    g.setDrawRange(0, m);
    p.needsUpdate = t.needsUpdate = true;
    this.trail.visible = m > 1;
  }

  /** Everything that depends on the camera or the clock but not on where things are. */
  update(
    cam: THREE.PerspectiveCamera,
    h: number,
    dt: number,
    now: number,
    close: string,
    all: boolean,
    stars: StarField | null,
    trueOn: boolean,
  ): void {
    const c = cam.position,
      k = (r: number) => 1 - Math.exp(-dt * r),
      dd = days(this.ms),
      pxk = h / (2 * Math.tan((cam.fov * D2R) / 2));
    this.sunT.value = now / 1000;
    this.beltU.uA.value += ((this.showBelt ? this.far * (trueOn ? 0.4 : 1 - this.tau) : 0) - this.beltU.uA.value) * k(5);
    for (const b of this.belts) b.visible = this.beltU.uA.value > 0.004;
    const sd = c.distanceTo(this.sun.value);
    this.sunSee.value = smooth(1.2, 4, (this.sunR.value / Math.max(sd, 1e-6)) * pxk) * this.fade;
    this.sunG.value += ((close === 'sun' && sd < this.sunR.value * 6 ? 1 : 0) - this.sunG.value) * k(2.5);
    this.fill.value += ((close && close !== 'earth' ? 0.007 : close === 'earth' ? 0.003 : 0.085) - this.fill.value) * k(3);
    const fam = this.bodies.get(close)?.def,
      dp = this.dots.geometry.attributes.position as THREE.BufferAttribute,
      ds = this.dots.geometry.attributes.sz as THREE.BufferAttribute,
      D = close ? c.distanceTo(this.rel(close)) : 0;
    let i = 0;
    for (const b of this.bodies.values()) {
      const d = c.distanceTo(b.pos),
        q = b.def; // Among the rocks the ruler stays squeezed, so far-off planets are held to a believable size.
      if ((close === 'ceres' || close === 'vesta') && q.id !== close && q.id !== 'sun' && this.tau < 0.5) {
        b.R = Math.min(b.R, d * 0.006);
        b.group.scale.setScalar(b.R);
        if (b.mat) b.mat.uniforms.uR.value = b.R;
      }
      b.px = (b.R / Math.max(d, 1e-6)) * pxk;
      // Squeezed distances can put an unrelated planet between the camera and its subject. Step around it.
      if (q.id !== 'earth')
        b.group.visible =
          this.tau > 0.5 ||
          !close ||
          all ||
          q.id === close ||
          q.parent === close ||
          q.id === fam?.parent ||
          q.parent === (fam?.parent ?? '-') ||
          d - b.R > D * 0.8;
      if (b.mesh) b.mesh.visible = b.px > 0.35;
      const par = q.parent ? this.bodies.get(q.parent)! : null,
        seen =
          b.group.visible && (!par || par.px > 5 || q.id === close) && ((q.id !== 'ceres' && q.id !== 'vesta') || this.far > 0.5),
        s = seen ? smooth(2.4, 0.9, b.px) * (par ? 2.2 : q.id === 'sun' ? 7 : 3.8) : 0;
      dp.setXYZ(i, b.pos.x, b.pos.y, b.pos.z);
      ds.setX(i, (q.id === 'earth' ? s * this.far : s) * this.fade);
      i++;
    }
    dp.needsUpdate = ds.needsUpdate = true;
    for (const p of this.paths) {
      const b = this.bodies.get(p.id)!,
        par = p.moon ? this.bodies.get(b.def.parent!)! : null,
        u = p.mat.uniforms;
      let a = this.showOrbits ? this.far * (p.moon || trueOn ? 1 : 1 - 0.8 * this.tau) : 0;
      if (par) {
        u.uR.value = par.R;
        a *=
          smooth(p.id === 'moon' ? 80 : 26, p.id === 'moon' ? 40 : 14, c.distanceTo(par.pos) / par.R / (1 + 12 * this.tauL)) *
          0.42 *
          +par.group.visible;
      } else a *= p.id === close ? smooth(8, 60, D / b.R) : close ? 0.4 + 0.6 * smooth(3, 30, D / this.size(close) / 4) : 1;
      u.uA.value = a;
      u.uPhase.value = ((((this.ms - p.t0) / DAY / p.P) % 1) + 1) % 1;
      if (par) u.uTau.value = this.tauL;
      u.uNear.value = par ? 0.0001 : p.id === close ? 0.0001 : 0.35 * (this.tau > 0.5 ? 0.01 : 1);
      p.line.visible = a > 0.01;
    }
    const mp = this.marks.geometry.attributes.position as THREE.BufferAttribute,
      ms = this.marks.geometry.attributes.sz as THREE.BufferAttribute,
      mt = this.marks.geometry.attributes.tint as THREE.BufferAttribute,
      p = new V();
    this.craft.forEach((k2, j) => {
      const ok = this.known(k2) && k2.id !== this.target;
      if (ok) {
        this.rel(k2.id, p);
        mp.setXYZ(j, p.x, p.y, p.z);
        mt.setXYZ(j, 0.5, 0.78, 1.5);
      }
      ms.setX(j, ok ? 5.5 * this.far : 0);
    });
    mp.needsUpdate = ms.needsUpdate = mt.needsUpdate = true;
    const cr = this.craft.find((q) => q.id === this.target);
    if (cr) {
      this.rel(cr.id, p);
      this.here.value.copy(p);
      const e = this.bodies.get('earth')!.pos,
        live = this.known(cr) && !isPast(cr);
      if (this.model) {
        this.model.position.copy(p);
        this.model.scale.setScalar(this.size(cr.id));
        this.model.quaternion.setFromUnitVectors(new V(0, 1, 0), e.clone().sub(p).normalize());
      }
      if (this.trailTau !== this.tau + this.tauL) {
        this.trailTau = this.tau + this.tauL;
        const v = new V();
        this.trailAbs = new Float64Array(this.trailPts.length * 3);
        this.trailPts.forEach((q, j) => {
          this.craftAbs(q.au, this.tau, q.hold, false, v);
          this.trailAbs.set([v.x, v.y, v.z], 3 * j);
        });
      }
      this.drawTrail(p, dd);
      this.trail.material.uniforms.uNow.value = dd;
      this.beam.visible = this.pulse.visible = live && this.far > 0.5;
      if (live) {
        const b = this.beam.geometry.attributes.position as THREE.BufferAttribute;
        for (let k = 0; k <= NEAR; k++) {
          const f = k ? 2 ** (k - NEAR) : 0;
          b.setXYZ(k, p.x + (e.x - p.x) * f, p.y + (e.y - p.y) * f, p.z + (e.z - p.z) * f);
        }
        b.needsUpdate = true;
        const f = this.reduced ? 0.5 : (now / 5200) % 1,
          s = Math.sin(Math.PI * f);
        this.pulse.position.copy(p).lerp(e, f);
        (this.pulse.geometry.attributes.tint as THREE.BufferAttribute).setXYZ(0, s, s * 1.1, s * 1.3);
        (this.pulse.geometry.attributes.tint as THREE.BufferAttribute).needsUpdate = true;
      }
    }
    if (now - this.rockTick > 250) {
      this.rockTick = now;
      this.updateRocks(c);
    }
    void stars;
  }

  // ---------- words and picking ----------
  labels(cam: V3, dist: number, sky: boolean): Label[] {
    const o: Label[] = [];
    for (const b of this.bodies.values()) {
      const k = b.def,
        d = cam.distanceTo(b.pos);
      if (!b.group.visible) continue;
      if (sky && k.id === 'earth') continue;
      if (k.kind === 'moon') {
        const p = this.bodies.get(k.parent!)!;
        if (k.id !== 'moon' && (p.px < 14 || b.px < 0.25) && this.target !== k.id) continue;
        if (k.id === 'moon' && !sky && p.px < 2 && this.target !== 'moon') continue;
        o.push({ id: k.id, text: k.name, pos: b.pos, cls: '', rank: 40 + b.px });
      } else {
        if ((k.id === 'ceres' || k.id === 'vesta') && (this.far < 0.5 || d > 14)) continue;
        if (!sky && this.far < 0.35) continue;
        if (sky && (k.id === 'uranus' || k.id === 'neptune' || k.id === 'pluto')) continue;
        o.push({ id: k.id, text: k.name, pos: b.pos, cls: k.id === 'earth' ? 'big' : '', rank: 100 + b.R1 });
      }
    }
    if (!sky && this.far > 0.5)
      for (const k of this.craft) {
        if (!this.known(k) && k.id !== this.target) continue;
        if (k.id === this.target && dist < 0.3) continue;
        const at = this.rel(k.id),
          by = at.distanceTo(this.bodies.get('earth')!.pos);
        if (k.id !== this.target && by < 0.03 * AUU && cam.distanceTo(at) > 8 * by && this.tau > 0.5) continue;
        o.push({ id: k.id, text: k.name, pos: at, cls: 'craft', rank: k.id === this.target ? 200 : 60 });
      }
    return o;
  }
  /** True when a nearer body covers this point. */
  hidden(cam: V3, p: V3, self: string): boolean {
    const d = p.clone().sub(cam),
      L = d.length();
    d.normalize();
    for (const b of this.bodies.values()) {
      if (b.def.id === self || !b.group.visible) continue;
      const m = b.pos.clone().sub(cam),
        t = m.dot(d);
      if (t > 0 && t < L && m.lengthSq() - t * t < b.R * b.R) return true;
    }
    return false;
  }
}
