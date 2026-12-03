// The rack: a player's saved collection of guns (and Tunings and Grafts), the two picked to bring into the next match, the running counts,
// and the achievements those counts have earned. Pure functions over plain data: every change returns a new rack and never edits the old one.
// No three.js, no DOM, no Game. The save layer (save.ts) stores a rack as JSON text.
import { isValidCode, codeParts, GRADES, hashInts, FAMILY_SIDE } from './items';

/** Format and size limits. v is the rack format version; a save with a higher v came from a newer game and is kept untouched, read-only.
 *  Format 2: the rack has a part per side (Ironhold guns, Veyl Tunings, Gloam Grafts), `cap` places each (`cap` x `sides` in all), and the
 *  bring list holds up to `bring` marks per side: a match brings the ones of the side played. A format 1 save (24 places in all, two marks
 *  in all) reads as format 2 with nothing lost: it fits, since 24 in all is at most 24 a side and two marks are at most two a side. */
export const RACK = { v: 2, cap: 24, sides: 3, bring: 2, idMax: 64, fromMax: 80, countMax: 1e9 };
/** The rack's places in all (every side). */
export const RACK_ALL = RACK.cap * RACK.sides;
/** The side (0 Ironhold, 1 Veyl, 2 Gloam) a code's item belongs to, and so which part of the rack it goes on. */
export const sideOfCode = (code: number) => FAMILY_SIDE[codeParts(code).family] ?? 0;
/** How many items of a side are on the rack. */
export const onSide = (items: { code: number }[], side: number) => items.reduce((n, i) => n + (sideOfCode(i.code) === side ? 1 : 0), 0);
/** Whether the rack has a free place for this code (on that code's side). */
export const roomFor = (items: { code: number }[], code: number) => onSide(items, sideOfCode(code)) < RACK.cap;
/** The marked items of one side, in mark order (what a match of that side brings). */
export const bringFor = (r: Rack, side: number): RackItem[] => r.bring.map(id => r.items.find(x => x.id === id)).filter((x): x is RackItem => !!x && sideOfCode(x.code) === side);
/** Keeps at most RACK.bring marks per side (first marked first), each on the rack, no repeats. */
function trimBring(items: RackItem[], ids: string[]): string[] {
  const n = [0, 0, 0], out: string[] = [];
  for (const id of ids) { const it = items.find(x => x.id === id); if (!it || out.includes(id)) continue; const sd = sideOfCode(it.code); if (n[sd] >= RACK.bring) continue; n[sd]++; out.push(id); }
  return out;
}
/** Over capacity on some side: the higher grades stay (between equal grades, the one racked first). Returns the kept and the pushed off. */
function fit(items: RackItem[]): { items: RackItem[]; pushed: RackItem[] } {
  const keep = new Set<string>();
  for (let sd = 0; sd < RACK.sides; sd++) { const mine = items.filter(i => sideOfCode(i.code) === sd).sort((x, y) => gradeOf(y.code) - gradeOf(x.code) || x.at - y.at || (x.id < y.id ? -1 : 1)); for (const i of mine.slice(0, RACK.cap)) keep.add(i.id); }
  return { items: items.filter(i => keep.has(i.id)), pushed: items.filter(i => !keep.has(i.id)) };
}

export interface RackItem { code: number; id: string; at: number; from?: string; }
/** Running counts. racked = guns ever racked; gold = One-offs ever racked; prize = Prize or better ever racked; weakKills and kills = kills by
 *  the player's own hands (weak point kills and all kills); matches, wins; bringWins = wins with two brought guns; lost = brought guns lost
 *  in a match; scrapped = guns scrapped; bestGrade = the highest grade ever racked (0 Issue to 4 One-off, -1 none); peak = most guns on the
 *  rack at once. foundIssue to foundOneoff = guns picked up off the ground in matches, by grade (added in format 1 after the first saves:
 *  see FOUND_KEYS). */
export interface Counts { racked: number; gold: number; prize: number; weakKills: number; kills: number; matches: number; wins: number; bringWins: number; lost: number; scrapped: number; bestGrade: number; peak: number;
  foundIssue: number; foundTuned: number; foundFitted: number; foundPrize: number; foundOneoff: number; }
/** The counts every save has had since the first one; the checksum always covers these. */
export const BASE_KEYS: (keyof Counts)[] = ['racked', 'gold', 'prize', 'weakKills', 'kills', 'matches', 'wins', 'bringWins', 'lost', 'scrapped', 'bestGrade', 'peak'];
/** Guns found by grade (Issue to One-off), in GRADES order. Added later: the checksum covers them only once one is above zero, so a save
 *  written before they existed still reads as good. */
