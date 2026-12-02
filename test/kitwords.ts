// Stage 14, headless: the HUD says what the kit row says. For every body in KIT (src/kit.ts), in both key sets (Fixed and Classic):
//  - the words under the ammo count (src/hud.ts weaponWords) name the body's weapon (the kit's main slot, or its found gun) and its right
//    mouse slot by the kit's name, and every key they name is the key the kit row shows for that thing (no "Rifle · C Grenade" on a body
//    that has neither);
//  - every ability key a prompt names (the Veyl bodies' ability line, src/factions/veyl/units.ts) is the key the kit row shows for the slot
//    that holds that ability: Skip on the Lancer reads Alt in Fixed and C in Classic, as its row does.
// Run: node tools/run-ts.mjs test/kitwords.ts
import { noHud, noPipe } from '../server/shim';
import { Game } from '../src/game';
import { initHeadless } from '../src/gfx';
import { DIFFS, UNIT, setMap, setSides, isWorker, type Kind } from '../src/data';
import { clearMatch } from '../src/core/sides';
import { abilitiesOf } from '../src/core/ability';
import { KIT } from '../src/kit';
import { KB, keyText, fk } from '../src/keys';
import { kitRow } from '../src/kitshow';
import { weaponWords } from '../src/hud';
import { shownKey } from '../src/sides/table';
initHeadless();
let fails = 0; const check = (ok: boolean, what: string) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) fails++; };
let seed = 7; Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const strip = (s: string) => s.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ');

/** A match on `side` with nobody else driving, the body `kind` made in the open and driven, looking up at the sky (so no prompt for a body
 *  or a building under the crosshair gets in the way), stepped a few frames. */
function drive(kind: string) {
  const side = KIT[kind].side; clearMatch(); setMap(0); const [H] = setSides(side, side === 0 ? 2 : 0);
  const g = new Game(noPipe(), noHud, DIFFS[1], 0, null, null, true);
  g.noRender = true; g.evq = []; g.me = null; g.phase = 'play'; (g as any).introT = 0; for (const u of g.units) u.pilot = 0; g.human = g.human.map((_, t) => t === H);
  const hq = g.buildings.find(b => b.team === H)!, me = g.spawn(kind as Kind, H, hq.pos.x * .6, hq.pos.z * .6); if ((UNIT as any)[kind].air) me.alt = 4;
  g.possess(me, true); (g as any).safeT = 0; g.phase = 'play';
  // every ability learned and paid for: the prompt names only what can be used now (third review), and this test reads every name
  for (const k of Object.keys(g.upOf(H))) (g.upOf(H) as any)[k] = true; me.energy = 999;
  let prompt = '';
  for (let f = 0; f < 8; f++) { g.yaw = 0; g.pitch = 1.2; g.lmb = g.rmb = false; g.keys.clear(); g.update(1 / 30); if (g.prompt) prompt = g.prompt; }
  return { g, prompt };
}

for (const set of ['fixed', 'classic'] as const) {
  KB.ab = set; const bad: string[] = [], badP: string[] = []; let pairs = 0, words = 0;
  for (const kind of Object.keys(KIT)) {
    const r = KIT[kind], { g, prompt } = drive(kind); if (g.me?.kind !== kind) { bad.push(`${kind}: not driven`); continue; }
    // the key the kit row shows for each slot, and for each ability by its key
    const row = kitRow(kind, () => [0, 0], () => '', 0), slotKey: Record<string, string> = {}; for (const c of row) if (c.slot !== 'x' && c.slot !== 'q') slotKey[c.slot] = c.key;
    const keyOfAb = (ab: string): string | null => { if (r.main.ab === ab) return 'Click'; if (r.second.ab === ab) return 'Right click';
      for (const s of ['c', 'e', 'move'] as const) if (r[s].ab === ab) return slotKey[s] ?? null; const x = row.find(c => c.slot === 'x' && c.name === abilitiesOf(kind).find(a => a.key === ab)?.name); if (x) return x.key; if (set === 'fixed') return 'hold ' + keyText(fk('KeyC'));
      // Classic: an ability the row does not show is on its own key, where stage 5 moved it
      const h = shownKey(kind, (abilitiesOf(kind).find(a => a.key === ab)?.hotkey || '').replace(/^RMB$/, 'Mouse2').replace(/^([A-Z])$/, 'Key$1')); return h === 'Mouse0' ? 'Click' : h === 'Mouse2' ? 'Right click' : h ? keyText(fk(h)) : null; };
    // ---- the ammo words
    if (!isWorker(kind)) { words++; const W = weaponWords(g), l = W.l, t = strip(l);
      if (!t.startsWith(r.main.name)) bad.push(`${kind}: "${t}" does not start with its weapon ${r.main.name}`);
      if (!l.includes(`<span class="k">RMB</span> ${r.second.name}`)) bad.push(`${kind}: "${t}" does not name right mouse as ${r.second.name}`);
      for (const m of l.matchAll(/<span class="k">([^<]*)<\/span> ([A-Z][a-z]+(?: [A-Z][a-z]+)*)/g)) { const [, k, name] = m;
        if (k === 'RMB') continue; if (name === 'Vent') { if (k !== keyText(fk('KeyR'))) bad.push(`${kind}: Vent on ${k}`); continue; }
        const a = abilitiesOf(kind).find(x => x.name === name), s = (['c', 'e', 'move'] as const).find(s => r[s].name === name);
        const want = a ? keyOfAb(a.key) : s ? slotKey[s] : null;
        if (want !== k) bad.push(`${kind}: the ammo words name ${name} on ${k}, the kit row on ${want ?? 'no key'}`); }
      // nothing from another body's kit: an Ironhold body that is not a Linesman never reads "Grenade"
      if (/Grenade/.test(t) && r.c.name !== 'Grenade') bad.push(`${kind}: "${t}" names a grenade it does not have`); }
    // ---- the prompt's ability keys
    for (const m of prompt.matchAll(/<b>([^<]+)<\/b> ([^<·&]+?)(?: · | <i>|&nbsp;|$)/g)) { const k = m[1], name = m[2].trim(); const a = abilitiesOf(kind).find(x => x.name === name); if (!a) continue;
      pairs++; const want = keyOfAb(a.key); if (want !== k) badP.push(`${kind}: the prompt names ${name} on ${k}, the kit row on ${want ?? 'no key'}`); }
    if (kind === 'lancer') { const want = set === 'fixed' ? keyText(fk('AltLeft')) : 'C'; check(prompt.includes(`<b>${want}</b> Skip`), `${set}: the Lancer's prompt names Skip on ${want}, as its kit row does (${strip(prompt).slice(0, 90)})`); }
  }
  check(bad.length === 0, `${set}: the ammo words of all ${words} fighting bodies name the kit's weapon and right mouse slot, and their keys match the kit row${bad.length ? ': ' + bad.join(' | ') : ''}`);
  check(badP.length === 0 && pairs > 10, `${set}: the ${pairs} ability keys named in prompts all match the kit row${badP.length ? ': ' + badP.join(' | ') : ''}`);
}
KB.ab = 'fixed';
console.log(fails ? `FAILED ${fails}` : 'all kit words checks passed'); process.exit(fails ? 1 : 0);
