// How a found Ironhold gun sounds, family by family: its shot, its moving parts as they work (bolt, pump, slide, burst wheel) and each stage
// of its reload, each from the game's own sound kit (src/audio.ts kit: the recorded takes once they have loaded, and a breath of shaped
// noise before then). The maker changes them: Harrow lower and heavier, Tally higher and lighter, Deepwell duller (its muzzle cans) with a
// ring of brass on its fittings. Nobody has listened to these yet: they are put together from takes the other guns already use.
// Show only: called from src/loot/gunview.ts and src/loot/fire.ts in the player's own match, never on the server or in a headless run.
import { kit } from '../audio';
import type { IronFam } from './gunkit';

const { S, sub, swell, pure } = kit;
/** Each maker's pitch (rate on the takes), weight (the thump under a shot), and top (low pass on the shot: Deepwell's muzzle cans dull it). */
export const MAKER_VOICE = [{ rate: .9, weight: 1.35, top: 16000 }, { rate: 1.12, weight: .75, top: 16000 }, { rate: 1, weight: 1, top: 5200 }];
/** One family's voice: its shot (`low` rises from 0 to 1 over the last quarter of the magazine) and a step of its working or its reload. */
export interface IronVoice { fire(mk: number, low: number): void; step(name: string, mk: number): void }
const V = (mk: number) => MAKER_VOICE[mk] || MAKER_VOICE[0];
const ring = (mk: number, at: number) => { if (mk === 2) S('tink', .05, { at, rate: 1.4, jit: .1 }); };
const off = () => !kit.ready();

