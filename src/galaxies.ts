/**
 * The Milky Way from outside, and every galaxy with a usable distance. Positions are millions of light-years from the Sun in the page's own axes (ecliptic, y north).
 * Far off a galaxy is a point, then a small tilted disc. The one being visited, and our own, are drawn as real volumes: light and dust with a thickness, seen correctly from any side.
 */
import * as THREE from 'three';
import { loadGalaxies, loadPhotos } from './data.ts';
import { clamp, smooth } from './scales.ts';
import { G90, GC, GC_DIR, GN, MW_R, POLE } from './galactic.ts';

const V = THREE.Vector3;
type V3 = THREE.Vector3;
const D = Math.PI / 180;
export const KINDS = [
  'Elliptical',
  'Lenticular',
  'Spiral, tightly wound',
  'Spiral',
  'Spiral, open arms',
  'Barred spiral',
  'Barred spiral, open arms',
  'Irregular',
  '',
];
const MAPS = ['', 's0', 'sa', 'sb', 'sc', 'sbb', 'sbc', 'irr', ''];
/** Bulge: brightness, scale and flattening, by kind. */
const BULGE: [number, number, number][] = [
  [1.15, 0.1, 1],
  [1.0, 0.085, 0.7],
  [0.95, 0.07, 0.7],
  [0.6, 0.052, 0.62],
  [0.3, 0.034, 0.6],
  [0.5, 0.048, 0.6],
  [0.25, 0.034, 0.6],
  [0, 0.03, 1],
  [0.55, 0.16, 0.85],
];
export interface Galaxy {
  i: number;
  n: string;
  c: string;
  m: string;
  also: string;
  t: string;
  k: number;
  R: number | null;
  q: number | null;
  pa: number | null;
  side: number;
  how: string;
  err: number | null;
  mag: number | null;
  con: string;
  dw: number;
  host: string;
}
export type Photo = [file: string, who: string, licence: string, tilt: number, angle: number];
export interface GalLabel {
  id: string;
  text: string;
  dir: V3;
  cls: string;
  rank: number;
}
const CLUSTERS: [string, string][] = [
  ['Virgo Cluster', 'NGC 4486'],
  ['Fornax Cluster', 'NGC 1399'],
  ['Coma Cluster', 'NGC 4889'],
  ['Perseus Cluster', 'NGC 1275'],
  ['Centaurus Cluster', 'NGC 4696'],
  ['Hydra Cluster', 'NGC 3311'],
  ['Antlia Cluster', 'NGC 3268'],
  ['Leo Cluster', 'NGC 3842'],
  ['Hercules Cluster', 'NGC 6041'],
];
/** Arm names, at a point of each arm that Reid et al. 2019 measured: radius in thousands of parsecs, and angle from the Sun the way the Galaxy turns. */
const ARMS: [string, number, number][] = [
  ['Perseus Arm', 10.1, 0],
  ['Sagittarius Arm', 6.35, 14],
  ['Scutum–Centaurus Arm', 4.7, 34],
  ['Outer Arm', 12.4, 8],
  ['Orion Spur, our own', 8.55, -8],
];

// ---------- shaders ----------
const PLACE = /* glsl */ `uniform vec3 uPivot,uCam;vec3 rel(vec3 p){return (p-uPivot)-uCam;}vec4 put(vec3 r){vec4 q=projectionMatrix*vec4(mat3(viewMatrix)*normalize(r),1.);q.z=q.w*.9999995;return q;}`;
/** Small galaxies. e: radius in Mly, light (log Suns), kind, axis ratio. */
const dotVert = /* glsl */ `${PLACE}attribute vec4 e;attribute vec3 m,u;uniform float uPx,uFocal,uA,uFar,uHide;varying vec2 vE;varying float vC,vP,vK,vL,vA;varying mat2 vR;varying vec3 vT;
void main(){vec3 r=rel(position);float d=max(length(r),1e-7);if(abs(float(gl_VertexID)-uHide)<.5||uA<.004){gl_Position=vec4(9.,9.,9.,1.);gl_PointSize=1.;return;}gl_Position=put(r);
 float px=e.x/d*uFocal,glow=clamp(.9+.58*(e.y-8.6),.9,3.2)*uPx,s=min(max(px*2.6,glow*2.),480.);gl_PointSize=s;vP=px/uPx;vK=e.z;vL=log2(256./max(s,8.))-.35;
 vec3 M=mat3(viewMatrix)*m,U=mat3(viewMatrix)*u,n=cross(M,U);vec2 k=length(n.xy)>1e-4?normalize(n.xy):vec2(0.,1.);vec3 e1=vec3(k.y,-k.x,0.),f=cross(n,e1);if(dot(f.xy,k)<0.)f=-f;
 vE=e1.xy;vC=e.z<.5||e.z>7.5?e.w:max(abs(n.z),.13);vR=mat2(dot(e1,M),dot(e1,U),dot(f,M),dot(f,U));
 float near=1./(1.+pow(d/(uFar*1.6),1.5));vA=uA*(clamp(.10+.26*(e.y-7.6)+.22*(1.-smoothstep(5.,40.,uFar)),.07,1.)*near+.05);vT=e.z<2.5||e.z>7.5?vec3(1.,.72,.44):vec3(.60,.76,1.);}`;
