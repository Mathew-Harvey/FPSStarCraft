// The sheet over ground the crew has not seen, from above (stage B). The old sheet (gfx.ts fogSheetMaterial) drew unknown ground as brown
// survey paper ruled with pencil, which from high up was busier than the yard itself. This one is near black with a clean edge, the way an
// action RPG leaves the dark: the same soft round brush and wandering edge, a 2 px ink line where the known ground stops, the pencil rules
// kept at a third of their strength up close and gone from high up, and ground seen before under a light cool veil (the toon shader takes its colour out, see gfx.ts uTopFog).
//
// Made only when the view from above first opens (Command.veil), never at import.
import * as THREE from 'three';
import { NOISE, FOG_SHEET, offDice } from '../gfx';

/** Shared by every sheet: how strong the pencil rules are (1 up close, 0 from a 40 m half-height up). Command.veil sets it. */
export const FOGSHEET = { rule: { value: 1 } };
/** The alpha the veil writes for ground seen before but not watched now (0 to 255), against 105 for the old sheet. */
export const SEEN_A = 70;   // the toon shader greys that ground too (gfx.ts, uTopFog), so the veil itself is light

const CACHE = new WeakMap<THREE.Texture, THREE.ShaderMaterial>();
/** Same use as fogSheetMaterial: `tex` holds the fog in alpha (0 seen now, SEEN_A seen before, 240 never), `n` is its width in cells. */
export function topFogMaterial(tex: THREE.Texture, n: number) {
  let m = CACHE.get(tex); if (m) return m;
  m = offDice(() => new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false,
    uniforms: { tMap: { value: tex }, uT: { value: 1 / n }, uDim: FOG_SHEET.dim, uRule: FOGSHEET.rule },
    vertexShader: 'varying vec2 vUv; varying vec2 vW; void main(){ vUv=uv; vW=(modelMatrix*vec4(position,1.)).xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform sampler2D tMap; uniform float uT,uDim,uRule; varying vec2 vUv; varying vec2 vW; ${NOISE}
      float at(vec2 u){ return texture2D(tMap,clamp(u,vec2(uT*.5),vec2(1.-uT*.5))).a; }
      float rule(float t,float wd){ float d=abs(fract(t)-.5), w=fwidth(t); return (1.-smoothstep(wd,wd+w*1.5,d))*(1.-smoothstep(.22,.5,w)); }
      void main(){
        // the soft brush, a cell and a half wide, with an edge that wanders a little
        vec2 w=vec2(vnoise(vW*.07),vnoise(vW*.07+19.))-.5; vec2 u=vUv+w*uT*1.4;
        float al=at(u)*.2;
        for(int i=0;i<8;i++){ float a=float(i)*.785398+.39; vec2 o=vec2(cos(a),sin(a))*uT*1.25; al+=at(u+o)*.1; }
        // never seen: from the veil of ground seen before (.49) up to the full dark (.94), a fall of about six metres
        float unk=smoothstep(.56,.9,al);
        float wob=vnoise(vW*.21)*1.6, h1=rule((vW.x+vW.y+wob)/2.6,.06), h2=rule((vW.x-vW.y*.82+wob*.7)/9.5,.035);
        float grain=vnoise(vW*.9)*.5+vnoise(vW*.045)*.5;
        vec3 dark=vec3(.105,.095,.125)*(.88+.24*grain);   // the post pass's curve takes this to about 12 of 255
        dark=mix(dark,vec3(.27,.2,.16)*.5,h1*.16*uRule); dark=mix(dark,vec3(.33,.25,.2)*.5,h2*.12*uRule);
        dark/=1.+1.4*uDim;
        // one ink line where the known ground stops, two pixels wide at any height
        float fe=max(fwidth(al),1e-4), ink=(1.-smoothstep(.6,1.4,abs(al-.74)/fe));
        vec3 seen=vec3(.09,.09,.14);
        vec3 col=mix(seen,dark,unk); col=mix(col,vec3(.02,.018,.03),ink*.9);
        float a=mix(clamp(al/.49,0.,1.)*${(SEEN_A / 255).toFixed(3)},.985,unk);
        gl_FragColor=vec4(col,max(a,ink*.9)); }` }));
  CACHE.set(tex, m); return m;
}
