// The control groups on screen: one chip per group in use, above the left end of the belt, with the group's number, a small face of
// its main kind, how many are in it and a health line. A click picks the group, a second click soon after looks there (command.ts
// does both, as for the number keys). The chip of the group that is picked is lit, and a chip flashes red while a body in it is hurt.
import type { Game } from '../game';
import { BLD, Unit } from '../data';
import type { HudIn } from './belt';

const hpWas = new WeakMap<Unit, number>(), hurtT = new WeakMap<object, number>();
interface Row { key: string; fills: HTMLElement[]; chips: HTMLElement[] }
const ROW = new WeakMap<HTMLElement, Row>();

/** Draws the row into `el`. Returns true when the chips were rebuilt (so the belt measures again). */
export function groupsRow(h: HudIn, g: Game, el: HTMLElement): boolean {
  const C = g.cmd, now = performance.now() / 1000, used: { i: number; us: Unit[]; b: typeof C.selB }[] = [];
  C.groups.forEach((G, i) => { const us = G.us.filter(u => C.mine(u)), b = G.b && G.b.alive ? G.b : null; if (us.length || b) used.push({ i, us, b }); });
  const same = (us: Unit[], b: typeof C.selB) => b ? C.selB === b && !C.sel.size : us.length === C.sel.size && us.every(u => C.sel.has(u));
  // hurt: any body in the group lost health since the last frame
  for (const r of used) for (const u of r.us) { const was = hpWas.get(u), hp = u.hp + (u.shield || 0); hpWas.set(u, hp); if (was !== undefined && hp < was - .5) hurtT.set(C.groups[r.i], now + 1.2); }
  const main = (us: Unit[]) => { const n = new Map<string, number>(); for (const u of us) n.set(u.kind, (n.get(u.kind) || 0) + 1); let best = '', bn = 0; for (const [k, c] of n) if (c > bn) { bn = c; best = k; } return best; };
  const key = used.map(r => `${r.i}:${r.b ? 'b' + r.b.id : main(r.us) + r.us.length}:${same(r.us, r.b) ? 1 : 0}`).join();
  let row = ROW.get(el), built = false;
  if (!row || row.key !== key) {
    el.innerHTML = used.map(r => { const n = (r.i + 1) % 10, k = r.b ? '' : main(r.us), src = r.b ? '' : h.portraits[k] || '';
      return `<div class="td-gc${same(r.us, r.b) ? ' on' : ''}" data-cb="td:g:${r.i}"><b>${n}</b>${src ? `<img src="${src}" alt="">` : ''}<span>${r.b ? BLD[r.b.kind].name.split(' ')[0] : r.us.length}</span><i><em></em></i></div>`; }).join('');
    row = { key, fills: [...el.querySelectorAll<HTMLElement>('em')], chips: [...el.querySelectorAll<HTMLElement>('.td-gc')] }; ROW.set(el, row); built = true;
  }
  used.forEach((r, j) => {
    let hp = 0, max = 0; if (r.b) { hp = r.b.hp; max = r.b.maxHp; } else for (const u of r.us) { hp += u.hp; max += u.maxHp; }
    const v = (max ? hp / max * 100 : 0).toFixed(0) + '%', f = row!.fills[j]; if (f && f.style.width !== v) f.style.width = v;
    const c = row!.chips[j], hurt = (hurtT.get(C.groups[r.i]) || 0) > now; if (c && c.classList.contains('hurt') !== hurt) c.classList.toggle('hurt', hurt);
  });
  return built;
}
