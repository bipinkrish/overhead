/**
 * The Moon and Mars as they really are, from the whole disc down to a lander's feet. One sheet of ground is laid out under the camera, fine in the middle
 * and coarser towards the horizon, and lifted by the measured heights: a map of the whole world, and two finer ones round each landing place.
 *
 * Everything is worked out in metres from the point under the camera, on the world's own axes, so nothing shakes however near you come.
 */
import * as THREE from 'three';
import { LANDERS, axesAt, heightAt, inSquare, slopes, unpackHeights, type Grid, type Lander, type World } from './landers.ts';
import { nasaAsIs } from './models.ts';
import { U, clamp, smooth } from './scales.ts';
import { NOISE } from './shaders.ts';
import type { Space } from './space.ts';
import { Tiles, levelFor, pieceCode, type Layout } from './tiles.ts';

const V = THREE.Vector3;
type V3 = THREE.Vector3;
/** Scene units in a metre. */
export const METRE = U / 1000;
const NEAR = 1024, // half the width of the two maps round a lander, in metres
  MID = 30000,
  CLOSE = 256, // and of the sharpest photograph
  HAVE = 4096 / 360;
/** NASA's Trek services cut their maps into squares of 256 dots, two round the world at first and twice as many at each level. */
const TREK: Layout = { across: (z) => 2 ** (z + 1), size: 256, page: 32, first: 4, atOnce: 12 };

/** The dusty air of Mars. Its colours are matched by eye to what the rovers photographed: butterscotch by day, blue round a low Sun. */
const AIR = /* glsl */ `
uniform float uHigh;
vec3 sky(vec3 d,vec3 up,vec3 sun){
 float z=dot(d,up),s=dot(sun,up),m=max(dot(d,sun),0.),low=1.-smoothstep(0.,.35,s);
 vec3 c=mix(vec3(.56,.40,.26),vec3(.30,.20,.125),sqrt(clamp(z,0.,1.)));
 c*=mix(vec3(1.),vec3(.62,.5,.45),low);c+=mix(vec3(.26,.21,.15)*pow(m,10.),vec3(.14,.24,.36)*pow(m,34.),low)+mix(vec3(.3),vec3(.22,.34,.5),low)*pow(m,90.);
 return c*smoothstep(-.14,.2,s);}
// the air thins to a third every 11 km; h is the height of the ground at the far end
float hazed(float far,float h){float x=(uHigh-h)/11000.;return 1.-exp(-far/90000.*exp(-h/11000.)*(abs(x)<.01?1.:(1.-exp(-x))/x));}`;

const vert = /* glsl */ `
uniform highp sampler2D tH,tMid,tNear;uniform vec3 uE1,uE2,uN,uOff;uniform mat3 uSite;uniform float uR0,uR1,uClose,uM;varying vec3 vP,vQ,vW;varying float vH;
float bil(highp sampler2D t,vec2 uv,bool round){ivec2 s=textureSize(t,0);vec2 p=uv*vec2(s)-.5,f=fract(p);ivec2 i=ivec2(floor(p));ivec4 k=ivec4(i,i+1);
 if(round)k.xz=(k.xz+s.x)%s.x;else k.xz=clamp(k.xz,0,s.x-1);k.yw=clamp(k.yw,0,s.y-1);
 return mix(mix(texelFetch(t,k.xy,0).r,texelFetch(t,k.zy,0).r,f.x),mix(texelFetch(t,k.xw,0).r,texelFetch(t,k.zw,0).r,f.x),f.y);}
float inside(vec2 q,float half_){vec2 a=abs(q)/half_;return smoothstep(0.,1.,(1.-max(a.x,a.y))/.22);}
void main(){
 float th=position.x<0.?0.:uR0*pow(uR1/uR0,position.x),s=sin(th),c=sin(th*.5);c=2.*c*c;
 vec3 h=uE1*position.y+uE2*position.z,rel=uM*(h*s-uN*c),p=normalize(uN*(1.-c)+h*s);
 float z=bil(tH,vec2(atan(-p.z,p.x)/6.28318530718+.5,.5-asin(clamp(p.y,-1.,1.))/3.14159265359),true);
 vec3 q=uOff+rel*uSite;
 if(uClose>0.&&q.z>-5e4){vec2 u=vec2(q.x,-q.y);float a=inside(q.xy,${MID}.)*uClose,b=inside(q.xy,${NEAR}.)*uClose;
  if(a>0.)z=mix(z,bil(tMid,u/${2 * MID}.+.5,false),a);if(b>0.)z=mix(z,bil(tNear,u/${2 * NEAR}.+.5,false),b);}
 vW=rel+p*z;vP=p;vH=z;vQ=q+vec3(0.,0.,z);gl_Position=projectionMatrix*modelViewMatrix*vec4(vW,1.);}`;

