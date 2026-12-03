// The player's own hands on the loot (src/loot/play.ts): the gun slots (1 the body's own gun, 2 and 3 found guns, the wheel to cycle), the pick-up
// card's E, and the rack at the barracks. Runs inside Game.updatePlayer, so only while a person drives a body; a match nobody plays never
// gets here. Nothing here draws (src/loot/show.ts does), and nothing here uses the seeded dice.
import * as THREE from 'three';
import type { Game } from '../game';
import { BLD, isWorker } from '../data';
import { sfx } from '../audio';
import { canHold, codeParts, gradeIndex } from './items';
import { fk, keyText, useId } from '../keys';
import { lootOf, carryOf, myPid, itemOf, lookedDrop, pickUp, localDraw, barracksAt, rackPut, rackTakeWhy, rackTake, rackScrap, memoryRack, scrapPay, sideRack, LOOT, type Carry, type LootState } from './play';

/** Keys of the loot, all of them rebindable first-person keys (src/keys.ts: the ids are the keys they start on). The rack is on 4: L and the
 *  arrows belong to player two's half of the keyboard in split screen (src/main.ts P2KEYS), and 4 is free in both sets. */
export const LOOT_KEYS = { /** The Classic key: the Fixed keys read F (src/keys.ts useId). */ take: 'KeyE', rack: 'Digit4', slots: ['Digit1', 'Digit2', 'Digit3'], scrap: ['Backspace', 'Delete'] };
/** The take key now: F with the Fixed ability keys, E with the Classic ones. */
export const takeKey = () => useId();
/** The rack key as the player reads it (it can be moved in Options). */
export const rackKeyText = () => keyText(fk(LOOT_KEYS.rack));
/** A gun's grade index (0 Issue to 4 One-off). */
const gi = (code: number) => Math.max(0, gradeIndex(codeParts(code).grade));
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
    g.prompt = waiting ? 'Taking it...' : `<b>${keyText(fk(takeKey()))}</b> ${full ? 'Swap' : 'Take'} the ${it.kind === 'gun' ? 'gun' : it.kind === 'tuning' ? 'Tuning' : 'Graft'}`;
    if (P.has(takeKey())) { P.delete(takeKey()); if (!waiting) take(g, L, d.id); }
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
  return g.loot?.rackOpen ? `<b>${rackKeyText()}</b> Close the rack` : `<b>${rackKeyText()}</b> Rack at the ${BLD[b.kind as keyof typeof BLD]?.name || 'barracks'}`;
}

const canDraw = (g: Game, c: Carry, k: number) => k === 0 || (!!c.slots[k - 1] && canHold(g.me!.kind, itemOf(c.slots[k - 1])));
function tryDraw(g: Game, c: Carry, k: number): boolean {
  if (k === c.drawn) return true; if (!canDraw(g, c, k)) return false;
  if (localDraw(g, k)) { sfx.tick(); return true; } return false;
}
/** E on a drop: offline it is taken now. Online the server is asked, and the gun shows in its slot at once (L.guess): the server's next
 *  snapshots confirm it, or put the slot back if it refused (someone else took the drop first, say). */