export const FOUND_KEYS: (keyof Counts)[] = ['foundIssue', 'foundTuned', 'foundFitted', 'foundPrize', 'foundOneoff'];
export const COUNT_KEYS: (keyof Counts)[] = [...BASE_KEYS, ...FOUND_KEYS];
/** t = time of the last change (ms since 1970), used to tell which of two copies is newer. ach = achievement ids already fired.
 *  sum = checksum over everything else (see checksum). */
export interface Rack { v: number; t: number; items: RackItem[]; bring: string[]; counts: Counts; ach: string[]; sum: string; }

export const zeroCounts = (): Counts => ({ racked: 0, gold: 0, prize: 0, weakKills: 0, kills: 0, matches: 0, wins: 0, bringWins: 0, lost: 0, scrapped: 0, bestGrade: -1, peak: 0, foundIssue: 0, foundTuned: 0, foundFitted: 0, foundPrize: 0, foundOneoff: 0 });
export const emptyRack = (t = 0): Rack => seal({ v: RACK.v, t, items: [], bring: [], counts: zeroCounts(), ach: [], sum: '' });
/** The grade index (0 Issue to 4 One-off) of a code. */
export const gradeOf = (code: number) => GRADES.findIndex(g => g.id === codeParts(code).grade);

// ---------------------------------------------------------------- checksum

/** A checksum over the rack's content (FNV-1a over a fixed-order text of every field but sum). It catches a save that was cut short or
 *  damaged on disk. It does not stop cheating: anyone can edit the file and work out the new sum. Ranked play must not trust a rack for that. */
export function checksum(r: Omit<Rack, 'sum'> | Rack): string {
  const found = FOUND_KEYS.map(k => r.counts[k] || 0), base: unknown[] = [r.v, r.t, r.items.map(i => [i.code, i.id, i.at, i.from ?? '']), r.bring, BASE_KEYS.map(k => r.counts[k]), r.ach];
  const text = JSON.stringify(found.some(n => n > 0) ? [...base, found] : base);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}
/** The rack with its checksum filled in. */
export function seal(r: Rack): Rack { return { ...r, sum: checksum(r) }; }

// ---------------------------------------------------------------- changes

export type Result = { ok: true; rack: Rack } | { ok: false; rack: Rack; why: string };
const bad = (rack: Rack, why: string): Result => ({ ok: false, rack, why });
/** A gun id from its code, the time and anything else that makes it unique (a match id, the kill count). Same inputs, same id. */
export const gunId = (code: number, at: number, ...salt: number[]) => `${(code >>> 0).toString(36)}-${hashInts(code, Math.floor(at / 1000), Math.floor(at % 1000), ...salt).toString(36)}`;

/** Racks a gun. Refuses (and says why) when the rack is full, the code is invalid, or the id is already on the rack. */
export function addItem(r: Rack, it: RackItem, now = it.at): Result {
  if (!isValidCode(it.code)) return bad(r, 'invalid code');
  if (typeof it.id !== 'string' || !it.id || it.id.length > RACK.idMax) return bad(r, 'invalid id');
  if (r.items.some(x => x.id === it.id)) return bad(r, 'already racked');
  if (!roomFor(r.items, it.code)) return bad(r, 'rack full');
  const gi = gradeOf(it.code), items = [...r.items, cleanItem(it)!], c = { ...r.counts };
  c.racked++; if (gi === 4) c.gold++; if (gi >= 3) c.prize++; c.bestGrade = Math.max(c.bestGrade, gi); c.peak = Math.max(c.peak, items.length);
  return { ok: true, rack: seal({ ...r, t: now, items, counts: c }) };
}
/** Scraps a gun: takes it off the rack (and off the bring list). */
export function scrap(r: Rack, id: string, now = r.t): Result {
  if (!r.items.some(x => x.id === id)) return bad(r, 'not on the rack');
  return { ok: true, rack: seal({ ...r, t: now, items: r.items.filter(x => x.id !== id), bring: r.bring.filter(b => b !== id), counts: { ...r.counts, scrapped: r.counts.scrapped + 1 } }) };
}
/** Takes a gun off the rack to use it (it leaves the bring list too). Unlike scrap, the scrapped count does not go up. */
export function takeOff(r: Rack, id: string, now = r.t): Result {
  if (!r.items.some(x => x.id === id)) return bad(r, 'not on the rack');
  return { ok: true, rack: seal({ ...r, t: now, items: r.items.filter(x => x.id !== id), bring: r.bring.filter(b => b !== id) }) };
}
/** Picks what to bring into the next match: at most RACK.bring per side, each on the rack, no repeats. With `side`, the list is that side's
 *  marks and the other sides' marks are kept; without it, the list is every mark. An empty list brings nothing (of that side). */
