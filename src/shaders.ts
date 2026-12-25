/** GLSL. Everything is linear light; the last pass turns it into film. */
import { PIECES } from './tiles.ts';

export const NOISE = /* glsl */ `
float hash(vec3 p){p=fract(p*vec3(.3183099,.3678794,.2718282)+vec3(.1,.37,.73));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float noise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*noise(p);p=p*2.03+7.1;a*=.5;}return s;}`;

// ---------- Earth, near and far ----------
/** The part of the Sun that the Moon covers, from a point of the Earth's own axes in Earth radii. `uMoon.w` is 0 when there is no eclipse. */
export const ECLIPSE = /* glsl */ `uniform vec4 uMoon;uniform vec3 uStar;varying vec3 vP;
float gone(){if(uMoon.w<.5)return 0.;vec3 s=uStar-vP,m=uMoon.xyz-vP;float L=length(m),r=109.08/length(s),R=.2724/L,d=length(cross(s/length(s),m/L));if(d>=r+R)return 0.;
 float k=min(1.,(R*R)/(r*r));if(d<=abs(R-r))return k;float x=(d-abs(R-r))/(r+R-abs(R-r));return k*(1.-x)*(1.-x)*(1.+.6*x);}`;
export const earthVert = /* glsl */ `varying vec2 vUv;varying vec3 vN,vW,vP;void main(){vP=position;vUv=uv;vN=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`;
export const earthFrag = /* glsl */ `${PIECES}
${ECLIPSE}
uniform sampler2DArray tLand;uniform highp sampler2D tLandPage;uniform vec3 uLand;uniform sampler2D tTone;
uniform sampler2D tDay,tPack,tLights,tNormal,tCloud,tField,tToday;uniform float uToday;uniform vec3 uSun,uPole;uniform vec4 uWin;uniform float uL8,uCloudRot,uFocus,uRange,uPlace,uReady,uClouds;
varying vec2 vUv;varying vec3 vN,vW;
void main(){
  vec3 n=normalize(vN),v=normalize(cameraPosition-vW),l=uSun,e=normalize(cross(uPole,n)+1e-5),nn=cross(n,e);
  // the newest day from orbit, where the satellites had daylight; elsewhere the older picture
  vec3 td=texture2D(tToday,vUv).rgb;float has=uToday*smoothstep(.012,.05,max(textureLod(tToday,vUv,5.).g,textureLod(tToday,vUv,5.).b))*smoothstep(.0,.004,max(td.g,td.b));
  vec3 al=texture2D(tDay,vUv).rgb;vec4 pk=texture2D(tPack,vUv);float land=smoothstep(.35,.65,pk.g);
  // close up, NASA's sharper land in the tone of our own map; its sea is one flat near-black
  if(uLand.z>0.){vec2 dx=dFdx(vUv),dy=dFdy(vUv);vec3 tone=texture2D(tTone,vUv).rgb;Piece ps[2];pieces(tLandPage,uLand,vUv,ps[0],ps[1]);
   for(int i=0;i<2;i++)if(ps[i].w>0.){vec3 c=dots(tLand,ps[i],dx,dy);float dry=smoothstep(.003,.010,c.r+c.g),w=ps[i].w*uLand.z;al=mix(al,mix(vec3(.0130,.0439,.1811),c*tone,dry),w);land=mix(land,dry,w);}}
  float sea=1.-land;
  vec3 nt=texture2D(tNormal,vUv).xyz*2.-1.;vec3 bn=normalize(n+(e*nt.x+nn*nt.y)*1.25*land);
  float g0=dot(n,l),m0=max(dot(bn,l),0.),mu=clamp(dot(n,v),1e-3,1.),day=smoothstep(-.06,.14,g0);
  // clouds throw their shadow away from the Sun
  vec2 so=vec2(dot(l,e),dot(l,nn))/max(g0,.18)*vec2(.0011,.0022);
  float cs=smoothstep(.12,.9,texture2D(tCloud,vUv+vec2(uCloudRot,0.)+so).r)*uClouds*(1.-has);
  // deep water is nearly black from above; the blue is mostly sky
  al=mix(al,vec3(.0045,.017,.043)+al*vec3(.30,.36,.30),sea);
  float white=smoothstep(.10,.55,min(td.r,min(td.g,td.b)));vec3 clear=mix(td,vec3(.003,.011,.028)+td*vec3(.42,.56,.72),sea*(1.-white));al=mix(al,mix(clear,td*.93,white),has);sea*=1.-has*white;nt=mix(nt,vec3(0.,0.,1.),has*white);bn=normalize(n+(e*nt.x+nn*nt.y)*1.25*land);m0=max(dot(bn,l),0.);
  vec3 col=al*m0*day*1.55*(1.-.52*cs);
  // open water: a tight glint inside a broad soft sheen
  vec3 h=normalize(l+v);float nh=max(dot(n,h),0.);col+=vec3(1.,.93,.80)*(pow(nh,420.)*.55+pow(nh,90.)*.13+pow(nh,18.)*.028)*sea*day*(1.-cs*.8);
  // the Moon's shadow
  float dim=1.-gone();dim=mix(.012,1.,dim);col*=mix(1.,dim,day);
  // air between the ground and the eye
  float path=pow(1.-mu,2.4);col=mix(col,vec3(.115,.265,.60)*max(g0+.12,0.)*1.05*dim,path*.62*day);
  col+=vec3(.010,.026,.062)*max(g0,0.)*.55*dim;
  float night=1.-smoothstep(-.17,.03,g0),city=clamp(mix(pk.b,texture2D(tLights,vUv).r,uL8),0.,1.);
  col+=mix(vec3(1.,.50,.18),vec3(1.,.80,.52),city)*pow(city,1.3)*1.5*night*(1.-cs*.55);
  col+=al*vec3(.60,.80,1.2)*.012*(1.-day)+vec3(.0008,.0018,.0042);
  // the chosen country or place
  float lon=mod(vUv.x*360.-180.-uWin.x+720.,360.)/uWin.z,lat=(vUv.y*180.-90.-uWin.y)/uWin.w,sd=9999.;
  float edge=min(min(lat,1.-lat),uWin.z>359.?1.:min(lon,1.-lon));if(edge>0.)sd=texture2D(tField,vec2(lon,lat)).r;float inwin=smoothstep(.004,.02,edge);
  float out1=smoothstep(-40.,260.,sd),f=uFocus*(1.-uPlace);vec3 grey=vec3(dot(col,vec3(.25,.6,.15)));
  col=mix(col,mix(col*1.12,mix(col,grey,.30)*.42,out1),f);
  float inside=(1.-smoothstep(-30.,20.,sd))*f;col+=al*vec3(.55,.80,1.25)*.055*inside*(1.-day)+vec3(.0015,.0055,.014)*inside;
  col+=vec3(.010,.030,.075)*exp(-max(sd,0.)/90.)*(1.-inside/max(f,1e-3))*f*.45;
  float w=min(fwidth(sd),90.),line=(1.-smoothstep(w*.35,w*1.25,abs(sd-uRange)))*inwin,reach=(1.-smoothstep(uRange-w,uRange+w,sd))*inwin;
  col+=vec3(.10,.22,.46)*line*uFocus*.6+vec3(.0008,.003,.008)*reach*uFocus;
  gl_FragColor=vec4(mix(vec3(.002,.005,.012)*(1.+2.*pow(1.-mu,3.)),col,uReady),1.);
}`;
export const cloudFrag = /* glsl */ `${PIECES}
${ECLIPSE}
uniform sampler2DArray tVeil;uniform highp sampler2D tVeilPage;uniform vec3 uVeil;
uniform sampler2D tCloud,tToday;uniform vec3 uSun;uniform float uCloudRot,uClouds,uThin,uToday;varying vec2 vUv;varying vec3 vN,vW;
void main(){vec3 n=normalize(vN),v=normalize(cameraPosition-vW);vec2 q=vUv+vec2(uCloudRot,0.);float t=texture2D(tCloud,q).r,m=dot(n,uSun);
 // close up, detail from the day's own photograph: how each spot compares with its surroundings, so the clouds keep their place and weight.
 // The satellite's strips leave black gaps. Near one, our own picture stays
 if(uVeil.z>0.){vec2 dx=dFdx(q),dy=dFdy(q);Piece a,b;pieces(tVeilPage,uVeil,q,a,b);if(b.w<=0.)b=a;if(b.w>0.){
  const vec2 w=vec2(1./4096.,0.),h=vec2(0.,1./2048.);float r=dots(tVeil,b,dx,dy).r,m0=dots(tVeil,b,w,h).r;Piece l=b,k=b;l.at.x-=w.x*1.5*b.g.x;k.at.x+=w.x*1.5*b.g.x;
  float ok=smoothstep(.015,.035,min(r,min(dots(tVeil,l,dx,dy).r,dots(tVeil,k,dx,dy).r))),off=0.;
  for(int i=1;i<4;i++){l.at.x-=w.x*3.5*b.g.x;k.at.x+=w.x*3.5*b.g.x;off+=smoothstep(.01,.035,min(dots(tVeil,l,w*3.,h).r,dots(tVeil,k,w*3.,h).r));}
  ok*=off/3.; // fades out over the last 100 km or so before a gap
  vec2 e=min(b.at.xy,1.-b.at.xy)/abs(b.g*vec2(w.x,h.y));ok*=smoothstep(.2,1.5,min(e.x,e.y)); // the surroundings stop at a square's edge
  t=mix(t,min(t*min(pow(r/max(m0,.02),2.2),2.6),max(t,.85)),ok*b.w*uVeil.z);}}
 float c=smoothstep(.07,.88,t);
 // relief: brighter on the side of each bank that faces the Sun
 vec3 e=normalize(cross(vec3(0.,1.,0.),n)+1e-5),nn=cross(n,e);float gx=texture2D(tCloud,q+vec2(.0009,0.)).r-texture2D(tCloud,q-vec2(.0009,0.)).r,gy=texture2D(tCloud,q+vec2(0.,.0018)).r-texture2D(tCloud,q-vec2(0.,.0018)).r;
 float lit=clamp(1.-(gx*dot(uSun,e)+gy*dot(uSun,nn))*1.6,.55,1.45);
 vec3 col=mix(vec3(1.,.46,.20),vec3(1.,.985,.97),smoothstep(-.02,.30,m))*max(m+.05,0.)*1.12*lit;float mu=clamp(dot(n,v),0.,1.);vec4 td=textureLod(tToday,vUv,5.);c*=1.-uToday*smoothstep(.012,.05,max(td.g,td.b));
 col=mix(col,vec3(.115,.265,.60)*max(m+.1,0.),pow(1.-mu,2.6)*.5)*mix(.012,1.,1.-gone());
 gl_FragColor=vec4(col+vec3(.0012,.0018,.0036)*c,c*.95*uClouds*uThin);}`;