const dotFrag = /* glsl */ `uniform sampler2D uAtlas;varying vec2 vE;varying float vC,vP,vK,vL,vA;varying mat2 vR;varying vec3 vT;
void main(){vec2 q=(gl_PointCoord-.5)*vec2(2.6,-2.6);float big=smoothstep(3.,8.,vP);vec3 c=vec3(0.);
 if(big<1.){float r=length(q)/1.3;c+=vT*exp(-r*r*4.5)*(1.-smoothstep(.8,1.,r))*vA*(1.-big)*1.25;}
 if(big>0.){vec2 a=vec2(dot(q,vE),dot(q,vec2(-vE.y,vE.x)));
  if(vK<.5||vK>7.5){float r=length(vec2(a.x,a.y/max(vC,.3)));c+=vec3(1.,.80,.57)*(exp(-pow(r/.13,.62))*2.2)*(1.-smoothstep(.9,1.25,r))*big*(vK>7.5?.14:.8)*(.35+.65*vA);}
  else{vec2 p=vR*vec2(a.x,a.y/vC);if(max(abs(p.x),abs(p.y))<1.26){float k=vK-1.;vec2 cell=vec2(mod(k,4.),floor(k/4.));vec2 t=p/2.6+.5;t=vec2((cell.x+t.x)/4.,1.-(cell.y+1.-t.y)/2.);vec3 s=pow(textureLod(uAtlas,t,clamp(vL,0.,4.)).rgb,vec3(2.2));c+=s*big*1.15*(.35+.65*vA)*min(1.7,1./sqrt(vC));}}}
 gl_FragColor=vec4(c,1.);}`;
const farVert = /* glsl */ `${PLACE}attribute float l;uniform float uPx,uA,uFar;varying float vA;varying float vW;
void main(){vec3 r=rel(position);float d=length(r);gl_Position=put(r);float s=clamp(1.1+.62*(l-10.2),1.1,3.)*uPx;gl_PointSize=max(s*1.5,1.6);vA=uA*clamp(.10+.30*(l-9.9),.06,.7)/(1.+pow(d/(uFar*1.6),1.5));vW=fract(position.x*37.7);}`;
const farFrag = /* glsl */ `varying float vA,vW;void main(){float r=length(gl_PointCoord-.5)*2.;float a=exp(-r*r*3.)*(1.-smoothstep(.8,1.,r));gl_FragColor=vec4(mix(vec3(1.,.74,.48),vec3(.66,.79,1.),vW)*a*vA*1.3,1.);}`;
const ringVert = /* glsl */ `${PLACE}uniform float uPx,uA,uSize;void main(){gl_Position=uA<.01?vec4(9.,9.,9.,1.):put(rel(position));gl_PointSize=uSize*uPx;}`;
const ringFrag = /* glsl */ `uniform float uA;void main(){float r=length(gl_PointCoord-.5)*2.;float a=smoothstep(.72,.80,r)*(1.-smoothstep(.90,1.,r));gl_FragColor=vec4(vec3(.5,.85,1.8)*a*uA,1.);}`;
/** One galaxy as a volume. uB turns the page's axes into the galaxy's own (x and y in the disc, z out of it), measured in its radius; uO is the camera there. */
const volVert = /* glsl */ `uniform mat3 uB;uniform vec3 uO;uniform vec4 uBulge;varying vec3 vD;void main(){vec3 r=position*vec3(1.,1.,2.*uBulge.w)-uO;r/=max(length(r),1e-6);vD=r;vec4 q=projectionMatrix*vec4(mat3(viewMatrix)*(transpose(uB)*r),1.);q.z=q.w*.9999995;gl_Position=q;}`;
const volFrag = /* glsl */ `uniform sampler2D uMap;uniform vec3 uO;uniform float uGain,uH,uTex,uDust,uDisc,uPix,uThick;uniform vec4 uBulge;uniform vec3 uBar;varying vec3 vD;
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
void main(){vec3 d=normalize(vD),o=uO;vec3 id=1./(d+vec3(equal(d,vec3(0.)))*1e-7),B=vec3(1.27,1.27,uBulge.w),a=(-B-o)*id,b=(B-o)*id,lo=min(a,b),hi=max(a,b);float t0=max(max(max(lo.x,lo.y),lo.z),0.),t1=min(min(hi.x,hi.y),hi.z);if(t1<=t0)discard;
 // Look hardest where the ray passes the disc, or the centre if it runs along it.
 float c0=-dot(o,d),cz=-o.z*id.z,flatK=smoothstep(.02,.16,abs(d.z)),tc=clamp(mix(c0,cz,flatK),t0,t1);float j=ign(gl_FragCoord.xy)-.5;vec3 C=vec3(0.),T=vec3(1.);
 for(int s=0;s<N;s++){float x0=float(s)/float(N)*2.-1.,x1=float(s+1)/float(N)*2.-1.,xm=(x0+x1)*.5+j/float(N)*1.6;float P=2.9;
  float g0=x0<0.?tc-(tc-t0)*pow(-x0,P):tc+(t1-tc)*pow(x0,P),g1=x1<=0.?tc-(tc-t0)*pow(-x1,P):tc+(t1-tc)*pow(x1,P),t=xm<0.?tc-(tc-t0)*pow(-xm,P):tc+(t1-tc)*pow(xm,P),ds=max(g1-g0,0.);if(ds<=0.)continue;
  vec3 p=o+d*t;float r=length(p.xy);vec3 em=vec3(0.),tau=vec3(0.);
  if(uDisc>0.&&r<1.27){float l=log2(max(ds*length(d.xy)*.3,uPix*t*.8)*uTex/2.6);vec4 m=textureLod(uMap,p.xy/2.6+.5,clamp(l,0.,7.));vec3 L=pow(m.rgb,vec3(2.2));L=max(mix(vec3(dot(L,vec3(.33))),L,uDust>0.?1.35:1.05),0.);float h=uH*(.8+.7*r),z=abs(p.z),h1=h*.34,hd=h*.26;vec3 S=pow(textureLod(uMap,p.xy/2.6+.5,clamp(l+uThick,0.,7.)).rgb,vec3(2.2));em+=(L*exp(-z/h1)/(2.*h1)*.72+S*vec3(1.05,1.,.88)*exp(-z/(h*1.5))/(3.*h)*.30)*uDisc;
   float du=uDust>0.?(1.-m.a)*uDust:dot(L,vec3(.33))*.55;tau+=vec3(.62,1.,1.55)*du*1.5*exp(-z/hd)/(2.*hd);}
  if(uBulge.x>0.){vec2 q=vec2(dot(p.xy,uBar.xy),dot(p.xy,vec2(-uBar.y,uBar.x)));float s2=length(vec3(q.x*uBar.z,q.y,p.z/uBulge.z))/uBulge.y;em+=vec3(1.,.77,.50)*uBulge.x*exp(-1.9*pow(s2,.72))/uBulge.y*1.15;}
  vec3 A=exp(-tau*ds);C+=T*em*ds*(.5+.5*A);T*=A;}
 C*=uGain;C/=1.+.22*max(C.r,max(C.g,C.b));gl_FragColor=vec4(C,1.);}`;
