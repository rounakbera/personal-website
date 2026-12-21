// A small WebGL2 renderer for voxel meshes: one shadow-casting sun or moon, baked occlusion and glow,
// a dithered pixel sky, stepped voxel water and drifting specks (snow, leaves, petals, spores).
import { STRIDE, hex } from './vox.js';
export const M4 = {
  mul: (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
  persp: (fy, asp, n, f) => { const t = 1 / Math.tan(fy / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]); },
  ortho: (r, n, f) => new Float32Array([1 / r, 0, 0, 0, 0, 1 / r, 0, 0, 0, 0, -2 / (f - n), 0, 0, 0, -(f + n) / (f - n), 1]),
  look: (e, t) => {
    const n = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); }, x3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const z = n(e.map((v, i) => v - t[i])), x = n(x3([0, 1, 0], z)), y = x3(z, x);
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]);
  },
  trs: (p, yaw = 0, s = 1, pitch = 0, roll = 0) => {
    const [cy, sy, cp, sp, cr, sr] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch), Math.cos(roll), Math.sin(roll)];
    const R = [cy * cr + sy * sp * sr, cp * sr, -sy * cr + cy * sp * sr, -cy * sr + sy * sp * cr, cp * cr, sy * sr + cy * sp * cr, sy * cp, -sp, cy * cp].map((v) => v * s);
    return new Float32Array([R[0], R[1], R[2], 0, R[3], R[4], R[5], 0, R[6], R[7], R[8], 0, p[0], p[1], p[2], 1]);
  },
  pt: (m, p) => { const o = [0, 1, 2, 3].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]); return [o[0] / o[3], o[1] / o[3], o[2] / o[3], o[3]]; }
};

