/**
 * Everything worth flying to that is neither a star nor a galaxy: nebulae, star clusters, pulsars, black holes, quasars, superclusters and voids, and beyond them the
 * far web of galaxies and the oldest light. Each has its own ruler: `unit` light-years, its own radius or so, so a neutron star and a supercluster are both a few units away.
 * A nebula is drawn as a real volume that gives back its photograph when seen from the Earth's side. Its depth, and its other sides, are a model.
 */
import * as THREE from 'three';
import { loadWeb, loadWonders } from './data.ts';
import { AXIS, Hole } from './hole.ts';
import { clamp, smooth } from './scales.ts';
import { G90, GN, POLE, dirEq } from './galactic.ts';

const V = THREE.Vector3;
type V3 = THREE.Vector3;
const LY_KM = 9.4607304725808e12;
/** c star-forming cloud, s shell of a dying star, x what a supernova left, o open cluster, g globular cluster, p pulsar, h black hole, q quasar, u cluster of galaxies, b blast, e early galaxy or star, w supercluster or wall, v void. */
export type SiteKind = 'c' | 's' | 'x' | 'o' | 'g' | 'p' | 'h' | 'q' | 'u' | 'b' | 'e' | 'w' | 'v';
export interface Site {
  id: string;
  n: string;
  a: string;
  k: SiteKind;
  ra: number;
  de: number;
  ly: number;
  t: string;
  r?: number;
  c?: number | null;
  pic?: string;
  e?: number;
  cell?: number;
  /** A closer look at part of another nebula, which already shows this place from afar. */
  part?: string;
  /** Degrees from north, towards west, to the top of the published photograph. The picture itself is stored with north up. */
  tilt?: number;
  who?: string;
  lic?: string;
  st?: number[][];
  P?: number;
  m?: number | null;
  gas?: number;
  z?: number;
  back?: number;
  sure?: number;
}
export const KIND: Record<SiteKind, string> = {
  c: 'Glowing cloud',
  s: 'Planetary nebula',
  x: 'Supernova remnant',
  o: 'Open star cluster',
  g: 'Globular star cluster',
  p: 'Neutron star',
  h: 'Black hole',
  q: 'Quasar',
  u: 'Cluster of galaxies',
  b: 'Gamma-ray burst',
  e: 'Seen from the early universe',
  w: 'Supercluster',
  v: 'Void',
};
/** Today's distance, in thousands of millions of light-years, to the matter that gave off the oldest light, and to the edge of what can be seen. */
export const OLDEST = 45.1,
  EDGE = 46.0;
const NOISE = /* glsl */ `float h1(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z);}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}`;
const PUT = /* glsl */ `vec4 put(vec3 r){vec4 q=projectionMatrix*vec4(mat3(viewMatrix)*normalize(r),1.);q.z=q.w*.9999995;return q;}`;
const volVert = /* glsl */ `uniform mat3 uB;uniform vec3 uO;varying vec3 vD;void main(){vec3 r=position-uO;r/=max(length(r),1e-6);vD=r;vec4 q=projectionMatrix*vec4(mat3(viewMatrix)*(transpose(uB)*r),1.);q.z=q.w*.9999995;gl_Position=q;}`;
/**
 * x east, y north, z away from us; one unit is half the photograph's width. The photograph lies on a crumpled sheet through the middle. A ray is followed until it crosses that
 * sheet and takes its colour there, so fine detail stays sharp; a blurred haze fills the space around. The other sides of a nebula can't be
 * seen from here, so it is taken to look much the same from each: three sheets at right angles, each shown when looked at.
 */
const volFrag = /* glsl */ `uniform sampler2D uMap;uniform vec3 uO;uniform float uGain,uE,uShell,uPix,uSeed;varying vec3 vD;${NOISE}
vec3 pic(vec2 q,float l){return pow(textureLod(uMap,vec2(.5-q.x*.5,.5+q.y*.5),clamp(l,0.,7.)).rgb,vec3(2.2));}
float sheet(vec2 q){float n=(vn(vec3(q*1.5,uSeed))-.5);if(uShell>.5){float r2=dot(q,q)/(uE*uE);return -uE*.62*exp(-r2*.9)+uE*.30+n*.16+(vn(vec3(q*6.,uSeed+3.))-.5)*.09;}return n*.62+(vn(vec3(q*3.6,uSeed+3.))-.5)*.26+(vn(vec3(q*8.,uSeed+5.))-.5)*.09;}
vec3 trace(vec3 o,vec3 d){vec3 id=1./(d+vec3(equal(d,vec3(0.)))*1e-7),B=vec3(1.,1.,uShell>.5?.75:.95),a=(-B-o)*id,b=(B-o)*id,lo=min(a,b),hi=max(a,b);float t0=max(max(max(lo.x,lo.y),lo.z),0.),t1=min(min(hi.x,hi.y),hi.z);if(t1<=t0)return vec3(0.);
 float dt=(t1-t0)/float(N),j=ign(gl_FragCoord.xy),f0=0.,sl=length(d.xy);vec3 C=vec3(0.);
 for(int s=0;s<=N;s++){float t=t0+float(s)*dt;vec3 p=o+d*t;float f=p.z-sheet(p.xy);
  if(s>0&&f0*f<0.){float q=t-dt*f/(f-f0);vec3 c=o+d*q;if(dot(c.xy,c.xy)<1.){float g=clamp(abs(f-f0)/dt,0.,1.6),l=log2(max(uPix*q,.0016)*320.*max(1.,.55*sl/max(g,.12)));C+=pic(c.xy,l)*min(1.2,.30+g*.70);}}
  f0=f;if(s<N){vec3 m=o+d*(t+j*dt);if(dot(m.xy,m.xy)<1.)C+=pic(m.xy,4.6)*(uShell>.5?exp(-m.z*m.z*9.)*.6:exp(-m.z*m.z*5.))*(.35+1.3*vn(m*5.+uSeed))*dt*.34;}}return C;}
void main(){vec3 d=normalize(vD),C;vec3 e=normalize(uO),w=pow(abs(e),vec3(9.));w/=w.x+w.y+w.z;C=vec3(0.);
  if(w.z>.01)C+=trace(uO,d)*w.z;if(w.x>.01)C+=trace(vec3(uO.z,uO.y,-uO.x),vec3(d.z,d.y,-d.x))*w.x;if(w.y>.01)C+=trace(vec3(uO.x,uO.z,-uO.y),vec3(d.x,d.z,-d.y))*w.y;
 C*=uGain;C/=1.+.42*max(C.r,max(C.g,C.b));gl_FragColor=vec4(C,1.);}`;