/** Points inside a galaxy: made-up stars that follow its light, and the real globular clusters. */
const sparkVert = /* glsl */ `uniform mat3 uB;uniform vec3 uO;uniform float uPx,uA,uS;attribute vec4 c;varying vec3 vC;void main(){vec3 r=position-uO;float d=max(length(r),1e-5);vec4 q=projectionMatrix*vec4(mat3(viewMatrix)*(transpose(uB)*(r/d)),1.);q.z=q.w*.9999995;gl_Position=uA<.004?vec4(9.,9.,9.,1.):q;float f=c.a/(d*d*.12+.05),s=clamp(uS*pow(f,.32),1.,4.)*uPx;gl_PointSize=max(s,1.5);vC=c.rgb*uA*clamp(pow(f,.5)*.5,.02,1.5);}`;
const sparkFrag = /* glsl */ `varying vec3 vC;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vC*exp(-r*r*3.2)*(1.-smoothstep(.8,1.,r)),1.);}`;

interface Volume {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  spark: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  u: Record<string, THREE.IUniform>;
  at: V3;
  R: number;
  a: number;
  key: string;
}
const make = (v: string, f: string, u: Record<string, THREE.IUniform>, defines?: object) =>
  new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: v,
    fragmentShader: f,
    defines: (defines ?? {}) as any,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

export class Galaxies {
  ready = false;
  list: Galaxy[] = [];
  pos = new Float32Array(0);
  lum = new Float32Array(0);
  named = 0;
  count = 0;
  leftOut = 0;
  photos: Record<string, Photo> = {};
  globulars: [string, number, number, number][] = [];
  /** The galaxy the page is about; -1 for none. */
  selected = -1;
  onChange = () => {};
  private byName = new Map<string, number>();
  private loading: Promise<void> | null = null;
  readonly pivot = { value: new V() };
  readonly cam = { value: new V() };
  private px = { value: 1 };
  private focal = { value: 1 };
  private aDots = { value: 0 };
  private far = { value: 1 };
  private hide = { value: -1 };
  private atlas = { value: null as THREE.Texture | null };
  private dots: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private rest: THREE.Points | null = null;
  private mark!: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private gcs: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  readonly own: Volume;
  private guest: Volume | null = null;
  private guestOf = -1;
  private maps = new Map<string, Promise<THREE.Texture>>();
  private box = new THREE.BoxGeometry(2.54, 2.54, 1);
  /** Camera and clock facts other layers use. */
  readonly look = new V(0, 0, -1);
  constructor(
    private scene: THREE.Scene,
    readonly soft: THREE.Scene,
    private tex: (u: string) => Promise<THREE.Texture>,
    private phone: boolean,
  ) {
    this.own = this.volume();
    const sun = GC_DIR.clone().negate().addScaledVector(GN, GC_DIR.dot(GN)).normalize();
    this.aim(
      this.own,
      GC.clone().divideScalar(1e6),
      MW_R / 1e6,
      sun,
      G90.clone().addScaledVector(sun, -G90.dot(sun)).normalize(),
      7,
      0,
      'mw',
    );
  }