const COMMON = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DShadow;
uniform mat4 uVP,uSM; uniform float uT,uIn,uNight; uniform vec3 uSun,uSunC,uSkyC,uGndC,uEye,uHaze;
float h21(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float intro(vec2 c){float a=clamp(uIn*1.9-min(length(c),50.)/45.*.9,0.,1.);a=1.-pow(1.-a,3.);return (a-1.)*95.;}
vec3 lin(vec3 c){return c*c*(c*.3+.7);}
vec3 outc(vec3 c){return pow(clamp(c,0.,1.),vec3(1./2.2));}
`;
const FRAG = COMMON + `uniform sampler2DShadow uSh;
float shade(vec3 w,vec3 n){vec4 s=uSM*vec4(w+n*.35,1.);vec3 p=s.xyz*.5+.5;if(p.x<0.||p.y<0.||p.x>1.||p.y>1.||p.z>1.||p.z<0.)return 1.;return texture(uSh,vec3(p.xy,p.z-.0012));}   // one look: the map's own filtering softens the edge
`;
const VS = COMMON + `
layout(location=0) in vec3 aP; layout(location=1) in uvec4 aI; layout(location=2) in vec4 aC; layout(location=3) in vec4 aG;
uniform mat4 uM; uniform vec4 uLm[5]; uniform float uWorld,uBlock;
out vec3 vC,vG,vW; flat out vec3 vN; out float vA; flat out float vE,vH; flat out int vAn; flat out float vPh; out vec3 vL; flat out vec3 vMn;
const vec3 N[6]=vec3[6](vec3(1,0,0),vec3(-1,0,0),vec3(0,1,0),vec3(0,-1,0),vec3(0,0,1),vec3(0,0,-1));
void main(){
 vec3 p=aP; vH=0.; vL=aP; vMn=N[aI.x];
 if(aI.y>0u){vec4 l=uLm[aI.y];float k=l.w;vec3 d=p-l.xyz;p=l.xyz+d*vec3(1.+k*.05,1.+k*.1,1.+k*.05);vH=k;}
 vec4 w=uM*vec4(p,1.); if(uWorld>.5)w.y+=intro(aP.xz);
 vW=w.xyz; vN=normalize(mat3(uM)*N[aI.x]); vC=aC.rgb; if(uBlock>.5){vec3 n=N[aI.x];vC*=n.y>.5?.62:n.y<-.5?.32:abs(n.z)>.5?1.:.46;} vA=aC.a; vG=aG.rgb; vE=aG.a; vAn=int(aI.z); vPh=float(aI.w)/255.;
 gl_Position=uVP*w;}`;
const FS = FRAG + `
in vec3 vC,vG,vW; flat in vec3 vN; in float vA; flat in float vE,vH; flat in int vAn; flat in float vPh; in vec3 vL; flat in vec3 vMn; out vec4 o; uniform vec3 uNeon[4];   // a scheme's a, b, c and its dark glass
uniform float uFill,uFlat,uAlpha; uniform vec2 uGrad;   // uGrad: a low sun's middle and radius; it's painted like the sky, in dithered bands
float b4(vec2 p){int x=int(p.x)&3,y=int(p.y)&3;int b[16]=int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5);return float(b[y*4+x])/16.-.47;}
#ifdef TOWN
// the city's moving lights, cell by cell: they change the colour and how strongly it glows
void town(inout vec3 c,inout float e){
 vec3 cell=floor(vL-vMn*.5+.01),cream=vec3(.918,.831,.667),glass=lin(uNeon[3]); float u=abs(vMn.x)>.5?cell.z:cell.x,y=cell.y,id=floor(vPh*255.+.5);
 if(vAn==5){float on=step(.42,h21(vec2(vPh*91.+3.,floor(uT*.11+vPh*13.))));c=mix(glass,c,on);e*=on;}
 else if(vAn==6){   // each screen runs through its own programme, a scene every few seconds, with a burst of static between
  float t=uT*.2+vPh*7.,n=floor(t),f=fract(t),k=h21(vec2(n,id+2.)),T=floor(uT*5.),v; int i=int(mod(n+id,3.)); vec3 bg=uNeon[i],ink=k>.5?cream:uNeon[(i+1)%3];
  float s=fract(k*7.3); if(s<.3)v=step(mod(u+y+T,6.),2.5); else if(s<.55)v=step(.5,h21(vec2(u+T,floor(y/2.)+id)))*step(.5,mod(y,2.)); else if(s<.8)v=step(mod(max(abs(mod(u,8.)-4.),abs(mod(y,8.)-4.))-T*.5,4.),1.5); else v=step(mod(y-T,5.),1.5);
  if(f<.07)v=step(.5,h21(vec2(u+T*3.,y+T)));c=lin(mix(bg,ink,v));}
 else if(vAn==7){float q=fract(y/22.-uT*.3+vPh);e=.1+.85*pow(q,5.);c=mix(glass,c,.3+.7*smoothstep(.45,.8,q));}
 else if(vAn==8){float s=floor(id/8.),k=mod(id,8.),r=h21(vec2(s,4.)),on=1.; if(r<.45)on=step(k,fract(uT*.17+r*9.)*16.); else{float t=uT*.14+r*11.;if(h21(vec2(floor(t),s))<.5&&fract(t)<.13)on=step(.5,h21(vec2(floor(uT*8.),s)));}c=mix(glass,c,.3+.7*on);e*=.08+.92*on;}
 else if(vAn==9){float on=step(mod(id-floor(uT*6.),6.),1.5);e*=.12+.88*on;c=mix(glass,c,.35+.65*on);}
 else if(vAn==10){float q=fract(uT*.8),on=max(step(q,.14),step(.26,q)*step(q,.42));c=mix(lin(cream),c,on);}
 else if(vAn==11){float r=floor(id/9.)-3.5,x=id-floor(id/9.)*9.-4.,k=floor(uT*.45),look=floor(h21(vec2(k,9.))*3.)-1.,q=fract(uT*.23),lid=q<.03||q>.97?0.:q<.05||q>.95?.5:1.,m=3.6*lid*(1.-x*x/23.);
  bool in1=abs(r)<m,rim=in1&&!(abs(r)<m-1.)||(lid<.1&&abs(r+.5)<.6&&abs(x)<4.5); c=rim?glass:in1?(abs(x-look)<1.5&&abs(r)<1.6?glass:lin(vec3(1.))):lin(uNeon[1]); if(c==glass)e=0.;}
}
#endif
void main(){
 if(uGrad.y>0.){float q=clamp((vW.y-uGrad.x)/uGrad.y*.5+.5,0.,1.);q=clamp(floor(q*7.+b4(gl_FragCoord.xy)+.5)/7.,0.,1.);
  vec3 a=vec3(.8,.2,.2),b=vec3(.969,.463,.133),d=vec3(.996,.8,.33);o=vec4(q<.5?mix(a,b,q*2.):mix(b,d,q*2.-1.),.15);return;}
 vec3 n=normalize(vN),c=lin(vC); float nl=max(dot(n,uSun),0.); float s=nl>0.?shade(vW,n):0.;
 vec3 l=mix(uGndC,uSkyC,n.y*.5+.5)*(.35+.65*vA)*vA+uSunC*nl*s;
 vec3 v=normalize(uEye-vW); l+=uFill*(.25+.75*max(dot(n,normalize(v+vec3(0,.5,0))),0.));
 float e=vE; if(vAn==1)e*=uNight; else if(vAn==2)e*=step(.45,fract(uT*(.35+vPh*.5)+vPh*7.)); else if(vAn==3){float q=fract(vPh*3.-uT*.28);e*=pow(q,9.)*1.0+.10;} 
#ifdef TOWN
 else if(vAn>4)town(c,e);
#endif

 vec3 g=vG*vG*1.9*(vAn==1?1.:1.)*(.3+.7*uNight);
 vec3 r=c*(l+g)*(1.-min(e,1.)*.85)+c*e*(.75+.3*uNight)+ (vAn==3?vec3(1.,.9,.6)*pow(e,4.)*.6:vec3(0.));
 r+=c*vH*.3; r=mix(r,c*1.15,uFlat);
 o=vec4(outc(r),uAlpha);}`;
const VSH = COMMON + `layout(location=0) in vec3 aP; layout(location=1) in uvec4 aI; uniform mat4 uM; uniform float uWorld; void main(){vec4 w=uM*vec4(aP,1.);if(uWorld>.5)w.y+=intro(aP.xz);gl_Position=uSM*w;}`;
const FSH = `#version 300 es
precision mediump float; void main(){}`;
// water: every cell is a column whose height steps in half voxels. One small shape (a top and four sides) is drawn once per cell:
// aT is the shape's corner (across, along, top or bottom, which face), and the cell's own numbers come per instance:
// aC its corner, width and surface, aM shore distance, distance down the river, sea or not, and across the river, aS where each side
// ends and aD which way it faces (only the sides the cell has: the shape's side n is the cell's nth)
const VW = COMMON + `
layout(location=0) in vec4 aT0; layout(location=1) in vec4 aC; layout(location=2) in vec4 aM; layout(location=3) in vec4 aS; layout(location=4) in vec4 aD;
uniform float uWave,uFade; flat out vec2 vQ; flat out vec4 vM; out vec3 vW; flat out float vH; flat out int vNi; out float vDrop;
void main(){
 vec4 aT=aT0; int ni=int(aT.w); float bot=0.; if(ni>=10){int j=ni-10; bot=aS[j]; ni=int(aD[j]); float t=aT.x; aT.xy=ni==0?vec2(1,t):ni==1?vec2(0,t):ni==4?vec2(t,1):vec2(t,0); aT.w=float(ni);}
 vec4 aP=vec4(aC.x+aT.x*aC.z,aT.z>.5?aC.w:bot,aC.y+aT.y*aC.z,aT.z); vec2 aQ=aC.xy+aC.z*.5; float aN=aT.w;
 float shore=aM.x,sea=aM.z; float h=0.;
if(sea>1.5||shore<-.5)h=0.;   // the city's ground stands still, and so do the lids
 else if(sea>.5){float a=sin(shore*.75+uT*1.1+sin(aQ.x*.11+aQ.y*.07)*1.6);float b=sin(aQ.x*.23+aQ.y*.31-uT*.8);h=(a*.8*smoothstep(0.,3.,shore)*smoothstep(30.,12.,shore)+b*.6)*uWave;}
 else h=sin(aM.y*.5-uT*2.)*.35*uWave;
 h=floor(h+.5)*.5; float drop=0.; vH=h;
 float y=(aP.w>.5?aP.y+h:aP.y)-drop; vDrop=aP.w>.5?0.:aP.y;
 // (the sea and the city's ground are drawn with uIn at 1, so they stay put as the land rises up through them)
 vec3 w=vec3(aP.x,y,aP.z); w.y+=intro(aQ); vW=w; vQ=aQ; vM=aM; vNi=int(aN); gl_Position=uVP*vec4(w,1.);
 if(shore<-.5&&uFade>=1.)gl_Position=vec4(0,0,-2,1);}`;   // the lid, once the land is up: nothing to draw
const FW = FRAG + `
flat in vec2 vQ; flat in vec4 vM; in vec3 vW; flat in float vH; flat in int vNi; in float vDrop; out vec4 o;
uniform vec3 uW[4]; uniform float uWE; uniform float uFoam; uniform vec3 uG[3]; uniform vec2 uFwd; uniform float uCut,uFade;   // uG: the city's ground, street and two greys of roof
void main(){
 // The sea and the city's ground are flat and behave as if they went on for ever, but end in a straight line a little below where
 // their true horizon would be, so it moves only as the camera turns, not as it nears or rises: they stop uCut ahead of the middle
 // (uFwd: the view's way along the ground), which main.js works out each frame from that angle. They don't rise in: they fade in,
 // and a lid (shore -1) covers the hole the land leaves until the land is up beneath it.
 if(uCut>0.&&dot(vW.xz,uFwd)>uCut)discard;
 if(vM.z>.5&&uFade<1.&&(h21(floor(gl_FragCoord.xy)+.5)>smoothstep(.02,.25,uFade)||vM.x<-.5&&clamp(uFade*1.9-min(length(vW.xz),50.)/45.*.9,0.,1.)>.995))discard;
 vec3 n=vNi==2?vec3(0,1,0):vNi==0?vec3(1,0,0):vNi==1?vec3(-1,0,0):vNi==4?vec3(0,0,1):vec3(0,0,-1);
 float shore=vM.x,s=vM.y,sea=vM.z,acr=vM.w; vec3 c; float a=1.,e=uWE;
 vec2 q=vQ; float nz=h21(q);
 if(sea>1.5){ // the city all round: plain and grey
  c=shore<-.5?uG[1]:shore<.5?uG[0]:mix(uG[1],uG[2],s); e=0.;
 } else if(vNi!=2&&vW.y<-1.&&sea<.5){ // the river pouring off the edge
  float st=h21(vec2(floor(dot(q,vec2(1.,-1.))),floor(vW.y+uT*13.)*.37)); c=st>.8?uW[2]:st>.4?uW[1]:uW[0]; a=smoothstep(-22.,-14.,vW.y+st*3.)>.5?1.:0.; if(a<.5)discard;
 } else if(sea>.5){
  c=shore<2.5?uW[1]:shore<26.+(nz-.5)*5.?uW[0]:uW[3]; // three plain depths
  float ph=sin(shore*.75+uT*1.1+sin(q.x*.11+q.y*.07)*1.6);
  float f=step(.93-nz*.25,ph)*step(shore,2.6)+step(shore,1.1)*step(.45,h21(q+floor(uT*1.2+nz*3.)));
  float cr=step(.982,h21(floor(q/vec2(4.,1.5))+floor(uT*.5+nz*.2)))*step(shore,60.); c=mix(c,uW[2],min(1.,f)); if(f<.5&&cr>.5)c=shore>26.?uW[0]:uW[1]; if(shore<-.5)c=uW[0];
  
 } else {
  float lane=floor(acr); float k=h21(vec2(lane,floor((s-uT*(5.+h21(vec2(lane,3.))*3.))/4.))); c=k>.82?uW[2]:k>.45?uW[1]:uW[0];
  e*=.8;
 }
 c=lin(c); if(sea>.5&&sea<1.5)n=vec3(0,1,0); float nl=max(dot(n,uSun),0.),sh=shade(vW,n);
 vec3 r=c*(mix(uGndC,uSkyC,n.y*.5+.5)+uSunC*nl*sh)+c*e*(.6+.7*uNight);
 vec3 v=normalize(uEye-vW); float gl=0.*step(.93,h21(q+floor(uT*2.+nz*4.)*.17))*pow(max(dot(reflect(-uSun,n),v),0.),6.); r+=uSunC*gl*sh*.8;
 o=vec4(outc(r),vM.z>.5?.9:a);}`;   // .9: the sea and the city's ground, for the haze in the final pass
const VS2 = `#version 300 es
void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,.9999,1.);}`;
const FSKY = `#version 300 es
precision highp float; uniform vec3 uA,uB,uC; uniform vec2 uR; uniform float uLow,uPx,uNight,uT,uYaw,uPit,uStar,uTown,uRise,uTall,uHz; uniform vec2 uEyeH; uniform vec3 uDL,uDR; uniform vec3 uStarC; out vec4 o;   // uRise: 0 to 1 as the world arrives, back to 0 as it goes
float h(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float b4(vec2 p){int x=int(p.x)&3,y=int(p.y)&3;int b[16]=int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5);return float(b[y*4+x])/16.-.5;}
void main(){vec2 g=floor((gl_FragCoord.xy-vec2(0.,uLow))/uPx);float y=(gl_FragCoord.y-uLow)/uR.y;float n=26.;y=clamp(floor(y*8.+b4(g)*.9)/7.,0.,1.);
 vec3 c=y>.5?mix(uB,uA,(y-.5)*2.):mix(uC,uB,max(0.,y)*2.);
 vec2 s=g+floor(vec2(uYaw*260./uPx*3.,-uPit));vec2 k=floor(s/13.);vec2 l=s-k*13.;float r=h(k);vec2 q=1.+floor(vec2(h(k+7.),h(k+13.))*11.);
 // steady stars, each with its own brightness
 float st=step(1.-.2*uStar,r)*step(abs(l.x-q.x)+abs(l.y-q.y),.5);
 c=mix(c,uStarC,st*max(0.,uNight*1.3-.3)*(.35+.65*h(k+5.))*smoothstep(.1,.9,uRise));   // they fade in with the world
 // the city has more of itself far off: five rows of towers, each nearer one lower, wider and darker, rising and falling in clumps. They rise up
 // with the world, the far rows first, and the sky darkens to the nearest row's tone toward the bottom, so the city stands on something
 // They stand on the horizon, where the city's ground meets the sky (uHz, in pixels up from the bottom), and the far rows a little higher,
 // Each row is a ring of towers round the city, the far rows bigger rings: a column of the screen looks along a ray (uDL to uDR
 // across the screen, from the eye at uEyeH), which meets the ring at an angle round it, and that picks the tower. So they turn,
 // tilt and near as real towers would, the far rows turning the most; a whole number of towers goes round each ring
 // uTall: 0 on a wide screen to 1 upright, where they're a little shorter
 
#ifdef TOWN
 for(int i=0;i<5;i++){float f=float(i),n=f/4.,w=9.+f*2.,sp=300.+f*130.;float up0=smoothstep(f*.08,.6+f*.08,uRise);float Rs=500.*pow(5.,1.-n),Kf=uR.y*.5/.21316*Rs/(Rs+250.),N=floor(6.2832*Kf/w+.5),P=N*w;vec2 d=normalize(mix(uDL.xz,uDR.xz,(g.x+.5)/uR.x));float b=dot(uEyeH,d),sr=-b+sqrt(max(0.,b*b-dot(uEyeH,uEyeH)+Rs*Rs));vec2 at=uEyeH+d*sr;vec2 p=vec2(fract(atan(at.y,at.x)/6.2832)*P+f*37.,g.y-floor(uHz+uR.y*(.04-n*.04))+floor((1.-up0)*uR.y*.55));
  float best=0.,win=0.,red=0.;
  for(int j=0;j<2;j++){float o=float(j),X=p.x+o*floor(w*.55),id0=floor(X/w),lx=X-id0*w,id=mod(id0,N),r1=h(vec2(id,11.+f*3.+o)),r2=fract(r1*17.3),r3=fract(r1*71.7),a1=6.2832*max(1.,floor(.021*P/6.2832+.5))/P,a2=6.2832*max(1.,floor(.0083*P/6.2832+.5))/P,cl=.5+.5*sin(id*w*a1+f*2.1)*sin(id*w*a2+f*4.7+1.);
   float top=floor(uR.y*(.02+cl*mix(.1,.07,n)+r1*r1*r1*mix(.1,.14,n))*mix(1.,.75,uTall)),a=floor(r2*2.5),e=w-floor(r3*2.5),mid=floor((a+e)*.5),dx=abs(lx-mid),hw=(e-a)*.5;
   // rooftops: flat, stepped in, tapering to a spire, or cut on the slant
   float t=top;if(r3<.3)t=top-step(hw*.55,dx)*floor(top*.12)-step(hw*.8,dx)*floor(top*.1);else if(r3<.42)t=top+8.-floor(dx)*5.;else if(r3<.5)t=top-floor((lx-a)*.5);
   float in1=step(a,lx)*step(lx,e-1.),b=in1*step(p.y,t),mast=step(dx,.5)*step(p.y,top+5.+floor(r2*9.))*step(.55,fract(r1*43.));
   float q=h(vec2(floor(lx/2.)+id*7.,floor(p.y/3.)+f*31.+o*9.));q=fract(q+floor(uT*.05+q*37.)*.618);float lit=b*step(a+1.,lx)*step(lx,e-2.)*step(p.y,t-3.)*step(1.,mod(p.y,3.))*step(mod(p.y,3.),1.5)*step(mix(.9,.8,n),q);
   if(max(b,mast)>.5){best=1.;win=lit;red=mast*(1.-b)*step(top+4.+floor(r2*9.),p.y);}}
  float up=clamp(p.y/(uR.y*mix(.34,.26,n)),0.,1.);vec3 tone=mix(mix(uB,uC,.5),mix(uA,uB,.25),pow(n,.7));
  c=mix(c,tone,best*mix(.6,.92,n));c=mix(c,uStarC,win*up*mix(.22,.5,n));c=mix(c,vec3(.8,.2,.25),red*step(1.5,f)*.7*step(.45,fract(uT*.35+best*f*.23+floor(p.x/w)*.37)));}
 {float fy=(g.y-uHz)/uR.y;c=mix(c,mix(uA,uB,.25)*.92+c*.08,smoothstep(.02,-.04,fy)*smoothstep(.3,1.,uRise));}   // below the horizon, while the ground rises in: as dark as the nearest towers
#endif
 o=vec4(c,0.);}`;
// specks: one cube per instance, moved entirely in the shader
const VP = COMMON + `
layout(location=0) in vec3 aP; layout(location=1) in float aN; layout(location=2) in vec3 aA; layout(location=3) in vec3 aB; layout(location=4) in vec2 aR; layout(location=5) in vec3 aC; uniform int uKind; uniform float uSz; uniform vec4 uBox; uniform float uTop; flat out vec3 vC;   // uBox: the loose rain's box, its middle, size and the disc it leaves out; uTop: how steeply the view's top edge rises
const vec3 N[6]=vec3[6](vec3(1,0,0),vec3(-1,0,0),vec3(0,1,0),vec3(0,-1,0),vec3(0,0,1),vec3(0,0,-1));
void main(){vec3 A=aA,B=aB;float sp=aR.x;
 // the loose rain repeats round the camera, and each drop starts just above the top of the view, so all of its fall is seen
 if(sp<0.){vec2 o=uBox.z*floor((uBox.xy-aA.xz)/uBox.z+.5);A.xz+=o;B.xz+=o;float t=uEye.y+distance(B.xz,uEye.xz)*uTop+3.;
  if(length(mix(A.xz,B.xz,.5))<uBox.w||t<B.y+1.){gl_Position=vec4(2.,2.,2.,1.);return;}t=min(t,A.y);A=B+(A-B)*(t-B.y)/(A.y-B.y);sp=-sp*(aA.y-aB.y)/(A.y-B.y);}
 float q=aR.y*6.28,p=fract(uT*sp+aR.y*7.),r=fract(aR.y*37.),sz=uSz*(.75+r*.5);float k=p;bool lit=uKind==3||uKind==4;
 if(uKind==1)k=min(1.,p*1.04); else if(uKind==2)k=min(1.,p*1.3);           // lands, and lies there a moment
 vec3 b=mix(A,B,k);float sw=sin(k*3.1416);                                // sways on the way, but starts and ends where it should
 if(uKind==1)b.xz+=vec2(sin(uT*.6+q),cos(uT*.5+q))*1.5*sw;
 else if(uKind==2){b.xz+=vec2(sin(uT*1.1+q),cos(uT*.9+q*2.))*2.2*sw;sz*=smoothstep(0.,.05,p)*smoothstep(1.,.94,p);}
 else if(uKind==3){b+=vec3(sin(uT*.6+q)*2.,sin(uT*.8+q*3.)*.8,cos(uT*.5+q*2.)*2.)*sw;sz*=max(0.,sin(p*18.8));}
 else if(uKind==4){b.xz+=vec2(sin(uT*.5+q),cos(uT*.4+q))*1.5*sw;sz*=smoothstep(0.,.06,p)*(1.-p);}
 else {b.y+=sw*(1.+r*2.)-.6;sz*=sw;}
 sz*=smoothstep(.8,1.,uIn);
 vC=lin(aC);if(!lit)vC*=uSkyC*1.5+uSunC*(.5+.5*max(0.,dot(N[int(aN)],uSun)));else vC*=1.6;
 b=floor(b*2.)/2.;float e=distance(b,uEye),m=1.;if(uKind==6||uKind==1){if(e<14.){gl_Position=vec4(2.,2.,2.,1.);return;}m=min(1.,e/75.);}   // rain and snow near the eye: no bigger on screen than at 75
 gl_Position=uVP*vec4(b+m*(uKind==6?aP*vec3(.3,0.,.3)+normalize(B-A)*aP.y*(2.6+r*1.8):aP*sz),1.);}`;
const FP = COMMON + `flat in vec3 vC;out vec4 o;void main(){o=vec4(outc(vC),.4);}`;   // .4: no outline round anything this small
// the lit parts of a scene, blurred, for bloom
const FBR = `#version 300 es
precision highp float;precision highp sampler2D;uniform sampler2D uX;uniform vec2 uD;uniform float uMode,uAmt,uLine;uniform sampler2D uB,uZ;uniform vec3 uPal[33];uniform int uN;uniform float uHzY,uBand,uHzK,uLow,uRows;uniform vec3 uHzC,uSA,uSB,uSC;out vec4 o;
const vec2 O[12]=vec2[12](vec2(1,0),vec2(-1,0),vec2(0,1),vec2(0,-1),vec2(2,0),vec2(-2,0),vec2(0,2),vec2(0,-2),vec2(1,1),vec2(1,-1),vec2(-1,1),vec2(-1,-1));   // the icons' outline: one pixel out, then two
float b4(vec2 p){int x=int(p.x)&3,y=int(p.y)&3;int b[16]=int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5);return float(b[y*4+x])/16.-.5;}
float bay(vec2 p){int x=int(p.x)&1,y=int(p.y)&1;return x==y?(x==0?.1:.6):(x==0?.85:.35);}
float z(vec2 u){float d=texture(uZ,u).r*2.-1.;return 2.*8.*900./(908.-d*892.);}
void main(){vec2 u=gl_FragCoord.xy*uD;
#ifdef BLOOM
 if(uMode<.5){vec3 c=texture(uX,u).rgb;float m=max(c.r,max(c.g,c.b)),n=min(c.r,min(c.g,c.b));o=vec4(c*smoothstep(.72,1.,m)*(.25+.75*smoothstep(.1,.5,m-n)),1.);}
 else if(uMode<2.5){vec2 d=uMode<1.5?vec2(uD.x,0.):vec2(0.,uD.y);vec3 c=vec3(0.);float w=0.;for(int i=-7;i<=7;i++){float k=exp(-float(i*i)/18.);c+=texture(uX,u+d*float(i)).rgb*k;w+=k;}o=vec4(c/w,1.);}
#else
 {vec4 s=texture(uX,u);
  if(abs(s.a-.55)>.03){float k=9.;for(int i=0;i<4;i++){vec2 q=u+vec2(i==0?uD.x:i==1?-uD.x:0.,i==2?uD.y:i==3?-uD.y:0.);if(abs(texture(uX,q).a-.55)<.03)k=min(k,z(q)-z(u));}if(k<0.){o=vec4(uPal[0],1.);return;}}   // lettering wears a dark line outside its edge
  if(abs(s.a-.5)>.02){float a=0.,b=0.,d0=z(u);for(int i=0;i<12;i++){vec2 q=u+uD*O[i];if(abs(texture(uX,q).a-.5)<.02&&z(q)<d0){if(i<4)a=1.;else b=1.;}}if(a+b>0.){o=vec4(a>0.?uPal[6]:uPal[0],1.);return;}}   // icons wear a white one, with a dark one round that
 vec3 gw=texture(uB,u).rgb*uAmt;if(abs(s.a-.15)<.02){o=vec4(s.rgb,1.);return;}if(s.a<.2){float q=max(gw.r,max(gw.g,gw.b));o=vec4(s.rgb+(q>.02?gw/q*floor(q*9.+bay(gl_FragCoord.xy))/9.:vec3(0.)),1.);return;}vec3 c=s.rgb+gw*.5;
  if(s.a>.6){float d=z(u),m=0.;m=max(m,z(u+vec2(uD.x,0.))-d);m=max(m,z(u-vec2(uD.x,0.))-d);m=max(m,z(u+vec2(0.,uD.y))-d);m=max(m,z(u-vec2(0.,uD.y))-d);if(m>uLine)c=s.a<.8?vec3(.35,.41,.53):c*.52;}
  // a haze over the sea's or the city's last stretch before its edge (uHzY), in the colour just above it, dithered in: as fog
  // hides the end of the ground in a game, without costing the water shader anything
  if(abs(s.a-.9)<.02){float k=(gl_FragCoord.y-uHzY)/uBand+1.;if(k>0.){ivec2 i=ivec2(gl_FragCoord.xy)&3;int x=i.x^i.y;float t=float((x&1)<<3|(i.y&1)<<2|(x&2)|(i.y&2)>>1);if(k*k*(3.-2.*k)>(t+.5)/16.){if(uHzK>.5)c=uHzC;else{float y=clamp(floor(((uHzY-uLow)/uRows+.01)*8.+b4(floor(gl_FragCoord.xy-vec2(0.,uLow)))*.9)/7.,0.,1.);o=vec4(y>.5?mix(uSB,uSA,(y-.5)*2.):mix(uSC,uSB,y*2.),1.);return;}}}}   // on the island, the sky's own dithered bands just above the line
  vec3 b=c;float bd=9.;for(int i=0;i<uN;i++){vec3 e=uPal[i]-c;float rm=(uPal[i].r+c.r)*.5;float k=(2.+rm)*e.r*e.r+4.*e.g*e.g+(3.-rm)*e.b*e.b;if(k<bd){bd=k;b=uPal[i];}}
  o=vec4(b,1.);}
#endif
}`;
export const PALETTE = ['#181425', '#262b44', '#3a4466', '#5a6988', '#8b9bb4', '#c0cbdc', '#ffffff', '#3e2731', '#733e39', '#8f5748', '#b86f50', '#c28569', '#d9a07c', '#ead4aa', '#e4a672', '#be4a2f', '#a8534a', '#f77622', '#feae34', '#fee761', '#a22633', '#e43b44', '#f6757a', '#68386c', '#b55088', '#193c3e', '#265c42', '#3e8948', '#63c74d', '#124e89', '#0099db', '#2ce8f5', '#e3c172'];   // the last is the glasses' gold


export function Renderer(cv) {
  // the canvas only takes the finished picture (everything is drawn off it first), so it needs no depth buffer. Default power: a laptop
  // needn't wake its big graphics chip for this
  const gl = cv.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false }); if (!gl) throw Error('WebGL2 needed');
  // shaders are only started here: the browser compiles them in the background (KHR_parallel_shader_compile) while the page builds
  // its models, and ready() resolves once they're done. Asking for a result before then would make it wait
  const PAR = gl.getExtension('KHR_parallel_shader_compile');
  const prog = (v, f) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); gl.attachShader(p, o); }
    gl.linkProgram(p); return { p, u: {} };
  };
  const finish = ({ p, u }) => {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getAttachedShaders(p).map((o) => gl.getShaderInfoLog(o)).join('\n') + gl.getProgramInfoLog(p));
    for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const a = gl.getActiveUniform(p, i); u[a.name.replace('[0]', '')] = { l: gl.getUniformLocation(p, a.name), t: a.type }; }
  };
  // the programs, made only when asked for: the city has its own versions of the world and sky shaders, with its moving lights and
  // far towers, so every other world compiles less. want() starts them, done() says whether one can be used yet without waiting
  const def = (s, d) => s.replace('\n', `\n#define ${d}\n`), SRC = { main: [VS, FS], mainCity: [VS, def(FS, 'TOWN')], sh: [VSH, FSH], water: [VW, FW], sky: [VS2, FSKY], skyCity: [VS2, def(FSKY, 'TOWN')], speck: [VP, FP], post: [VS2, FBR], bloom: [VS2, def(FBR, 'BLOOM')] };
  const P = {}, want = (names) => { let n = 0; for (const k of names) if (!P[k]) { P[k] = prog(...SRC[k]); n++; } if (n) gl.flush(); };   // flush: send them now, not when the page's script next pauses
  const done = (k) => { const q = P[k]; if (!q) return false; if (q.ok) return true; if (PAR && !gl.getProgramParameter(q.p, PAR.COMPLETION_STATUS_KHR)) return false; finish(q); return (q.ok = true); };
  const ready = (names) => { want(names); return new Promise((ok, no) => { const check = () => { try { if (names.every(done)) return ok(); } catch (e) { return no(e); } setTimeout(check, 2); }; check(); }); };
  const use = (P, vals) => {
    gl.useProgram(P.p);
    for (const k in vals) { const a = P.u[k]; if (!a) continue; const v = vals[k];
      if (a.t === gl.FLOAT_MAT4) gl.uniformMatrix4fv(a.l, false, v); else if (a.t === gl.FLOAT_VEC4) gl.uniform4fv(a.l, v); else if (a.t === gl.FLOAT_VEC3) gl.uniform3fv(a.l, v); else if (a.t === gl.FLOAT_VEC2) gl.uniform2fv(a.l, v); else if (a.t === gl.FLOAT) gl.uniform1f(a.l, v); else gl.uniform1i(a.l, v); }
  };
  const palOf = (swap = {}) => new Float32Array(PALETTE.flatMap((h) => hex(swap[h] || h).map((v) => v / 255))), PAL = palOf();
  const R = 512, shT = gl.createTexture(), shF = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, shT); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, R, R);
  for (const [k, v] of [[gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.bindFramebuffer(gl.FRAMEBUFFER, shF); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shT, 0); gl.drawBuffers([gl.NONE]);
  const none = gl.createVertexArray();

  const upload = ({ data, ix }) => {
    const vao = gl.createVertexArray(), b = gl.createBuffer(), i = gl.createBuffer(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, i); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE, 0); gl.vertexAttribIPointer(1, 4, gl.UNSIGNED_BYTE, STRIDE, 12); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, STRIDE, 16); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, STRIDE, 20);
    for (let k = 0; k < 4; k++) gl.enableVertexAttribArray(k);
    gl.bindVertexArray(null); return { vao, n: ix.length, free() { gl.deleteVertexArray(vao); gl.deleteBuffer(b); gl.deleteBuffer(i); } };
  };
  // the shape every water cell is drawn with: its top, then its sides (+x, -x, +z, -z), as [across, along, top, face]
  const cellShape = gl.createBuffer(), cellIx = gl.createBuffer(); {
    const s = [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]].map((p) => [...p, 2]);   // the top, then four sides, each the cell's nth (10 + n), along and up
    for (let n = 0; n < 4; n++) s.push(...[[0, 1], [1, 1], [1, 0], [0, 0]].map(([a, top]) => [a, 0, top, 10 + n]));
    gl.bindBuffer(gl.ARRAY_BUFFER, cellShape); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(s.flat()), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, cellIx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 3, 4].flatMap((f) => [0, 1, 2, 0, 2, 3].map((k) => f * 4 + k))), gl.STATIC_DRAW);
  }
  // v: sixteen numbers per cell, in groups by whether they rise in with the land and how many sides they have (packCells() in
  // world.js); one vertex array per group
  const uploadWater = ({ v, groups }) => {
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
    const draws = groups.map(([k, first, n, up]) => { const vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, cellShape); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, cellIx);
      gl.bindBuffer(gl.ARRAY_BUFFER, b); for (let l = 1; l < 5; l++) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 64, first * 64 + (l - 1) * 16); gl.vertexAttribDivisor(l, 1); }
      return { vao, count: 6 * (k + 1), n, up }; });
    gl.bindVertexArray(null); return { draws, n: v.length / 16, free() { draws.forEach((d) => gl.deleteVertexArray(d.vao)); gl.deleteBuffer(b); } };
  };
  let speckB = null; const speck = (() => {
    const v = [], F = [[0, 1], [0, 0], [1, 1], [1, 0], [2, 1], [2, 0]];
    F.forEach(([ax, s], n) => { const q = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]; for (const [a, b] of q) { const p = [0, 0, 0]; p[ax] = s - .5; p[(ax + 1) % 3] = a - .5; p[(ax + 2) % 3] = b - .5; v.push(...p, n); } });
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 16, 12);
    speckB = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, speckB); [[2, 3, 0], [3, 3, 12], [4, 2, 24], [5, 3, 32]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 44, o); gl.vertexAttribDivisor(l, 1); });
    gl.bindVertexArray(null); return vao;
  })();

  const uploadSpecks = (d) => { gl.bindBuffer(gl.ARRAY_BUFFER, speckB); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); };

  let ms = null, tex = null, sF = null, bl = null, W = 0, H = 0, shKey = null;
  const size = (w, h) => {
    if (w === W && h === H) return; W = w; H = h; if (cv.width !== w) cv.width = w; if (cv.height !== h) cv.height = h;   // the same size again would still clear it
    if (ms) { gl.deleteTexture(ms); gl.deleteTexture(tex); gl.deleteFramebuffer(sF); bl.forEach((b) => { gl.deleteTexture(b.t); gl.deleteFramebuffer(b.f); }); }
    const T = (w, h) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h }; };
    const a = T(w, h); tex = a.t; sF = a.f; ms = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, ms); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, w, h); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); gl.bindFramebuffer(gl.FRAMEBUFFER, sF); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, ms, 0); const bw = Math.max(1, w >> 1), bh = Math.max(1, h >> 1); bl = [T(bw, bh), T(bw, bh)];
  };
  const frame = (S) => {
    const { g, objs, water, sky, specks } = S;
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true); gl.colorMask(true, true, true, true);
    // what the sun sees: only the land casts shadows, and it only moves while it rises into place, so the map is kept until it does
    const city = !!S.city, PM = P[city ? 'mainCity' : 'main'];
    if (S.shadowKey !== shKey && objs.some((o) => o.world) && done('sh')) {
      shKey = S.shadowKey; gl.bindFramebuffer(gl.FRAMEBUFFER, shF); gl.viewport(0, 0, R, R); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3); use(P.sh, g);
      for (const o of objs) if (o.world) { use(P.sh, { uM: o.m, uWorld: 1 }); gl.bindVertexArray(o.mesh.vao); gl.drawElements(gl.TRIANGLES, o.mesh.n, gl.UNSIGNED_INT, 0); }
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, sF); gl.viewport(0, 0, W, H); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.depthMask(false); gl.disable(gl.DEPTH_TEST); use(P[city ? 'skyCity' : 'sky'], { ...sky, uR: [W, S.view.rows], uLow: S.view.below }); gl.bindVertexArray(none); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, shT);
    use(PM, { ...g, uSh: 0, uLm: S.lm });
    const draw = (o) => { use(PM, { uM: o.m, uWorld: o.world ? 1 : 0, uFill: o.fill || 0, uFlat: o.flat || 0, uBlock: o.block ? 1 : 0, uGrad: o.grad || [0, 0], uAlpha: o.ghost ? .15 : o.icon ? .5 : o.block ? .55 : o.line === false ? .4 : o.rim ? .7 : 1 }); gl.bindVertexArray(o.mesh.vao); gl.drawElements(gl.TRIANGLES, o.mesh.n, gl.UNSIGNED_INT, 0); };
    // the sun or moon, where there's a sea or a city all round, is drawn first and then forgotten by the depth test, as if it were
    // endlessly far: the sea covers it wherever it's in front
    if (objs.some((o) => o.back)) { for (const o of objs) if (o.back) draw(o); gl.clear(gl.DEPTH_BUFFER_BIT); }
    for (const o of objs) if (!o.top && !o.back) draw(o);
    // the sea and the city's ground are drawn with uIn at 1 while the intro runs, so they don't rise in (uFade: its own progress)
    if (water && water.mesh.n && done('water')) {
      use(P.water, { ...g, ...water.u, uSh: 0, uFade: g.uIn }); let up = true; for (const d of water.mesh.draws) { if (d.up !== up && g.uIn < 1) { up = d.up; gl.uniform1f(P.water.u.uIn.l, up ? g.uIn : 1); } gl.bindVertexArray(d.vao); gl.drawElementsInstanced(gl.TRIANGLES, d.count, gl.UNSIGNED_SHORT, 0, d.n); }
    }
    // snow and leaves leave no depth, so the portrait, name and icons always cover them; they come after the water, or it would paint them out
    if (specks && done('speck')) { use(P.speck, { ...g, ...specks }); gl.bindVertexArray(speck); gl.depthMask(false); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, specks.n); gl.depthMask(true); use(PM, {}); }
    for (const o of objs) if (o.top && !o.ghost) draw(o);
    // see-through things go on last: depth first, so only their nearest faces show, then a thin coat of colour
    for (const o of objs) if (o.ghost) { gl.colorMask(false, false, false, false); draw(o); gl.colorMask(true, true, true, true); gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, o.ghost); gl.blendFuncSeparate(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA, gl.ONE, gl.ZERO); draw(o); gl.disable(gl.BLEND); }
    gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(none);
    const [a, b] = bl, pass = (f, w, h, t, mode, amt = 1) => { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(0, 0, w, h); gl.bindTexture(gl.TEXTURE_2D, t); use(mode < 3 ? P.bloom : P.post, { uX: 0, uD: [1 / w, 1 / h], uMode: mode, uAmt: amt }); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    const glow = S.bloom > .004 && done('bloom'); if (glow) { pass(a.f, a.w, a.h, tex, 0); pass(b.f, a.w, a.h, a.t, 1); pass(a.f, a.w, a.h, b.t, 2); }   // bloom only shows at night
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, a.t); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, ms); gl.activeTexture(gl.TEXTURE0);
    // uN: the palette's size, a uniform so the search isn't unrolled, which made the pass slower to compile
    use(P.post, { uB: 1, uZ: 2, uLine: 3.2, uN: 33, uPal: S.pal || PAL, uHzY: 1e9, uBand: 1, uHzC: [0, 0, 0], ...S.haze }); pass(null, W, H, tex, 3, glow ? S.bloom : 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
  };
  return { upload, palOf, uploadWater, uploadSpecks, size, frame, want, ready, done, gl };
}