/** Glow of towns in the night sky, over a darkened ground so that it shows by day too. */
export const glowFrag = /* glsl */ `uniform sampler2D tGlow;uniform float uA;varying vec2 vUv;varying vec3 vN,vW,vP;
void main(){float k=smoothstep(.05,.60,texture2D(tGlow,vUv).r);gl_FragColor=vec4(mix(vec3(.003,.006,.014),mix(vec3(.42,.10,.02),vec3(1.05,.74,.36),k),smoothstep(0.,.22,k)),.84*uA);}`;
/** Aurora, as a thin shell of light where NOAA says it is. It shows against the night, brighter edge-on, in slow rays. */
export const auroraFrag = /* glsl */ `uniform sampler2D tChance;uniform vec3 uSun;uniform float uA,uT;varying vec2 vUv;varying vec3 vN,vW,vP;
void main(){vec3 n=normalize(vN),v=normalize(cameraPosition-vW);float p=texture2D(tChance,vec2(fract(vUv.x+.5),vUv.y)).r*2.55;
 float dark=1.-smoothstep(-.12,.10,dot(n,uSun)),lon=vUv.x*6.2831853,ray=.72+.28*sin(lon*46.+sin(lon*9.+uT*.13)*3.+uT*.21)*sin(lon*17.-uT*.09);
 float k=smoothstep(.03,.75,p)*dark*ray*(.55+.75*pow(1.-abs(dot(n,v)),1.5));gl_FragColor=vec4(mix(vec3(.10,.95,.42),vec3(.55,.25,.85),smoothstep(.55,1.,p)*.35)*k*uA*.85,1.);}`;
