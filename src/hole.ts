/**
 * Sagittarius A*, the black hole at the centre of the Milky Way, and the stars that circle it. Everything here is to scale; one unit is its own radius, 12.7 million km.
 * Light is bent by the real equations for a black hole that doesn't spin. What glows around it is a model after the Event Horizon Telescope's picture, and the crowd of stars behind is made up.
 */
import * as THREE from 'three';
import { G90, GC_DIR, GN, fromEq } from './galactic.ts';
import { clamp, smooth } from './scales.ts';

const V = THREE.Vector3;
type V3 = THREE.Vector3;
const D = Math.PI / 180;
/** 4.297 million Suns (GRAVITY Collaboration 2022). */
export const SUNS = 4.297e6,
  RS_KM = SUNS * 2.95325;
export const RS_AU = RS_KM / 1.495978707e8,
  RS_LY = RS_KM / 9.4607304725808e12;
const ARC = 8277 / RS_AU; // one arcsecond at 8,277 parsecs, in units
/**
 * Stars with measured orbits: size in arcseconds, stretch, tilt, two angles, year of closest approach, years per lap, infrared magnitude.
 * Gillessen et al. 2017, except S2 (GRAVITY Collaboration 2019) and S301 (Abd El Dayem et al. 2026). Every one gives the same central mass to within a few percent.
 */
const TABLE = `S2 .1251 .8843 133.91 228.07 66.25 2018.379 16.0518 13.95|S1 .595 .556 119.14 342.04 122.3 2001.8 166 14.7|S4 .357 .3905 80.33 258.84 290.8 1957.4 77 14.4|S6 .6574 .84 87.24 85.07 116.23 2108.61 192 15.4|S8 .4047 .8031 74.37 315.43 346.7 1983.64 92.9 14.5|S9 .2724 .644 82.41 156.6 150.6 1976.71 51.3 15.1|S12 .2987 .8883 33.56 230.1 317.9 1995.59 58.9 15.5|S13 .2641 .425 24.7 74.5 245.2 2004.86 49 15.8|S14 .2863 .9761 100.59 226.38 334.59 2000.12 55.3 15.7|S17 .3559 .397 96.83 191.62 326 1991.19 76.6 15.3|S18 .2379 .471 110.67 49.11 349.46 1993.86 41.9 16.7|S19 .52 .75 71.96 344.6 155.2 2005.39 135 16|S21 .219 .764 58.8 259.64 166.4 2027.4 37 16.9|S22 1.31 .449 105.76 291.7 95 1996.9 540 16.6|S23 .253 .56 48 249 39 2024.7 45.8 17.8|S24 .944 .897 103.67 7.93 290 2024.5 331 15.6|S29 .428 .728 105.8 161.96 346.5 2025.96 101 16.7|S31 .449 .5497 109.03 137.16 308 2018.07 108 15.7|S33 .657 .608 60.5 100.1 303.7 1928 192 16|S38 .1416 .8201 171.1 101.06 17.99 2003.19 19.2 17|S39 .37 .9236 89.36 159.03 23.3 2000.06 81.1 16.8|S42 .95 .567 67.16 196.14 35.8 2008.24 335 17.5|S54 1.2 .893 62.2 288.35 140.8 2004.46 477 17.5|S55 .1078 .7209 150.1 325.5 331.5 2009.34 12.8 17.5|S60 .3877 .7179 126.87 170.54 29.37 2023.89 87.1 16.3|S66 1.502 .128 128.5 92.3 134 1771 664 14.8|S67 1.126 .293 136 96.5 213.5 1705 431 12.1|S71 .973 .899 74 35.16 337.8 1695 346 16.1|S83 1.49 .365 127.2 87.7 203.6 2046.8 656 13.6|S89 1.081 .639 87.61 238.99 126.4 1783 406 15.3|S91 1.917 .303 114.49 105.35 356.4 1108 958 12.2|S96 1.499 .174 126.36 115.66 233.6 1646 662 10|S145 1.12 .5 83.7 263.92 185 1808 426 17.5|S175 .414 .9867 88.53 326.83 68.52 2009.51 96.2 17.5|S301 .083 .9832 124.09 73.8 293.4 2023.126 8.68 19.3`;
export interface SStar {
  n: string;
  a: number;
  e: number;
  T: number;
  P: number;
  K: number;
  p: V3;
  q: V3;
}
const NORTH = (() => {
    const r = GC_DIR,
      pole = fromEq(0, 0, 1);
    return pole.addScaledVector(r, -pole.dot(r)).normalize();
  })(),
  EAST = new V().crossVectors(fromEq(0, 0, 1), GC_DIR).normalize();
