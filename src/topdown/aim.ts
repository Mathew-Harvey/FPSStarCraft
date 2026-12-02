// Aiming from above (stage F of strategy-arpg/gap-round1.md). While an aimed ability waits for a click:
//   - its reach: a dashed cyan ring of `range` metres round the nearest picked caster that is ready;
//   - an area ability: a disc of `radius` metres at the cursor, inked rim and light hatching, cyan when the click would work and red
//     when not (out of reach, or whyNot says no);
//   - a point ability: a 1.2 m cross; a body ability: a ticked snap ring on the body under the cursor it may take (red cross otherwise);
//   - a thin line from the caster to the cursor, cut at the reach;
//   - on the cast the shape flashes white for .12 s.
// Attack-move shows a red cross at the cursor (a ticked ring on a foe under it), move a green one, patrol two marks and a line.
// The shapes go on top of the fog sheet, so an aim into the dark still reads.
import type { Game } from '../game';
import { UNIT, Unit } from '../data';
import { abilityOf, whyNot } from '../core/ability';
import { casters } from '../card';
import { V3 } from '../gfx';
import { Marks, MK, makeMarks, rgb } from './marks';
import { SW, PREF } from './prefs';

export const AIM = { cross: 1.2, flashT: .12, y: .5, lineA: .75 };
const CYAN = rgb(0x7ef0ff), RED = rgb(0xff4b3a), GRN = rgb(0x8be04e), WHITE = [1, 1, 1];
const P = V3();
let M: Marks | null = null;
/** The last shape drawn, kept for the white flash when it is cast. */
let last: { k: MK; x: number; z: number; r: number; ok: boolean } | null = null, flash: { k: MK; x: number; z: number; r: number; t: number } | null = null;

/** The caster that would go for a click at x, z: the nearest picked body of the kind that is ready, ignoring the aim itself. */
function casterFor(g: Game, kind: string, key: string, x: number, z: number): Unit | null {
  const a = abilityOf(kind, key); if (!a) return null; const { ready } = casters(g, [...g.cmd.sel], kind as any, a);
  let best: Unit | null = null, bd = 1e9; for (const u of ready) { const d = Math.hypot(u.pos.x - x, u.pos.z - z); if (d < bd) { bd = d; best = u; } } return best;
}

/** Draws the aiming shapes for this frame (from Command.show), or hides them. */
export function aim(g: Game, on: boolean, dt: number) {
  const C = g.cmd, A = C.aim;
  if (!on || C.map || !SW.aim) { M?.hide(); last = null; return; }
  const want = !!A && (A.k === 'ab' || A.k === 'attack' || A.k === 'move' || A.k === 'patrol');
  if (!want && !flash) { M?.hide(); last = null; return; }
  if (!M) M = makeMarks(g.scene, 64, 42, false);
  const mpp = 2 * C.h / g.hud.H, y = AIM.y; M.begin(mpp * 8); last = null;
  if (want && C.ground(C.cx, C.cy, P) && !C.overHud()) {
    const x = P.x, z = P.z;
    if (A!.k === 'ab') {
      const a = abilityOf(A!.kind, A!.key);
      if (a) {
        const u = casterFor(g, A!.kind, A!.key, x, z), hot = a.target === 'body' ? pick(g, a.who ?? 'foe') : null;
        const t = { x: hot ? hot.pos.x : x, z: hot ? hot.pos.z : z, id: hot?.id };
        const ok = !!u && !whyNot(g, u, A!.key, t);
        if (u && a.range > 0 && a.range < 900) {
          M.add(MK.Dash, u.pos.x, y, u.pos.z, a.range, a.range, 0, 0, CYAN, .9);
          // the line from the caster toward the cursor, cut at the reach
          const dx = t.x - u.pos.x, dz = t.z - u.pos.z, d = Math.hypot(dx, dz), r0 = UNIT[u.kind].rad * 1.4, L = Math.min(d, a.range);
          if (d > r0 + .5) M.line(u.pos.x + dx / d * r0, u.pos.z + dz / d * r0, u.pos.x + dx / d * L, u.pos.z + dz / d * L, y, ok ? CYAN : RED, AIM.lineA);
        }
        const col = ok ? CYAN : RED;
        if (a.target === 'area') { const r = a.radius || 2; M.add(MK.Disc, x, y, z, r, r, 0, 0, col, ok ? .95 : .9); last = { k: MK.Disc, x, z, r, ok }; }
        else if (a.target === 'body' && hot) { const r = UNIT[hot.kind].rad * 1.35 * 1.15 + mpp * 3; M.add(MK.Tick, hot.pos.x, y, hot.pos.z, r, r, Math.PI / 4, 0, col); last = { k: MK.Tick, x: hot.pos.x, z: hot.pos.z, r, ok }; }
        else { const r = AIM.cross; M.add(MK.Cross, x, y, z, r, r, 0, 0, a.target === 'body' ? RED : col); last = { k: MK.Cross, x, z, r, ok: ok && a.target !== 'body' }; }
      }
    } else if (A!.k === 'attack') {
      const foe = C.hotFoe;
      if (foe) { const r = UNIT[foe.kind].rad * 1.35 * 1.15 + mpp * 3; M.add(MK.Tick, foe.pos.x, y, foe.pos.z, r, r, Math.PI / 4, 0, RED); }
      else M.add(MK.Cross, x, y, z, AIM.cross, AIM.cross, 0, 0, RED);
    } else if (A!.k === 'move') M.add(MK.Cross, x, y, z, AIM.cross, AIM.cross, 0, 0, GRN);
    else if (A!.k === 'patrol') {
      let cx = 0, cz = 0, n = 0; for (const u of C.sel) { cx += u.pos.x; cz += u.pos.z; n++; }
      if (n) { cx /= n; cz /= n; M.add(MK.Cross, cx, y, cz, AIM.cross, AIM.cross, 0, 0, CYAN); M.line(cx, cz, x, z, y, CYAN, AIM.lineA); }
      M.add(MK.Cross, x, y, z, AIM.cross, AIM.cross, 0, 0, CYAN);
    }
  }
  if (flash) { flash.t -= dt; if (flash.t <= 0) flash = null; else M.add(flash.k, flash.x, y, flash.z, flash.r, flash.r, flash.k === MK.Tick ? Math.PI / 4 : 0, 1, WHITE, Math.min(1, flash.t / AIM.flashT + .2)); }
  M.end();
}
/** The body under the cursor an ability for `who` may take. */
function pick(g: Game, who: 'ally' | 'foe' | 'any'): Unit | null {
  const C = g.cmd; if (who === 'foe') return C.hotFoe; if (who === 'ally') return C.hot; return C.hotFoe || C.hot;
}
/** An aimed ability was given: its shape flashes white where it was. */
export function castFlash() { if (last) flash = { ...last, t: AIM.flashT }; }

/** Hold to aim (a setting, off by default): with the ability's key held the shape shows, and letting go casts at the cursor. */
export function holdAim() { return !!PREF.hold; }
