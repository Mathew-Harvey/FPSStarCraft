// The save layer: where a rack is kept. One Store interface, three stores (the browser's localStorage, memory, Steam Cloud through the desktop
// wrapper), and RackSave, which loads, merges, saves and fires achievements. No three.js, no Game, and nothing touches the DOM when this file is
// imported. The match server's file store is in filestore.ts, so the browser bundle never pulls in Node's fs.
//
// The Steam bridge contract. The future desktop wrapper (Electron with steamworks.js) exposes this object to the page from its preload script as
// `globalThis.oreSteam`. Every function may return its value directly or as a Promise (an Electron preload usually answers through IPC, so a
// Promise). This file only ever calls what is listed here:
//
//   globalThis.oreSteam = {
//     cloud: {
//       isEnabled(): boolean,                        // Steam Cloud is on for this account and this game
//       readFile(name: string): string | null,       // a file's text, or null (or a throw) when there is no such file
//       writeFile(name: string, text: string): void, // writes the whole file; may throw (quota, Steam not running)
//     },
//     achievements: { activate(id: string): void },  // unlocks an achievement by its API name (ids in ACHIEVEMENTS, rack.ts)
//     stats: { setInt(name: string, n: number): void, store(): void },  // sets an int stat, then sends the stats to Steam
//   }
//
// File names on Steam Cloud are the store key plus ".json" (so "rack.json", "rack.next.json", "rack.bak.json").
import { validate, merge, earned, emptyRack, seal, type Rack, type Counts, type Result } from './rack';

export interface Store {
  name: string;
  ready(): Promise<boolean>;
  read(key: string): Promise<string | null>;
  write(key: string, text: string): Promise<void>;
  unlock?(achievementId: string): Promise<void>;
  stat?(name: string, value: number): Promise<void>;
}

/** Keeps everything in a Map. For tests and the server; also the last fallback in the browser. */
export class MemoryStore implements Store {
  name = 'memory'; data = new Map<string, string>(); unlocked: string[] = []; stats = new Map<string, number>();
  async ready() { return true; }
  async read(key: string) { return this.data.has(key) ? this.data.get(key)! : null; }
  async write(key: string, text: string) { this.data.set(key, text); }
  async unlock(id: string) { this.unlocked.push(id); }
  async stat(name: string, value: number) { this.stats.set(name, value); }
}

/** The part of localStorage this file uses (so a test can pass a fake one). */
export interface KV { getItem(k: string): string | null; setItem(k: string, v: string): void; }
/** The browser's localStorage, under a key prefix. When storage is blocked (private windows, blocked site data) or a write throws (full), it
 *  keeps the data in memory instead, sets `persistent` false and says why in `note`; nothing is lost while the page stays open. */
export class BrowserStore implements Store {
  name = 'browser'; persistent = true; note = ''; private mem = new Map<string, string>(); private ls: KV | null;
  constructor(storage?: KV | null, private prefix = 'oreElse.') {
    let ls: KV | null = null;
    try { ls = storage === undefined ? (globalThis as any).localStorage ?? null : storage; } catch (e) { this.note = `storage blocked: ${(e as Error)?.message ?? e}`; }
    if (!ls) { this.persistent = false; this.note ||= 'no localStorage: keeping the rack in memory only'; }
    this.ls = ls;
  }
  async ready() { return true; }
  async read(key: string) {
    if (this.mem.has(key)) return this.mem.get(key)!;
    if (!this.ls) return null;
    try { return this.ls.getItem(this.prefix + key); } catch (e) { this.off(e); return null; }
  }
  async write(key: string, text: string) {
    this.mem.set(key, text);
    if (!this.ls) return;
    try { this.ls.setItem(this.prefix + key, text); this.mem.delete(key); } catch (e) { this.off(e); }
  }
  private off(e: unknown) { this.persistent = false; this.note = `storage failed, keeping memory only: ${(e as Error)?.message ?? e}`; }
}