const speckVert = /* glsl */ `uniform mat3 uB;uniform vec3 uO;uniform float uPx,uA,uS;attribute vec4 c;varying vec3 vC;${PUT}void main(){vec3 r=position-uO;float d=max(length(r),1e-4);gl_Position=uA<.004?vec4(9.,9.,9.,1.):put(transpose(uB)*r);float f=c.a/(d*d*.10+.03);gl_PointSize=max(clamp(uS*pow(f,.34),1.,7.)*uPx,1.5);vC=c.rgb*uA*clamp(pow(f,.45)*.55,.03,1.7);}`;
const speckFrag = /* glsl */ `varying vec3 vC;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vC*(exp(-r*r*3.4)+.8*exp(-r*r*18.))*(1.-smoothstep(.8,1.,r)),1.);}`;
/** Small pictures of the nebulae where they are, at their true size from anywhere. One too small to show a shape is a dot, as a star is. */
const cardVert = /* glsl */ `uniform vec3 uEye;uniform float uPx,uFocal,uA,uHide;attribute vec4 e;attribute vec3 m,u;varying vec2 vX,vY;varying float vP,vA,vCell;varying vec3 vT;${PUT}
void main(){vec3 r=position-uEye;float d=max(length(r),1e-9);if(abs(float(gl_VertexID)-uHide)<.5||uA<.004){gl_Position=vec4(9.,9.,9.,1.);gl_PointSize=1.;return;}gl_Position=put(r);float px=e.x/d*uFocal;gl_PointSize=clamp(px*2.,6.*uPx,900.);vP=px/uPx;vCell=e.y;
 mat3 W=mat3(viewMatrix);vec2 a=(W*m).xy,b=(W*u).xy;float s=sign(a.x*b.y-a.y*b.x);b=length(b)>1e-4?normalize(b):vec2(0.,1.);vX=vec2(b.y,-b.x)*(s==0.?-1.:s);vY=b;vA=uA*(e.z>.5?1.:.85);vT=e.z<.5?vec3(1.,.45,.42):e.z<1.5?vec3(.42,.86,.92):vec3(1.,.62,.36);}`;
const cardFrag = /* glsl */ `uniform sampler2D uAtlas;varying vec2 vX,vY;varying float vP,vA,vCell;varying vec3 vT;
void main(){vec2 q=(gl_PointCoord-.5)*vec2(2.,-2.);float r=length(q),big=vCell<0.?0.:smoothstep(2.5,6.,vP);if(r>1.)discard;vec3 c=vT*exp(-r*r*4.)*(1.-smoothstep(.7,1.,r))*(1.-big)*(vCell<0.?.55:.75);
 if(big>0.){vec2 p=vec2(dot(q,vX),dot(q,vY)),k=vec2(mod(vCell,8.),floor(vCell/8.)),t=clamp(vec2(.5-p.x*.5,.5-p.y*.5),.01,.99);c+=pow(textureLod(uAtlas,vec2((k.x+t.x)/8.,1.-(k.y+t.y)/8.),clamp(log2(128./max(vP,1.)),0.,4.)).rgb,vec3(2.2))*big*1.7;}gl_FragColor=vec4(c*vA,1.);}`;
