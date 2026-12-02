// (File was marks.ts on the stage D branch; renamed because stage C has its own marks.ts for rings and aim shapes.)
// Order marks on the ground and the path ribbons of the picked crew, from above (stage D of the command view design).
//
//  - mark(): called from Command.order / useAim / setRally / stake when an order is given. A go order gets a ring closing from 2.2 m to .6 m
//    in .35 s with four arrow heads (amber, or green for "no fighting"); an attack two red pulses at the foe's feet and a white flash on it;
//    a seam a yellow pulse; a building staked out cyan corner brackets round its footprint.
//  - paths(): called from Command.show() each frame in place of the old 1 px lines. Each picked body's orders in a row are a dashed ribbon
//    2.5 px wide, with an ink edge, the dashes marching toward the target, a dot at every stop, and a small flag on a picked building's
//    rally point.
//
// One instanced mesh for every mark and one mesh for every ribbon: two draw calls in all. Both are made on the first draw from above, inside
// offDice, and the marks are drawn in screen pixels (ink 2 px, line 3 px) whatever the zoom.
import * as THREE from 'three';
import type { Game } from '../game';
import type { Command, Step } from '../command';
import { STEP_COL } from '../command';
import { offDice, L_FX, SHARED } from '../gfx';
import { SW } from './switch';
import type { Unit } from '../data';

/** Kinds of mark, as the shader reads them. */
const K = { go: 0, pulse: 1, box: 2, dot: 3, flag: 4 };
interface Mk { k: number; x: number; z: number; sx: number; sz: number; t: number; life: number; c: number[]; id: number }
const live: Mk[] = [];
const MAXI = 160, MAXS = 640;

let marks: THREE.Mesh | null = null, mg: THREE.InstancedBufferGeometry | null = null, aI: THREE.InstancedBufferAttribute[] = [];
let ribs: THREE.Mesh | null = null, rg: THREE.BufferGeometry | null = null;
const U = { uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uW: { value: 2 }, uCore: { value: 1.25 }, uPer: { value: 1 } };
let lastT = -1;