function take(g: Game, L: LootState, id: number) {
  const me = g.me!, pid = myPid(g);
  if (g.net) {
    const d = L.drops.find(x => x.id === id); if (!d) return; const c = carryOf(L, pid), before = [...c.slots];
    let s = !c.slots[0] ? 0 : !c.slots[1] ? 1 : -1; if (s < 0) s = c.drawn === 2 ? 1 : 0;
    L.asked[id] = g.time; g.net.cmd('lp', id); sfx.ore();
    L.guess = { slot: s, code: d.code, t: g.time, drop: id, id: '' }; L.drops = L.drops.filter(x => x.id !== id); L.look = 0;
    c.slots[s] = d.code; c.brought[s] = ''; const it = itemOf(d.code); c.ammo[s + 1] = it.kind === 'gun' ? it.mag : 0;
    if (c.drawn === s + 1) { if (canHold(me.kind, it)) { g.ammo = c.ammo[s + 1]; g.cancelReload(); g.drawT = LOOT.drawT; } else localDraw(g, 0); }
    else if (!c.drawn && !isWorker(me.kind) && canHold(me.kind, it) && !before[0] && !before[1]) localDraw(g, s + 1);
    return;
  }
  const c = carryOf(L, pid), before = [...c.slots], code = L.drops.find(x => x.id === id)?.code ?? 0, why = pickUp(g, pid, me, id); if (why) { sfx.deny(); return; }
  sfx.ore(); if (code) L.found[gi(code)]++;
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
  const sel = L.rackSel, items = sideRack(g, rack.list());   // this side's part of the rack
  if (P.has(takeKey())) {
    P.delete(takeKey()); L.scrapArm = '';
    if (sel < PANEL.held) {
      // put: the carried gun goes to the rack (a gun brought from the rack only goes back: it never left)
      const code = c.slots[sel]; if (!code) { sfx.deny(); return; } const back = !!c.brought[sel];
      if (!back && items.length >= rack.cap) { sfx.deny(); L.note = 'The rack is full: scrap one first.'; return; }
      if (!back && g.lootRule === 'ranked' && c.puts >= LOOT.rankedPuts) { sfx.deny(); L.note = `Ranked: ${LOOT.rankedPuts === 1 ? 'one gun' : LOOT.rankedPuts + ' guns'} a match can go on the rack.`; return; }
      if (g.net) { g.net.cmd('lk', sel + 1); if (!back) c.puts++; c.slots[sel] = 0; c.brought[sel] = ''; c.ammo[sel + 1] = 0; if (c.drawn === sel + 1) localDraw(g, 0); L.ver++; }
      else { const was = c.drawn; if (was === sel + 1) localDraw(g, 0); const got = rackPut(g, pid, me, sel + 1); if (!got) { sfx.deny(); return; } const why = back ? '' : rack.add(got); if (why) { c.slots[sel] = got; c.ammo[sel + 1] = 0; L.note = why; sfx.deny(); return; } }
      if (!back) L.racked++;
      L.note = back ? `The ${itemOf(code).name} is back on the rack.` : `Racked the ${itemOf(code).name}.`; sfx.open();
    } else {
      // take: a racked gun comes down into a free slot. Online the server is asked; the gun shows in the hand at once (L.guess).
      const it = items[sel - PANEL.held]; if (!it) { sfx.deny(); return; }
      const why = rackTakeWhy(g, pid, me, it.code, it.id); if (why) { sfx.deny(); L.note = refuseWords(why); return; }
      const free = !c.slots[0] ? 0 : 1, gun = itemOf(it.code);
      if (g.net) { g.net.cmd('lt', it.id); L.guess = { slot: free, code: it.code, t: g.time, drop: 0, id: it.id }; rackTake(g, pid, me, it.code, it.id); }
      else { if (rackTake(g, pid, me, it.code, it.id) || !rack.take(it.id)) { sfx.deny(); return; } }
      L.note = `Took down the ${gun.name}.`; sfx.ore();
    }
    return;
  }
  if (LOOT_KEYS.scrap.some(k => P.has(k)) && sel >= PANEL.held) {
    const it = items[sel - PANEL.held]; if (!it) { sfx.deny(); return; }
    if (g.lootRule !== 'bring') { sfx.deny(); L.note = refuseWords(g.lootRule); return; }
    if (c.brought.includes(it.id)) { sfx.deny(); L.note = 'That one is in your hands: put it back first.'; return; }
    if (L.scrapArm !== it.id) { L.scrapArm = it.id; L.note = `Press again to scrap it for ${scrapPay(it.code)} ore.`; sfx.tick(); return; }
    L.scrapArm = ''; const code = it.code;
    if (g.net) { g.net.cmd('ls', it.id); L.note = `Scrapping the ${itemOf(code).name} for ${scrapPay(code)} ore...`; sfx.clang(); return; }
    if (rackScrap(g, pid, me, code, it.id) || !rack.scrap(it.id)) { sfx.deny(); return; }
    L.note = `Scrapped the ${itemOf(code).name} for ${scrapPay(code)} ore.`; sfx.clang();
  }
}
/** What the rack panel says when the match will not let a racked gun down (see rackTakeWhy in play.ts). */
export function refuseWords(why: string): string {
  return why === 'ranked' ? `Ranked: no racked guns come into the match. You can still rack ${LOOT.rankedPuts === 1 ? 'one gun' : LOOT.rankedPuts + ' guns'} you find.`
    : why === 'off' ? 'This lobby has Brought guns off: guns go on the rack, none come off it.'
    : why === 'hands full' ? 'Both hands are full: rack one first.' : why === 'in use' ? 'That one is already in your hands this match.' : why === 'far' ? 'Too far from the barracks.' : 'Refused.';
}