/** The bridge shape described at the top of this file. */
export interface SteamBridge {
  cloud: { readFile(name: string): unknown; writeFile(name: string, text: string): unknown; isEnabled(): unknown };
  achievements: { activate(id: string): unknown };
  stats: { setInt(name: string, n: number): unknown; store(): unknown };
}
/** Steam Cloud, achievements and stats through the bridge. */
export class SteamStore implements Store {
  name = 'steam';
  constructor(private bridge: SteamBridge = (globalThis as any).oreSteam) {}
  async ready() { try { return !!this.bridge && !!(await this.bridge.cloud.isEnabled()); } catch { return false; } }
  async read(key: string) {
    let t: unknown; try { t = await this.bridge.cloud.readFile(key + '.json'); } catch { return null; }
    return typeof t === 'string' ? t : null;
  }
  async write(key: string, text: string) { await this.bridge.cloud.writeFile(key + '.json', text); }
  async unlock(id: string) { await this.bridge.achievements.activate(id); }
  async stat(name: string, value: number) { await this.bridge.stats.setInt(name, Math.floor(value)); await this.bridge.stats.store(); }
}

/** The best store this machine has: Steam when the bridge is there and its cloud is on, else the browser's storage, else memory. */
export async function pickStore(): Promise<Store> {
  const b = (globalThis as any).oreSteam;
  if (b && b.cloud) { const s = new SteamStore(b); if (await s.ready()) return s; }
  const bs = new BrowserStore(); if (bs.persistent) return bs;
  return new MemoryStore();
}

/** Steam stat names for the counts that are sent as stats (counts field -> stat API name). */
export const STATS: Partial<Record<keyof Counts, string>> = { racked: 'GUNS_RACKED', gold: 'ONEOFFS_RACKED', weakKills: 'WEAK_KILLS', kills: 'HAND_KILLS', matches: 'MATCHES', bringWins: 'BRING_WINS',
  foundIssue: 'FOUND_ISSUE', foundTuned: 'FOUND_TUNED', foundFitted: 'FOUND_FITTED', foundPrize: 'FOUND_PRIZE', foundOneoff: 'FOUND_ONEOFF' };

export interface SaveOpts {
  store: Store;            // the main store (Steam, or the browser)
  local?: Store | null;    // a second copy kept on this machine (the browser's, when the main store is Steam); left out, there is none
  key?: string;            // the key the rack is kept under (default 'rack'); key.next and key.bak are used too
  delay?: number;          // ms to wait after a change before saving (default 1500): changes in that time are saved once
  now?: () => number;      // the clock (ms), for tests
}
/** Loads a rack, keeps it, saves it. How it never loses a rack:
 *  - a save writes the new text to key.next first, then copies the current key (if it reads as a good rack) to key.bak, then writes key;
 *  - a load reads key and key.next and takes the newer good one (checksum right); if neither is good it takes key.bak; if that is bad too it
 *    takes what it could read of key, and says so in notes;
 *  - a failed write leaves the rack in memory, marked unsaved, and the next flush tries again;
 *  - a rack from a newer game version is never written over: RackSave goes read-only and refuses changes.
 *  With two stores (Steam and the browser), both are read, the two racks are merged (see merge in rack.ts) and both are written. */
export class RackSave {
  rack: Rack = emptyRack(); readOnly = false; notes: string[] = []; dirty = false; loaded = false;
  readonly key: string; private timer: any = null; private sent = new Map<string, number>(); private stores: Store[];
  constructor(private o: SaveOpts) { this.key = o.key ?? 'rack'; this.stores = [o.store, ...(o.local && o.local !== o.store ? [o.local] : [])]; }
  private now() { return this.o.now ? this.o.now() : Date.now(); }