const INK_GLSL = 'const vec3 INK=vec3(.055,.05,.08);';
function make(g: Game) {
  offDice(() => {
    // ---- marks: one quad per mark, shaped in the fragment shader
    const q = new THREE.PlaneGeometry(2, 2); mg = new THREE.InstancedBufferGeometry(); mg.index = q.index; mg.setAttribute('position', q.getAttribute('position'));
    aI = [new THREE.InstancedBufferAttribute(new Float32Array(MAXI * 4), 4), new THREE.InstancedBufferAttribute(new Float32Array(MAXI * 4), 4), new THREE.InstancedBufferAttribute(new Float32Array(MAXI * 3), 3)];
    for (const a of aI) a.setUsage(THREE.DynamicDrawUsage);
    mg.setAttribute('iA', aI[0]); mg.setAttribute('iB', aI[1]); mg.setAttribute('iC', aI[2]); mg.instanceCount = 0;
    const mm = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: U,
      vertexShader: `attribute vec4 iA; attribute vec4 iB; attribute vec3 iC; varying vec2 vL; varying vec4 vB; varying vec3 vC; varying vec2 vS;
        void main(){ vec2 ext=iA.zw+iB.w; vec2 l=position.xy*ext; vB=iB; vC=iC; vS=iA.zw; vec3 w;
          if(iB.x>3.5){ vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]); vL=vec2(l.x,l.y+ext.y); w=vec3(iA.x,0.,iA.y)+r*l.x+vec3(0.,vL.y,0.); }
          else { vL=l; w=vec3(iA.x+l.x,.1,iA.y-l.y); }
          gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
      fragmentShader: `uniform float uTime; varying vec2 vL; varying vec4 vB; varying vec3 vC; varying vec2 vS; ${INK_GLSL}
        float px, ink, col;
        void stroke(float d,float w){ float p=abs(d)/px; col=max(col,1.-smoothstep(w-.6,w+.6,p)); ink=max(ink,1.-smoothstep(w+1.4,w+2.6,p)); }
        void fill(float d){ float p=d/px; col=max(col,1.-smoothstep(-.6,.6,p)); ink=max(ink,1.-smoothstep(1.4,2.6,p)); }
        float tri(vec2 p,vec2 q){ p.x=abs(p.x); vec2 a=p-q*clamp(dot(p,q)/dot(q,q),0.,1.); vec2 b=p-q*vec2(clamp(p.x/q.x,0.,1.),1.); float s=-sign(q.y);
          vec2 d=min(vec2(dot(a,a),s*(p.x*q.y-p.y*q.x)),vec2(dot(b,b),s*(p.y-q.y))); return -sqrt(d.x)*sign(d.y); }
        float tri3(vec2 p,vec2 p0,vec2 p1,vec2 p2){ vec2 e0=p1-p0,e1=p2-p1,e2=p0-p2,v0=p-p0,v1=p-p1,v2=p-p2;
          vec2 pq0=v0-e0*clamp(dot(v0,e0)/dot(e0,e0),0.,1.),pq1=v1-e1*clamp(dot(v1,e1)/dot(e1,e1),0.,1.),pq2=v2-e2*clamp(dot(v2,e2)/dot(e2,e2),0.,1.);
          float s=sign(e0.x*e2.y-e0.y*e2.x); vec2 d=min(min(vec2(dot(pq0,pq0),s*(v0.x*e0.y-v0.y*e0.x)),vec2(dot(pq1,pq1),s*(v1.x*e1.y-v1.y*e1.x))),vec2(dot(pq2,pq2),s*(v2.x*e2.y-v2.y*e2.x)));
          return -sqrt(d.x)*sign(d.y); }
        float seg(vec2 p,vec2 a,vec2 b){ vec2 pa=p-a,ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.); return length(pa-ba*h); }
        void main(){
          px=max(length(fwidth(vL))*.7071,1e-4); ink=0.; col=0.; float k=vB.x, a=vB.y, fade=vB.z;
          if(a<0.) discard;
          if(k<.5){   // go: a ring closing in, four arrow heads on it pointing in
            float e=clamp(a/.35,0.,1.); e=1.-(1.-e)*(1.-e)*(1.-e); float R=mix(2.2,.6,e)*vS.x;
            stroke(length(vL)-R,1.5);
            vec2 p=abs(vL); vec2 q=vec2((p.x-p.y)*.7071,(p.x+p.y)*.7071-R-2.*px); float s=max(.34*vS.x,10.*px);
            fill(tri(q,vec2(s*.55,s)));
            fade*=1.-smoothstep(.55,.75,a);
          } else if(k<1.5){   // a pulse going out
            float e=clamp(a/.45,0.,1.); float R=mix(.3,1.6,1.-(1.-e)*(1.-e))*vS.x; stroke(length(vL)-R,1.5+1.5*(1.-e)); fade*=1.-e*e;
          } else if(k<2.5){   // corner brackets round a footprint
            float e=clamp(a/.3,0.,1.); vec2 h=vS*(1.35-.35*(1.-(1.-e)*(1.-e))); vec2 p=abs(vL); float L=min(h.x,h.y)*.45;
            stroke(min(seg(p,vec2(h.x-L,h.y),h),seg(p,vec2(h.x,h.y-L),h)),1.5); fade*=1.-smoothstep(.9,1.3,a);
          } else if(k<3.5){   // a stop on a path
            fill(length(vL)-vS.x);
          } else {   // the rally flag, standing up
            float H=vS.y*2.; float wv=sin(uTime*5.+vL.y*3.)*.04*H*(vL.x/H);
            stroke(seg(vL,vec2(0.,0.),vec2(0.,H)),1.);
            fill(tri3(vec2(vL.x-wv,vL.y),vec2(0.,H*.52),vec2(0.,H),vec2(H*.55,H*.8)));
            fill(length(vL)-H*.06);
          }
          float al=max(col,ink*.92)*fade; if(al<.01) discard;
          gl_FragColor=vec4(mix(INK,vC,col),al); }` });
    marks = new THREE.Mesh(mg, mm); marks.frustumCulled = false; marks.renderOrder = 42; marks.layers.set(L_FX); g.scene.add(marks);
    // ---- ribbons: one quad per segment, widened in screen pixels
    rg = new THREE.BufferGeometry();
    const at = (n: number) => { const a = new THREE.BufferAttribute(new Float32Array(MAXS * 4 * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    rg.setAttribute('position', at(3)); rg.setAttribute('aB', at(3)); rg.setAttribute('aS', at(2)); rg.setAttribute('aD', at(2)); rg.setAttribute('aC', at(4));
    const ix = new Uint32Array(MAXS * 6); for (let i = 0; i < MAXS; i++) { const v = i * 4; ix.set([v, v + 2, v + 1, v + 1, v + 2, v + 3], i * 6); } rg.setIndex(new THREE.BufferAttribute(ix, 1));
    const S = rg.getAttribute('aS') as THREE.BufferAttribute; for (let i = 0; i < MAXS; i++) { S.setXY(i * 4, -1, 0); S.setXY(i * 4 + 1, 1, 0); S.setXY(i * 4 + 2, -1, 1); S.setXY(i * 4 + 3, 1, 1); }
    const rm = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: U,
      vertexShader: `attribute vec3 aB; attribute vec2 aS; attribute vec2 aD; attribute vec4 aC; uniform vec2 uRes; uniform float uW; varying float vD; varying float vSide; varying vec4 vC;
        void main(){ vec4 a=projectionMatrix*viewMatrix*vec4(position,1.), b=projectionMatrix*viewMatrix*vec4(aB,1.);
          vec2 sa=a.xy/a.w*uRes*.5, sb=b.xy/b.w*uRes*.5; vec2 d=sb-sa; d=length(d)>1e-4?normalize(d):vec2(1.,0.); vec2 n=vec2(-d.y,d.x);
          vec4 c=aS.y>.5?b:a; c.xy+=n*aS.x*uW/(uRes*.5)*c.w; gl_Position=c; vD=mix(aD.x,aD.y,aS.y); vSide=aS.x; vC=aC; }`,
      fragmentShader: `uniform float uTime,uW,uCore,uPer; varying float vD; varying float vSide; varying vec4 vC; ${INK_GLSL}
        void main(){ float f=fract(vD/uPer-uTime*1.4); float dash=smoothstep(0.,.06,f)*(1.-smoothstep(.56,.62,f));
          float s=abs(vSide)*uW, core=1.-smoothstep(uCore-.5,uCore+.5,s), edge=1.-smoothstep(uW-1.,uW,s);
          float al=dash*edge*mix(.55,.78,core)*smoothstep(.35,1.3,vD)*vC.a; if(al<.01) discard;
          gl_FragColor=vec4(mix(INK,vC.rgb,core),al); }` });
    ribs = new THREE.Mesh(rg, rm); ribs.frustumCulled = false; ribs.renderOrder = 41; ribs.layers.set(L_FX); g.scene.add(ribs);
  });
}

/** A mark for an order just given. `kind` is the order's letter (Step['k']), 'r' a rally point, 'stake' a building staked out (`id` its kind index into BLD is not needed: hx, hz are passed). */
export function mark(g: Game, C: Command, kind: string, x: number, z: number, id = 0, hx = 0, hz = 0): boolean {
  if (!SW.marks) return false;
  const add = (k: number, sx: number, sz: number, c: number[], delay = 0, life = .8) => { if (live.length >= MAXI - 40) live.shift(); live.push({ k, x, z, sx, sz, t: -delay, life, c, id }); };
  if (kind === 'a') {
    // two red pulses at the foe's feet, and the foe goes white for a moment
    const u = g.units.find(o => o.alive && o.id === id), b = u ? null : g.buildings.find(o => o.alive && o.id === id);
    if (u) { x = u.pos.x; z = u.pos.z; offDice(() => g.fx.flash(u.obj, .08)); } else if (b) { x = b.pos.x; z = b.pos.z; }
    const r = b ? Math.max(b.hx, b.hz) * .8 + .6 : 1; add(K.pulse, r, r, STEP_COL.a, 0, .5); add(K.pulse, r, r, STEP_COL.a, .14, .65);
  } else if (kind === 'o') { const n = g.ores[id]; if (n) { x = n.pos.x; z = n.pos.z; } add(K.pulse, 1.3, 1.3, STEP_COL.o, 0, .5); add(K.pulse, 1.3, 1.3, STEP_COL.o, .14, .65); }
  else if (kind === 'b' || kind === 'stake') {
    const b = g.buildings.find(o => o.alive && o.id === id); if (b) { x = b.pos.x; z = b.pos.z; hx = b.hx; hz = b.hz; }
    add(K.box, Math.max(1, hx) + .3, Math.max(1, hz) + .3, STEP_COL.b, 0, 1.3);
  } else if (kind === 'r') add(K.pulse, 1, 1, STEP_COL.r, 0, .5);
  else if (kind === 'steer') add(K.go, .55, .55, STEP_COL.m, 0, .8);
  else add(K.go, 1, 1, kind === 'v' ? STEP_COL.v : kind === 'p' ? STEP_COL.p : STEP_COL.m);
  return true;
}

const ST: { x: number; z: number; c: number[] }[] = [];
/** Stage Y (Small 10): how many picked bodies on one target share a ribbon, after how long it fades, and to what. */
const YRIB = { n: 4, t: 1.2, a: .35 };
/** Each shared ribbon's target id, and when it first showed. */
const SHARE = new Set<Unit>(), RIB_0 = new Map<number, number>();
/** Draws the marks and the picked crew's ribbons for this frame. False when the bench switch is off, so the old lines draw instead. */
export function paths(g: Game, C: Command, on: boolean): boolean {
  if (!SW.marks) { if (marks) marks.visible = ribs!.visible = false; return false; }
  if (!on) { if (marks) marks.visible = ribs!.visible = false; live.length = 0; lastT = -1; C.ribbons = 0; return true; }
  if (!marks) make(g);
  const t = g.pipe.time, dt = lastT < 0 ? 0 : Math.min(.1, Math.max(0, t - lastT)); lastT = t;
  const pxm = 900 / (2 * C.h), mpp = 1 / pxm;   // HUD pixels a metre, near the middle of the view
  U.uTime.value = t; U.uRes.value.set(g.pipe.w, g.pipe.h); const k = SHARED.uPx.value; U.uW.value = 3 * k; U.uCore.value = 1.75 * k;   // 3.5 px of colour in a 6 px ink edge: 2.5 px at 55% was lost on the ground in the pictures U.uPer.value = 17 * mpp;
  // ---- ribbons
  const P = rg!.getAttribute('position') as THREE.BufferAttribute, B = rg!.getAttribute('aB') as THREE.BufferAttribute, D = rg!.getAttribute('aD') as THREE.BufferAttribute, Cc = rg!.getAttribute('aC') as THREE.BufferAttribute;
  let n = 0; ST.length = 0;
  const stop = (x: number, z: number, c: number[]) => { for (const s of ST) if (Math.abs(s.x - x) < .6 && Math.abs(s.z - z) < .6) return; ST.push({ x, z, c }); };
  const seg = (x0: number, z0: number, x1: number, z1: number, d0: number, c: number[], al = 1) => {
    const len = Math.hypot(x1 - x0, z1 - z0); if (n >= MAXS || len < .05) return d0 + len;
    for (let j = 0; j < 4; j++) { const v = n * 4 + j; P.setXYZ(v, x0, .12, z0); B.setXYZ(v, x1, .12, z1); D.setXY(v, d0, d0 + len); Cc.setXYZW(v, c[0], c[1], c[2], al); }
    n++; return d0 + len;
  };
  // stage Y (Small 10, bench key `small`): four or more picked bodies whose order now is an attack on one target share one ribbon, from the
  // middle of those bodies to it, and it fades to 35% once it has been up 1.2 s. Their own ribbons start after that step (their queues).
  SHARE.clear(); if (!C.map && SW.small) {
    const by = new Map<number, Unit[]>();
    for (const u of C.sel) { const s = C.cur.get(u); if (s && s.k === 'a') { let l = by.get(s.id); if (!l) by.set(s.id, l = []); l.push(u); } }
    for (const [id, l] of by) if (l.length >= YRIB.n) {
      let x = 0, z = 0; for (const u of l) { x += u.pos.x; z += u.pos.z; SHARE.add(u); } x /= l.length; z /= l.length;
      const s = C.cur.get(l[0])!, [tx, tz] = C.where(s); if (!RIB_0.has(id)) RIB_0.set(id, t);
      const up = t - RIB_0.get(id)!, al = 1 - (1 - YRIB.a) * Math.min(1, Math.max(0, (up - YRIB.t) / .4));
      seg(x, z, tx, tz, 0, STEP_COL.a, al); stop(tx, tz, STEP_COL.a);
    }
    for (const id of [...RIB_0.keys()]) if (!by.has(id) || by.get(id)!.length < YRIB.n) RIB_0.delete(id);
  }
  if (!C.map) {
    for (const u of C.sel) {
      const s = C.cur.get(u); if (!s) continue; let x = u.pos.x, z = u.pos.z, d = 0;
      if (SHARE.has(u)) { const [tx, tz] = C.where(s); x = tx; z = tz; for (const st of (C.queue.get(u) || []) as Step[]) { const [qx, qz] = st.k === 'a' ? C.where(st) : [st.x, st.z], c = STEP_COL[st.k]; d = seg(x, z, qx, qz, d, c); stop(qx, qz, c); if (st.k === 'p') { seg(qx, qz, st.x2!, st.z2!, d, STEP_COL.p); stop(st.x2!, st.z2!, STEP_COL.p); } x = qx; z = qz; } continue; }
      for (const st of [s, ...(C.queue.get(u) || [])] as Step[]) {
        const [tx, tz] = st.k === 'a' ? C.where(st) : [st.x, st.z], c = STEP_COL[st.k];
        d = seg(x, z, tx, tz, d, c); stop(tx, tz, c);
        if (st.k === 'p') { seg(tx, tz, st.x2!, st.z2!, d, STEP_COL.p); stop(st.x2!, st.z2!, STEP_COL.p); }
        x = tx; z = tz;
      }
    }
    const b = C.selB, r = b && C.rally.get(b); if (b && r) { const [x, z] = C.rallyAt(r); seg(b.pos.x, b.pos.z, x, z, 0, STEP_COL.r); ST.push({ x, z, c: [-1, 0, 0] }); }
  }
  ribs!.visible = n > 0; rg!.setDrawRange(0, n * 6); C.ribbons = n;
  for (const a of [P, B, D, Cc]) { a.needsUpdate = true; a.clearUpdateRanges?.(); a.addUpdateRange?.(0, n * 4 * a.itemSize); }
  // ---- marks: the ones still running, then the stops and the flag for this frame
  const A0 = aI[0], A1 = aI[1], A2 = aI[2]; let m = 0;
  for (let i = live.length - 1; i >= 0; i--) { const q = live[i]; q.t += dt; if (q.t > q.life) live.splice(i, 1); }
  const put = (k: number, x: number, z: number, sx: number, sz: number, age: number, al: number, pad: number, c: number[]) => { if (m >= MAXI) return; A0.setXYZW(m, x, z, sx, sz); A1.setXYZW(m, k, age, al, pad); A2.setXYZ(m, c[0], c[1], c[2]); m++; };
  if (!C.map) {
    for (const s of ST) {
      if (s.c[0] < 0) { const H = Math.max(1.1, 30 * mpp); put(K.flag, s.x, s.z, H * .6, H * .5, 1, 1, 6 * mpp, STEP_COL.r); put(K.pulse, s.x, s.z, .7, .7, .25 + .2 * Math.sin(t * 3), .7, 4 * mpp, STEP_COL.r); continue; }
      const r = 3.2 * mpp; put(K.dot, s.x, s.z, r, r, 1, .85, 4 * mpp, s.c);
    }
    for (const q of live) { const pad = 14 * mpp; put(q.k, q.x, q.z, q.sx, q.sz, q.t, 1, q.k === K.go ? Math.max(pad, 2.2 * q.sx) : pad + (q.k === K.pulse ? q.sx * .8 : 0), q.c); }
  }
  mg!.instanceCount = m; marks!.visible = m > 0;
  for (const a of aI) { a.needsUpdate = true; a.clearUpdateRanges?.(); a.addUpdateRange?.(0, m * a.itemSize); }
  return true;
}