const frag = (dust: boolean) => /* glsl */ `${pieceCode(TREK.page)}
${NOISE}
uniform sampler2D tMap,tRelief,tTone,tMidS,tNearS,tMidP,tNearP,tCloseP,tShade;uniform sampler2DArray tSharp;uniform highp sampler2D tSharpPage;
uniform vec3 uSharp,uSun,uEye,uSunQ,uSa,uSb,uStand;uniform mat3 uSite;uniform float uClose,uGain,uFill,uGround,uSee,uCloseN,uClear;varying vec3 vP,vQ,vW;varying float vH;
float inside(vec2 q,float half_){vec2 a=abs(q)/half_;return smoothstep(0.,1.,(1.-max(a.x,a.y))/.22);}
float part(vec4 t){return 2.*t.r*t.r;}
${dust ? AIR : ''}
void main(){
 vec3 p=normalize(vP),v=normalize(uEye-vW),e=normalize(vec3(p.z,0.,-p.x)+1e-7),n0=cross(p,e);
 vec2 uv=vec2(atan(-p.z,p.x)/6.28318530718+.5,asin(clamp(p.y,-1.,1.))/3.14159265359+.5),dx=dFdx(uv),dy=dFdy(uv);dx.x-=floor(dx.x+.5);dy.x-=floor(dy.x+.5);
 vec3 al=textureGrad(tMap,uv,dx,dy).rgb;
 vec2 hx=dx*vec2(1.,.5),hy=dy*vec2(1.,.5);float hv=clamp(uv.y,.0006,.9994)*.5;
 vec2 g=vec2(textureGrad(tRelief,vec2(uv.x,.5+hv),hx,hy).r,textureGrad(tRelief,vec2(uv.x,hv),hx,hy).r)*2.-1.;g*=abs(g);
 // sharper pictures as you come near, in the tone of our own map
 if(uSharp.z>0.){Piece ps[2];pieces(tSharpPage,uSharp,uv,ps[0],ps[1]);vec3 soft=textureLod(tMap,uv,3.).rgb,tone=texture2D(tTone,uv).rgb;tone*=tone;
  for(int i=0;i<2;i++)if(ps[i].w>0.){float k=dots(tSharp,ps[i],dx,dy).r/max(ps[i].g.x>uCloseN?tone.g:tone.r,.004);al=mix(al,soft*min(k,3.),ps[i].w*uSharp.z);}}
 float a=0.,b=0.,far=length(uEye-vW);
 if(uClose>0.&&vQ.z>-5e4){vec2 q=vQ.xy;a=inside(q,${MID}.)*uClose;b=inside(q,${NEAR}.)*uClose;
  if(a>0.){vec2 u=q/${2 * MID}.+.5;g=mix(g,texture2D(tMidS,u).rg,a);al=mix(al,textureLod(tMap,uv,2.).rgb*part(texture2D(tMidP,u)),a);
   if(b>0.){vec2 w=q/${2 * NEAR}.+.5;g=mix(g,texture2D(tNearS,w).rg,b);vec3 wide=textureLod(tMap,uv,2.).rgb*part(textureLod(tMidP,u,4.));
    al=mix(al,wide*part(texture2D(tNearP,w)),b);float c=inside(q,${CLOSE}.)*uClose;
    if(c>0.){vec2 z=q/${2 * CLOSE}.+.5;float close=part(texture2D(tCloseP,z));
     // the real lander and its shadow make room for ours
     if(uClear>0.)close=mix(part(textureLod(tCloseP,z,5.)),close,smoothstep(uClear,uClear*2.2,length(q)));${dust ? 'close=max(close,.45+.35*close);' : ''} // Mars has no black soil; its photographs were stretched to show more
     al=mix(al,wide*part(textureLod(tNearP,w,6.))*close,c);}
    // soil finer than the photographs can show
    float s=1.-smoothstep(60.,400.,far);if(s>0.){vec3 x=vec3(q*2.7,1.);float d=noise(x)-.5,d2=noise(x*4.3)-.5;d2*=1.-smoothstep(15.,90.,far);float d3=(noise(x*17.)-.5+.7*(noise(x*41.)-.5))*(1.-smoothstep(12.,70.,far));
     al*=1.+s*(d*.22+d2*.34+d3*.5);g+=s*(vec2(noise(x+vec3(.21,0.,0.))-.5-d,noise(x+vec3(0.,.21,0.))-.5-d)*.20+vec2(noise(x*4.3+vec3(.21,0.,0.))-.5-d2,noise(x*4.3+vec3(0.,.21,0.))-.5-d2)*.22*(1.-smoothstep(15.,90.,far)));}}}}
${
  dust
    ? ` // from up close the light and dark stay the photographs', in the colour the rovers saw round their wheels
 if(a>0.)al*=mix(vec3(1.),vec3(.34,.185,.10)/max(textureLod(tMap,uv,4.).rgb,.01),.8*a*(1.-smoothstep(2e3,6e4,uHigh-uGround)));`
    : ''
}
 vec3 n=normalize(p-e*g.x-n0*g.y);
 float g0=dot(p,uSun),mu=clamp(dot(n,v),1e-3,1.),m0=max(dot(n,uSun),0.),day=smoothstep(-.025,.03,g0);
 float li=mix(m0,1.45*m0/(m0+mu),.55)*day;
 // the lander's shadow, softer the further it falls
 if(b>0.&&dot(vQ.xy,vQ.xy)<4e4){vec3 r=vec3(vQ.xy,vQ.z-uGround-uStand.x);float d=dot(r,uSunQ);if(d<uStand.x+.5){vec2 c=vec2(dot(r,uSa),dot(r,uSb))/uStand.y+.5;float w=(.004+max(-d,0.)*.0047/uStand.y);
  float k=0.;for(int i=0;i<8;i++){float t=float(i)*2.4;k+=texture2D(tShade,c+vec2(cos(t),sin(t))*w*sqrt((float(i)+.5)/8.)).r;}li*=1.-${dust ? '.8' : '.97'}*k/8.;}}
 vec3 col=${dust ? 'al*(li*.8*uGain+vec3(.95,.72,.5)*smoothstep(-.1,.25,g0)*(.2+.2*dot(n,p)))+al*vec3(1.,.85,.7)*uFill;col=mix(col,sky(-v,p,uSun),hazed(far,vH))' : 'al*li*uGain+al*vec3(.62,.80,1.)*uFill*(.35+.65*mu)'};
 gl_FragColor=vec4(mix(vec3(0.),col,uSee),1.);}`;