  /** Reads one store: the newer good copy of key and key.next, else key.bak, else whatever could be read of key. */
  async readFrom(s: Store): Promise<{ rack: Rack | null; readOnly: boolean; note: string }> {
    const get = async (k: string) => { try { const t = await s.read(k); return t == null ? null : validate(t); } catch { return null; } };
    const [main, next] = [await get(this.key), await get(this.key + '.next')];
    if (main?.readOnly || next?.readOnly) return { rack: (main?.readOnly ? main : next)!.rack, readOnly: true, note: `${s.name}: ${(main?.readOnly ? main : next)!.notes.join('; ')}` };
    const good = [main, next].filter(c => c && c.sumOk).sort((a, b) => b!.rack.t - a!.rack.t);
    if (good.length) return { rack: good[0]!.rack, readOnly: false, note: '' };
    const bak = await get(this.key + '.bak');
    if (bak && bak.sumOk) return { rack: bak.rack, readOnly: false, note: `${s.name}: main copy damaged, loaded the backup` };
    if (main) return { rack: main.rack, readOnly: false, note: `${s.name}: main copy damaged and no good backup; kept what could be read (${main.notes.join('; ')})` };
    return { rack: null, readOnly: false, note: '' };
  }
  /** Loads from every store and merges. Returns the rack (also kept in this.rack). */
  async load(): Promise<Rack> {
    let rack: Rack | null = null, ro = false; this.notes = [];
    for (const s of this.stores) {
      if (!(await s.ready().catch(() => false))) { this.notes.push(`${s.name}: not ready`); continue; }
      const r = await this.readFrom(s); if (r.note) this.notes.push(r.note);
      if (r.readOnly) { ro = true; rack = r.rack; break; }
      if (r.rack) { if (rack) { const m = merge(rack, r.rack); rack = m.rack; if (m.pushed.length) this.notes.push(`merge pushed ${m.pushed.length} guns off the full rack`); } else rack = r.rack; }
    }
    this.rack = rack ?? emptyRack(this.now()); this.readOnly = ro; this.loaded = true;
    for (const k of Object.keys(STATS) as (keyof Counts)[]) this.sent.set(k, this.rack.counts[k]);
    // Copies that differed (one store empty, or two copies merged) are brought level on the next save.
    if (!ro && this.stores.length > 1) this.dirty = true;
    return this.rack;
  }
  /** Applies a change (a function from rack.ts: addItem, scrap, pickBring, addCounts...) and saves soon after. Refused while read-only. */
  change(fn: (r: Rack) => Result | Rack): Result {
    if (this.readOnly) return { ok: false, rack: this.rack, why: 'read-only: this rack was saved by a newer game' };
    const out = fn(this.rack), res: Result = 'ok' in out ? out : { ok: true, rack: out };
    if (res.ok) { this.rack = res.rack; this.dirty = true; this.schedule(); }
    return res;
  }
  private schedule() {
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; void this.flush(); }, this.o.delay ?? 1500);
    this.timer?.unref?.();
  }
  /** Fires achievements the counts have newly earned (each once: fired ids are kept in rack.ach) and sends changed stats. */
  async fire(): Promise<string[]> {
    if (this.readOnly) return [];
    const fresh = earned(this.rack.counts).filter(id => !this.rack.ach.includes(id)), done: string[] = [];
    for (const id of fresh) {
      let ok = true; for (const s of this.stores) if (s.unlock) { try { await s.unlock(id); } catch { ok = false; } }
      if (ok) done.push(id);
    }
    if (done.length) { this.rack = seal({ ...this.rack, ach: [...this.rack.ach, ...done] }); this.dirty = true; }
    for (const k of Object.keys(STATS) as (keyof Counts)[]) {
      const v = this.rack.counts[k]; if (this.sent.get(k) === v) continue;
      let ok = true; for (const s of this.stores) if (s.stat) { try { await s.stat(STATS[k]!, v); } catch { ok = false; } }
      if (ok) this.sent.set(k, v);
    }
    return done;
  }
  /** Saves now (cancelling a waiting save). True when every store took the write. */
  async flush(): Promise<boolean> {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (this.readOnly) return false;
    await this.fire();
    if (!this.dirty) return true;
    const text = JSON.stringify(this.rack); let all = true;
    for (const s of this.stores) if (!(await this.writeTo(s, text))) all = false;
    if (all) this.dirty = false;
    return all;
  }
  private async writeTo(s: Store, text: string): Promise<boolean> {
    try {
      await s.write(this.key + '.next', text);
      const cur = await s.read(this.key).catch(() => null);
      if (cur != null && cur !== text && validate(cur).sumOk) await s.write(this.key + '.bak', cur);
      await s.write(this.key, text);
      return true;
    } catch (e) { this.notes.push(`${s.name}: save failed (${(e as Error)?.message ?? e}); kept in memory, will try again`); return false; }
  }
}