  load(): Promise<void> {
    return (this.loading ??= this.fetch().catch((e) => {
      this.loading = null;
      throw e;
    }));
  }
  private async fetch(): Promise<void> {
    const [s, ph, at] = await Promise.all([loadGalaxies(), loadPhotos(), this.tex('./galaxies/map/atlas.webp')]);
    this.photos = ph;
    this.atlas.value = at;
    this.count = s.count;
    this.named = s.named;
    this.leftOut = s.leftOut;
    this.globulars = s.clusters;
    const raw = Uint8Array.from(atob(s.b64), (c) => c.charCodeAt(0)),
      u = new Uint16Array(raw.buffer),
      N = s.count;
    this.pos = new Float32Array(N * 3);
    this.lum = new Float32Array(N);
    for (let i = 0, j = 0; i < N; i++, j += 4) {
      let x = (u[j] / 65535) * 2 - 1,
        z = (u[j + 1] / 65535) * 2 - 1;
      const y = 1 - Math.abs(x) - Math.abs(z);
      if (y < 0) {
        const a = (1 - Math.abs(z)) * (x >= 0 ? 1 : -1),
          b = (1 - Math.abs(x)) * (z >= 0 ? 1 : -1);
        x = a;
        z = b;
      }
      const d = Math.exp(s.d0 + (u[j + 2] / 65535) * (s.d1 - s.d0)) / Math.hypot(x, y, z) / 1e6;
      this.pos.set([x * d, y * d, z * d], 3 * i);
      this.lum[i] = 3 + (u[j + 3] / 65535) * 10;
    }
    this.list = s.rows.map((r, i) => ({
      i,
      n: r[0],
      c: r[1],
      m: r[2],
      also: r[3],
      t: r[4],
      k: r[5],
      R: r[6],
      q: r[7],
      pa: r[8],
      side: r[9],
      how: r[10],
      err: r[11],
      mag: r[12],
      con: r[13],
      dw: r[14],
      host: r[15],
    }));
    this.list.forEach((g) => this.byName.set(g.n, g.i));
    this.build();
    void this.dress(this.own, 'mw', 7, 0).catch(() => {});
    this.ready = true;
    this.onChange();
  }

  // ---------- facts ----------
  at(i: number, o = new V()): V3 {
    return o.set(this.pos[3 * i], this.pos[3 * i + 1], this.pos[3 * i + 2]).multiplyScalar(1e6);
  }
  /** Light-years from us. */
  ly(i: number): number {
    return Math.hypot(this.pos[3 * i], this.pos[3 * i + 1], this.pos[3 * i + 2]) * 1e6;
  }
  name(i: number): string {
    const g = this.list[i];
    return g ? g.c || (g.m ? `Messier ${g.m.slice(2)}` : g.n) : '';
  }
  id(n: string): number {
    return this.byName.get(n) ?? -1;
  }
  /** Radius in light-years. Where none was measured, a size typical of its brightness. */
  radius(i: number): number {
    return Math.max(300, this.list[i].R ?? 10 ** (4.2 + 0.36 * (this.lum[i] - 10)));
  }
  photo(i: number): Photo | undefined {
    return this.photos[this.list[i].n];
  }
  /** Tilt of the disc from face-on, degrees; null where its outline was never measured. */
  tilt(i: number): number | null {
    const g = this.list[i],
      p = this.photo(i);
    if (p) return p[3];
    if (g.k === 0 || g.k === 8 || g.q === null) return null;
    if (g.n === 'NGC 224') return 77;
    if (g.n === 'NGC 4594') return 84;
    return Math.acos(Math.sqrt(clamp((g.q * g.q - 0.03) / 0.97, 0, 1))) / D;
  }
  /** The disc's own axes in the page's: along its long side, and across. */
  axes(i: number): { m: V3; u: V3; n: V3 } {
    const g = this.list[i],
      r = this.at(i).normalize(),
      east = new V().crossVectors(POLE, r).normalize(),
      north = new V().crossVectors(r, east),
      pa = (this.photo(i)?.[4] ?? g.pa ?? 0) * D,
      inc = (this.tilt(i) ?? (g.k === 0 || g.k === 8 ? 0 : 55)) * D;
    const m = north.clone().multiplyScalar(Math.cos(pa)).addScaledVector(east, Math.sin(pa)),
      k = north.multiplyScalar(-Math.sin(pa)).addScaledVector(east, Math.cos(pa)),
      u = k.multiplyScalar(Math.cos(inc)).addScaledVector(r, g.side * Math.sin(inc));
    return { m, u, n: new V().crossVectors(m, u).normalize() };
  }