export function pickBring(r: Rack, ids: string[], now = r.t, side?: number): Result {
  const u = [...new Set(ids)];
  if (u.some(id => !r.items.some(x => x.id === id))) return bad(r, 'not on the rack');
  const its = u.map(id => r.items.find(x => x.id === id)!);
  if (side !== undefined && its.some(x => sideOfCode(x.code) !== side)) return bad(r, 'not of that side');
  const all = side === undefined ? u : [...r.bring.filter(id => { const x = r.items.find(y => y.id === id); return x && sideOfCode(x.code) !== side; }), ...u];
  for (let sd = 0; sd < RACK.sides; sd++) if (all.filter(id => sideOfCode(r.items.find(x => x.id === id)!.code) === sd).length > RACK.bring) return bad(r, `at most ${RACK.bring} a side`);
  return { ok: true, rack: seal({ ...r, t: now, bring: all }) };
}
/** Adds to the counts (kills, weak point kills, matches, wins and the rest). Negative and unknown entries are ignored. bestGrade and peak
 *  only ever go up. */
export function addCounts(r: Rack, d: Partial<Counts>, now = r.t): Rack {
  const c = { ...r.counts };
  for (const k of COUNT_KEYS) { const x = d[k]; if (typeof x !== 'number' || !(x > 0)) continue; c[k] = k === 'bestGrade' || k === 'peak' ? Math.max(c[k], Math.floor(x)) : Math.min(RACK.countMax, c[k] + Math.floor(x)); }
  return seal({ ...r, t: now, counts: c });
}

// ---------------------------------------------------------------- merge

/** Joins two copies of one player's rack (from two machines, or Steam and the browser). Guns: the union by id, the newer `at` winning when
 *  both have an id. Counts: the larger of the two, field by field. Achievements: both lists. Bring: the newer copy's (by t), keeping only
 *  ids still on the rack. Over capacity: the higher grades stay (between equal grades, the one racked first), and `pushed` lists the rest. */
export function merge(a: Rack, b: Rack): { rack: Rack; pushed: RackItem[] } {
  const newer = b.t > a.t ? b : a, older = newer === a ? b : a, byId = new Map<string, RackItem>();
  for (const it of [...older.items, ...newer.items]) { const o = byId.get(it.id); if (!o || it.at >= o.at) byId.set(it.id, it); }
  const f = fit([...byId.values()]), items = f.items, pushed = f.pushed;
  const counts = zeroCounts(); for (const k of COUNT_KEYS) counts[k] = Math.max(a.counts[k], b.counts[k]);
  counts.peak = Math.max(counts.peak, items.length);
  const ids = new Set(items.map(i => i.id));
  return { rack: seal({ v: RACK.v, t: Math.max(a.t, b.t), items, bring: trimBring(items, newer.bring.filter(id => ids.has(id))), counts, ach: [...new Set([...a.ach, ...b.ach])], sum: '' }), pushed };
}

// ---------------------------------------------------------------- validate

/** from: the format the save was written in (a format 1 save is moved to format 2 on reading, and that is not a fault). */
export interface Checked { rack: Rack; ok: boolean; sumOk: boolean; readOnly: boolean; dropped: number; notes: string[]; raw?: unknown; from?: number; }
function cleanItem(x: any): RackItem | null {
  if (!x || typeof x !== 'object' || !isValidCode(x.code) || typeof x.id !== 'string' || !x.id || x.id.length > RACK.idMax) return null;
  const at = typeof x.at === 'number' && Number.isFinite(x.at) && x.at >= 0 ? x.at : 0;
  const it: RackItem = { code: x.code >>> 0, id: x.id, at };
  if (typeof x.from === 'string' && x.from) it.from = x.from.slice(0, RACK.fromMax);
  return it;
}
const num = (x: unknown, lo: number, hi: number, dflt: number) => typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, Math.floor(x))) : dflt;
/** Reads a rack from anything (JSON text, a parsed object, junk) and never throws. Bad guns are dropped, numbers are clamped, the bring list
 *  keeps only racked ids. sumOk says whether the stored checksum matches what was read; ok says nothing was wrong at all. A save from a newer
 *  format (v above RACK.v) is returned as `raw`, untouched, with readOnly set, beside a best-effort view in `rack`. */
