// How a found Ironhold gun moves in the player's hands, family by family: draw, holster, idle sway, firing with its moving parts, reload in
// real stages, inspect, sprint and slide. Pure numbers: each function reads where the gun is in its cycle and writes where the gun, its
// moving parts and the left (and sometimes right) hand go, in gun space (src/loot/gunkit.ts). src/loot/gunview.ts lays them onto the meshes.
// No family shares a function with another. The reload plan is used by the rules too (src/loot/fire.ts), so the stages a player sees are
// the stages the gun's reload time is made of, maker and tricks included.
import type { IronFam, Group, Anchors, V3 } from './gunkit';

/** An offset: position x, y, z then turn x, y, z (radians), added on top of the part's rest. */
export type T6 = [number, number, number, number, number, number];
export interface ReloadNow { stage: string; k: number; i: number; n: number; empty: boolean; t: number }
export interface AnimIn {
  /** seconds on the drawn clock */ t: number;
  /** seconds since the last round went (large when none), and the gun's time from one pull to the next */ fire: number; cycle: number;
  /** rounds fired, bursts fired, and which round of a burst the last one was (0, 1, 2) */ shots: number; bursts: number; burstI: number;
  /** the reload under way, or null */ reload: ReloadNow | null;
  /** 1 at the start of a draw falling to 0 when the gun is up; 0 to 1 as a gun goes away */ draw: number; holster: number;
  /** seconds into an inspect, or -1 */ inspect: number;
  /** 0 to 1: sprinting, sliding, aimed, walking */ sprint: number; slide: number; ads: number; move: number;
  /** the magazine is empty (the slide or bolt stays back) */ empty: boolean;
}
export interface AnimOut {
  rig: T6; parts: Partial<Record<Group, T6>>;
  /** where the left hand and the right hand are, in gun space, and how far the left hand is closed on something (0 open, 1 gripping) */ left: V3; right: V3;
  /** the magazine group's offset (from its rest) and whether it shows; the spare in the hand */ magShow: boolean;
  /** one shell or round in the left hand (scattergun shells, long rifle rounds), a stripper clip, in gun space; null when not in hand */ shell: T6 | null; clip: T6 | null;
}
export interface FamilyAnim {
  idle(i: AnimIn, o: AnimOut, a: Anchors): void; draw(i: AnimIn, o: AnimOut, a: Anchors): void; holster(i: AnimIn, o: AnimOut, a: Anchors): void;
  fire(i: AnimIn, o: AnimOut, a: Anchors): void; reload(i: AnimIn, o: AnimOut, a: Anchors): void; inspect(i: AnimIn, o: AnimOut, a: Anchors): void;
  sprint(i: AnimIn, o: AnimOut, a: Anchors): void; slide(i: AnimIn, o: AnimOut, a: Anchors): void;
}