export const SSTARS: SStar[] = TABLE.split('|').map((l) => {
  const f = l.split(' '),
    [a, e, i, O, w, T, P, K] = f.slice(1).map(Number),
    ci = Math.cos(i * D),
    si = Math.sin(i * D),
    cO = Math.cos(O * D),
    sO = Math.sin(O * D),
    cw = Math.cos(w * D),
    sw = Math.sin(w * D);
  const dir = (n: number, ea: number, z: number) =>
    NORTH.clone().multiplyScalar(n).addScaledVector(EAST, ea).addScaledVector(GC_DIR, z);
  return {
    n: f[0],
    a: a * ARC,
    e,
    T,
    P,
    K,
    p: dir(cO * cw - sO * sw * ci, sO * cw + cO * sw * ci, sw * si),
    q: dir(-cO * sw - sO * cw * ci, -sO * sw + cO * cw * ci, cw * si),
  };
});
/** Calendar time as a fractional year. */
export const yearOf = (ms: number) => 2000 + (ms - 946728000000) / 31557600000;
/** Where one of the stars is, in units, from the hole. */
export function sPos(s: SStar, yr: number, o = new V()): V3 {
  let M = ((yr - s.T) / s.P) % 1;
  if (M > 0.5) M -= 1;
  if (M < -0.5) M += 1;
  M *= 2 * Math.PI;
  let E = M + s.e * Math.sin(M);
  for (let i = 0; i < 60; i++) {
    const d = (E - s.e * Math.sin(E) - M) / (1 - s.e * Math.cos(E));
    E -= clamp(d, -0.4, 0.4);
    if (Math.abs(d) < 1e-9) break;
  }
  return o
    .copy(s.p)
    .multiplyScalar(s.a * (Math.cos(E) - s.e))
    .addScaledVector(s.q, s.a * Math.sqrt(1 - s.e * s.e) * Math.sin(E));
}
/** Its speed, km/s, and distance, in units. */
export function sNow(s: SStar, yr: number): { r: number; v: number } {
  const h = 1e-4 * Math.min(1, s.P / 16),
    a = sPos(s, yr - h),
    b = sPos(s, yr + h);
  return { r: sPos(s, yr).length(), v: (a.distanceTo(b) * RS_KM) / (2 * h * 31557600) };
}

/** The glowing gas turns about an axis some 30 degrees from our line of sight, clockwise as we see it. */
export const AXIS = GC_DIR.clone()
  .multiplyScalar(Math.cos(30 * D))
  .addScaledVector(G90, Math.sin(30 * D) * 0.8)
  .addScaledVector(GN, Math.sin(30 * D) * 0.6)
  .normalize();

