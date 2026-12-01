// Marks on the ground for the command view: one instanced flat quad, each instance a shape drawn in its fragment shader with widths in
// screen pixels (fwidth of the metres under the pixel), so a ring is as crisp at the far stop as at the near one. Used by the selection
// and hover rings (rings.ts) and the aiming shapes (aim.ts). Made on the first command-view draw, inside offDice, never at import.
import * as THREE from 'three';
import { L_FX, offDice } from '../gfx';

/** The shapes. Sizes are in metres; `p` is a shape's own number (a fill, a flash). */
export const enum MK {
  /** four inked arcs round a circle (picked) */ Sel = 0, /** one thin full ring (pointed at) */ Thin = 1, /** a ring with four ticks pointing in (a foe to hit, a body to cast on) */ Tick = 2,
  /** an arc filling from the top round the feet, `p` 0 to 1 (a wind-up) */ Wind = 3, /** four arcs as a rounded rectangle, sx by sz (a picked building) */ Rect = 4,
  /** a dashed ring (an ability's reach) */ Dash = 5, /** an inked disc with light hatching (an area), `p` flash */ Disc = 6, /** a line, sx half its length */ Line = 7, /** a cross mark */ Cross = 8,
}

const VS = `attribute vec4 iA; attribute vec4 iB; attribute vec4 iC; uniform float uPad;
varying vec2 vQ; varying vec2 vS; varying float vK; varying float vP; varying vec4 vC;
void main(){ vS=iB.xy; vK=iB.z; vP=iB.w; vC=iC;
  vec2 l=position.xz*(iB.xy+vec2(uPad)); vQ=l; float c=cos(iA.w), s=sin(iA.w); vec2 r=vec2(c*l.x-s*l.y, s*l.x+c*l.y);
  gl_Position=projectionMatrix*viewMatrix*vec4(iA.x+r.x, iA.y, iA.z+r.y, 1.); }`;
const FS = `varying vec2 vQ; varying vec2 vS; varying float vK; varying float vP; varying vec4 vC;
const vec3 INK=vec3(.055,.05,.08); const float PI=3.14159265;
float bnd(float e, float w){ return 1.-smoothstep(w-.6, w+.6, abs(e)); }
void main(){
  float mpp=max(1e-4, length(fwidth(vQ))*.7071);
  float d=length(vQ), R=vS.x, e=(d-R)/mpp, a=atan(vQ.y,vQ.x);
  float mc=0., mi=0., fill=0.; int k=int(vK+.5);
  if(k==0){ // four arcs: a 3 px colour band in a 2 px ink line, gaps at the diagonals
    float q=PI*.5, g=abs(fract(a/q+.5)-.5)*q*d/mpp, gap=max(3., q*R/mpp*.16);
    mc=bnd(e,1.5)*smoothstep(gap-.6,gap+.6,g); mi=bnd(e,3.5)*smoothstep(gap-2.6,gap-1.4,g);
  } else if(k==1){ mc=bnd(e,1.); mi=bnd(e,2.2); }
  else if(k==2){ // ring and four ticks pointing in
    mc=bnd(e,1.25); mi=bnd(e,2.6);
    float q=PI*.5, t=abs(fract(a/q)-.5)*q, tp=(q*.5-t)*d/mpp, inr=step(-9.,e)*step(e,0.);
    mc=max(mc, inr*bnd(tp,1.3)); mi=max(mi, step(-11.,e)*step(e,1.)*bnd(tp,3.));
  } else if(k==3){ // wind-up: a faint track, filled from the top clockwise as it runs
    float f=fract(atan(vQ.x,-vQ.y)/(2.*PI)+1.);
    mi=bnd(e,3.)*.55; mc=bnd(e,1.6)*step(f,vP);
  } else if(k==4){ // rounded rectangle in four arcs, gaps at the middle of each side
    float rr=min(1.2,min(vS.x,vS.y)*.45); vec2 b=abs(vQ)-(vS-vec2(rr)); float sd=length(max(b,0.))+min(max(b.x,b.y),0.)-rr; float ee=sd/mpp;
    float gx=vS.x*.28, gz=vS.y*.28; bool side=abs(vQ.y)>abs(vQ.x)*vS.y/vS.x; float gp=(side?(gx-abs(vQ.x)):(gz-abs(vQ.y)))/mpp;
    mc=bnd(ee,1.5)*smoothstep(.6,-.6,gp); mi=bnd(ee,3.5)*smoothstep(2.6,1.4,gp);
  } else if(k==5){ // dashed ring, 2 px
    float n=max(8.,floor(2.*PI*R/mpp/16.)); float f=fract((a/(2.*PI)+.5)*n); float on=step(f,.55);
    mc=bnd(e,1.)*on; mi=bnd(e,2.2)*on;
  } else if(k==6){ // a disc: ink rim, colour band, light hatching
    if(e>2.) discard;
    mi=bnd(e+.5,1.2)+bnd(e+5.,.9); mc=bnd(e+2.6,1.4);
    float h=step(fract((vQ.x+vQ.y)/(mpp*10.)),.18); fill=step(e,0.)*(.14+.16*h);
  } else if(k==7){ // a line, sx half its length
    if(abs(vQ.x)>vS.x) discard; float ee=vQ.y/mpp; mc=bnd(ee,1.); mi=bnd(ee,2.2);
  } else if(k==8){ // a cross mark
    if(max(abs(vQ.x),abs(vQ.y))>vS.x) discard; float d1=abs(vQ.x-vQ.y)*.7071/mpp, d2=abs(vQ.x+vQ.y)*.7071/mpp, dd=min(d1,d2);
    mc=bnd(dd,1.6); mi=bnd(dd,3.4);
  }
  mi=clamp(mi,0.,1.); mc=clamp(mc,0.,1.);
  float fl=(k==6||k==8||k==2)?vP:0.;
  vec3 col=mix(vC.rgb,vec3(1.),fl*.85);
  float edge=max(mc,mi); vec3 c=edge>.01?mix(INK,col,mc/edge):col;
  float A=max(max(mc,mi*.85),fill)*vC.a; if(A<.01) discard;
  gl_FragColor=vec4(c,A); }`;