// ---------------------------------------------------------------- helpers
const cl = (x: number) => x < 0 ? 0 : x > 1 ? 1 : x;
const ease = (x: number) => { x = cl(x); return x * x * (3 - 2 * x); };
/** 0 before a, rising to 1 at b. */
const ramp = (x: number, a: number, b: number) => ease((x - a) / (b - a));
/** Up from 0 to 1 between a and b and back to 0 between c and d. */
const hump = (x: number, a: number, b: number, c: number, d: number) => ramp(x, a, b) * (1 - ramp(x, c, d));
const add6 = (o: T6, p: number[], k = 1) => { for (let i = 0; i < 6; i++) o[i] += (p[i] || 0) * k; };
const part = (o: AnimOut, g: Group): T6 => o.parts[g] || (o.parts[g] = [0, 0, 0, 0, 0, 0]);
const mix = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const plus = (a: V3, b: number[]): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/** Where a hand goes to fetch something: down off the bottom of the view. */
const POCKET: V3 = [-.12, -.5, .12];
/** The magazine group's offset so that its well end sits at `p` (gun space). */
const magAt = (o: AnimOut, a: Anchors, p: V3, r: number[] = []) => { const m = part(o, 'mag'); m[0] = p[0] - a.well[0]; m[1] = p[1] - a.well[1]; m[2] = p[2] - a.well[2]; m[3] = r[0] || 0; m[4] = r[1] || 0; m[5] = r[2] || 0; };
/** A magazine pulled out of the well by the left hand, down and away (k 0 seated to 1 in the pocket). */
const magOut = (o: AnimOut, a: Anchors, k: number, along: V3 = [0, -1, .12]) => { const p = plus(a.well, [along[0] * k * .12, along[1] * k * .12, along[2] * k * .12]), q = mix(p, POCKET, ramp(k, .45, 1)); magAt(o, a, q, [ramp(k, .3, 1) * .6, 0, 0]); o.left = plus(q, [-.01, -.04, .02]); };
/** A magazine brought up from the pocket and pushed into the well (k 0 in the pocket to 1 seated). */
const magIn = (o: AnimOut, a: Anchors, k: number, along: V3 = [0, -1, .12]) => { const near = plus(a.well, [along[0] * .08, along[1] * .08, along[2] * .08]), q = k < .7 ? mix(POCKET, near, ease(k / .7)) : mix(near, a.well, ease((k - .7) / .3)); magAt(o, a, q, [(1 - ramp(k, 0, .7)) * .6, 0, 0]); o.left = plus(q, [-.01, -.04, .02]); };
/** A magazine let go: it falls out of the well under its own weight for `s` seconds. */
const magDrop = (o: AnimOut, a: Anchors, s: number, along: V3 = [0, -1, .1]) => { const d = 4.9 * s * s + .4 * s; magAt(o, a, plus(a.well, [along[0] * d, along[1] * d, along[2] * d]), [s * 3, 0, s * 1.5]); if (s > .35) o.magShow = false; };

// ---------------------------------------------------------------- the reload plans
/** One stage of a reload: its name and its length in seconds. */
export interface Stage { name: string; t: number }
/** Each family's reload stages as shares of the reload time, for a reload with rounds still in (tactical) and an empty one. Each list adds
 *  up to 1. The scattergun's are the opening and closing shares; its shells take the rest, one each. */
export const RELOAD: Record<IronFam, { tac: [string, number][]; empty: [string, number][] }> = {
  rifle: { tac: [['tilt', .14], ['out', .2], ['in', .3], ['seat', .16], ['back', .2]], empty: [['tilt', .12], ['drop', .14], ['in', .3], ['seat', .14], ['charge', .3]] },
  burst: { tac: [['safe', .12], ['out', .22], ['in', .32], ['seat', .14], ['set', .2]], empty: [['safe', .1], ['drop', .16], ['in', .3], ['seat', .12], ['charge', .2], ['set', .12]] },
  scatter: { tac: [['open', .12], ['close', .08]], empty: [['open', .12], ['rack', .16]] },
  long: { tac: [['up', .12], ['back', .12], ['rounds', .46], ['forward', .15], ['down', .15]], empty: [['up', .1], ['back', .12], ['clip', .2], ['strip', .28], ['forward', .15], ['down', .15]] },
  pistol: { tac: [['out', .24], ['in', .36], ['seat', .2], ['ready', .2]], empty: [['drop', .2], ['in', .34], ['seat', .16], ['slide', .3]] },
};
/** The scattergun's shells take this share of an empty reload, one mag's worth: each shell is reload x SHELL_SHARE / mag seconds. */
export const SHELL_SHARE = .72;
/** The stages of one reload of a gun with `mag` rounds, `reload` seconds for an empty one, starting with `ammo` in. An empty reload adds up to
 *  `reload` exactly; a part-empty one too, except the scattergun's, which loads only the shells it needs (each one takes the same time). */
