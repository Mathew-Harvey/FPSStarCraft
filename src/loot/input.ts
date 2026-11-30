// The player's own hands on the loot (src/loot/play.ts): the gun slots (1 the body's own gun, 2 and 3 found guns, the wheel to cycle), the pick-up
// card's E, and the rack at the barracks. Runs inside Game.updatePlayer, so only while a person drives a body; a match nobody plays never
// gets here. Nothing here draws (src/loot/show.ts does), and nothing here uses the seeded dice.
import * as THREE from 'three';
import type { Game } from '../game';
import { BLD, isWorker } from '../data';
import { sfx } from '../audio';
import { canHold } from './items';
import { lootOf, carryOf, myPid, itemOf, lookedDrop, pickUp, localDraw, barracksAt, rackPut, memoryRack, scrapPay, LOOT, type Carry, type LootState } from './play';

/** Keys of the loot, all of them rebindable first-person keys (src/keys.ts: the ids are the keys they start on). */
export const LOOT_KEYS = { take: 'KeyE', rack: 'KeyL', slots: ['Digit1', 'Digit2', 'Digit3'], scrap: ['Backspace', 'Delete'] };
/** The rack panel's places: the two carried guns first, then the rack's 24, six to a row. */
export const PANEL = { held: 2, cols: 6 };

/** Once a frame for the driven body. True when the loot took the E key this frame (a drop in reach, or the rack panel open), so the shop
 *  behind it does not also take it. */
export function lootInput(g: Game, P: Set<string>, eye: THREE.Vector3, dir: THREE.Vector3): boolean {
  const me = g.me!; let L = g.loot, took = false;
  // the slots: 1, 2, 3 and the wheel (a soldier carrying a found gun; a worker's 1 and 2 are its tools)
  if (L && !isWorker(me.kind) && !L.rackOpen) {
    const c = L.carry[myPid(g)];
    if (c && (c.slots[0] || c.slots[1])) {
      for (let k = 0; k < 3; k++) if (P.has(LOOT_KEYS.slots[k])) { if (!tryDraw(g, c, k)) sfx.deny(); }
      if (g.wheel) { const step = g.wheel > 0 ? 1 : 2; for (let n = 1; n <= 2; n++) { const k = (c.drawn + step * n) % 3; if (canDraw(g, c, k)) { tryDraw(g, c, k); break; } } g.wheel = 0; }
    }
  }
  // the pick-up card: a drop in reach and in sight
  const d = L && !L.rackOpen ? lookedDrop(g, eye, dir) : null;
  if (L) L.look = d ? d.id : 0;
  if (L && d) {
    const it = itemOf(d.code), c = carryOf(L, myPid(g)), full = !!(c.slots[0] && c.slots[1]), waiting = L.asked[d.id] !== undefined;
    g.prompt = waiting ? 'Taking it...' : `<b>E</b> ${full ? 'Swap' : 'Take'} the ${it.kind === 'gun' ? 'gun' : it.kind === 'tuning' ? 'Tuning' : 'Graft'}`;
    if (P.has(LOOT_KEYS.take)) { P.delete(LOOT_KEYS.take); if (!waiting) take(g, L, d.id); }
    took = true;
  }
  // the rack at the barracks
  const b = barracksAt(g, me);
  if (L?.rackOpen && !b) { L.rackOpen = false; sfx.tick(); }
  if (b && P.has(LOOT_KEYS.rack)) { L = lootOf(g); L.rackOpen = !L.rackOpen; L.scrapArm = ''; L.rackSel = Math.min(L.rackSel, PANEL.held + 23); L.rackOpen ? sfx.open() : sfx.tick(); }
  if (L?.rackOpen) { rackKeys(g, L, P); took = true; }
  return took;
}
/** The prompt line the rack adds (after the shop's), or ''. */
export function rackHint(g: Game): string {
  const me = g.me; if (!me) return ''; const b = barracksAt(g, me); if (!b) return '';
  return g.loot?.rackOpen ? `<b>L</b> Close the rack` : `<b>L</b> Rack at the ${BLD[b.kind as keyof typeof BLD]?.name || 'barracks'}`;
}