/** Every family's voice. No two share a function. */
export const IRON_SOUND: Record<IronFam, IronVoice> = {
  rifle: {
    fire(mk, low) { const v = V(mk); if (off()) { swell(.14, 2600, 500, .45, 0, .7, .04); sub(160, 60, .1, .2 * v.weight); return; } S('gun_rifle', .55, { rate: v.rate + low * .05, jit: .03, lp: v.top }); S('act_light', .12, { at: .03, rate: 1.1 * v.rate }); sub(120, 50, .08, .1 * v.weight); },
    step(n, mk) { const r = V(mk).rate; if (off()) { swell(.06, 1800, 1200, .2); return; }
      if (n === 'tilt') S('cloth', .12, { rate: r }); else if (n === 'out') { S('mag_out', .42, { rate: r }); S('cloth', .08, { at: .05 }); } else if (n === 'drop') { S('mag_out', .36, { rate: r * 1.05 }); S('plate', .16, { at: .32, rate: 1.3 }); }
      else if (n === 'in') S('cloth', .1, { rate: r * 1.1 }); else if (n === 'seat') { S('mag_in', .46, { rate: r }); S('latch', .3, { at: .02, rate: r }); ring(mk, .03); } else if (n === 'back') S('cloth', .08, { rate: r * 1.2 });
      else if (n === 'charge') { S('bolt', .5, { at: .1, rate: r }); S('act_light', .3, { at: .2, rate: r }); } else if (n === 'draw') { S('cloth', .16); S('act_light', .14, { at: .12, rate: r }); } else if (n === 'holster') S('cloth', .14, { rate: .9 });
      else if (n === 'inspect') { S('act_light', .16, { at: 2.05, rate: r * 1.15 }); S('cloth', .1, { at: .1 }); } else if (n === 'empty') { S('dry', .7, { rate: r }); S('act_light', .14, { at: .02 }); } },
  },
  burst: {
    fire(mk, low) { const v = V(mk); if (off()) { swell(.09, 3400, 900, .4, 0, .9, .03); sub(200, 80, .07, .16 * v.weight); return; } S('gun_rifle', .46, { rate: 1.12 * v.rate + low * .05, jit: .05, lp: v.top }); S('gun_pistol', .16, { rate: 1.3 * v.rate, jit: .04 }); S('act_light', .09, { at: .02, rate: 1.4 * v.rate }); },
    step(n, mk) { const r = V(mk).rate; if (off()) { swell(.05, 2600, 1800, .18); return; }
      if (n === 'safe') { S('ui_toggle', .4, { rate: .7 * r }); S('ratchet', .18, { at: .03, rate: 1.3 }); } else if (n === 'out') S('mag_out', .4, { rate: r * 1.08 }); else if (n === 'drop') { S('mag_out', .34, { rate: r * 1.1 }); S('plate', .14, { at: .36, rate: 1.45 }); }
      else if (n === 'in') S('cloth', .1, { rate: 1.2 }); else if (n === 'seat') { S('mag_in', .44, { rate: r * 1.08 }); S('lock_light', .3, { at: .03, rate: r }); ring(mk, .04); }
      else if (n === 'charge') { S('slide', .3, { at: .06, rate: 1.3 * r }); S('act_light', .3, { at: .16, rate: 1.2 * r }); } else if (n === 'set') { S('ratchet', .26, { rate: r }); S('ui_toggle', .3, { at: .08, rate: .8 * r }); }
      else if (n === 'wheel') S('ratchet', .2, { rate: 1.2 * r, jit: .08 }); else if (n === 'draw') { S('cloth', .14); S('ratchet', .14, { at: .12, rate: 1.3 }); } else if (n === 'holster') S('cloth', .12, { rate: .95 });
      else if (n === 'inspect') { for (let i = 0; i < 3; i++) S('ratchet', .14, { at: .9 + i * .45, rate: 1.2 * r }); } else if (n === 'empty') { S('dry', .66, { rate: 1.1 * r }); } },
  },
  scatter: {
    fire(mk) { const v = V(mk); if (off()) { swell(.32, 1400, 200, .8, 0, .5, .02); sub(130, 36, .24, .4 * v.weight); return; } S('gun_scatter', .78, { jit: .03, rate: v.rate, lp: v.top }); sub(100, 36, .2, .22 * v.weight); },
    step(n, mk) { const r = V(mk).rate; if (off()) { swell(.07, 1200, 700, .25); return; }
      if (n === 'pumpback') { S('slide', .34, { rate: r }); S('knock', .1, { at: .02, rate: 1.6 }); } else if (n === 'pumpfwd') { S('latch', .44, { rate: r }); S('lock', .16, { at: .01, rate: 1.3 * r }); }
      else if (n === 'open') { S('cloth', .12, { rate: .9 }); S('leather', .1, { at: .05 }); } else if (n === 'shell') { S('thunk', .3, { at: .2, rate: 1.4 * r, jit: .06 }); S('latch', .2, { at: .24, rate: 1.55, jit: .08 }); ring(mk, .26); }
      else if (n === 'rack') { S('slide', .36, { at: .06, rate: r }); S('latch', .46, { at: .15, rate: .92 * r }); } else if (n === 'close') S('cloth', .1, { rate: 1.1 });
      else if (n === 'draw') { S('leather', .16); S('slide', .2, { at: .05, rate: 1.2 * r }); } else if (n === 'holster') S('leather', .14, { rate: .9 });
      else if (n === 'inspect') { S('slide', .16, { at: 1.95, rate: 1.3 * r }); S('cloth', .12, { at: .1 }); } else if (n === 'empty') S('dry', .7, { rate: .85 * r }); },
  },
  long: {
    fire(mk) { const v = V(mk); if (off()) { swell(.5, 900, 120, .9, 0, .5, .02); sub(110, 28, .4, .45 * v.weight); return; } S('gun_sniper', .8, { jit: .02, rate: v.rate, lp: v.top }); S('crack', .2, { at: .01, rate: .8 * v.rate, lp: v.top }); sub(90, 28, .35, .3 * v.weight); },
    step(n, mk) { const r = V(mk).rate; if (off()) { swell(.09, 900, 500, .3); return; }
      if (n === 'boltup' || n === 'up') S('act_heavy', .42, { rate: r }); else if (n === 'boltback' || n === 'back') { S('bolt', .46, { rate: .88 * r }); S('slide', .14, { at: .03, rate: .8 }); }
      else if (n === 'boltfwd' || n === 'forward') { S('bolt', .42, { rate: .96 * r }); S('lock', .2, { at: .05, rate: r }); } else if (n === 'boltdown' || n === 'down') { S('lock', .4, { rate: .9 * r }); ring(mk, .02); }
      else if (n === 'rounds') { for (let i = 0; i < 3; i++) { S('tink', .1, { at: .1 + i * .36, rate: 1.1, jit: .08 }); S('thunk', .18, { at: .16 + i * .36, rate: 1.6 * r }); } }
      else if (n === 'clip') { S('cloth', .12); S('tink', .1, { at: .12, rate: .9 }); } else if (n === 'strip') { S('ratchet', .28, { at: .05, rate: .8 * r }); S('slide', .2, { at: .12, rate: 1.4 }); S('tink', .12, { at: .3, rate: 1.3 }); }
      else if (n === 'draw') { S('cloth', .18); S('leather', .12, { at: .1 }); } else if (n === 'holster') S('cloth', .16, { rate: .85 });
      else if (n === 'inspect') { S('act_heavy', .2, { at: 2.12, rate: 1.1 * r }); S('bolt', .16, { at: 2.3, rate: 1.2 * r }); } else if (n === 'empty') S('dry', .7, { rate: .8 * r }); },
  },
  pistol: {
    fire(mk, low) { const v = V(mk); if (off()) { swell(.08, 3600, 1200, .38, 0, 1.2, .03); pure(520 + low * 160, 180, .05, .05); return; } S('gun_pistol', .56, { rate: v.rate + low * .05, jit: .03, lp: v.top }); S('hammer', .16, { at: .005, rate: 1.6 * v.rate, jit: .06 }); S('act_light', .16, { at: .02, rate: 1.25 * v.rate }); },
    step(n, mk) { const r = V(mk).rate; if (off()) { swell(.05, 3000, 2000, .16); return; }
      if (n === 'out') S('mag_out', .36, { rate: 1.2 * r }); else if (n === 'drop') { S('mag_out', .32, { rate: 1.25 * r }); S('plate', .12, { at: .3, rate: 1.6 }); } else if (n === 'in') S('cloth', .08, { rate: 1.3 });
      else if (n === 'seat') { S('mag_in', .4, { rate: 1.2 * r }); S('knock', .14, { at: .02, rate: 1.5 }); ring(mk, .03); } else if (n === 'ready') S('lock_light', .26, { rate: 1.2 * r });
      else if (n === 'slide') { S('slide', .32, { at: .05, rate: 1.5 * r }); S('act_light', .3, { at: .14, rate: 1.3 * r }); S('hammer', .1, { at: .16, rate: 1.8 }); }
      else if (n === 'draw') { S('leather', .16, { rate: 1.1 }); S('lock_light', .1, { at: .12, rate: 1.4 }); } else if (n === 'holster') S('leather', .14, { rate: 1.2 });
      else if (n === 'inspect') { S('slide', .12, { at: 1.85, rate: 1.6 * r }); S('hammer', .08, { at: 2.1, rate: 1.7 }); } else if (n === 'empty') S('dry', .62, { rate: 1.25 * r }); },
  },
};