  // ---------- drawing ----------
  private build(): void {
    const n = this.named,
      shared = { uPivot: this.pivot, uCam: this.cam, uPx: this.px, uFar: this.far, uFocal: this.focal, uA: this.aDots },
      add = <T extends THREE.Object3D>(o: T, order: number): T => {
        o.frustumCulled = false;
        o.renderOrder = order;
        o.visible = false;
        this.scene.add(o);
        return o;
      };
    const e = new Float32Array(n * 4),
      m = new Float32Array(n * 3),
      u = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const g = this.list[i],
        a = this.axes(i);
      e.set([this.radius(i) / 1e6, this.lum[i], g.k, g.q ?? 0.8], 4 * i);
      m.set(a.m.toArray(), 3 * i);
      u.set(a.u.toArray(), 3 * i);
    }
    const G = new THREE.BufferGeometry();
    G.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, 3 * n), 3));
    G.setAttribute('e', new THREE.BufferAttribute(e, 4));
    G.setAttribute('m', new THREE.BufferAttribute(m, 3));
    G.setAttribute('u', new THREE.BufferAttribute(u, 3));
    this.dots = add(new THREE.Points(G, make(dotVert, dotFrag, { ...shared, uHide: this.hide, uAtlas: this.atlas })), -7);
    const R = new THREE.BufferGeometry();
    R.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(3 * n), 3));
    R.setAttribute('l', new THREE.BufferAttribute(this.lum.slice(n), 1));
    this.rest = add(new THREE.Points(R, make(farVert, farFrag, shared)), -8);
    const k = new THREE.BufferGeometry();
    k.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3));
    this.mark = add(
      new THREE.Points(
        k,
        make(ringVert, ringFrag, { uPivot: this.pivot, uCam: this.cam, uPx: this.px, uA: { value: 0 }, uSize: { value: 26 } }),
      ),
      -5,
    );
    const c = this.globulars.length,
      p = new Float32Array(c * 3),
      q = new Float32Array(c * 4),
      B = this.own.u.uB.value as THREE.Matrix3,
      v = new V();
    this.globulars.forEach(([, x, y, z], i) => {
      v.set(x, y, z).sub(GC).divideScalar(MW_R).applyMatrix3(B);
      p.set(v.toArray(), 3 * i);
      q.set([1, 0.82, 0.56, 5], 4 * i);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('c', new THREE.BufferAttribute(q, 4));
    this.gcs = add(
      new THREE.Points(
        g,
        make(sparkVert, sparkFrag, { uB: this.own.u.uB, uO: this.own.u.uO, uPx: this.px, uA: { value: 0 }, uS: { value: 1.5 } }),
      ),
      -6,
    );
  }
  private volume(): Volume {
    const u: Record<string, THREE.IUniform> = {
        uB: { value: new THREE.Matrix3() },
        uO: { value: new V() },
        uMap: { value: null },
        uGain: { value: 0 },
        uH: { value: 0.016 },
        uTex: { value: 1024 },
        uDust: { value: 0 },
        uDisc: { value: 0 },
        uPix: { value: 0.001 },
        uThick: { value: 4 },
        uBulge: { value: new THREE.Vector4(0, 0.05, 0.6, 0.3) },
        uBar: { value: new V(1, 0, 1) },
      },
      mat = make(volVert, volFrag, u, { N: this.phone ? 26 : 38 });
    mat.side = THREE.BackSide;
    const mesh = new THREE.Mesh(this.box, mat),
      spark = new THREE.Points(
        new THREE.BufferGeometry(),
        make(sparkVert, sparkFrag, { uB: u.uB, uO: u.uO, uPx: this.px, uA: { value: 0 }, uS: { value: 1 } }),
      );
    for (const o of [mesh, spark]) {
      o.frustumCulled = false;
      o.visible = false;
    }
    spark.renderOrder = -6;
    this.soft.add(mesh);
    this.scene.add(spark);
    return { mesh, spark, u, at: new V(), R: 1, a: 0, key: '' };
  }
  /** Put a volume somewhere, the right way up. */
  private aim(v: Volume, at: V3, R: number, m: V3, u: V3, k: number, q: number, key: string): void {
    v.at.copy(at);
    v.R = R;
    v.key = key;
    const n = new V().crossVectors(m, u).normalize();
    (v.u.uB.value as THREE.Matrix3).set(m.x, m.y, m.z, u.x, u.y, u.z, n.x, n.y, n.z);
    const b =
        key === 'mw'
          ? [0.85, 0.05, 0.62]
          : key === 'm31'
            ? [1.25, 0.072, 0.72]
            : key.startsWith('sa#')
              ? [1.25, 0.095, 0.72]
              : [...BULGE[k]],
      ph = key[0] === 'p',
      el = k === 0 || k === 8;
    if (ph) {
      b[0] *= 0.3;
    }
    if (el) b[2] = clamp(q || 0.9, 0.35, 1);
    const top = el ? 1.1 * b[2] : 0.3;
    (v.u.uBulge.value as THREE.Vector4).set(b[0], b[1], b[2], top);
    v.u.uBar.value.set(key === 'mw' ? Math.cos(28 * D) : 1, key === 'mw' ? Math.sin(28 * D) : 0, key === 'mw' ? 0.52 : 1);
    v.u.uH.value = k === 7 ? 0.02 : k === 1 ? 0.024 : ph ? 0.01 : 0.0075;
    v.u.uDust.value = ph ? 0 : 1;
    v.u.uDisc.value = 0;
    v.spark.visible = false;
    v.a = 0;
  }
  private map(f: string): Promise<THREE.Texture> {
    let p = this.maps.get(f);
    if (!p) {
      p = this.tex(`./galaxies/map/${f}.webp`).then((t) => {
        t.generateMipmaps = true;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
        return t;
      });
      this.maps.set(f, p);
      p.catch(() => this.maps.delete(f));
    }
    return p;
  }
  /** Fetch the face-on picture, then scatter stars where it is bright. */
  private async dress(v: Volume, f: string, k: number, seed: number): Promise<void> {
    const key = v.key,
      own = f === 'mw',
      n = own ? (this.phone ? 22000 : 60000) : this.phone ? 7000 : 18000;
    let px: Uint8ClampedArray | null = null;
    const S = 256;
    if (f) {
      const t = await this.map(f);
      if (v.key !== key) return;
      v.u.uMap.value = t;
      v.u.uTex.value = (t.image as ImageBitmap).width;
      v.u.uThick.value = Math.log2((t.image as ImageBitmap).width / 90);
      v.u.uDisc.value = 1;
      const c = document.createElement('canvas');
      c.width = c.height = S;
      const x = c.getContext('2d', { willReadFrequently: true })!;
      x.drawImage(t.image as ImageBitmap, 0, 0, S, S);
      px = x.getImageData(0, 0, S, S).data;
    }
    let s = seed * 7919 + 12345;
    const rnd = () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
      },
      P = new Float32Array(n * 3),
      C = new Float32Array(n * 4),
      b = v.u.uBulge.value as THREE.Vector4,
      h = v.u.uH.value as number;
    let i = 0;
    const shareB = f ? clamp(b.x * 0.18, 0, 0.3) : 1;
    for (let guard = 0; i < n && guard < n * 60; guard++) {
      if (rnd() < shareB) {
        const r = -b.y * 1.5 * Math.log(1 - rnd() * 0.995) * (f ? 1 : 1.6),
          th = rnd() * 6.2832,
          z = rnd() * 2 - 1,
          q = Math.sqrt(1 - z * z);
        if (r > 1.1) continue;
        P.set([Math.cos(th) * q * r, Math.sin(th) * q * r, z * r * b.z], 3 * i);
        C.set([1, 0.78, 0.52, Math.min(3, 0.12 * (1 - rnd()) ** -0.75)], 4 * i);
        i++;
        continue;
      }
      const x = rnd(),
        y = rnd(),
        j = ((y * S) | 0) * S + ((x * S) | 0),
        R = px![4 * j],
        G = px![4 * j + 1],
        B = px![4 * j + 2],
        l = (R + G + B) / 765;
      if (rnd() > l ** 1.7 * 1.6) continue;
      const blue = rnd() < 0.4 + (B - R) / 160;
      P.set([(x - 0.5) * 2.6, (y - 0.5) * 2.6, (rnd() < 0.5 ? 1 : -1) * -Math.log(1 - rnd()) * h * (blue ? 0.6 : 1.1)], 3 * i);
      C.set(blue ? [0.66, 0.8, 1, 0] : [1, 0.8, 0.58, 0], 4 * i);
      C[4 * i + 3] = Math.min(3.5, 0.1 * (1 - rnd()) ** -0.72);
      i++;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P.subarray(0, 3 * i), 3));
    g.setAttribute('c', new THREE.BufferAttribute(C.subarray(0, 4 * i), 4));
    v.spark.geometry.dispose();
    v.spark.geometry = g;
    void k;
    v.spark.visible = true;
  }
  /** Get a galaxy ready to be flown up to. */
  furnish(i: number): void {
    if (!this.ready || this.guestOf === i) return;
    this.guestOf = i;
    const g = this.list[i],
      a = this.axes(i),
      p = this.photo(i),
      f = p ? p[0] : g.n === 'NGC 224' ? 'm31' : MAPS[g.k];
    this.guest ??= this.volume();
    this.aim(
      this.guest,
      this.at(i).divideScalar(1e6),
      this.radius(i) / 1e6,
      a.m,
      a.u,
      g.k,
      g.q ?? 0.9,
      p ? 'p' + f + i : f === 'm31' ? 'm31' : f + '#' + i,
    );
    void this.dress(this.guest, f, g.k, i + 1).catch(() => {});
  }
  /** `pivot` and `cam` in light-years, as exact numbers: the shaders get them rounded only after the subtraction that matters. */
  update(
    dt: number,
    pivot: V3,
    camLy: V3,
    dly: number,
    focal: number,
    dpr: number,
    vol: number,
    dots: number,
    core: number,
  ): void {
    this.pivot.value.copy(pivot).divideScalar(1e6);
    this.cam.value.copy(camLy).divideScalar(1e6);
    this.px.value = dpr;
    this.focal.value = focal * dpr;
    this.far.value = Math.max(0.12, dly / 1e6);
    this.aDots.value = dots;
    if (this.dots) this.dots.visible = dots > 0.003;
    if (this.rest) this.rest.visible = dots > 0.003;
    const eye = pivot.clone().add(camLy).divideScalar(1e6);
    let shown = -1;
    for (const v of [this.own, this.guest]) {
      if (!v) continue;
      const o = eye.clone().sub(v.at).divideScalar(v.R).applyMatrix3(v.u.uB.value),
        far = o.length(),
        px = focal / Math.max(far, 0.001),
        own = v === this.own,
        on = (own ? vol : dots) * smooth(own ? 3 : 14, own ? 9 : 40, px) * (own || !v.u.uMap.value ? 1 : 1),
        rdy = v.u.uDisc.value > 0 || /^#|^p?#/.test(v.key);
      v.a += ((rdy ? 1 : 0) - v.a) * (1 - Math.exp(-dt * 4));
      const a = on * v.a;
      v.u.uO.value.copy(o);
      v.u.uPix.value = 1.6 / focal;
      // Near the disc its glow would fill the picture and wash it out, so the exposure comes down with distance, as a camera's would, and single stars take over.
      const el = v.u.uDisc.value === 0,
        away = el ? Math.max(0, far - 0.15) : Math.hypot(Math.max(0, Math.hypot(o.x, o.y) - 1), o.z),
        dim = clamp((away / 1.45) ** (own ? 1.15 : 0.8), 0.035, 1);
      v.u.uGain.value = a * (own ? 0.62 : 0.72) * dim * (own ? core : 1);
      v.mesh.visible = a > 0.004;
      const s = v.spark.material.uniforms;
      s.uA.value = a * (own ? 0.62 : 0.5) * (1 + 0.8 * (1 - dim)) * smooth(40, 220, px) * (own ? core : 1);
      s.uS.value = own ? 1.05 : 1;
      v.spark.visible = s.uA.value > 0.004 && !!v.spark.geometry.attributes.position;
      if (!own && a > 0.5) shown = this.guestOf;
    }
    this.hide.value = shown;
    if (this.gcs) {
      const s = this.gcs.material.uniforms;
      s.uA.value = vol * core * 0.9 * smooth(40, 200, focal / Math.max(0.001, this.own.u.uO.value.length()));
      this.gcs.visible = s.uA.value > 0.01;
    }
    if (this.mark) {
      const u = this.mark.material.uniforms,
        i = this.selected;
      u.uA.value += ((i >= 0 && shown !== i ? dots : 0) - u.uA.value) * (1 - Math.exp(-dt * 7));
      this.mark.visible = u.uA.value > 0.01;
      if (i >= 0) {
        const a = this.mark.geometry.attributes.position as THREE.BufferAttribute;
        a.setXYZ(0, this.pos[3 * i], this.pos[3 * i + 1], this.pos[3 * i + 2]);
        a.needsUpdate = true;
      }
    }
  }

  // ---------- names and picking ----------
  /** Direction from the camera, and distance in light-years, of a point given in light-years from the Sun. */
  see(p: V3, o = new V()): number {
    o.copy(p).divideScalar(1e6).sub(this.pivot.value).sub(this.cam.value);
    const d = o.length();
    o.divideScalar(d || 1);
    return d * 1e6;
  }
  private pool: number[] = [];
  private poolAt = 0;
  labels(now: number, dly: number, here: number): GalLabel[] {
    const o: GalLabel[] = [],
      v = new V(),
      put = (id: string, text: string, p: V3, cls: string, rank: number) => {
        this.see(p, v);
        o.push({ id, text, dir: v.clone(), cls, rank });
      },
      home = this.see(GC, v);
    if (home > 14000 && home < 5e5) {
      put('s0', 'Sun', new V(), 'big', 420);
      put('hole', 'Sagittarius A*', GC, 'star', 410);
      if (home < 2.6e5) {
        const sun = GC_DIR.clone().negate();
        ARMS.forEach(([n, r, b], i) =>
          put(
            '',
            n,
            GC.clone()
              .addScaledVector(sun, r * 3261.56 * Math.cos(b * D))
              .addScaledVector(G90, r * 3261.56 * Math.sin(b * D)),
            'arm',
            90 - i,
          ),
        );
      }
    } else if (home >= 5e5) put('mw', 'Milky Way', GC, 'big', 420);
    if (!this.ready) return o;
    if (now - this.poolAt > 200) {
      this.poolAt = now;
      const c: [number, number][] = [],
        q = new V(),
        H = new V(),
        hd = here >= 0 ? this.see(this.at(here), H) : 0,
        hr = here >= 0 ? this.radius(here) / hd : 0,
        L = this.look,
        P = this.pos,
        ex = this.pivot.value.x + this.cam.value.x,
        ey = this.pivot.value.y + this.cam.value.y,
        ez = this.pivot.value.z + this.cam.value.z,
        far = dly > 9e7;
      for (let i = 0; i < this.named; i++) {
        const g = this.list[i];
        if (i === here || i === this.selected || (far && !g.c)) continue;
        q.set(P[3 * i] - ex, P[3 * i + 1] - ey, P[3 * i + 2] - ez);
        const d = q.length();
        if (q.dot(L) < 0.7 * d) continue;
        if (hr && d * 1e6 > hd && q.dot(H) / d > Math.cos(Math.min(1.2, hr * 1.15))) continue;
        const s =
          Math.log10(this.radius(i) / 1e6 / d) +
          (g.c ? 0.55 : g.m ? 0.4 : 0) -
          (g.dw ? (this.lum[i] < 6.6 ? 0.9 : 0.25) : 0) -
          (d * 1e6 > dly * 3 ? 0.8 : 0);
        if (s > -2.9) c.push([s, i]);
      }
      c.sort((a, b) => b[0] - a[0]);
      this.pool = c.slice(0, 34).map((x) => x[1]);
    }
    const big = dly > 1.6e7;
    if (big)
      CLUSTERS.forEach(([t, n], j) => {
        const i = this.id(n);
        if (i >= 0 && i !== here) put(`g${i}`, t, this.at(i), 'clus', 200 - j);
      });
    const taken = new Set(big ? CLUSTERS.map(([, n]) => this.id(n)) : []);
    this.pool.forEach((i, j) => {
      if (!taken.has(i)) put(`g${i}`, this.name(i), this.at(i), 'star', 100 - j);
    });
    if (this.selected >= 0 && this.selected !== here)
      put(`g${this.selected}`, this.name(this.selected), this.at(this.selected), 'big', 500);
    return o;
  }
  /** The galaxy under a point on the screen; `m` takes a direction to clip space. */
  pick(nx: number, ny: number, rx: number, ry: number, m: THREE.Matrix4, focal: number, skip = -1): number {
    if (!this.ready || this.aDots.value < 0.3) return -1;
    const e = m.elements,
      P = this.pos,
      cx = this.pivot.value.x + this.cam.value.x,
      cy = this.pivot.value.y + this.cam.value.y,
      cz = this.pivot.value.z + this.cam.value.z;
    let best = -1,
      bs = 1e9;
    for (let i = 0; i < this.named; i++) {
      if (i === skip) continue;
      const x = P[3 * i] - cx,
        y = P[3 * i + 1] - cy,
        z = P[3 * i + 2] - cz,
        w = e[3] * x + e[7] * y + e[11] * z;
      if (w <= 0) continue;
      const dx = ((e[0] * x + e[4] * y + e[8] * z) / w - nx) / rx,
        dy = ((e[1] * x + e[5] * y + e[9] * z) / w - ny) / ry,
        d = Math.sqrt(x * x + y * y + z * z),
        px = (this.radius(i) / 1e6 / d) * focal,
        r = Math.sqrt(dx * dx + dy * dy);
      if (r > 1 + px / 24) continue;
      const s = r * 3 - Math.log2(1 + px) * 0.9 - this.lum[i] * 0.12 - (this.list[i].c ? 0.6 : 0);
      if (s < bs) {
        bs = s;
        best = i;
      }
    }
    return best;
  }
  find(q: string, plain: (s: string) => string, max: number): Galaxy[] {
    const h: [number, number, Galaxy][] = [],
      z = q.replace(/^messier\s*/, 'm').replace(/\s+/g, ''),
      rank = (n: string) => {
        const p = plain(n),
          t = p.replace(/\s+/g, '');
        return p === q || t === z ? 0 : p.startsWith(q) || (z.length > 2 && t.startsWith(z)) ? 1 : p.includes(' ' + q) ? 2 : 9;
      };
    for (const g of this.list) {
      const r = Math.min(rank(g.c), g.m ? rank(g.m) : 9, rank(g.n), ...(g.also ? g.also.split(', ').map(rank) : [9]));
      if (r < 9) h.push([r, g.mag ?? 30, g]);
    }
    return h
      .sort((a, b) => a[0] - b[0] || a[1] - b[1])
      .slice(0, max)
      .map((x) => x[2]);
  }
}