export function reloadPlan(fam: IronFam, reload: number, mag: number, ammo: number): Stage[] {
  const empty = ammo <= 0, R = RELOAD[fam], list = empty ? R.empty : R.tac;
  if (fam !== 'scatter') return list.map(([name, k]) => ({ name, t: reload * k }));
  const n = Math.max(1, mag - Math.max(0, ammo)), per = reload * SHELL_SHARE / Math.max(1, mag), out: Stage[] = [{ name: list[0][0], t: reload * list[0][1] }];
  for (let i = 0; i < n; i++) out.push({ name: 'shell', t: per });
  out.push({ name: list[1][0], t: reload * list[1][1] }); return out;
}
/** Where a reload is after `el` seconds of its plan: the stage, how far through it (0 to 1), its number, and how many stages there are. */
export function stageAt(plan: Stage[], el: number, empty: boolean): ReloadNow | null {
  let t = 0; for (let i = 0; i < plan.length; i++) { const s = plan[i]; if (el < t + s.t || i === plan.length - 1) return { stage: s.name, k: cl((el - t) / Math.max(1e-4, s.t)), i, n: plan.length, empty, t: s.t }; t += s.t; }
  return null;
}

// ---------------------------------------------------------------- the rifle
const rifle: FamilyAnim = {
  idle(i, o) { const b = Math.sin(i.t * 1.6) * .0022, s = Math.sin(i.t * .8 + 1) * .0018; add6(o.rig, [s, b, 0, b * 1.2, s * .8, 0]); },
  draw(i, o) { const k = ease(i.draw); add6(o.rig, [.08 * k, -.12 * k, .05 * k, -.5 * k, -.35 * k, -.6 * k]); o.left = mix(o.left, POCKET, ramp(i.draw, .35, .8)); },
  holster(i, o) { const k = ease(i.holster); add6(o.rig, [.1 * k, -.2 * k, .08 * k, -.7 * k, -.2 * k, -.8 * k]); o.left = mix(o.left, POCKET, ramp(i.holster, 0, .5)); },
  fire(i, o) {
    // the bolt and its charging handle run back and home in the first half of the gap between shots; held back on an empty magazine
    const k = i.fire / Math.max(.03, i.cycle), back = i.empty && i.fire < 9 ? 1 : hump(k, 0, .12, .25, .55);
    part(o, 'bolt')[2] += .045 * back; part(o, 'charge')[2] += .05 * back * (i.empty ? 1 : .4);
    add6(o.rig, [0, 0, .012, .02, 0, .015 * Math.sin(i.shots * 2.3)], hump(k, 0, .05, .1, .6));
  },
  reload(i, o, a) {
    const r = i.reload!, k = r.k;
    // the gun turns over a little to the left so the well faces the left hand; and back up at the end
    const roll = r.stage === 'tilt' ? ramp(k, 0, 1) : r.stage === 'back' || r.stage === 'charge' ? 1 - ramp(k, .2, 1) : 1; add6(o.rig, [-.07, .1, -.05, .14, .22, -.5], roll);
    if (r.stage === 'tilt') { o.left = mix(a.fore, plus(a.well, [-.02, -.06, .02]), ramp(k, .2, 1)); }
    else if (r.stage === 'out') magOut(o, a, k, [0, -1, .15]);
    else if (r.stage === 'drop') { magDrop(o, a, k * r.t, [0, -1, .15]); o.left = mix(plus(a.well, [-.02, -.06, .02]), POCKET, ramp(k, .1, 1)); }
    else if (r.stage === 'in') magIn(o, a, k, [0, -1, .15]);
    else if (r.stage === 'seat') { magAt(o, a, plus(a.well, [0, .012 * (1 - ramp(k, 0, .4)), 0])); o.left = plus(a.well, [-.01, -.07 + .03 * hump(k, 0, .3, .4, .8), .02]); add6(o.rig, [0, .015, 0, -.05, 0, 0], hump(k, .2, .35, .4, .8)); }
    else if (r.stage === 'back') { o.left = mix(plus(a.well, [-.01, -.07, .02]), a.fore, ramp(k, 0, .8)); }
    else if (r.stage === 'charge') { const pull = hump(k, .15, .4, .5, .62); o.left = mix(mix(plus(a.well, [-.01, -.07, .02]), plus(a.work, [.02, .01, .04]), ramp(k, 0, .15)), a.fore, ramp(k, .62, 1)); o.left[2] += .05 * pull; part(o, 'charge')[2] += .05 * pull; part(o, 'bolt')[2] += .045 * pull; }
  },
  inspect(i, o) {
    const t = i.inspect, k = ramp(t, 0, .5) * (1 - ramp(t, 2.7, 3.2)), turn = ramp(t, 1.2, 1.8);
    add6(o.rig, [-.08 + .02 * turn, .06, .06, .1, .9 - 1.6 * turn, .5 - .9 * turn], k);
    const chk = hump(t, 2, 2.2, 2.4, 2.6); part(o, 'charge')[2] += .025 * chk; part(o, 'bolt')[2] += .02 * chk;
  },
  sprint(i, o) { add6(o.rig, [-.04, -.04, .03, -.35, .55, .4], i.sprint); },
  slide(i, o) { add6(o.rig, [-.05, -.03, 0, -.1, .1, -.55], i.slide); },
};
// ---------------------------------------------------------------- the burst rifle
const burst: FamilyAnim = {
  idle(i, o) { const b = Math.sin(i.t * 1.3) * .0026, s = Math.cos(i.t * .6) * .0016; add6(o.rig, [s, b, 0, b, 0, s * 1.5]); },
  draw(i, o) { const k = ease(i.draw); add6(o.rig, [-.06 * k, -.14 * k, .04 * k, -.3 * k, .3 * k, .5 * k]); part(o, 'selector')[3] += (ramp(i.draw, .1, .2) - ramp(i.draw, .28, .4)) * -.6;   /* the thumb flicks the selector off and back */ o.left = mix(o.left, POCKET, ramp(i.draw, .4, .8)); },
  holster(i, o) { const k = ease(i.holster); add6(o.rig, [-.1 * k, -.18 * k, .06 * k, -.6 * k, .4 * k, .7 * k]); o.left = mix(o.left, POCKET, ramp(i.holster, 0, .4)); },
  fire(i, o) {
    // each round of a burst works the bolt; the wheel turns a third when a burst ends; the third round kicks hardest
    const k = i.fire / .07, back = i.empty && i.fire < 9 ? 1 : hump(k, 0, .2, .35, .9);
    part(o, 'bolt')[2] += .04 * back; part(o, 'charge')[2] += i.empty ? .04 : 0;
    part(o, 'selector')[3] += -(i.bursts + ramp(i.fire, .18, .32)) * Math.PI * 2 / 3;
    add6(o.rig, [0, 0, .01 * (1 + i.burstI * .5), .015 * (1 + i.burstI), 0, 0], hump(i.fire, 0, .02, .05, .2));
  },
  reload(i, o, a) {
    const r = i.reload!, k = r.k;
    // the burst wheel goes to safe first (the left thumb), then the long magazine comes straight down and out
    const tilt = r.stage === 'safe' ? ramp(k, 0, 1) : r.stage === 'set' ? 1 - ramp(k, .3, 1) : 1; add6(o.rig, [-.03, .09, -.04, .25, .15, -.4], tilt);
    const sel = part(o, 'selector'); sel[3] += r.stage === 'safe' ? ramp(k, .4, .8) * .9 : r.stage === 'set' ? .9 * (1 - ramp(k, .1, .5)) : .9;
    if (r.stage === 'safe') o.left = mix(a.fore, plus(a.work, [-.02, -.02, 0]), hump(k, 0, .35, .8, 1));
    else if (r.stage === 'out') magOut(o, a, k, [0, -1, .03]);
    else if (r.stage === 'drop') { magDrop(o, a, k * r.t, [0, -1, .03]); o.left = mix(a.fore, POCKET, ramp(k, 0, .8)); }
    else if (r.stage === 'in') magIn(o, a, k, [0, -1, .03]);
    else if (r.stage === 'seat') { o.left = plus(a.well, [-.01, -.1 + .04 * hump(k, 0, .3, .5, 1), .02]); add6(o.rig, [0, .02, 0, -.06, 0, 0], hump(k, .2, .3, .4, .8)); }
    else if (r.stage === 'charge') { const p = hump(k, .1, .4, .5, .7); part(o, 'charge')[2] += .06 * p; part(o, 'bolt')[2] += .04 * p; o.left = mix(plus(a.well, [-.01, -.1, .02]), [0, .1, .14], hump(k, 0, .25, .7, 1)); o.left[2] += .06 * p; }
    else if (r.stage === 'set') o.left = mix(plus(a.work, [-.02, -.02, 0]), a.fore, ramp(k, .3, 1));
  },
  inspect(i, o) {
    const t = i.inspect, k = ramp(t, 0, .4) * (1 - ramp(t, 2.8, 3.2));
    add6(o.rig, [.02, .05, .05, .15, -.4, -.9], k); part(o, 'selector')[3] += -ramp(t, .8, 2.2) * Math.PI * 2;
    o.left = mix(o.left, [-.06, -.0, .07], hump(t, .5, .8, 2.2, 2.5));
  },
  sprint(i, o) { add6(o.rig, [0, -.06, .04, -.75, .2, .2], i.sprint); },
  slide(i, o) { add6(o.rig, [.03, -.04, 0, -.05, -.15, .5], i.slide); },
};
// ---------------------------------------------------------------- the scattergun
const scatter: FamilyAnim = {
  idle(i, o) { const b = Math.sin(i.t * 1.1) * .003; add6(o.rig, [0, b, 0, b * 1.6, Math.sin(i.t * .5) * .002, 0]); },
  draw(i, o, a) { const k = ease(i.draw); add6(o.rig, [.02 * k, -.16 * k, .06 * k, .45 * k, 0, -.25 * k]); const pump = hump(i.draw, 0, .1, .15, .3); part(o, 'pump')[2] += .05 * pump; o.left = plus(a.fore, [0, 0, .05 * pump]); },
  holster(i, o) { const k = ease(i.holster); add6(o.rig, [.04 * k, -.1 * k, .1 * k, .9 * k, -.2 * k, -.3 * k]); },
  fire(i, o, a) {
    // the pump racks back and forward each shot, the left hand riding it, and the spent shell comes out as it goes back
    const k = i.fire / Math.max(.2, i.cycle), rack = hump(k, .16, .36, .46, .7), up = hump(k, 0, .04, .1, .5);
    part(o, 'pump')[2] += .095 * rack; part(o, 'bolt')[2] += .06 * rack; o.left = plus(a.fore, [0, 0, .095 * rack]);
    add6(o.rig, [0, .01, .03, .16, 0, .02], up); add6(o.rig, [0, -.005, 0, -.03, 0, .06], rack);
  },
  reload(i, o, a) {
    const r = i.reload!, k = r.k;
    // the gun rolls over to show the loading gate, shells are pushed in one by one, then it rolls back (and racks if it was empty)
    const roll = r.stage === 'open' ? ramp(k, 0, 1) : r.stage === 'rack' || r.stage === 'close' ? 1 - ramp(k, 0, .6) : 1; add6(o.rig, [-.07, .1, -.05, .28, .2, -.7], roll);
    const gate = part(o, 'gate');
    if (r.stage === 'open') o.left = mix(a.fore, POCKET, ramp(k, .3, 1));
    else if (r.stage === 'shell') {
      // up from the pocket with a shell, in at the gate (it swings up), thumbed home, back for the next
      const fetch = ramp(k, 0, .45), push = ramp(k, .45, .75), back = ramp(k, .78, 1), at = plus(a.well, [0, -.05, .02]);
      const p = k < .45 ? mix(POCKET, at, fetch) : k < .78 ? mix(at, plus(a.well, [0, -.005, -.05]), push) : mix(plus(a.well, [0, -.005, -.05]), POCKET, back);
      o.left = plus(p, [-.012, -.035, .03]); gate[3] += -.9 * hump(k, .4, .5, .72, .8);
      if (k < .76) o.shell = [p[0], p[1], p[2], .5, 0, 0];
    } else if (r.stage === 'rack') { const p = hump(k, .25, .45, .55, .8); o.left = mix(POCKET, a.fore, ramp(k, 0, .25)); o.left[2] += .095 * p; part(o, 'pump')[2] += .095 * p; part(o, 'bolt')[2] += .06 * p; }
    else if (r.stage === 'close') o.left = mix(POCKET, a.fore, ramp(k, 0, 1));
  },
  inspect(i, o, a) {
    const t = i.inspect, k = ramp(t, 0, .5) * (1 - ramp(t, 2.6, 3.1));
    add6(o.rig, [-.04, .05, .04, .25, .7, .9], k * (1 - ramp(t, 1.3, 1.8))); add6(o.rig, [0, .08, .08, .5, -.4, -.2], ramp(t, 1.3, 1.8) * k);
    const p = hump(t, 1.9, 2.1, 2.2, 2.4) * .5; part(o, 'pump')[2] += .095 * p; o.left = plus(a.fore, [0, 0, .095 * p]);
  },
  sprint(i, o) { add6(o.rig, [-.06, .04, .06, .8, .35, .5], i.sprint); },
  slide(i, o) { add6(o.rig, [-.04, -.03, 0, .2, .2, -.4], i.slide); },
};
// ---------------------------------------------------------------- the long rifle
const BOLT_UP = -1.15, BOLT_BACK = .1;
/** The bolt's turn and travel: up (0 to 1), back (0 to 1). */
const bolt = (o: AnimOut, up: number, back: number) => { const b = part(o, 'bolt'); b[5] += BOLT_UP * up; b[2] += BOLT_BACK * back; };
const long: FamilyAnim = {
  idle(i, o) { const br = Math.sin(i.t * .9) * .004 * (1 - i.ads * .7), s = Math.sin(i.t * .45 + 2) * .002; add6(o.rig, [s, br, 0, br * .8, s * .5, 0]); },
  draw(i, o) { const k = ease(i.draw); add6(o.rig, [-.1 * k, -.15 * k, .1 * k, -.2 * k, .6 * k, .3 * k]); o.left = mix(o.left, POCKET, ramp(i.draw, .3, .7)); },
  holster(i, o) { const k = ease(i.holster); add6(o.rig, [.12 * k, -.15 * k, .12 * k, -.3 * k, -.7 * k, -.4 * k]); },
  fire(i, o, a) {
    // a big kick, then the right hand leaves the grip and works the bolt: up, back (out comes the case), forward, down, and back to the grip
    const k = i.fire / Math.max(.4, i.cycle), kick = hump(i.fire, 0, .03, .08, .45);
    add6(o.rig, [0, .015, .06, .12, 0, .02], kick);
    if (i.empty && i.fire < 9) { bolt(o, 0, 0); return; }
    const up = ramp(k, .3, .4) * (1 - ramp(k, .68, .78)), back = ramp(k, .42, .52) * (1 - ramp(k, .56, .66)), reach = hump(k, .22, .3, .8, .9);
    bolt(o, up, back); o.right = mix(a.grip, plus(a.work, [.01, -.005, BOLT_BACK * back]), reach); o.right[1] += .02 * up;
    add6(o.rig, [.01, 0, 0, .04, -.08, -.1], reach);
  },
  reload(i, o, a) {
    const r = i.reload!, k = r.k, s = r.stage;
    // the gun rolls a little right so the open action faces up; the bolt is opened, rounds go in from the top, the bolt closes
    const roll = s === 'up' ? ramp(k, 0, .6) : s === 'down' ? 1 - ramp(k, .3, 1) : 1; add6(o.rig, [-.04, .08, -.04, .2, .12, .35], roll);
    const opened = s === 'up' ? [ramp(k, .3, 1), 0] : s === 'back' ? [1, ramp(k, 0, .8)] : s === 'forward' ? [1, 1 - ramp(k, .2, .9)] : s === 'down' ? [1 - ramp(k, 0, .6), 0] : [1, 1];
    bolt(o, opened[0], opened[1]);
    if (s === 'up' || s === 'back' || s === 'forward' || s === 'down') { o.right = mix(a.grip, plus(a.work, [.01, -.005, BOLT_BACK * opened[1]]), s === 'down' ? 1 - ramp(k, .5, 1) : s === 'up' ? ramp(k, 0, .4) : 1); o.left = mix(a.fore, plus(a.fore, [0, -.02, .05]), .5); }
    else o.right = plus(a.work, [.01, -.005, BOLT_BACK]);
    const top = plus(a.well, [0, .04, .03]);
    if (s === 'rounds') {
      // three rounds pressed in one by one with the thumb
      const n = 3, f = k * n, j = Math.floor(Math.min(n - .001, f)), q = f - j, at = plus(top, [0, .02, -.01 + j * .012]);
      const p = q < .5 ? mix(POCKET, at, ease(q / .5)) : mix(at, plus(at, [0, -.04, 0]), ease((q - .5) / .3)); o.left = plus(p, [-.02, -.03, .02]); if (q < .8) o.shell = [p[0], p[1], p[2], 0, 0, 0];
    } else if (s === 'clip') { const p = mix(POCKET, plus(top, [0, .05, 0]), ease(k)); o.clip = [p[0], p[1], p[2], 0, 0, 0]; o.left = plus(p, [-.02, -.01, .015]); }
    else if (s === 'strip') { const p = plus(top, [0, .05, 0]), dn = ramp(k, .1, .7); o.clip = k < .85 ? [p[0], p[1], p[2], 0, 0, 0] : null; o.left = plus(p, [-.005, .035 - .06 * dn, .0]); if (o.clip) o.clip[1] -= .004 * dn; }
    else if (s === 'forward' || s === 'down') o.left = mix(POCKET, a.fore, ramp(k, 0, 1));
  },
  inspect(i, o) {
    const t = i.inspect, k = ramp(t, 0, .6) * (1 - ramp(t, 2.8, 3.4));
    add6(o.rig, [-.1, .1, .02, .3, .5, .2], k * (1 - ramp(t, 1.5, 2))); add6(o.rig, [.05, .02, .04, .05, -.6, -.4], ramp(t, 1.5, 2) * k);
    bolt(o, hump(t, 2.1, 2.3, 2.5, 2.7) * .8, hump(t, 2.3, 2.4, 2.45, 2.55) * .3);
  },
  sprint(i, o) { add6(o.rig, [-.08, -.05, .06, -.2, .85, .6], i.sprint); },
  slide(i, o) { add6(o.rig, [-.03, -.05, .02, -.05, .3, -.35], i.slide); },
};
// ---------------------------------------------------------------- the rivet pistol
const pistol: FamilyAnim = {
  idle(i, o) { const tr = Math.sin(i.t * 2.7) * .0012 + Math.sin(i.t * 4.3) * .0006, b = Math.sin(i.t * 1.5) * .002; add6(o.rig, [tr, b, 0, b * 1.3 + tr, 0, tr * 2]); },
  draw(i, o) { const k = ease(i.draw); add6(o.rig, [.05 * k, -.18 * k, .1 * k, -1.2 * k, 0, -.3 * k]); },
  holster(i, o) { const k = ease(i.holster); add6(o.rig, [.08 * k, -.22 * k, .1 * k, -1.4 * k, .2 * k, 0]); },
  fire(i, o) {
    // the slide snaps back and home, cocking the hammer, and the muzzle flips up; an empty magazine leaves the slide back
    const k = i.fire / Math.max(.05, i.cycle), back = i.empty && i.fire < 9 ? 1 : hump(i.fire, 0, .025, .045, .1);
    part(o, 'slide')[2] += .035 * back; part(o, 'hammer')[3] += .7 * back + .25 * (1 - ramp(k, .2, .9));
    add6(o.rig, [0, .01, .015, .2, 0, .03 * Math.sin(i.shots * 1.7)], hump(i.fire, 0, .02, .05, .3));
  },
  reload(i, o, a) {
    const r = i.reload!, k = r.k;
    // the pistol tips toward the left hand; the magazine comes out of the bottom of the grip and a full one is slapped in
    const tip = r.stage === 'out' || r.stage === 'drop' ? ramp(k, 0, .4) : r.stage === 'ready' || r.stage === 'slide' ? 1 - ramp(k, .5, 1) : 1; add6(o.rig, [-.06, .1, -.06, .35, .25, -.5], tip);
    if (r.stage === 'out') magOut(o, a, k, [0, -1, .2]);
    else if (r.stage === 'drop') { magDrop(o, a, k * r.t, [0, -1, .25]); o.left = mix(o.left, POCKET, ramp(k, 0, .7)); }
    else if (r.stage === 'in') magIn(o, a, k, [0, -1, .2]);
    else if (r.stage === 'seat') { o.left = plus(a.well, [-.01, -.07 + .04 * hump(k, 0, .25, .35, .7), .02]); add6(o.rig, [0, .02, 0, -.08, 0, 0], hump(k, .2, .3, .35, .7)); }
    else if (r.stage === 'ready') o.left = mix(plus(a.well, [-.01, -.07, .02]), a.fore, ramp(k, .2, 1));
    else if (r.stage === 'slide') { const p = hump(k, .2, .45, .55, .65); o.left = mix(mix(plus(a.well, [-.01, -.07, .02]), plus(a.work, [0, .02, .03]), ramp(k, 0, .2)), a.fore, ramp(k, .7, 1)); o.left[2] += .035 * p; part(o, 'slide')[2] += .035 * (k < .55 ? 1 : 1 - ramp(k, .55, .62)); }
  },
  inspect(i, o) {
    const t = i.inspect, k = ramp(t, 0, .35) * (1 - ramp(t, 2.6, 3));
    add6(o.rig, [-.05, .06, .05, .2, .3, 1.4], k * (1 - ramp(t, 1.2, 1.6))); add6(o.rig, [-.03, .06, .05, .1, -.6, -.3], ramp(t, 1.2, 1.6) * k);
    part(o, 'slide')[2] += .015 * hump(t, 1.8, 2, 2.2, 2.4);
  },
  sprint(i, o) { add6(o.rig, [.02, -.1, .08, -1.1, .2, .2], i.sprint); },
  slide(i, o) { add6(o.rig, [-.02, -.04, .02, -.3, 0, -.6], i.slide); },
};
/** Every family's animations. */
export const ANIM: Record<IronFam, FamilyAnim> = { rifle, burst, scatter, long, pistol };
/** A blank pose to write into: the hands where they rest, every part at rest. */
export function restPose(a: Anchors): AnimOut { return { rig: [0, 0, 0, 0, 0, 0], parts: {}, left: [...a.fore] as V3, right: [...a.grip] as V3, magShow: true, shell: null, clip: null }; }
/** Seconds an inspect lasts, by family. */
export const INSPECT_T: Record<IronFam, number> = { rifle: 3.2, burst: 3.2, scatter: 3.1, long: 3.4, pistol: 3 };
/** The whole pose for one frame: rest, idle, then whatever the gun is doing. */
export function poseOf(fam: IronFam, i: AnimIn, a: Anchors, o: AnimOut = restPose(a)): AnimOut {
  const A = ANIM[fam]; A.idle(i, o, a);
  if (i.holster > 0) A.holster(i, o, a); else if (i.draw > 0) A.draw(i, o, a);
  if (i.reload) A.reload(i, o, a); else { A.fire(i, o, a); if (i.inspect >= 0) A.inspect(i, o, a); }
  if (i.sprint > 0) A.sprint(i, o, a); if (i.slide > 0) A.slide(i, o, a);
  return o;
}
