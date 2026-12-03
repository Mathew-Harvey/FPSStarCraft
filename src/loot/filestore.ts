// A Store (see save.ts) for the match server: one JSON file per key (a ranked name's rack) under a directory. Node only. Node's fs is
// imported inside the functions, the first time one runs, so nothing here pulls fs into a browser bundle that only imports the type.
import type { Store } from './save';

/** A key as a safe file name: letters, digits, '-' and '.' stay; anything else becomes '_' and its char code in hex. */
export const fileName = (key: string) => key.replace(/[^A-Za-z0-9.-]/g, c => '_' + c.charCodeAt(0).toString(16).padStart(4, '0')) + '.json';

export class FileStore implements Store {
  name = 'file';
  constructor(private dir: string) {}
  private async fs() { return await import('node:fs/promises'); }
  private path(key: string) { return `${this.dir.replace(/\/+$/, '')}/${fileName(key)}`; }
  async ready() { try { const fs = await this.fs(); await fs.mkdir(this.dir, { recursive: true }); return true; } catch { return false; } }
  async read(key: string) {
    const fs = await this.fs();
    try { return await fs.readFile(this.path(key), 'utf8'); } catch (e: any) { if (e?.code === 'ENOENT') return null; throw e; }
  }
  /** Writes to a temporary file and renames it over the old one, so a crash mid-write leaves the old file whole. */
  async write(key: string, text: string) {
    const fs = await this.fs(), p = this.path(key), tmp = `${p}.${process.pid}.${Date.now()}.tmp`;
    await fs.mkdir(this.dir, { recursive: true }); await fs.writeFile(tmp, text, 'utf8'); await fs.rename(tmp, p);
  }
}
