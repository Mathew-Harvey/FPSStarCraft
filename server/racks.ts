// The racks the match server keeps: each player's saved guns for online play, one rack per name, kept with FileStore (src/loot/filestore.ts)
// under RACK_DIR, or only in memory when that is unset. The server's copy is the one that counts online: a browser's own rack is taken once,
// the first time a name has none here (checked: a good checksum, every code valid, no more than the rack holds), and after that the server
// sends its copy to the browser and every change goes through a server command.
//
// Who a rack belongs to: the same thing ranked play uses, a name and the key the server handed the browser for it the first time (kept in the
// browser's localStorage, see src/ranked.ts). A name that plays ranked is checked against its ranked key; any other name gets a key of its
// own here the first time it keeps a rack. That is a weak identity: the key is a secret in one browser's storage, there is no account and no
// password, a cleared browser loses the key (and the rack with it), and anyone who reads the key can use the rack.
import { createHash, randomBytes } from 'node:crypto';
import { FileStore } from '../src/loot/filestore';
import { MemoryStore, RackSave, type Store } from '../src/loot/save';
import { validate, RACK_ALL, type Rack } from '../src/loot/rack';
import { isValidCode } from '../src/loot/items';

const hash = (k: string) => createHash('sha256').update('ore-else-rack:' + k).digest('hex').slice(0, 32);
const low = (n: string) => n.toLowerCase();

/** Why a rack sent for first-time import is refused, or '' when it is taken. */
export function importWhy(input: unknown): string {
  let raw: any = input; if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch { return 'not a rack'; } }
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items)) return 'not a rack';
  if (raw.items.length > RACK_ALL) return `more than ${RACK_ALL} guns`;   // and no more than RACK.cap a side: validate says 'over capacity'
  if (!raw.items.every((x: any) => x && isValidCode(x.code))) return 'a gun with an invalid code';
  const c = validate(raw); if (c.readOnly) return 'from a newer game'; if (!c.sumOk) return 'checksum does not match'; if (!c.ok) return c.notes.join('; ') || 'damaged';
  return '';
}

export interface Held { name: string; save: RackSave; /** No rack was kept under this name before this connection: the browser may send one, once. */ fresh: boolean }
export class Racks {
  store: Store; private open = new Map<string, Promise<RackSave>>();
  constructor(dir = '', public now: () => number = Date.now) { this.store = dir ? new FileStore(dir) : new MemoryStore(); }
  /** The rack kept under a name (loaded once and kept open). */
  private rack(name: string) { const k = low(name); let p = this.open.get(k); if (!p) { const s = new RackSave({ store: this.store, key: 'rack.' + k, delay: 500, now: this.now }); p = s.load().then(() => s); this.open.set(k, p); } return p; }
  /** Checks a name's key and opens its rack. `ranked` is the ranked store's say on the key (undefined when the name has never played ranked).
   *  A name with no key here and no ranked record is given one: the browser's own when it is a well-formed one, else a new one. */
  async claim(name: string, key: string, ranked?: boolean): Promise<{ ok: false; why: string } | { ok: true; key: string; held: Held }> {
    const k = low(name), idKey = 'id.' + k; let given = key;
    const was = await this.store.read(idKey).catch(() => null);
    if (ranked === false) return { ok: false, why: 'That name is kept by somebody else on this server.' };
    if (ranked === undefined) {
      if (was) { if (!key || hash(key) !== was.trim()) return { ok: false, why: 'Somebody else keeps a rack under that name on this server. Pick another name, or play from the browser you kept it from.' }; }
      else { given = key && /^[a-f0-9]{24,64}$/.test(key) ? key : randomBytes(16).toString('hex'); await this.store.write(idKey, hash(given)); }
    }
    const save = await this.rack(name), there = await this.store.read('rack.' + k).catch(() => null);
    return { ok: true, key: given, held: { name, save, fresh: there == null } };
  }
  /** First-time import: the browser's rack becomes the server's copy, if none was kept and it passes importWhy. '' when taken. */
  async take(h: Held, input: unknown): Promise<string> {
    if (!h.fresh) return 'the server already keeps a rack for this name'; const why = importWhy(input); if (why) return why;
    const r = validate(input).rack; h.fresh = false; h.save.change(() => ({ ok: true, rack: r }) as const); await h.save.flush(); return '';
  }
}
/** The parts of a rack a browser is sent. */
export const rackMsg = (r: Rack) => ({ v: r.v, t: r.t, items: r.items, bring: r.bring, counts: r.counts, ach: r.ach, sum: r.sum });