/** Air beyond the limb, from the closest approach of each view ray to the planet. */
export const airVert = /* glsl */ `varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`;
export const airFrag = /* glsl */ `
uniform vec3 uSun,uC;uniform float uR;varying vec3 vW;
void main(){vec3 o=(cameraPosition-uC)/uR,d=normalize(vW-cameraPosition);float tc=max(-dot(o,d),0.);vec3 p=o+d*tc;float h=length(p)-.9985;if(h<-.004)discard;h=max(h,0.);
 float c=dot(normalize(p),uSun),day=smoothstep(-.30,.34,c);
 vec3 col=vec3(.40,.68,1.)*exp(-h/.0065)*.62+vec3(.09,.30,.90)*exp(-h/.021)*.42+vec3(.025,.10,.42)*exp(-h/.06)*.10;
 col*=mix(.018,1.,day);col+=vec3(1.,.40,.13)*exp(-h/.013)*exp(-pow((c+.05)/.085,2.))*.55;
 gl_FragColor=vec4(col,1.);}`;

// ---------- satellites ----------
export const pointVert = /* glsl */ `
attribute vec3 p0,v0,p1,v1;attribute float aP,aE;uniform float uS,uH,uPx,uFade,uSky,uInv;uniform vec3 uPal[8];varying vec3 vC;varying float vA,vCore;
void main(){
  float s=uS,s2=s*s,s3=s2*s;vec3 k=(2.*s3-3.*s2+1.)*p0+(s3-2.*s2+s)*uH*v0+(3.*s2-2.*s3)*p1+(s3-s2)*uH*v1;
  vec3 w=vec3(k.x,k.z,-k.y)/6378.137;float ok=step(.5,length(p0))*step(.5,length(p1))*step(.02,aE);
  vec4 m=modelViewMatrix*vec4(w,1.);gl_Position=projectionMatrix*m;float d0=-m.z*uInv,d=max(d0,.02),e=aE;
  // e: 1 quiet, 2 nearby, 3 directly above
  float sz=e<=1.?1.75*e:(e<=2.?mix(1.75,2.9,e-1.):mix(2.9,5.4,e-2.));
  float per=mix(clamp(pow(2.4/d,.42),.62,2.1),clamp(pow(.12/d,.35),.5,1.35),uSky);
  gl_PointSize=max(sz*per*uPx,1.5*min(uPx,1.5))+2.2;if(ok<.5||uFade<=.002)gl_Position=vec4(9.,9.,9.,1.);
  vC=uPal[int(aP+.5)];float a=e<=1.?.42*e:(e<=2.?mix(.42,.84,e-1.):mix(.84,1.,e-2.));vA=a*uFade*mix(1.,smoothstep(.012,.03,d0),1.-uSky);vCore=smoothstep(1.6,3.,e);
}`;
// A thin dark edge keeps each point readable over bright cloud and desert.
export const pointFrag = /* glsl */ `varying vec3 vC;varying float vA,vCore;void main(){float r=length(gl_PointCoord-.5)*2.;float body=1.-smoothstep(.46,.68,r),rim=1.-smoothstep(.66,1.,r);if(rim<.01)discard;vec3 c=mix(vC,vec3(1.35),vCore*(1.-smoothstep(0.,.5,r))*.55);gl_FragColor=vec4(c*body,max(body,rim*.42)*vA);}`;

// ---------- sky ----------
export const starVert = /* glsl */ `
attribute float mag;attribute vec3 tint;uniform float uPx,uGain,uAll;varying vec3 vC;varying float vA;
void main(){gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*(mat3(modelMatrix)*position),1.);gl_Position.z=gl_Position.w*.9999995;
 float f=pow(2.512,-(mag-1.6)),s=clamp(1.15+1.45*pow(f,.36),1.2,5.4)*uPx,w=max(s,3.2);
 // faint stars are spread over a few pixels at the same total light, so they glide instead of hopping from pixel to pixel
 gl_PointSize=w;vA=pow(clamp(.10+.82*pow(f,.45),.05,1.)*uGain,1.35)*1.7*pow(s/w,1.5)*uAll;vC=tint;}`;
export const starFrag = /* glsl */ `varying vec3 vC;varying float vA;void main(){float r=length(gl_PointCoord-.5)*2.;float a=exp(-r*r*3.2)*(1.-smoothstep(.8,1.,r));gl_FragColor=vec4(vC,a*vA);}`;