/** One set of marks: begin() each frame, add() shapes, end() to send them. */
export class Marks {
  mesh: THREE.Mesh; private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute; private c: THREE.InstancedBufferAttribute; private n = 0; private geo: THREE.InstancedBufferGeometry; private mat: THREE.ShaderMaterial;
  constructor(scene: THREE.Scene, readonly max: number, order: number, depth: boolean) {
    const geo = this.geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, -1, 0, 1, 1, 0, 1], 3)); geo.setIndex([0, 2, 1, 1, 2, 3]);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.c = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    for (const x of [this.a, this.b, this.c]) x.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iA', this.a); geo.setAttribute('iB', this.b); geo.setAttribute('iC', this.c); geo.instanceCount = 0;
    const mat = this.mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: { uPad: { value: 1 } }, transparent: true, depthWrite: false, depthTest: depth, fog: false, toneMapped: false, extensions: { derivatives: true } as any });
    const m = this.mesh = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; m.layers.set(L_FX); scene.add(m);
  }
  /** `pad` is how far past a shape's size its quad reaches, in metres: a few pixels' worth, for the ink. */
  begin(pad: number) { this.n = 0; this.mat.uniforms.uPad.value = pad; }
  add(k: MK, x: number, y: number, z: number, sx: number, sz: number, rot: number, p: number, col: number[], alpha = 1) {
    if (this.n >= this.max) return; const i = this.n++ * 4, A = this.a.array as Float32Array, B = this.b.array as Float32Array, C = this.c.array as Float32Array;
    A[i] = x; A[i + 1] = y; A[i + 2] = z; A[i + 3] = rot; B[i] = sx; B[i + 1] = sz; B[i + 2] = k; B[i + 3] = p; C[i] = col[0]; C[i + 1] = col[1]; C[i + 2] = col[2]; C[i + 3] = alpha;
  }
  /** A line on the ground from one spot to another. */
  line(x0: number, z0: number, x1: number, z1: number, y: number, col: number[], alpha = 1) { const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz); if (L < 1e-3) return; this.add(MK.Line, (x0 + x1) / 2, y, (z0 + z1) / 2, L / 2, 0, Math.atan2(dz, dx), 0, col, alpha); }
  end() { this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0; for (const x of [this.a, this.b, this.c]) { x.needsUpdate = true; } }
  hide() { this.n = 0; this.geo.instanceCount = 0; this.mesh.visible = false; }
}
/** Makes a set of marks the dice-safe way. */
export const makeMarks = (scene: THREE.Scene, max: number, order: number, depth: boolean) => offDice(() => new Marks(scene, max, order, depth));
/** A colour as three numbers 0 to 1. */
export const rgb = (hex: number) => [(hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255];