const LUT = 256;
/** How far a light ray is turned on its way past, for a camera `rc` units out: one row, by angle from the hole. Returns the angle inside which nothing comes back. */
export function bend(rc: number, out: Float32Array): number {
  const k = Math.sqrt(1 - 1 / rc),
    sinC = Math.min(1, (2.598076 * k) / rc),
    psiC = Math.asin(sinC),
    span = Math.log(Math.PI / psiC);
  for (let i = 0; i < LUT; i++) {
    const psi = Math.min(Math.PI * 0.99999, psiC * Math.exp(span * ((i + 0.02) / (LUT - 1)) ** 3));
    let u = 1 / rc,
      w = (u * k) / Math.tan(psi),
      phi = 0;
    const f = (x: number) => 1.5 * x * x - x;
    for (let s = 0; s < 1400; s++) {
      const h = Math.min(0.045, 0.02 + 0.03 * Math.abs(u - 0.6667)),
        k1 = w,
        l1 = f(u),
        k2 = w + (h / 2) * l1,
        l2 = f(u + (h / 2) * k1),
        k3 = w + (h / 2) * l2,
        l3 = f(u + (h / 2) * k2),
        k4 = w + h * l3,
        l4 = f(u + h * k3),
        du = (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
      if (u + du <= 0) {
        phi += h * (u / -du);
        break;
      }
      u += du;
      w += (h / 6) * (l1 + 2 * l2 + 2 * l3 + l4);
      phi += h;
      if (u >= 1) break;
    }
    out[i] = phi - (Math.PI - psi);
  }
  return psiC;
}
const NOISE = /* glsl */ `float h1(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}vec3 h3(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z);}`;
const quadVert = /* glsl */ `uniform mat4 uInv;uniform mat3 uRot;varying vec3 vD;void main(){vec4 a=uInv*vec4(position.xy,0.,1.);vD=uRot*(a.xyz/a.w);gl_Position=vec4(position.xy,.9999995,1.);}`;
/** The sky at the centre of the Galaxy, seen through the hole's own lens. */
const skyFrag = /* glsl */ `uniform sampler2D uLut;uniform vec3 uH,uG;uniform float uPsi,uA,uLens;varying vec3 vD;${NOISE}
vec3 stars(vec3 d,float K,float dens,float size,float fw,float amp){vec3 c=vec3(0.),g=d*K,b=floor(g);for(int i=0;i<4;i++){vec3 q=b+vec3(i==1?sign(fract(g.x)-.5):0.,i==2?sign(fract(g.y)-.5):0.,i==3?sign(fract(g.z)-.5):0.),h=h3(q);if(h.x>dens)continue;vec3 w=h3(q+17.3),s=normalize(q+.5+(w-.5)*.8);float r=length(cross(d,s)),R=max(size/K,fw*.75),m=pow(h.y,7.);if(dot(d,s)<0.)continue;c+=mix(vec3(1.,.66,.40),mix(vec3(1.,.86,.68),vec3(.72,.84,1.),step(.86,w.z)),smoothstep(.1,.6,w.y))*exp(-r*r/(R*R)*1.4)*(.10+2.6*m)*amp*min(1.,pow(size/K/R,1.3)*1.6);}return c;}
void main(){vec3 d=normalize(vD);float cp=clamp(dot(d,uH),-1.,1.),psi=length(d-uH)<.1?2.*asin(clamp(length(d-uH)*.5,0.,1.)):acos(cp);vec3 o=d;
 if(uLens>0.){if(psi<=uPsi*1.0005){gl_FragColor=vec4(0.,0.,0.,1.);return;}float t=pow(clamp(log(psi/uPsi)/log(3.14159265/uPsi),0.,1.),1./3.)*${LUT - 1}.;int i=int(t);float a=mix(texelFetch(uLut,ivec2(i,0),0).r,texelFetch(uLut,ivec2(min(i+1,${LUT - 1}),0),0).r,fract(t));float x=psi-a;vec3 e=normalize(d-uH*cp+vec3(1e-9));o=cos(x)*uH+sin(x)*e;}
 float fw=min(length(fwidth(o)),.2),lat=dot(o,uG);vec3 c=stars(o,26.,.75,.045,fw,1.5)+stars(o,62.,.8,.06,fw,.8)+stars(o,140.,.85,.075,fw,.34);
 float n=vn(o*3.1+4.)*.55+vn(o*7.3)*.28+vn(o*16.)*.17,band=exp(-abs(lat)*2.6);vec3 glow=vec3(1.,.60,.32)*(.012+.075*band*band*(.4+n));float dust=smoothstep(.42,.78,n)*exp(-lat*lat*22.);c=c*(1.-.8*dust)*(.55+.9*band)+glow*(1.-.85*dust);gl_FragColor=vec4(c*uA,1.);}`;
/** Gas falling in: thin enough to see through, so the light that loops round the hole shows as a ring. */
const gasFrag = /* glsl */ `uniform vec3 uH,uAx;uniform float uRc,uT,uA,uOut;varying vec3 vD;${NOISE}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
void main(){vec3 d=normalize(vD),p=-uH*uRc;float b=length(cross(p,d));if(b>uOut||dot(p,d)>0.&&uRc>uOut)discard;if(uRc>uOut){float m=dot(p,d);p+=d*(-m-sqrt(max(uOut*uOut-b*b,0.)));}
 vec3 X=normalize(abs(uAx.y)<.9?cross(uAx,vec3(0.,1.,0.)):cross(uAx,vec3(1.,0.,0.))),Y=cross(uAx,X),v=d,L=cross(p,v);float h2=dot(L,L),lz=-dot(L,uAx);vec3 C=vec3(0.);float Tr=1.;float j=ign(gl_FragCoord.xy);
 for(int i=0;i<N;i++){float r2=dot(p,p),r=sqrt(r2);if(r<1.01||r>uOut*1.02&&dot(p,v)>0.)break;float ds=clamp((r-.96)*.20,.03,.10*r+.05);if(i==0)ds*=.3+j*.7;vec3 a=-1.5*h2*p/(r2*r2*r);v+=a*ds*.5;p+=v*ds;float q2=dot(p,p),q=sqrt(q2);v+=-1.5*h2*p/(q2*q2*q)*ds*.5;
  float z=dot(p,uAx);vec3 e=p-uAx*z;float R=length(e);float H=.13*R+.10,rad=smoothstep(1.55,3.1,R)*pow(3.2/max(R,1.),2.5)*(1.-smoothstep(uOut*.55,uOut,R));if(rad<.002||abs(z)>4.*H)continue;
  float ph=atan(dot(e,Y),dot(e,X)),Om=.7071/pow(max(R,1.6),1.5),lr=log(R);float n=0.;
  for(int k=0;k<2;k++){float P=46.,x=uT/P+float(k)*.5,f=fract(x),w=1.-abs(f*2.-1.),aa=ph-Om*f*P+floor(x)*2.4;vec3 s=vec3(cos(aa)*2.3,sin(aa)*2.3,lr*5.5+floor(x)*7.7);n+=w*(vn(s*vec3(1.,1.,1.6)+z*2.)*.62+vn(s*vec3(2.6,2.6,4.6)+z*5.)*.38);}
  float den=exp(-z*z/(2.*H*H))*rad*pow(clamp(n*1.75-.12,0.,1.6),2.2);float g=sqrt(max(1.-1.5/max(R,1.9),.04))/max(1.-Om*lz,.18);float I=den*pow(min(g,1.55),2.7);vec3 col=mix(vec3(1.,.26,.045),vec3(1.,.72,.36),smoothstep(.25,1.1,g*(.55+.5*n)));col=mix(col,vec3(1.,.93,.82),smoothstep(1.,1.75,g));C+=Tr*col*I*ds*.72;Tr*=exp(-den*ds*.26);}
 C/=1.+.42*max(C.r,C.g);gl_FragColor=vec4(C*uA*1.12,1.);}`;
const PUT = /* glsl */ `uniform vec3 uCam;vec4 put(vec3 p){vec3 r=p-uCam;vec4 q=projectionMatrix*vec4(mat3(viewMatrix)*(r/max(length(r),1e-4)),1.);q.z=q.w*.9999995;return q;}`;
const starVert = /* glsl */ `${PUT}attribute float k;uniform float uPx,uA;varying float vA;varying vec3 vC;void main(){gl_Position=uA<.004?vec4(9.,9.,9.,1.):put(position);float s=clamp(10.5-(k-12.)*.62,5.5,12.);gl_PointSize=s*uPx;vA=uA;vC=k<12.5?vec3(1.,.86,.66):vec3(.66,.82,1.25);}`;
const starFrag = /* glsl */ `varying float vA;varying vec3 vC;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4((vC*exp(-r*r*9.)*1.5+vec3(1.6)*exp(-r*r*60.))*vA*(1.-smoothstep(.8,1.,r)),1.);}`;
const orbVert = /* glsl */ `${PUT}attribute float a;varying float vA;uniform float uSel;attribute float s;void main(){gl_Position=put(position);vA=mix(.10,.9,a*a)*(abs(s-uSel)<.5?2.2:1.);}`;
const orbFrag = /* glsl */ `varying float vA;uniform float uA;void main(){gl_FragColor=vec4(vec3(.16,.30,.72)*vA*uA,1.);}`;

export class Hole {
  /** Which orbiting star the page is about; -1 for none. */
  selected = -1;
  showOrbits = true;
  quiet = false;
  readonly at: V3[] = SSTARS.map(() => new V());
  private lut = new Float32Array(LUT * 4);
  private tex: THREE.DataTexture;
  private rc = 0;
  private psi = 0.1;
  private row = new Float32Array(LUT);
  private sky: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private gas: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private pts: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private orb: THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private spot: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private inv = { value: new THREE.Matrix4() };
  private rot = { value: new THREE.Matrix3() };
  private h = { value: new V(0, 0, -1) };
  private cam = { value: new V() };
  private px = { value: 1 };
  private yr = -1;
  constructor(scene: THREE.Scene, soft: THREE.Scene, phone: boolean) {
    this.tex = new THREE.DataTexture(this.lut, LUT, 1, THREE.RGBAFormat, THREE.FloatType);
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const mat = (v: string, f: string, u: object, defines?: any) =>
        new THREE.ShaderMaterial({
          uniforms: u as any,
          vertexShader: v,
          fragmentShader: f,
          defines: defines ?? {},
          depthTest: false,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      add = <T extends THREE.Object3D>(o: T, s: THREE.Scene, n: number): T => {
        o.frustumCulled = false;
        o.renderOrder = n;
        o.visible = false;
        s.add(o);
        return o;
      };
    this.sky = add(
      new THREE.Mesh(
        tri,
        mat(quadVert, skyFrag, {
          uInv: this.inv,
          uRot: this.rot,
          uH: this.h,
          uG: { value: GN },
          uLut: { value: this.tex },
          uPsi: { value: 0.1 },
          uA: { value: 0 },
          uLens: { value: 1 },
        }),
      ),
      scene,
      -9.6,
    );
    this.gas = add(
      new THREE.Mesh(
        tri,
        mat(
          quadVert,
          gasFrag,
          {
            uInv: this.inv,
            uRot: this.rot,
            uH: this.h,
            uAx: { value: AXIS },
            uRc: { value: 20 },
            uT: { value: 0 },
            uA: { value: 0 },
            uOut: { value: 13 },
          },
          { N: phone ? 84 : 130 },
        ),
      ),
      soft,
      0,
    );
    const n = SSTARS.length,
      pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    pg.setAttribute('k', new THREE.BufferAttribute(new Float32Array(SSTARS.map((s) => s.K)), 1));
    this.pts = add(new THREE.Points(pg, mat(starVert, starFrag, { uCam: this.cam, uPx: this.px, uA: { value: 0 } })), scene, -4);
    const S = 220,
      og = new THREE.BufferGeometry();
    og.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * S * 6), 3));
    og.setAttribute('a', new THREE.BufferAttribute(new Float32Array(n * S * 2), 1));
    og.setAttribute(
      's',
      new THREE.BufferAttribute(
        new Float32Array(n * S * 2).map((_, i) => Math.floor(i / (S * 2))),
        1,
      ),
    );
    this.orb = add(
      new THREE.LineSegments(og, mat(orbVert, orbFrag, { uCam: this.cam, uA: { value: 0 }, uSel: { value: -1 } })),
      scene,
      -5,
    );
    const g1 = new THREE.BufferGeometry();
    g1.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3));
    g1.setAttribute('k', new THREE.BufferAttribute(new Float32Array([10]), 1));
    this.spot = add(new THREE.Points(g1, mat(starVert, starFrag, { uCam: this.cam, uPx: this.px, uA: { value: 0 } })), scene, -4);
    this.track(2027);
  }
  /** Lay each orbit out behind its star, bright where it has just been. */
  private track(yr: number): void {
    const S = 220,
      p = this.orb.geometry.attributes.position as THREE.BufferAttribute,
      a = this.orb.geometry.attributes.a as THREE.BufferAttribute,
      P = p.array as Float32Array,
      A = a.array as Float32Array,
      v = new V();
    SSTARS.forEach((s, i) => {
      let M = (((yr - s.T) / s.P) % 1) * 2 * Math.PI,
        E0 = M;
      for (let k = 0; k < 60; k++) {
        const d = (E0 - s.e * Math.sin(E0) - M) / (1 - s.e * Math.cos(E0));
        E0 -= clamp(d, -0.4, 0.4);
      }
      const b = Math.sqrt(1 - s.e * s.e),
        at = (E: number) =>
          v
            .copy(s.p)
            .multiplyScalar(s.a * (Math.cos(E) - s.e))
            .addScaledVector(s.q, s.a * b * Math.sin(E));
      for (let k = 0; k < S; k++)
        for (let q = 0; q < 2; q++) {
          const f = (k + q) / S,
            j = (i * S + k) * 2 + q;
          at(E0 - 2 * Math.PI * (1 - f));
          P[3 * j] = v.x;
          P[3 * j + 1] = v.y;
          P[3 * j + 2] = v.z;
          A[j] = f;
        }
    });
    p.needsUpdate = a.needsUpdate = true;
    this.yr = yr;
  }
  /** `cam` is the camera from the hole, in units. `near` fades the whole place in, `stars` the orbiting stars. */
  update(ms: number, c: THREE.PerspectiveCamera, cam: V3, near: number, stars: number, dpr: number): void {
    const on = near > 0.003;
    this.sky.visible = on;
    this.gas.visible = this.pts.visible = this.orb.visible = this.spot.visible = false;
    if (!on) return;
    const rc = Math.max(1.5, cam.length());
    this.px.value = dpr;
    this.cam.value.copy(cam);
    this.h.value.copy(cam).negate().normalize();
    this.inv.value.copy(c.projectionMatrixInverse);
    this.rot.value.setFromMatrix4(c.matrixWorld);
    const lens = rc < 4e5;
    if (lens && Math.abs(rc / this.rc - 1) > 0.0004) {
      this.rc = rc;
      this.psi = bend(rc, this.row);
      for (let i = 0; i < LUT; i++) this.lut[4 * i] = this.row[i];
      this.tex.needsUpdate = true;
    }
    const s = this.sky.material.uniforms;
    s.uPsi.value = this.psi;
    s.uLens.value = lens ? 1 : 0;
    s.uA.value = near * (0.5 + 0.2 * smooth(200, 4000, rc));
    const g = this.gas.material.uniforms,
      k = this.quiet ? 0 : near * (1 - smooth(1500, 6000, rc));
    g.uRc.value = rc;
    g.uT.value = (((ms / 1000 / (RS_KM / 299792.458)) % 46000) + 46000) % 46000;
    g.uA.value = k;
    this.gas.visible = k > 0.003;
    const yr = yearOf(ms),
      p = this.pts.geometry.attributes.position as THREE.BufferAttribute;
    SSTARS.forEach((q, i) => {
      sPos(q, yr, this.at[i]);
      p.setXYZ(i, this.at[i].x, this.at[i].y, this.at[i].z);
    });
    p.needsUpdate = true;
    if (Math.abs(yr - this.yr) > 0.02) this.track(yr);
    const a = near * stars * (1 - smooth(1.2e6, 8e6, rc));
    this.pts.material.uniforms.uA.value = a;
    this.pts.visible = a > 0.004;
    const o = this.orb.material.uniforms;
    o.uA.value = this.showOrbits ? a * smooth(250, 1500, rc) : 0;
    o.uSel.value = this.selected;
    this.orb.visible = o.uA.value > 0.004;
    this.spot.material.uniforms.uA.value = near * smooth(1200, 5000, rc) * 0.9;
    this.spot.visible = this.spot.material.uniforms.uA.value > 0.004;
  }
}