/** The sky seen from under that air. It hides the stars by day. */
const domeFrag = /* glsl */ `${AIR}
uniform vec3 uN,uSun;varying vec3 vD;
void main(){vec3 d=normalize(vD);float z=max(dot(d,uN),0.),disc=(1.-smoothstep(.003,.0045,distance(d,uSun)))*smoothstep(-.004,0.,dot(d,uN)),day=smoothstep(-.14,.12,dot(uSun,uN)),a=1.-exp(-(.05+6.*day)*exp(-uHigh/11000.)/(z+.08));gl_FragColor=vec4(sky(d,uN,uSun)+disc*vec3(1.,1.02,1.05),a);}`,
  domeVert =
    'varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=vec4(p.xy,p.w*.999999,p.w);}';

interface Maps {
  mid: Grid;
  near: Grid;
  tex: Record<'tMid' | 'tNear' | 'tMidS' | 'tNearS' | 'tMidP' | 'tNearP' | 'tCloseP', THREE.Texture>;
}
/** A site's own axes as columns, for turning Moon directions into east, north and up. */
const frame = (s: Lander) => {
  const { east, north, up } = axesAt(s.lat, s.lon);
  return { east: new V(...east), north: new V(...north), up: new V(...up) };
};

async function dots(url: string): Promise<{ d: Uint8ClampedArray; w: number; h: number }> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url);
  const im = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }),
    c = document.createElement('canvas');
  c.width = im.width;
  c.height = im.height;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(im, 0, 0);
  im.close();
  return { d: x.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height };
}
const heightTex = (g: Grid) => {
  const t = new THREE.DataTexture(g.z, g.w, g.h, THREE.RedFormat, THREE.FloatType);
  t.needsUpdate = true;
  return t;
};
/** Steepness, first row in the south as pictures are. */
function slopeTex(g: Grid, step: number): THREE.DataTexture {
  const s = slopes(g, step),
    o = new Uint16Array(s.length);
  for (let y = 0; y < g.h; y++)
    for (let x = 0; x < g.w * 2; x++) o[(g.h - 1 - y) * g.w * 2 + x] = THREE.DataUtils.toHalfFloat(s[y * g.w * 2 + x]);
  const t = new THREE.DataTexture(o, g.w, g.h, THREE.RGFormat, THREE.HalfFloatType);
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

export class Ground {
  /** Whether the real ground has taken the place of the plain ball. */
  shown = false;
  /** Goes up whenever the heights change. */
  stamp = 0;
  /** The landing place whose maps are in use. */
  private site: Lander | null = null;
  private maps: Maps | null = null;
  private close = 0;
  private globe: Grid | null = null;
  private jobs = new Map<string, Promise<unknown>>();
  private mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private sharp: Tiles;
  private dome: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private lander = new THREE.Group();
  /** What can stand here, by file. */
  private crafts = new Map<string, THREE.Group>();
  /** How much sunlight reaches the lander. The lamp that stands for the Sun shines through the ground, so at night it is turned down. */
  lit = 1;
  private shade = new THREE.WebGLRenderTarget(512, 512, { format: THREE.RedFormat, depthBuffer: false, generateMipmaps: false });
  private shadeSun = new V();
  private again = 0;
  private eye = new V();
  onLost = () => {};

  constructor(
    readonly world: World,
    scene: THREE.Object3D,
    private space: Space,
    private tex: (u: string, srgb?: boolean, mono?: boolean) => Promise<THREE.Texture>,
    private renderer: THREE.WebGLRenderer,
    private fine: boolean,
  ) {
    const blank = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    blank.needsUpdate = true;
    const { from, wide, close, closeAt } = world.tiles;
    this.sharp = new Tiles(renderer, {
      url: (p) => `${from}${p.z < closeAt ? wide : close}`.replace('{at}', `${p.z}/${p.r}/${p.c}`),
      worth: () => true,
      mono: false,
      keep: fine ? 80 : 48,
      layout: TREK,
    });
    const s = this.sharp.uniforms,
      v = (x: unknown) => ({ value: x });
    this.mesh = new THREE.Mesh(
      sheet(fine ? 420 : 280, fine ? 400 : 260),
      new THREE.ShaderMaterial({
        uniforms: {
          tH: v(blank), tMid: v(blank), tNear: v(blank), tMidS: v(blank), tNearS: v(blank), tMidP: v(blank), tNearP: v(blank), tCloseP: v(blank),
          tMap: v(blank), tRelief: v(blank), tTone: v(blank), tShade: v(this.shade.texture),
          tSharp: s.tex, tSharpPage: s.page, uSharp: s.n,
          uE1: v(new V()), uE2: v(new V()), uN: v(new V()), uOff: v(new V()), uSite: v(new THREE.Matrix3()), uR0: v(1e-3), uR1: v(1),
          uSun: v(new V()), uEye: v(this.eye), uSunQ: v(new V()), uSa: v(new V()), uSb: v(new V()),
          uClose: v(0), uM: v(world.m), uCloseN: v(TREK.across(closeAt) - 1), uClear: v(0), uStand: v(new V(3, 15)), uHigh: v(0), uGain: v(1.18), uFill: v(0.01), uGround: v(0), uSee: v(1),
        }, // prettier-ignore
        vertexShader: vert,
        fragmentShader: frag(world.dust),
        side: THREE.DoubleSide,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.visible = this.lander.visible = false;
    this.mesh.scale.setScalar(METRE);
    scene.add(this.mesh, this.lander);
    if (!world.dust) return;
    const { uN, uSun, uHigh } = this.mesh.material.uniforms;
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(1, 64, 48),
      new THREE.ShaderMaterial({
        uniforms: { uN, uSun, uHigh },
        vertexShader: domeVert,
        fragmentShader: domeFrag,
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.dome.frustumCulled = this.dome.visible = false;
    this.dome.renderOrder = 9; // over the stars
    scene.add(this.dome);
  }
  private get body() {
    return this.space.bodies.get(this.world.id)!;
  }
  private once(k: string, f: () => Promise<unknown>): void {
    if (this.jobs.has(k)) return;
    const p = f().catch(() => {
      if (k !== 'globe') this.onLost();
      setTimeout(() => this.jobs.delete(k), 15000);
    });
    this.jobs.set(k, p);
  }
  private loadGlobe(): void {
    const map = this.body;
    if (!map.loaded) return;
    this.once('globe', async () => {
      const dir = `./${this.world.id}/`,
        [h, relief, tone] = await Promise.all([
          dots(`${dir}height.webp`),
          this.tex(`${dir}relief${this.fine ? '' : '-4k'}.webp`, false, true),
          this.tex(`${dir}tone.png`),
        ]),
        u = this.mesh.material.uniforms;
      this.globe = unpackHeights(h.d, h.w, h.h, -10000, 10, true);
      this.stamp++;
      u.tH.value = heightTex(this.globe);
      u.tRelief.value = relief;
      u.tTone.value = tone;
      u.tMap.value = map.mat!.uniforms.tMap.value;
    });
  }
  /** Get the close maps of a landing place, and its lander. */
  fetch(id: string): void {
    const s = LANDERS.get(id);
    if (s?.on !== this.world) return;
    this.once(`craft ${s.craft.file}`, async () => {
      const body = await nasaAsIs(s.craft.file);
      this.lander.add(body);
      this.crafts.set(s.craft.file, body);
      this.shadeSun.set(0, 0, 0);
    });
    if (this.site === s) return;
    this.once(id, async () => {
      const dir = `./${this.world.id}/${id}/`,
        [note, m, n, ...pics] = await Promise.all([
          fetch(`${dir}ground.json`).then((r) => r.json()) as Promise<Record<'mid' | 'near', { low: number; step: number }>>,
          dots(`${dir}mid.webp`),
          dots(`${dir}near.webp`),
          ...['mid', 'near', 'close'].map((f) => this.tex(`${dir}${f}.jpg`, false, true)),
        ]),
        mid = unpackHeights(m.d, m.w, m.h, note.mid.low, note.mid.step),
        near = unpackHeights(n.d, n.w, n.h, note.near.low, note.near.step);
      for (const p of pics) p.wrapS = THREE.ClampToEdgeWrapping;
      const old = this.maps;
      this.maps = {
        mid,
        near,
        tex: {
          tMid: heightTex(mid),
          tNear: heightTex(near),
          tMidS: slopeTex(mid, (2 * MID) / mid.w),
          tNearS: slopeTex(near, (2 * NEAR) / near.w),
          tMidP: pics[0],
          tNearP: pics[1],
          tCloseP: pics[2],
        },
      };
      // one place's maps at a time
      if (old) for (const t of Object.values(old.tex)) t.dispose();
      if (this.site) this.jobs.delete(this.site.id);
      this.site = s;
      this.stamp++;
      this.close = 0;
      this.shadeSun.set(0, 0, 0);
      const u = this.mesh.material.uniforms,
        f = frame(s);
      for (const [k, t] of Object.entries(this.maps.tex)) u[k].value = t;
      (u.uSite.value as THREE.Matrix3).set(
        ...([f.east, f.north, f.up].flatMap((_, i) =>
          [f.east, f.north, f.up].map((a) => a.getComponent(i)),
        ) as THREE.Matrix3Tuple),
      );
      u.uGround.value = s.ground;
      u.uClear.value = s.craft.clear;
      u.uStand.value.set(s.craft.mid, s.craft.size * 2.14, 0);
    });
  }
  /** Height of the ground in metres in a direction from the middle, on the world's own axes. */
  height(d: V3): number {
    if (!this.globe) return 0;
    let z = heightAt(this.globe, Math.atan2(-d.z, d.x) / (2 * Math.PI) + 0.5, 0.5 - Math.asin(clamp(d.y, -1, 1)) / Math.PI);
    if (this.site && this.maps) {
      const f = frame(this.site);
      if (d.dot(f.up) > 0.9)
        for (const [g, half] of [
          [this.maps.mid, MID],
          [this.maps.near, NEAR],
        ] as const) {
          const e = (d.dot(f.east) * this.world.m) / half,
            n = (d.dot(f.north) * this.world.m) / half,
            k = inSquare(Math.max(Math.abs(e), Math.abs(n)));
          if (k > 0) z += (heightAt(g, e / 2 + 0.5, 0.5 - n / 2) - z) * k;
        }
    }
    return z;
  }
  /** How far a place is above the ground, in scene units. The place is counted from the middle of the world, along the scene's axes. */
  above(p: V3): number {
    const r = p.length(),
      d = p.clone().divideScalar(r).applyQuaternion(this.body.group.quaternion.clone().invert());
    return r - (this.world.m + this.height(d)) * METRE;
  }
  /** Whether a hill stands between the camera and a point. Both are places in the scene. */
  between(cam: V3, p: V3): boolean {
    const o = cam.clone().sub(this.body.pos),
      d = p.clone().sub(cam),
      far = Math.min(d.length() * 0.95, 60000 * METRE);
    d.normalize();
    for (let t = 20 * METRE; t < far; t *= 1.4) if (this.above(o.clone().addScaledVector(d, t)) < 0) return true;
    return false;
  }
  /** The least height to keep above the ground there: near a landing place its shape is known to the metre, elsewhere only roughly. */
  floor(p: V3): number {
    let k = 0;
    if (this.site && this.maps) {
      const f = frame(this.site),
        d = p.clone().normalize().applyQuaternion(this.body.group.quaternion.clone().invert());
      if (d.dot(f.up) > 0.9) k = inSquare((Math.max(Math.abs(d.dot(f.east)), Math.abs(d.dot(f.north))) * this.world.m) / MID);
    }
    return (k ? 8000 * (1 - k) + 2 * k : 8000) * METRE;
  }

  /** `focus` is what the camera hangs from, `size` the picture's height in its own dots. */
  update(cam: THREE.PerspectiveCamera, focus: string, size: number, dt: number, now: number): void {
    const moon = this.body,
      ball = moon.mesh!,
      u = this.mesh.material.uniforms,
      gone = cam.position.distanceTo(moon.pos),
      want = LANDERS.get(focus)?.on === this.world ? focus : '';
    if (moon.px > 60) this.loadGlobe();
    if (want) this.fetch(want);
    this.sharp.step(now);
    this.shown = !!this.globe && u.tMap.value === moon.mat!.uniforms.tMap.value && moon.px > 40 && ball.visible;
    this.mesh.visible = this.shown;
    this.lander.visible = false;
    if (this.dome) this.dome.visible = this.shown && gone < moon.R * 1.05;
    if (!this.shown) return;
    ball.visible = false;
    const q = moon.group.quaternion,
      back = q.clone().invert(),
      n = cam.position.clone().sub(moon.pos).applyQuaternion(back).normalize(),
      alt = Math.max(1, gone / METRE - this.world.m - this.height(n)),
      e1 = new V(0, 1, 0).cross(n);
    if (e1.lengthSq() < 1e-6) e1.set(1, 0, 0);
    e1.normalize();
    u.uN.value.copy(n);
    u.uE1.value.copy(e1);
    u.uE2.value.crossVectors(n, e1);
    // out to the horizon, and to the mountains that stand up behind it
    const high = Math.max(alt + this.height(n), 0);
    u.uR0.value = (alt * 0.02) / this.world.m;
    u.uR1.value = Math.min(1.75, Math.acos(this.world.m / (this.world.m + high + 200)) + 0.105);
    this.mesh.quaternion.copy(q);
    this.mesh.position.copy(n).multiplyScalar(moon.R).applyQuaternion(q).add(moon.pos);
    u.uHigh.value = gone / METRE - this.world.m;
    this.dome?.quaternion.copy(q);
    this.eye.copy(cam.position).sub(this.mesh.position).applyQuaternion(back).divideScalar(METRE);
    const sun = this.space.sun.value.clone().sub(moon.pos).applyQuaternion(back).normalize();
    u.uSun.value.copy(sun);
    this.close = this.site && this.maps ? Math.min(1, this.close + dt * 1.6) : 0;
    let sunny = 1,
      low = 0;
    if (this.site) {
      const f = frame(this.site),
        d = n.clone().sub(f.up).multiplyScalar(this.world.m);
      u.uOff.value.set(d.dot(f.east), d.dot(f.north), d.dot(f.up));
      const s = new V(sun.dot(f.east), sun.dot(f.north), sun.dot(f.up));
      const far = n
        .clone()
        .multiplyScalar(gone / METRE)
        .distanceTo(f.up.clone().multiplyScalar(this.world.m + this.site.ground));
      low = 1 - smooth(2e4, 3e5, far);
      sunny = s.z;
      this.stand(this.site, f, q, moon.pos, moon.R, s, far < 6e4);
    }
    u.uClose.value = smooth(0, 1, this.close);
    // a photographer would open the lens for a low Sun, and further still for a night lit only by the Earth
    u.uGain.value = 1.18 * (1 + low * (clamp(0.62 / (Math.max(sunny, 0) + 0.2), 0.8, 2.3) - 1));
    u.uFill.value = 0.007 + low * (0.008 + 0.085 * smooth(0.02, -0.06, sunny));
    if (now > this.again) {
      this.again = now + 160;
      this.look(cam, moon.pos, moon.R, back, sun, size, now);
    }
  }
  /** Put the lander on its spot, and work out its shadow when the Sun has moved. */
  private stand(s: Lander, f: ReturnType<typeof frame>, q: THREE.Quaternion, pos: V3, R: number, sun: V3, on: boolean): void {
    const l = this.lander,
      u = this.mesh.material.uniforms;
    const c = this.crafts.get(s.craft.file);
    l.visible = on && !!c;
    if (!on || !c) return;
    for (const o of this.crafts.values()) o.visible = o === c;
    l.scale.setScalar(METRE);
    l.position
      .copy(f.up)
      .multiplyScalar(R + (s.ground - 0.06) * METRE)
      .applyQuaternion(q)
      .add(pos);
    l.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(f.east, f.up, f.north.clone().negate())).premultiply(q);
    this.lit = 0.03 + 0.97 * smooth(-0.01, 0.02, sun.z);
    if (sun.angleTo(this.shadeSun) < 0.002) return;
    this.shadeSun.copy(sun);
    const a = new V(-sun.y, sun.x, 0);
    if (a.lengthSq() < 1e-6) a.set(1, 0, 0);
    a.normalize();
    const b = new V().crossVectors(sun, a),
      turn = (v: V3) => new V(v.x, v.z, -v.y),
      half = s.craft.size * 1.07,
      cam = new THREE.OrthographicCamera(-half, half, half, -half, 1, 100),
      set = new THREE.Scene();
    u.uSunQ.value.copy(sun);
    u.uSa.value.copy(a);
    u.uSb.value.copy(b);
    cam.up.copy(turn(b));
    cam.position
      .copy(turn(sun))
      .multiplyScalar(50)
      .add(new V(0, s.craft.mid, 0));
    cam.lookAt(0, s.craft.mid, 0);
    set.add(c.clone());
    set.overrideMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, toneMapped: false });
    this.renderer.setRenderTarget(this.shade);
    this.renderer.render(set, cam);
    this.renderer.setRenderTarget(null);
    set.overrideMaterial.dispose();
  }
  /** Ask for the squares in view once our own map stops looking sharp. */
  private look(
    cam: THREE.PerspectiveCamera,
    pos: V3,
    R: number,
    back: THREE.Quaternion,
    sun: V3,
    size: number,
    now: number,
  ): void {
    const spots: { d: number; at: [number, number] }[] = [],
      o = cam.position.clone().sub(pos),
      off = (navigator as any).connection?.saveData || o.length() > R * 2.6;
    if (!off)
      for (let j = 0; j <= 14; j++)
        for (let i = 0; i <= 16; i++) {
          const d = new V(i / 8 - 1, j / 7 - 1, 0.5).unproject(cam).sub(cam.position).normalize(),
            b = o.dot(d),
            k = b * b - o.lengthSq() + R * R;
          if (k < 0 || b > 0) continue;
          const t = -b - Math.sqrt(k);
          if (t < 0) continue;
          const p = o.clone().addScaledVector(d, t).divideScalar(R).applyQuaternion(back);
          if (p.dot(sun) < -0.05 || -d.dot(p.clone().applyQuaternion(back.clone().invert())) < 0.08) continue;
          spots.push({ d: t, at: [(Math.asin(clamp(p.y, -1, 1)) * 180) / Math.PI, (Math.atan2(-p.z, p.x) * 180) / Math.PI] });
        }
    spots.sort((a, b) => a.d - b.d);
    const per = spots.length ? ((size / (2 * Math.tan((cam.fov * Math.PI) / 360))) * R * Math.PI) / 180 / spots[0].d : 0,
      z = levelFor(per, HAVE, this.world.tiles.last, TREK);
    this.sharp.uniforms.n.value.z = smooth(HAVE * 1.4, HAVE * 2.2, per);
    this.sharp.want(
      z,
      spots.map((s) => s.at),
      now,
    );
  }
}
/** Rings round the point under the camera. x is how far out, -1 for the middle; y and z the direction. */
function sheet(rings: number, round: number): THREE.BufferGeometry {
  const p = new Float32Array((rings + 1) * round * 3),
    ix = new Uint32Array(rings * round * 6);
  for (let r = 0, k = 0; r <= rings; r++)
    for (let s = 0; s < round; s++) {
      const a = (s / round) * 2 * Math.PI;
      p[k++] = r ? (r - 1) / (rings - 1) : -1;
      p[k++] = Math.cos(a);
      p[k++] = Math.sin(a);
    }
  for (let r = 0, k = 0; r < rings; r++)
    for (let s = 0; s < round; s++) {
      const a = r * round + s,
        b = r * round + ((s + 1) % round);
      for (const i of [a, a + round, b, b, a + round, b + round]) ix[k++] = i;
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setIndex(new THREE.BufferAttribute(ix, 1));
  return g;
}