const canDraw = (g: Game, c: Carry, k: number) => k === 0 || (!!c.slots[k - 1] && canHold(g.me!.kind, itemOf(c.slots[k - 1])));
function tryDraw(g: Game, c: Carry, k: number): boolean {
  if (k === c.drawn) return true; if (!canDraw(g, c, k)) return false;
  if (localDraw(g, k)) { sfx.tick(); return true; } return false;
}
/** E on a drop: offline it is taken now; online the server is asked, and its next snapshot says what the player carries. */
function take(g: Game, L: LootState, id: number) {
  const me = g.me!, pid = myPid(g);
  if (g.net) { L.asked[id] = g.time; g.net.cmd('lp', id); sfx.ore(); return; }
  const c = carryOf(L, pid), before = [...c.slots], why = pickUp(g, pid, me, id); if (why) { sfx.deny(); return; }
  sfx.ore();
  // the gun it went into: if that is the drawn one, the new gun is in the hands now with a full magazine
  const s = c.slots[0] !== before[0] ? 0 : 1;
  if (c.drawn === s + 1) { if (canHold(me.kind, itemOf(c.slots[s]))) { g.ammo = c.ammo[s + 1]; g.cancelReload(); g.drawT = LOOT.drawT; } else localDraw(g, 0); }
  else if (!c.drawn && !isWorker(me.kind) && canHold(me.kind, itemOf(c.slots[s])) && !before[0] && !before[1]) localDraw(g, s + 1);   // the first found gun comes straight up into the hands
}

/** The rack panel's keys: the wheel or the arrows move along the places, E puts a carried gun on the rack or takes a racked one down, Backspace
 *  (or Delete) twice scraps a racked gun. Nothing pauses: the panel is a list over the world. */
function rackKeys(g: Game, L: LootState, P: Set<string>) {
  const me = g.me!, pid = myPid(g), c = carryOf(L, pid), rack = L.rack || (L.rack = memoryRack()), n = PANEL.held + rack.cap;
  let mv = 0; if (g.wheel) { mv = g.wheel > 0 ? 1 : -1; g.wheel = 0; }
  if (P.has('ArrowRight')) mv = 1; if (P.has('ArrowLeft')) mv = -1;
  { const r = L.rackSel - PANEL.held, half = PANEL.cols / 2;
    if (P.has('ArrowDown')) mv = r < 0 ? PANEL.held + L.rackSel * half - L.rackSel : PANEL.cols;
    if (P.has('ArrowUp')) mv = r < 0 ? -1 : r < PANEL.cols ? (r < half ? 0 : 1) - L.rackSel : -PANEL.cols; }
  if (mv) { L.rackSel = Math.max(0, Math.min(n - 1, L.rackSel + mv)); L.scrapArm = ''; sfx.tick(); }
  const sel = L.rackSel, items = rack.list();
  if (P.has(LOOT_KEYS.take)) {
    P.delete(LOOT_KEYS.take); L.scrapArm = '';
    if (sel < PANEL.held) {
      // put: the carried gun goes to the rack
      const code = c.slots[sel]; if (!code) { sfx.deny(); return; }
      if (items.length >= rack.cap) { sfx.deny(); L.note = 'The rack is full: scrap one first.'; return; }
      if (g.net) { const why = rack.add(code); if (why) { sfx.deny(); L.note = why; return; } g.net.cmd('lk', sel + 1); c.slots[sel] = 0; c.ammo[sel + 1] = 0; if (c.drawn === sel + 1) localDraw(g, 0); L.ver++; }
      else { const was = c.drawn; if (was === sel + 1) localDraw(g, 0); const got = rackPut(g, pid, me, sel + 1); if (!got) { sfx.deny(); return; } const why = rack.add(got); if (why) { c.slots[sel] = got; c.ammo[sel + 1] = 0; L.note = why; sfx.deny(); return; } }
      L.note = `Racked the ${itemOf(code).name}.`; sfx.open();
    } else {
      // take: a racked gun comes down into a free slot (offline only for now: online a gun from the rack would need the server to trust it)
      const it = items[sel - PANEL.held]; if (!it) { sfx.deny(); return; }
      if (g.net) { sfx.deny(); L.note = 'Guns come off the rack between matches online.'; return; }
      const free: number = !c.slots[0] ? 0 : !c.slots[1] ? 1 : -1; if (free !== 0 && free !== 1) { sfx.deny(); L.note = 'Both hands are full: rack one first.'; return; }
      const code = rack.take(it.id); if (!code) { sfx.deny(); return; }
      c.slots[free] = code; const gi = itemOf(code); c.ammo[free + 1] = gi.kind === 'gun' ? gi.mag : 0; L.ver++; L.note = `Took down the ${gi.name}.`; sfx.ore();
    }
    return;
  }
  if (LOOT_KEYS.scrap.some(k => P.has(k)) && sel >= PANEL.held) {
    const it = items[sel - PANEL.held]; if (!it) { sfx.deny(); return; }
    if (L.scrapArm !== it.id) { L.scrapArm = it.id; L.note = g.net ? 'Press again to scrap it.' : `Press again to scrap it for ${scrapPay(it.code)} ore.`; sfx.tick(); return; }
    const code = rack.scrap(it.id); L.scrapArm = ''; if (!code) { sfx.deny(); return; }
    if (!g.net) g.purse[me.team] = (g.purse[me.team] || 0) + scrapPay(code);
    L.note = `Scrapped the ${itemOf(code).name}${g.net ? '' : ` for ${scrapPay(code)} ore`}.`; sfx.clang();
  }
}