export function validate(input: unknown): Checked {
  const notes: string[] = []; let raw: any = input;
  if (typeof input === 'string') { try { raw = JSON.parse(input); } catch { return { rack: emptyRack(), ok: false, sumOk: false, readOnly: false, dropped: 0, notes: ['not JSON'] }; } }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { rack: emptyRack(), ok: false, sumOk: false, readOnly: false, dropped: 0, notes: ['not a rack'] };
  const v = num(raw.v, 0, 1e6, 0), readOnly = v > RACK.v;
  if (readOnly) notes.push(`made by a newer game (format ${v}); kept as it is, read-only`);
  else if (v !== RACK.v && v !== 1) notes.push(`format ${raw.v} read as ${RACK.v}`);
  const list: unknown[] = Array.isArray(raw.items) ? raw.items : [];
  if (!Array.isArray(raw.items)) notes.push('no item list');
  let dropped = 0; const seen = new Set<string>(); let items: RackItem[] = [];
  for (const x of list) { const it = cleanItem(x); if (!it || seen.has(it.id)) { dropped++; continue; } seen.add(it.id); items.push(it); }
  { const f = fit(items); if (f.pushed.length) { dropped += f.pushed.length; items = f.items; notes.push('over capacity'); } }
  if (dropped) notes.push(`${dropped} bad or extra guns dropped`);
  const c: any = raw.counts && typeof raw.counts === 'object' ? raw.counts : {}, counts = zeroCounts();
  for (const k of COUNT_KEYS) counts[k] = k === 'bestGrade' ? num(c[k], -1, GRADES.length - 1, -1) : num(c[k], 0, RACK.countMax, 0);
  const ids = new Set(items.map(i => i.id));
  const bring = trimBring(items, (Array.isArray(raw.bring) ? raw.bring : []).filter((b: unknown): b is string => typeof b === 'string' && ids.has(b)));
  const ach = (Array.isArray(raw.ach) ? raw.ach : []).filter((a: unknown): a is string => typeof a === 'string' && ACHIEVEMENTS.some(x => x.id === a));
  const t = typeof raw.t === 'number' && Number.isFinite(raw.t) && raw.t >= 0 ? raw.t : 0;
  const rack = seal({ v: RACK.v, t, items, bring, counts, ach: [...new Set(ach)], sum: '' } as Rack);
  // a format 1 save's checksum was made over its own format number: checked as written, then the rack is sealed as format 2
  const sumOk = !readOnly && raw.sum === (v === 1 ? checksum({ ...rack, v: 1 }) : rack.sum);
  if (!readOnly && !sumOk) notes.push('checksum does not match');
  return { rack, ok: sumOk && !dropped && notes.length === 0, sumOk, readOnly, dropped, notes, raw: readOnly ? input : undefined, ...(v === 1 ? { from: 1 } : {}) };
}

// ---------------------------------------------------------------- achievements

/** Achievements, Steam-style ids. `test` says whether the counts have earned it. Each fires once (save.ts remembers which in rack.ach). */
export const ACHIEVEMENTS: { id: string; name: string; text: string; test: (c: Counts) => boolean }[] = [
  { id: 'FIRST_RACK', name: 'Signed For', text: 'Rack a gun you took off an enemy.', test: c => c.racked >= 1 },
  { id: 'RACK_10', name: 'Inventory', text: 'Rack 10 guns.', test: c => c.racked >= 10 },
  { id: 'RACK_FULL', name: 'No Vacancies', text: `Fill the rack: ${RACK.cap} at once.`, test: c => c.peak >= RACK.cap },
  { id: 'FIRST_PRIZE', name: 'Prize Stock', text: 'Rack a Prize gun.', test: c => c.prize >= 1 },
  { id: 'FIRST_GOLD', name: 'One of a Kind', text: 'Rack a One-off.', test: c => c.gold >= 1 },
  { id: 'GOLD_3', name: 'Private Collection', text: 'Rack 3 One-offs.', test: c => c.gold >= 3 },
  { id: 'WEAK_100', name: 'Quality Control', text: 'Make 100 weak point kills with your own hands.', test: c => c.weakKills >= 100 },
  { id: 'WEAK_1000', name: 'Precision Engineering', text: 'Make 1,000 weak point kills with your own hands.', test: c => c.weakKills >= 1000 },
  { id: 'KILLS_500', name: 'Hands-On Management', text: 'Make 500 kills with your own hands.', test: c => c.kills >= 500 },
  { id: 'BRING_TWO_WIN', name: 'Brought Your Own', text: 'Win a match with two racked guns brought in.', test: c => c.bringWins >= 1 },
  { id: 'MATCHES_25', name: 'Long Service', text: 'Play 25 matches.', test: c => c.matches >= 25 },
  { id: 'SCRAP_10', name: 'Asset Disposal', text: 'Scrap 10 guns.', test: c => c.scrapped >= 10 },
];
/** The ids of every achievement these counts have earned. */
export const earned = (c: Counts): string[] => ACHIEVEMENTS.filter(a => a.test(c)).map(a => a.id);
