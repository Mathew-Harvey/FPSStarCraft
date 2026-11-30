// Firing a found Ironhold gun (src/loot/play.ts): the gun's own damage, rate, magazine, reload, weak point, reach, spread and kick, three
// rounds a pull for a burst rifle, pellets for a scattergun, and the Long Rifle's pass-through. The spread and recoil are the family's stock
// body's (src/gunplay.ts aimOf scales them by the gun's numbers). Only the player's own body runs this, so a match nobody plays in never does.
// Every hit goes through Game.damage like the stock guns' do, so its tricks (play.ts lootShape and lootHit) and the online claim follow.
import { upK } from '../cover';
import * as THREE from 'three';
import { V3, tracerMat } from '../gfx';
import { sfx } from '../audio';
import type { Game } from '../game';
import { UNIT, isUnit, foeOf, isFoe, isOwn, type Unit, type Building } from '../data';
import type { Hit } from '../core/registry';
import { cone, punch, spreadDir } from '../gunplay';
import { mulOf, abilityKeys } from '../factions/ironhold/kit';
import { fireRate } from '../factions/ironhold/ground';
import { gunKeys } from '../factions/ironhold/rules';
import { BURST_GAP, reachK, type GunItem } from './items';
import { lootOf, lootMiss, LOOT, FAMILY_VM } from './play';

/** First person with a found gun drawn: the body's own keys (abilities, the grenade), the reload, and the trigger. */
export function driveFound(g: Game, dt: number, P: Set<string>, eye: THREE.Vector3, dir: THREE.Vector3, look: Hit | null, it: GunItem) {
  const me = g.me!, L = lootOf(g), vm = g.vm[FAMILY_VM[it.family]], flash = vm.userData.flash; flash.visible = false;
  abilityKeys(g, P, eye, dir, look, ['pulse']); gunKeys(g, P, eye, dir);
  // the rounds of a burst still to come, one every BURST_GAP
  if (L.burstLeft > 0) { L.burstT -= dt; while (L.burstLeft > 0 && L.burstT <= 0) { if (g.ammo <= 0) { L.burstLeft = 0; break; } round(g, eye, dir, it, flash); L.burstLeft--; L.burstT += BURST_GAP; } }
  if (g.reloadT > 0) { g.reloadT -= dt; if (g.reloadT <= 0) g.ammo = it.mag; return; }
  if ((P.has('KeyR') && g.ammo < it.mag) || (g.ammo <= 0 && g.lmb)) { if (g.ammo <= 0) sfx.dry(); L.burstLeft = 0; g.reloadT = it.reload; sfx.reload(it.reload); return; }
  if (!g.lmb || g.fireCd > 0 || g.ammo <= 0 || L.burstLeft > 0) return;
  // the wait carries over the part of a frame it overran, so the gun fires at its own rate whatever the frame rate
  g.fireCd = Math.max(g.fireCd, -1 / 30) + (it.cd + (it.burst - 1) * BURST_GAP) / fireRate(g, me);
  round(g, eye, dir, it, flash);
  if (it.burst > 1) { L.burstLeft = it.burst - 1; L.burstT = BURST_GAP; }
}

/** One round: a ray for each pellet, each at its own place in the cone. */
function round(g: Game, eye: THREE.Vector3, dir: THREE.Vector3, it: GunItem, flash: THREE.Object3D) {
  const me = g.me!, heavy = it.pellets > 1, long = it.family === 'long', mul = mulOf(g, me), far = it.reach[1] + 2;
  g.ammo--; flash.visible = true; flash.rotation.z = Math.random() * 3;
  g.recoil = Math.min(1, g.recoil + (heavy || long ? 1 : .35)); const c0 = cone(g); punch(g);
  // kick: the stock gun's recoil pattern (src/gunplay.ts) scaled by this gun's kick against its family's stock
  g.shake = Math.min(1, g.shake + (heavy ? .35 : long ? .4 : .1)); if (heavy) g.bloom = 1;
  { const low = Math.max(0, 1 - g.ammo / Math.max(1, it.mag / 4)); heavy ? sfx.scatter() : long ? sfx.sniper() : it.family === 'pistol' ? sfx.pistol(low) : sfx.rifle(low); }
  const muzzle = V3(); flash.getWorldPosition(muzzle);
  let total = 0, hits = 0, weak = false, last: Unit | Building | null = null; g.quiet = heavy;
  for (let i = 0; i < it.pellets; i++) {
    const d = spreadDir(dir, c0, V3());
    let hit = g.ray(eye, d, far, -1, me); if (hit && ((hit.unit && isOwn(hit.unit.team, me.team)) || (hit.b && isOwn(hit.b.team, me.team) && hit.dist < 3))) hit = g.ray(eye, d, far, foeOf(me.team), me);
    let dist = hit ? hit.dist : far; if (!hit && d.y < 0) dist = Math.min(dist, -eye.y / d.y);
    const end = V3().copy(eye).addScaledVector(d, dist), rk = reachK(it.reach, dist, upK(g, me, end.x, end.z, hit?.unit ? hit.unit.pos.y : hit?.b ? hit.b.pos.y : undefined)), body = it.dmg * mul * rk;
    if (!heavy || i % 2 === 0) g.tracer(muzzle, end, tracerMat, long ? .14 : heavy ? .06 : .07);
    const tgt = hit && (hit.unit && isFoe(hit.unit.team, me.team) ? hit.unit : hit.b && isFoe(hit.b.team, me.team) ? hit.b : null);
    if (tgt && rk > 0) {
      const head = !!hit!.head && isUnit(tgt), dm = isUnit(tgt) ? body * (head ? it.crit : 1) : body * (LOOT.bldK[it.family] ?? .5);
      g.fx.aim(end, d); g.damage(tgt, dm, me, head); total += dm; hits++; last = tgt; weak = weak || head;
      if (!isUnit(tgt)) g.fx.surface(end, d, g.surfOf(tgt as Building), heavy ? .8 : 1);
      // The Long Rifle goes through: up to two more bodies behind the first, each for a little less.
      if (long && isUnit(tgt)) { let from: Unit = tgt, at = dist, fall = LOOT.longFall; for (let k = 0; k < LOOT.longThrough; k++) { const h2 = g.ray(V3().copy(eye).addScaledVector(d, at + .4), d, 60, foeOf(me.team), from); if (!h2?.unit || !isFoe(h2.unit.team, me.team)) break; g.damage(h2.unit, it.dmg * mul * fall * reachK(it.reach, at + h2.dist), me); at += .4 + h2.dist; from = h2.unit; fall *= LOOT.longFall; } }
    } else {
      g.impact(eye, d, hit, end, body);
      // a shot into the ground, a rock or a wall: Skip bounces it on
      if (hit?.prop || hit?.b || (!hit && d.y < 0)) lootMiss(g, end, d, it.dmg * mul, hit?.prop ? { x: hit.prop.x, z: hit.prop.z } : hit?.b ? { x: hit.b.pos.x, z: hit.b.pos.z } : null);
    }
    if (hit?.prop && !tgt) g.damageProp(hit.prop, body * .8, me, end);
  }
  g.quiet = false;
  if (last) { g.hud.hitmark(weak); weak ? sfx.crit() : sfx.hit(); if (heavy) g.hud.damage(V3(last.pos.x, (isUnit(last) ? UNIT[last.kind].headY : (last as Building).h * .6) + .4, last.pos.z), String(Math.round(total)), hits >= 7 ? 'crit' : ''); }
}
