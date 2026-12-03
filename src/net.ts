// The browser's side of a multiplayer match: one WebSocket to the match server.
import type { TeamPlan } from './core/sides';
import { pong } from './netping';
export interface LobbyPlayer { id: number; name: string; ready: boolean; team: number }
export interface Lobby { code: string; you: number; host: number; map: number; /** A made map's code, or '' (see mapcode.ts). */ plan?: string; diff: number; out?: number; /** A team game or free-for-all, if the host set one. */ mt?: TeamPlan | null; players: LobbyPlayer[]; state: 'lobby' | 'play' }

export class Net {
  ws: WebSocket | null = null; id = 0; unit = 0; lobby: Lobby | null = null; open = false;
  /** Snapshots and other in-match messages wait here until the game loop is ready for them. */
  inbox: any[] = []; out: any[][] = []; sendT = 0; lastSnap = 0;
  /** Set when this connection watches instead of playing: whose body the view follows (see follow in src/netgame.ts). */
  watch: { follow: number; team: number } | null = null;
  /** The name the server kept the last match under, as a replay ('' when it was too short to keep). */
  replay = '';
  /** Other bodies are drawn a fixed moment behind the host between snapshots (src/netmove.ts). Off for a replay played in the page, whose
   *  clock jumps, pauses and runs at other speeds: there they ease toward the newest snapshot as before. */
  smooth = true;
  /** How fast the match runs, from the lobby rules (1 is normal). The page's clock runs this much faster too. */
  speed = 1;
  /** The rating change from the last ranked match, if it was one: before and after (see server/ranked.ts). */
  rank: { before: number; after: number; delta: number; provisional: boolean } | null = null;
  onLobby: (l: Lobby) => void = () => { /* set by the menu */ };
  onBegin: (m: { out?: number; plan?: string; map: number; diff: number; unit: number; names: Record<number, string>; ph?: number[][]; team?: number; teams?: Record<number, number>; eco?: number; /** A team game or free-for-all (see TeamPlan in src/core/sides.ts). */ mt?: TeamPlan | null }) => void = () => { /* set by the menu */ };
  onError: (msg: string) => void = () => { /* set by the menu */ };
  onClose: () => void = () => { /* set by the menu */ };
  /** Any other message from the server (the ranked queue's, see src/ranked.ts). */
  onOther: (m: any) => void = () => { /* set by the ranked panel */ };
  /** The rack the server keeps for this name (server/racks.ts), as it last sent it: null until it has, or when it keeps none yet. */
  rack: { items: { code: number; id: string; at: number; from?: string }[]; bring: string[] } | null = null;
  /** The server's last word on the rack: a rack, none yet (fresh: the page may send its own once), or a refusal. */
  onRack: (m: any) => void = () => { /* set by the menu */ };

  connect(url: string) {
    return new Promise<void>((res, rej) => {
      let done = false; const fail = (m: string) => { if (!done) { done = true; rej(new Error(m)); } };
      try { this.ws = new WebSocket(url); } catch (e) { fail('That server address did not work.'); return; }
      const ws = this.ws; setTimeout(() => fail('No answer from the server.'), 7000);
      ws.onopen = () => { this.open = true; done = true; res(); };
      ws.onerror = () => fail('Could not reach the server.');
      ws.onclose = () => { const was = this.open; this.open = false; if (was) this.onClose(); };
      ws.onmessage = e => {
        let m: any; try { m = JSON.parse(String(e.data)); } catch (x) { return; }
        if (m.t === 's' || m.t === 'yo' || m.t === 'over') this.take(m);
        else if (m.t === 'lobby') { this.lobby = m; this.id = m.you; this.onLobby(m); }
        else if (m.t === 'begin') this.begin(m);
        else if (m.t === 'err') this.onError(m.msg);
        else if (m.t === 'po') pong(this, m);   // the answer to a delay question (src/netping.ts)
        else if (m.t === 'rack') { if (m.rack !== undefined) this.rack = m.rack; this.onRack(m); }
        else this.onOther(m);
      };
    });
  }
  /** A match starts (or is joined). A watcher starts by following the first player on the list. */
  begin(m: any) { this.replay = ''; this.rank = null; this.speed = m.speed > 0 ? +m.speed : 1; this.unit = m.unit; this.inbox = []; this.out = []; this.watch = m.watch ? { follow: +(Object.keys(m.names || {})[0] || 0), team: 0 } : null; this.onBegin(m); }
  /** A message from wherever the match runs: the server, or a replay playing in this page. */
  take(m: any) { if (m.t === 'over') { this.replay = m.replay || ''; this.rank = m.rank || null; } if (m.t === 's' || m.t === 'yo' || m.t === 'over') { if (m.t === 's') { this.lastSnap = performance.now(); m.at = this.lastSnap / 1000; }   /* when it came in: the host's clock is reckoned from it (src/netmove.ts) */ this.inbox.push(m); if (this.inbox.length > 600) this.squash(); } else if (m.t === 'begin') this.begin(m); }
  /** Nobody is reading the mail (a hidden tab, say). Fold the oldest world picture into the next one, keeping its events, so the pile stays small. */
  squash() { const i = this.inbox.findIndex(x => x.t === 's'), j = this.inbox.findIndex((x, k) => k > i && x.t === 's'); if (i < 0 || j < 0) return; this.inbox[j].e = this.inbox[i].e.concat(this.inbox[j].e); this.inbox.splice(i, 1); }
  send(o: any) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }
  /** Queues one action for the server. It goes out with the next position update. */
  cmd(...a: any[]) { this.out.push(a); }
  flush(me: any[] | null) { if (!me && !this.out.length) return; this.send({ t: 'in', me, c: this.out }); this.out = []; }
  close() { this.open = false; try { this.ws?.close(); } catch (e) { /* already gone */ } this.ws = null; }
}