const dotVert = /* glsl */ `uniform vec3 uEye;uniform float uPx,uA,uS,uNear;varying float vA;${PUT}void main(){vec3 r=position-uEye;float d=length(r);gl_Position=uA<.004?vec4(9.,9.,9.,1.):put(r);vA=uA*clamp(uNear/d,.16,1.);gl_PointSize=uS*uPx*mix(.8,1.35,vA/max(uA,.001));}`;
const dotFrag = /* glsl */ `uniform vec3 uCol;varying float vA;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(uCol*vA*exp(-r*r*2.6)*(1.-smoothstep(.8,1.,r)),1.);}`;
/** The far web. k: 0 bright galaxies, 1 old red ones, 2 blue ones full of new stars, 3 quasars. */
const webVert = /* glsl */ `uniform vec3 uEye;uniform float uPx,uA,uFar;attribute float k;varying vec3 vC;${PUT}void main(){vec3 r=position-uEye;float d=length(r);gl_Position=uA<.004?vec4(9.,9.,9.,1.):put(r);gl_PointSize=max((k>2.5?1.9:1.25)*uPx,1.5);float n=1./(1.+pow(d/(uFar*1.7),1.6));vC=(k<.5?vec3(1.,.88,.70):k<1.5?vec3(1.,.55,.30):k<2.5?vec3(.42,.66,1.):vec3(.86,.74,1.25))*uA*n*(k>2.5?1.1:k<.5?.5:.62);}`;
const webFrag = /* glsl */ `varying vec3 vC;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vC*exp(-r*r*2.4),1.);}`;
const quadVert = /* glsl */ `uniform mat4 uInv;uniform mat3 uRot;varying vec3 vD;void main(){vec4 a=uInv*vec4(position.xy,0.,1.);vD=uRot*(a.xyz/a.w);gl_Position=vec4(position.xy,.9999995,1.);}`;
/** The oldest light: a shell round everything with the pattern the Planck satellite measured, and just outside it the edge of what can be seen. */
const shellFrag = /* glsl */ `uniform sampler2D uMap;uniform mat3 uGal;uniform vec3 uO;uniform float uA,uPix,uK;varying vec3 vD;
vec3 old(vec3 p){vec3 g=normalize(uGal*p);float l=atan(g.y,g.x),s=max(length(dFdx(g)),length(dFdy(g)))*.159;vec2 u=vec2(fract(.5-l/6.2831853),.5+asin(clamp(g.z,-1.,1.))/3.14159265);return pow(textureGrad(uMap,u,vec2(s/max(length(g.xy),.03),0.),vec2(0.,s*2.)).rgb,vec3(2.2));}
void main(){vec3 d=normalize(vD);float m=dot(uO,d),D=length(uO),b=sqrt(max(D*D-m*m,0.)),R=${OLDEST.toFixed(2)},E=${EDGE.toFixed(2)};vec3 c=vec3(0.);float ah=D<R?1.:step(m,0.);
 if(b<R&&ah>0.){float f=1.-sqrt(1.-b*b/(R*R));float t=-m+(D<R?1.:-1.)*sqrt(max(R*R-b*b,0.));vec3 k=mix(vec3(1.,.50,.22),old(uO+d*t),uK);c+=k*(D<R?.07*smoothstep(8.,40.,D):.035+.50*pow(f,1.35));}
 if(D>E&&ah>0.){float w=max(uPix*D*1.3,.10);c+=vec3(.42,.62,1.)*.75*exp(-pow((b-E)/w,2.));}gl_FragColor=vec4(c*uA,1.);}`;
/** A neutron star: a ball of twelve kilometres with two beams on a tilted magnetic axis. */
const pulsarFrag = /* glsl */ `uniform vec3 uO,uM;uniform float uA,uMag;varying vec3 vD;${NOISE}
void main(){vec3 d=normalize(vD),o=uO;float m=dot(o,d),q=dot(o,o)-m*m,h=q<1.?-m-sqrt(1.-q):-1.,R=26.;vec3 C=vec3(0.);float tb=q<R*R?sqrt(R*R-q):0.;if(tb<=0.)discard;float t0=max(-m-tb,0.),t1=h>0.?h:-m+tb;if(t1<=0.)discard;
 vec3 e=normalize(abs(uM.y)<.9?cross(uM,vec3(0.,1.,0.)):cross(uM,vec3(1.,0.,0.))),f=cross(uM,e);float j=ign(gl_FragCoord.xy),dt=(t1-t0)/float(N);
 for(int i=0;i<N;i++){vec3 p=o+d*(t0+(float(i)+j)*dt);float r=length(p);if(r<1.)continue;float c=dot(p,uM)/r,a=abs(c),s2=max(1.-c*c,1e-4),L=r/s2;
  C+=vec3(.62,.80,1.35)*exp(-s2*(34.+10.*uMag))*smoothstep(1.,1.6,r)*exp(-r*.085)*(.35+.65*vn(vec3(r*.7,c*9.,a*7.)))*dt*.42;
  if(L<17.&&r<17.){float ph=atan(dot(p,f),dot(p,e))*8./6.2831853,k=abs(fract(ph)-.5)*2.,w=.05*r+.03,ln=exp(-pow((1.-k)*r*sqrt(s2)*.39/w,2.)),lv=0.;for(int n=0;n<3;n++){float Ln=4.+float(n)*5.;lv+=exp(-pow((L-Ln)*s2/w,2.));}C+=mix(vec3(.22,.42,1.),vec3(.95,.34,.75),uMag)*ln*lv*dt*(.20+.45*uMag)/w*.10;}}
 if(h>0.){vec3 n=o+d*h;float mu=max(-dot(n,d),0.),cap=exp(-(1.-abs(dot(n,uM)))*22.);float gr=vn(n*7.)*.6+vn(n*19.)*.4;C+=(mix(vec3(.10,.20,.52),vec3(.46,.66,1.15),pow(mu,.8))*(.45+.8*gr)+vec3(1.4,1.5,1.9)*cap)*.72;}
 C/=1.+.28*max(C.r,max(C.g,C.b));gl_FragColor=vec4(C*uA,1.);}`;
/** One brilliant point, for whatever is too far to show a shape. */
const glowFrag = /* glsl */ `uniform float uA;uniform vec3 uCol;void main(){vec2 q=(gl_PointCoord-.5)*2.;float r=length(q);if(r>1.)discard;vec3 c=uCol*(.10*exp(-r*r*5.)+.5*exp(-r*r*40.))+vec3(1.25)*exp(-r*r*260.);gl_FragColor=vec4(c*uA*(1.-smoothstep(.75,1.,r)),1.);}`;
const glowVert = /* glsl */ `uniform vec3 uR;uniform float uPx,uS;${PUT}void main(){gl_Position=put(uR);gl_PointSize=uS*uPx;}`;

