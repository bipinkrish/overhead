/** Real stars, the Milky Way and constellation figures, all in J2000 equatorial axes (x to RA 0h, z to the north pole). */
import * as THREE from 'three';
import { D2R } from './astro.ts';
import type { Sky } from './data.ts';
import { starFrag, starVert } from './shaders.ts';

const eq = (ra: number, dec: number, r = 1): [number, number, number] => [
  r * Math.cos(dec * D2R) * Math.cos(ra * D2R),
  r * Math.cos(dec * D2R) * Math.sin(ra * D2R),
  r * Math.sin(dec * D2R),
];
/** Scene axes: y up. Equatorial (x,y,z) goes to (x,z,-y). */
const toScene = (v: number[]): [number, number, number] => [v[0], v[2], -v[1]];

export class StarField {
  readonly group = new THREE.Group();
  readonly lines: THREE.LineSegments;
  readonly labels: { name: string; rank: number; dir: THREE.Vector3 }[] = [];
  readonly stars: { name: string; dir: THREE.Vector3; mag: number }[] = [];
  readonly mat: THREE.ShaderMaterial;
  private points: THREE.Points;
  private milky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;

  constructor(sky: Sky, milkyTex: THREE.Texture | null, px: number) {
    const n = sky.stars.length / 4,
      pos = new Float32Array(n * 3),
      mag = new Float32Array(n),
      tint = new Float32Array(n * 3),
      c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const [ra, dec, m, bv] = sky.stars.slice(i * 4, i * 4 + 4);
      pos.set(toScene(eq(ra, dec)), i * 3);
      mag[i] = m;
      // colour index to temperature (Ballesteros), then a gentle tint
      const T = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62)),
        k = Math.max(0, Math.min(1, (T - 3500) / 8000));
      c.setRGB(1 - 0.34 * k * k, 0.84 + 0.05 * k, 0.66 + 0.34 * Math.min(1, k * 1.8));
      tint.set([c.r, c.g, c.b], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('mag', new THREE.BufferAttribute(mag, 1));
    g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: starVert,
      fragmentShader: starFrag,
      uniforms: { uPx: { value: px }, uGain: { value: 0.8 }, uAll: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const p = (this.points = new THREE.Points(g, this.mat));
    p.frustumCulled = false;
    p.renderOrder = -9;
    // Milky Way: NASA Deep Star Maps in celestial coordinates, centred on RA 0h with RA rising to the left. Colour is one small picture (t);
    // brightness is a second, far sharper one (h) that arrives later, with the stars drawn above already taken out of it.
    this.milky = new THREE.Mesh(
      new THREE.SphereGeometry(1, 48, 32),
      new THREE.ShaderMaterial({
        uniforms: { t: { value: milkyTex }, h: { value: null }, k: { value: 0 }, g: { value: 0.4 } },
        side: THREE.BackSide,
        depthWrite: false,
        vertexShader:
          'varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*(mat3(modelMatrix)*position),1.);gl_Position.z=gl_Position.w*.9999995;}',
        fragmentShader: `uniform sampler2D t,h;uniform float g,k;varying vec3 v;
void main(){vec3 d=normalize(v);float ra=atan(-d.z,d.x),s=max(length(dFdx(d)),length(dFdy(d)))*.159;vec2 uv=vec2(fract(.5-ra/6.2831853),.5+asin(clamp(d.y,-1.,1.))/3.14159265);
vec2 gx=vec2(s/max(sqrt(1.-d.y*d.y),.03),0.),gy=vec2(0.,s*2.);vec3 c=textureGrad(t,uv,gx,gy).rgb;float y=max(dot(c,vec3(.299,.587,.114)),.02),Y=k>0.?mix(y,textureGrad(h,uv,gx,gy).r,k):y;
vec3 tone=max(mix(vec3(1.),c/y,1.55),0.)*vec3(1.,.985,1.05);float l=pow(max(Y-.085,0.)*1.09,2.35);gl_FragColor=vec4(vec3(.00016,.00036,.0013)+tone*l*g*.6,1.);}`,
      }),
    );
    this.milky.renderOrder = -10;
    this.milky.frustumCulled = false;
    const seg: number[] = [];
    for (const [name, rank, ra, dec, ls] of sky.constellations) {
      this.labels.push({ name, rank, dir: new THREE.Vector3(...toScene(eq(ra, dec))) });
      for (const l of ls)
        for (let i = 0; i + 1 < l.length; i++)
          seg.push(...toScene(eq(l[i][0], l[i][1])), ...toScene(eq(l[i + 1][0], l[i + 1][1])));
    }
    for (const [name, ra, dec, m] of sky.names)
      this.stars.push({ name, mag: m, dir: new THREE.Vector3(...toScene(eq(ra, dec))) });
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3));
    this.lines = new THREE.LineSegments(
      lg,
      new THREE.ShaderMaterial({
        uniforms: { a: { value: 0 } },
        transparent: true,
        depthWrite: false,
        vertexShader:
          'void main(){gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*(mat3(modelMatrix)*position),1.);gl_Position.z=gl_Position.w*.9999994;}',
        fragmentShader: 'uniform float a;void main(){gl_FragColor=vec4(.50,.68,.95,a);}',
      }),
    );
    this.lines.frustumCulled = false;
    this.lines.renderOrder = -8;
    this.group.add(this.milky, p, this.lines);
  }
  set gain(v: number) {
    this.mat.uniforms.uGain.value = v;
  }
  /** Fades the flat star sphere while the measured stars take its place. */
  set alpha(v: number) {
    this.mat.uniforms.uAll.value = v;
    this.points.visible = v > 0.003;
  }
  /** The sharp picture has arrived: bring it up over a second. */
  sharpen(h: THREE.Texture): void {
    const u = this.milky.material.uniforms,
      t0 = performance.now();
    u.h.value = h;
    const f = (): void => {
      u.k.value = Math.min(1, (performance.now() - t0) / 1000);
      if (u.k.value < 1) requestAnimationFrame(f);
    };
    f();
  }
  set milkyGain(v: number) {
    this.milky.material.uniforms.g.value = v;
  }
  set lineAlpha(v: number) {
    (this.lines.material as THREE.ShaderMaterial).uniforms.a.value = v;
    this.lines.visible = v > 0.003;
  }
  get lineAlpha() {
    return (this.lines.material as THREE.ShaderMaterial).uniforms.a.value;
  }
}