export interface SiteLabel {
  id: string;
  text: string;
  dir: V3;
  cls: string;
  rank: number;
}
export class Wonders {
  ready = false;
  list: Site[] = [];
  count = { open: 0, globular: 0, pulsar: 0 };
  web = 0;
  selected = -1;
  showNeb = true;
  showClusters = true;
  showPulsars = true;
  onChange = () => {};
  /** How far the page is taken over by a black hole's own sky. */
  near = 0;
  private pos: V3[] = [];
  private loading: Promise<void> | null = null;
  private webbing = false;
  private guest = -1;
  private eye = new V();
  private vol: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private specks: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private cards: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private dots: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>[] = [];
  private far: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private shell: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private star: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private glow: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private hole: Hole;
  private inv = { value: new THREE.Matrix4() };
  private rot = { value: new THREE.Matrix3() };
  private maps = new Map<string, Promise<THREE.Texture>>();
  private volA = 0;
  constructor(
    private scene: THREE.Scene,
    soft: THREE.Scene,
    private tex: (u: string) => Promise<THREE.Texture>,
    private phone: boolean,
  ) {
    const X = new V().crossVectors(G90, GN).normalize(),
      B = { value: new THREE.Matrix3() },
      O = { value: new V() },
      tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const one = new THREE.BufferGeometry();
    one.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3));
    const vm = this.mat(
      volVert,
      volFrag,
      {
        uB: B,
        uO: O,
        uMap: { value: null },
        uGain: { value: 0 },
        uE: { value: 0.6 },
        uShell: { value: 0 },
        uPix: { value: 0.001 },
        uSeed: { value: 0 },
      },
      { N: phone ? 30 : 56 },
    );
    vm.side = THREE.BackSide;
    this.vol = this.add(new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), vm), soft, 0);
    this.specks = this.add(
      new THREE.Points(
        new THREE.BufferGeometry(),
        this.mat(speckVert, speckFrag, { uB: B, uO: O, uPx: { value: 1 }, uA: { value: 0 }, uS: { value: 1.6 } }),
      ),
      scene,
      -5.5,
    );
    this.shell = this.add(
      new THREE.Mesh(
        tri,
        this.mat(quadVert, shellFrag, {
          uInv: this.inv,
          uRot: this.rot,
          uO: { value: new V() },
          uA: { value: 0 },
          uPix: { value: 0.001 },
          uK: { value: 0 },
          uMap: { value: null },
          uGal: { value: new THREE.Matrix3().set(...X.toArray(), ...G90.toArray(), ...GN.toArray()) },
        }),
      ),
      scene,
      -9.3,
    );
    this.star = this.add(
      new THREE.Mesh(
        tri,
        this.mat(
          quadVert,
          pulsarFrag,
          {
            uInv: this.inv,
            uRot: this.rot,
            uO: { value: new V() },
            uM: { value: new V(0, 1, 0) },
            uA: { value: 0 },
            uMag: { value: 0 },
          },
          { N: phone ? 44 : 80 },
        ),
      ),
      soft,
      0,
    );
    this.glow = this.add(
      new THREE.Points(
        one,
        this.mat(glowVert, glowFrag, {
          uR: { value: new V(0, 0, 1) },
          uPx: { value: 1 },
          uS: { value: 90 },
          uA: { value: 0 },
          uCol: { value: new V(1, 1, 1) },
        }),
      ),
      scene,
      -4,
    );
    this.hole = new Hole(scene, soft, phone);
  }
  private mat(v: string, f: string, u: Record<string, THREE.IUniform>, defines?: object): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: u,
      vertexShader: v,
      fragmentShader: f,
      defines: (defines ?? {}) as any,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
  }
  private add<T extends THREE.Object3D>(o: T, s: THREE.Scene, n: number): T {
    o.frustumCulled = false;
    o.renderOrder = n;
    o.visible = false;
    s.add(o);
    return o;
  }

  load(): Promise<void> {
    return (this.loading ??= this.fetch().catch((e) => {
      this.loading = null;
      throw e;
    }));
  }
  private async fetch(): Promise<void> {
    const [w, at] = await Promise.all([loadWonders(), this.tex('./wonders/atlas.webp')]);
    this.list = w.rows;
    this.count = w.count;
    this.pos = this.list.map((s) => dirEq(s.ra, s.de).multiplyScalar(s.ly));
    at.generateMipmaps = true;
    at.minFilter = THREE.LinearMipmapLinearFilter;
    const neb = this.list.map((s, i) => ({ s, i })).filter(({ s }) => 'csx'.includes(s.k) && !s.part),
      n = neb.length,
      p = new Float32Array(n * 3),
      e = new Float32Array(n * 4),
      m = new Float32Array(n * 3),
      u = new Float32Array(n * 3);
    neb.forEach(({ s, i }, j) => {
      const a = this.axes(i);
      p.set(this.pos[i].toArray(), 3 * j);
      e.set([s.r!, s.cell ?? -1, s.k === 'c' ? 0 : s.k === 's' ? 1 : 2, 0], 4 * j);
      m.set(a[0].toArray(), 3 * j);
      u.set(a[1].toArray(), 3 * j);
    });
    this.cardOf = neb.map((x) => x.i);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('e', new THREE.BufferAttribute(e, 4));
    g.setAttribute('m', new THREE.BufferAttribute(m, 3));
    g.setAttribute('u', new THREE.BufferAttribute(u, 3));
    this.cards = this.add(
      new THREE.Points(
        g,
        this.mat(cardVert, cardFrag, {
          uEye: { value: new V() },
          uPx: { value: 1 },
          uFocal: { value: 1 },
          uA: { value: 0 },
          uHide: { value: -1 },
          uAtlas: { value: at },
        }),
      ),
      this.scene,
      -7.5,
    );
    for (const [k, c, s] of [
      ['open', [0.62, 0.8, 1.15], 2.1],
      ['globular', [1.15, 0.78, 0.42], 3],
      ['pulsar', [0.85, 0.5, 1.2], 1.9],
    ] as const) {
      const q = new Uint16Array(Uint8Array.from(atob(w[k]), (x) => x.charCodeAt(0)).buffer),
        a = new Float32Array((q.length / 4) * 3);
      for (let i = 0, j = 0; i < q.length; i += 4, j += 3) {
        const d = 1e6 ** (q[i + 3] / 65535);
        a[j] = ((q[i] / 65535) * 2 - 1) * d;
        a[j + 1] = ((q[i + 1] / 65535) * 2 - 1) * d;
        a[j + 2] = ((q[i + 2] / 65535) * 2 - 1) * d;
      }
      const G = new THREE.BufferGeometry();
      G.setAttribute('position', new THREE.BufferAttribute(a, 3));
      this.dots.push(
        this.add(
          new THREE.Points(
            G,
            this.mat(dotVert, dotFrag, {
              uEye: { value: new V() },
              uPx: { value: 1 },
              uA: { value: 0 },
              uS: { value: s },
              uNear: { value: 1 },
              uCol: { value: new V(...c) },
            }),
          ),
          this.scene,
          -7.4,
        ),
      );
    }
    this.ready = true;
    this.onChange();
  }
  private cardOf: number[] = [];
  private async loadFar(): Promise<void> {
    if (this.webbing) return;
    this.webbing = true;
    void this.tex('./wonders/oldest.webp')
      .then((t) => {
        t.generateMipmaps = true;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        const u = this.shell.material.uniforms;
        u.uMap.value = t;
        u.uK.value = 1;
      })
      .catch(() => {});
    try {
      const w = await loadWeb(),
        q = new Uint16Array(Uint8Array.from(atob(w.b64), (c) => c.charCodeAt(0)).buffer),
        k = Uint8Array.from(atob(w.kind), (c) => c.charCodeAt(0)),
        n = this.phone ? Math.min(w.n, 240000) : w.n,
        a = new Float32Array(n * 3);
      for (let i = 0; i < n * 3; i++) a[i] = ((q[i] / 65535) * 2 - 1) * w.R;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(a, 3));
      g.setAttribute('k', new THREE.BufferAttribute(Float32Array.from(k.subarray(0, n)), 1));
      this.far = this.add(
        new THREE.Points(
          g,
          this.mat(webVert, webFrag, { uEye: { value: new V() }, uPx: { value: 1 }, uA: { value: 0 }, uFar: { value: 1 } }),
        ),
        this.scene,
        -8.5,
      );
      this.web = n;
      this.onChange();
    } catch {
      setTimeout(() => {
        this.webbing = false;
      }, 8000);
    }
  }

  // ---------- facts ----------
  at(i: number): V3 {
    return this.pos[i].clone();
  }
  id(s: string): number {
    return this.list.findIndex((x) => x.id === s);
  }
  private shaped(s: Site): boolean {
    return s.k === 'h' || (s.k === 'q' && !!s.m);
  }
  /** Light-years to one step of this place's ruler. */
  unit(i: number): number {
    const s = this.list[i];
    return !s
      ? 1
      : this.shaped(s)
        ? (s.m! * 2.95325) / LY_KM
        : s.k === 'p'
          ? 12 / LY_KM
          : s.k === 'g'
            ? 5 * (s.c ?? 5)
            : s.r && s.k !== 'u'
              ? s.r
              : s.k === 'u'
                ? 3e6
                : 3000;
  }
  least(i: number): number {
    const s = this.list[i];
    return this.shaped(s) ? 3.2 : s.k === 'p' ? 1.7 : s.k === 'g' ? 0.35 : s.k === 'o' ? 0.06 : s.r ? 0.16 : 1;
  }
  /** Where the camera settles: which way from the place, and how many units off. */
  arrive(i: number, wide: boolean, from: V3): { dir: V3; d: number } {
    const s = this.list[i],
      home = this.at(i).normalize().negate(),
      t = wide ? 1 : 1.55;
    if (this.shaped(s)) {
      const h = from.clone().addScaledVector(AXIS, -from.dot(AXIS));
      if (h.lengthSq() < 0.05) h.copy(GN).addScaledVector(AXIS, -GN.dot(AXIS));
      return {
        dir: h
          .normalize()
          .multiplyScalar(Math.sin(1.42))
          .addScaledVector(AXIS, (GN.dot(AXIS) < 0 ? -1 : 1) * Math.cos(1.42))
          .normalize(),
        d: 34 * t,
      };
    }
    const n = this.axes(i)[1];
    return {
      dir: s.pic ? home.applyAxisAngle(n, 0.1) : home.applyAxisAngle(n, 0.4),
      d:
        t *
        (s.pic
          ? s.k === 'c'
            ? 2.75
            : 0.35 + 3.6 * s.e!
          : s.k === 'p'
            ? 15
            : s.k === 'g'
              ? 3.1
              : s.k === 'o'
                ? 1.9
                : s.r
                  ? 3.4
                  : 14),
    };
  }
  /** East, north and away, as seen from here. */
  private axes(i: number): [V3, V3, V3] {
    const r = this.at(i).normalize(),
      east = new V().crossVectors(POLE, r).normalize();
    return [east, new V().crossVectors(r, east), r];
  }
  up(i: number, dly: number): V3 {
    const s = this.list[i];
    if (this.shaped(s)) return AXIS.clone().multiplyScalar(GN.dot(AXIS) < 0 ? -1 : 1);
    return this.axes(i)[1]
      .applyAxisAngle(this.axes(i)[2], (s.tilt ?? 0) * (Math.PI / 180))
      .lerp(GN, smooth(Math.log(9), Math.log(80), Math.log(Math.max(1e-6, dly / this.unit(i)))))
      .normalize();
  }

  // ---------- drawing ----------
  furnish(i: number): void {
    if (this.guest === i || !this.list[i]) return;
    this.guest = i;
    this.volA = 0;
    const s = this.list[i],
      u = this.vol.material.uniforms,
      a = this.axes(i);
    (u.uB.value as THREE.Matrix3).set(a[0].x, a[0].y, a[0].z, a[1].x, a[1].y, a[1].z, a[2].x, a[2].y, a[2].z);
    u.uMap.value = null;
    u.uSeed.value = i * 3.7;
    u.uShell.value = s.k === 'c' ? 0 : 1;
    u.uE.value = s.e ?? 0.6;
    if (s.pic) {
      let p = this.maps.get(s.pic);
      if (!p) {
        p = this.tex(`./wonders/pic/${s.pic}.webp`).then((t) => {
          t.generateMipmaps = true;
          t.minFilter = THREE.LinearMipmapLinearFilter;
          t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
          return t;
        });
        this.maps.set(s.pic, p);
        p.catch(() => this.maps.delete(s.pic!));
      }
      void p
        .then((t) => {
          if (this.guest === i) u.uMap.value = t;
        })
        .catch(() => {});
    }
    this.scatter(s, i);
  }
  /** Stars: a photograph's own, where it shows them; for a cluster, a crowd of the measured size. */
  private scatter(s: Site, seed: number): void {
    let q = seed * 7919 + 4321;
    const rnd = () => {
        q = (q * 1664525 + 1013904223) >>> 0;
        return q / 4294967296;
      },
      nrm = () => Math.sqrt(-2 * Math.log(1 - rnd() * 0.9999)) * Math.cos(6.2831853 * rnd()),
      P: number[] = [],
      C: number[] = [];
    if (s.st)
      for (const [x, y, w, r, g, b] of s.st) {
        P.push(x, y, clamp(nrm() * 0.42, -0.95, 0.95));
        C.push(r / 255, g / 255, b / 255, 0.05 * w * w);
      }
    else if (s.k === 'o')
      for (let i = 0; i < (this.phone ? 260 : 420); i++) {
        const r = 0.24 / Math.sqrt((0.02 + rnd() * 0.93) ** (-2 / 3) - 1),
          z = rnd() * 2 - 1,
          a = rnd() * 6.2832,
          c = Math.sqrt(1 - z * z),
          t = rnd();
        if (r > 1) continue;
        P.push(r * c * Math.cos(a), r * c * Math.sin(a), r * z);
        C.push(...(t < 0.8 ? [0.68, 0.82, 1.15] : [1.1, 0.78, 0.5]), Math.min(9, 0.12 * (1 - rnd()) ** -0.9));
      }
    else if (s.k === 'g') {
      const k = 0.27;
      for (let i = 0; i < (this.phone ? 9000 : 22000); i++) {
        const r = k / Math.sqrt((0.0005 + rnd() * 0.985) ** (-2 / 3) - 1),
          z = rnd() * 2 - 1,
          a = rnd() * 6.2832,
          c = Math.sqrt(1 - z * z),
          t = rnd();
        if (r > 12) continue;
        P.push(r * c * Math.cos(a), r * c * Math.sin(a), r * z);
        C.push(
          ...(t < 0.12 ? [0.7, 0.84, 1.15] : t < 0.3 ? [1.2, 0.62, 0.34] : [1.05, 0.84, 0.6]),
          Math.min(9, 0.05 * (1 - rnd()) ** -0.85),
        );
      }
    }
    const g = new THREE.BufferGeometry();
    if (P.length) {
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute('c', new THREE.Float32BufferAttribute(C, 4));
    }
    this.specks.geometry.dispose();
    this.specks.geometry = g;
  }
  /** Slowed so the eye can follow: how many times slower than life a pulsar is shown. */
  slow(i: number): number {
    const P = this.list[i].P ?? 1;
    let k = 1;
    while (P * k < 1.6) k *= 10;
    return k;
  }
  /** `here` is the place the camera hangs from, or -1; `cam` its offset from there in light-years. */
  update(
    ms: number,
    dt: number,
    now: number,
    c: THREE.PerspectiveCamera,
    pivot: V3,
    cam: V3,
    dly: number,
    sunLy: number,
    here: number,
    focal: number,
    dpr: number,
  ): void {
    if (!this.ready) return;
    const eye = this.eye.copy(pivot).add(cam);
    this.inv.value.copy(c.projectionMatrixInverse);
    this.rot.value.setFromMatrix4(c.matrixWorld);
    const inside = 1 - smooth(1.2e5, 5e5, sunLy),
      out = smooth(12, 90, Math.max(dly, here >= 0 ? sunLy : 0)) * inside,
      i = this.guest,
      s = this.list[i],
      U = i >= 0 ? this.unit(i) : 1,
      rel = i < 0 ? new V(1e9, 0, 0) : (here === i ? cam.clone() : eye.clone().sub(this.pos[i])).divideScalar(U),
      d = rel.length(),
      px = focal / Math.max(d, 1e-3);
    // the nebula or cluster being visited
    const pic = !!s && !!s.pic && !!this.vol.material.uniforms.uMap.value,
      on = s && (s.st || s.k === 'o' || s.k === 'g') ? smooth(18, 60, px) : 0;
    this.volA += ((pic ? 1 : 0) - this.volA) * (1 - Math.exp(-dt * 4));
    const va = pic ? this.volA * on : 0,
      vu = this.vol.material.uniforms;
    (vu.uO.value as V3).copy(rel).applyMatrix3(vu.uB.value);
    vu.uPix.value = 1.3 / focal;
    vu.uGain.value = va * 1.12;
    this.vol.visible = va > 0.004;
    const sp = this.specks.material.uniforms;
    sp.uPx.value = dpr;
    sp.uA.value = on * (s?.st ? 0.85 : s?.k === 'g' ? 1.5 : 1);
    sp.uS.value = s?.k === 'g' ? 1.7 : 1.5;
    this.specks.visible = on > 0.004 && !!this.specks.geometry.attributes.position;
    if (this.cards) {
      const u = this.cards.material.uniforms;
      u.uEye.value.copy(eye);
      u.uPx.value = dpr;
      u.uFocal.value = focal * dpr;
      u.uA.value += ((this.showNeb ? out * (1 - this.near) : 0) - u.uA.value) * (1 - Math.exp(-dt * 6));
      u.uHide.value = va > 0.5 ? this.cardOf.indexOf(i) : -1;
      this.cards.visible = u.uA.value > 0.004;
    }
    this.dots.forEach((o, j) => {
      const u = o.material.uniforms,
        want = (j < 2 ? this.showClusters : this.showPulsars)
          ? smooth(700, 4000, Math.max(dly, sunLy * 0.4)) * (1 - smooth(1.5e5, 4e5, sunLy)) * (j === 1 ? 0.9 : 0.6)
          : 0;
      u.uA.value += (want - u.uA.value) * (1 - Math.exp(-dt * 6));
      u.uEye.value.copy(eye);
      u.uPx.value = dpr;
      u.uNear.value = Math.max(1500, dly * 0.8);
      o.visible = u.uA.value > 0.004;
    });
    // a neutron star, or a hole
    const P = s?.k === 'p' ? 1 - smooth(260, 1200, d) : 0;
    this.star.visible = P > 0.004;
    if (this.star.visible) {
      const u = this.star.material.uniforms,
        a = (now / 1000 / ((s.P ?? 1) * this.slow(i))) * 2 * Math.PI,
        ax = new V(0.28, 0.93, 0.22).normalize(),
        x = new V().crossVectors(ax, new V(1, 0, 0)).normalize(),
        y = new V().crossVectors(ax, x);
      (u.uM.value as V3)
        .copy(ax)
        .multiplyScalar(Math.cos(0.75))
        .addScaledVector(x, Math.sin(0.75) * Math.cos(a))
        .addScaledVector(y, Math.sin(0.75) * Math.sin(a))
        .normalize();
      (u.uO.value as V3).copy(rel);
      u.uA.value = P;
      u.uMag.value = s.id === 'magnetar' ? 1 : 0;
    }
    const H = s && this.shaped(s) ? 1 - smooth(2000, 40000, d) : 0;
    this.near = H;
    this.hole.showOrbits = false;
    this.hole.quiet = s?.gas === 0;
    this.hole.update(ms, c, rel, H, 0, dpr);
    // anything that is only a point from here
    const gl = this.glow.material.uniforms,
      flat = !!s && ('ube'.includes(s.k) || s.k === 'q' || s.k === 'p' || (s.k === 'h' && s.gas !== 0)),
      ga = flat
        ? (this.shaped(s) || s.k === 'p' ? smooth(300, 3000, d) : 1) * (1 - smooth(0.25, 0.6, dly / Math.max(s.ly, 1)))
        : 0;
    this.glow.visible = ga > 0.004;
    if (this.glow.visible) {
      (gl.uR.value as V3).copy(rel).negate();
      gl.uPx.value = dpr;
      gl.uA.value = ga;
      gl.uS.value = s.k === 'q' ? 210 : 120;
      (gl.uCol.value as V3).set(
        ...((s.k === 'e'
          ? [1.5, 0.42, 0.2]
          : s.k === 'p'
            ? [0.6, 0.8, 1.4]
            : s.k === 'b'
              ? [1.3, 0.8, 1.6]
              : s.k === 'u'
                ? [1.4, 0.95, 0.6]
                : [0.8, 0.9, 1.4]) as [number, number, number]),
      );
    }
    // the far web, and the end of it
    if (sunLy > 1.5e8) void this.loadFar();
    const G = eye.clone().divideScalar(1e9);
    if (this.far) {
      const u = this.far.material.uniforms;
      u.uEye.value.copy(G);
      u.uPx.value = dpr;
      u.uFar.value = Math.max(0.5, dly / 1e9);
      u.uA.value +=
        (smooth(3e8, 1.8e9, sunLy) * (1 - 0.9 * smooth(5e9, 5e10, sunLy)) * (1 - 0.5 * smooth(6e10, 1.8e11, sunLy)) -
          u.uA.value) *
        (1 - Math.exp(-dt * 3));
      this.far.visible = u.uA.value > 0.004;
    }
    const e = this.shell.material.uniforms;
    e.uO.value.copy(G);
    e.uPix.value = 1 / focal;
    e.uA.value = smooth(6e9, 3e10, sunLy);
    this.shell.visible = e.uA.value > 0.004;
  }

  // ---------- names and picking ----------
  see(p: V3, o: V3): number {
    o.copy(p).sub(this.eye);
    const d = o.length();
    o.divideScalar(d || 1);
    return d;
  }
  /** Whether a place belongs in a picture this wide. */
  private fits(s: Site, dly: number, sunLy: number, d: number): boolean {
    if (s.ly < 2.5e5)
      return (
        sunLy < 2.5e5 &&
        d < Math.max(dly * 3.2, 900) &&
        (dly > 25 || sunLy > 100) &&
        ('csx'.includes(s.k) ? this.showNeb : 'og'.includes(s.k) ? this.showClusters && dly > 60 : dly > 60)
      );
    if (s.k === 'w' || s.k === 'v') return dly > s.ly * 0.35 && dly < Math.max(s.ly * 7, s.r! * 16) && dly > 6e7;
    return dly > s.ly * 0.22 && sunLy > 4e8;
  }
  labels(dly: number, sunLy: number, here: number): SiteLabel[] {
    const o: SiteLabel[] = [],
      v = new V();
    if (!this.ready || this.near > 0.5) return o;
    const small = here >= 0 && dly < this.unit(here) * 40;
    this.list.forEach((s, i) => {
      if (i === here && small) return;
      const d = this.see(this.pos[i], v);
      if (i !== this.selected && (!this.fits(s, dly, sunLy, d) || (small && s.ly < 2.5e5 && (s.r ?? 0) / d < 0.02))) return;
      o.push({
        id: `w${i}`,
        text: s.n,
        dir: v.clone(),
        cls: i === this.selected ? 'big' : s.k === 'w' ? 'clus' : s.k === 'v' ? 'arm' : 'star',
        rank:
          i === this.selected
            ? 490
            : s.k === 'w'
              ? 170
              : s.k === 'e'
                ? 190
                : s.k === 'v'
                  ? 80
                  : 140 + 14 * Math.log10(((s.r ?? 1) / d) * 1e3 + 1e-3),
      });
    });
    if (sunLy > 6e10)
      for (const [t, R, k] of [
        ['The oldest light', OLDEST, 0.72],
        ['Edge of what we can see', EDGE, 0.94],
      ] as const) {
        const e = this.eye.clone(),
          D = e.length() / 1e9,
          n = e.clone().normalize(),
          u = GN.clone().addScaledVector(n, -GN.dot(n)).normalize(),
          a = Math.acos(R / D);
        this.see(
          n
            .multiplyScalar(Math.cos(a))
            .addScaledVector(u, k > 0.9 ? Math.sin(a) : -Math.sin(a))
            .multiplyScalar(R * 1e9),
          v,
        );
        o.push({ id: '', text: t, dir: v.clone(), cls: 'big', rank: 450 });
      }
    return o;
  }
  /** What there is to point out in the sky from the Earth, as far as the switches allow, and which way it lies. */
  inSky(): { i: number; dir: V3 }[] {
    return this.list.flatMap(({ k, ly, part }, i) =>
      ly < 2.5e5 &&
      !part &&
      ('csx'.includes(k) ? this.showNeb : 'og'.includes(k) ? this.showClusters : k === 'p' && this.showPulsars)
        ? [{ i, dir: this.pos[i].clone().normalize() }]
        : [],
    );
  }
  /** The nebula under a point, by how large it looks. `m` takes a direction to clip space. */
  pick(nx: number, ny: number, rx: number, ry: number, m: THREE.Matrix4, focal: number, skip: number): number {
    if (!this.ready || !this.cards || this.cards.material.uniforms.uA.value < 0.3 || this.near > 0.5) return -1;
    const e = m.elements,
      v = new V();
    let best = -1,
      bs = 1e9;
    for (const i of this.cardOf) {
      if (i === skip) continue;
      const d = this.see(this.pos[i], v),
        w = e[3] * v.x + e[7] * v.y + e[11] * v.z;
      if (w <= 0) continue;
      const q = Math.hypot(
          ((e[0] * v.x + e[4] * v.y + e[8] * v.z) / w - nx) / rx,
          ((e[1] * v.x + e[5] * v.y + e[9] * v.z) / w - ny) / ry,
        ),
        r = ((this.list[i].r! / d) * focal) / 24;
      if (r > 9 || q > 1 + r * 0.7) continue;
      const k = q / (1 + r);
      if (k < bs) {
        bs = k;
        best = i;
      }
    }
    return best;
  }
  find(q: string, plain: (s: string) => string, max: number): Site[] {
    const h: [number, Site][] = [],
      z = q.replace(/^messier\s*/, 'm').replace(/\s+/g, ''),
      rank = (n: string) => {
        const p = plain(n).replace(/[’']/g, ''),
          t = p.replace(/\s+/g, '');
        return p === q || t === z ? 0 : p.startsWith(q) || (z.length > 2 && t.startsWith(z)) ? 1 : p.includes(' ' + q) ? 2 : 9;
      };
    for (const s of this.list) {
      const r = Math.min(
        rank(s.n),
        ...s.a.split(', ').filter(Boolean).map(rank),
        ...KIND[s.k]
          .toLowerCase()
          .split(' ')
          .map((w) => (w.startsWith(q) && q.length > 3 ? 3 : 9)),
      );
      if (r < 9) h.push([r, s]);
    }
    return h
      .sort((a, b) => a[0] - b[0])
      .slice(0, max)
      .map((x) => x[1]);
  }
}
