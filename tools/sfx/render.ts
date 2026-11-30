// Renders every sound the game can make to a WAV, through the game's own mix, so they can be measured (tools/sfx/audit.py)
// and looked at without ears. Built and driven by tools/sfx/render.mjs.
import { initAudio, sets, soundsReady, renderOffline, kit, babble, playTheme, THEMES } from '../../src/audio';
import { CAST, lowNote } from '../../src/sound-abilities';
type Job = [string, number, () => void];
const jobs: Job[] = [];
const ARGS: Record<string, any[]> = { ko: [1, true], step: [false, false], streak: [4], reload: [1.5, 'linesman'], impact: [1, 0, true], ricochet: [1, 2], bodyfall: [1, 0], shatter: [1, true], splat: [1, true], zoom: [true], whiz: [1, 0, 1, 0], brass: [.05, 0], tail: [1, 0], chain: [1], stepAt: [.5, 0, 1, 0], confirm: [1, false, 0], guard: [0, 0] };
for (const k of Object.keys(sets.sampled)) jobs.push(['ui-' + k, k === 'win' || k === 'lose' || k === 'reload' ? 2.4 : 1.6, () => (sets.sampled as any)[k](...(ARGS[k] || []))]);
// the show side of shooting (stage 1b): the other settings of the new sounds
const MORE: [string, string, any[]][] = [['whiz-far', 'whiz', [.35, 0, 0, 0]], ['whiz-left', 'whiz', [1, -1, .7, 0]], ['brass-long', 'brass', [.05, 1]], ['brass-shell', 'brass', [.05, 2]], ['tail-open', 'tail', [0, 0]], ['tail-wall-long', 'tail', [1, 2]], ['tail-open-scatter', 'tail', [0, 1]], ['chain-6', 'chain', [6]], ['kill-weak', 'kill', [true]], ['reload-scatter', 'reload', [1.5, 'breacher']], ['reload-long', 'reload', [2, 'longshot']], ['reload-pistol', 'reload', [1.2, 'patch']], ['ricochet-wood', 'ricochet', [1, 5]], ['ricochet-ooze', 'ricochet', [1, 6]]];
for (const [n, k, a] of MORE) jobs.push(['ui-' + n, 2.4, () => (sets.sampled as any)[k](...a)]);
// stage 8b: steps per side and gait (and a heavy Ironhold walk), the kill ladder per side with its weak-point layer, and the guard cues
const SIDES = ['iron', 'veyl', 'gloam'], GAITS = ['walk', 'sprint', 'crouch', 'land', 'scrape', 'push'], GUARD = ['break', 'regrow', 'mark'];
for (let s = 0; s < 3; s++) {
  GAITS.forEach((gt, i) => jobs.push([`hear-step-${SIDES[s]}-${gt}`, 1, () => (sets.sampled as any).stepAt(.5, s, 1, i)]));
  for (let n = 1; n <= 5; n++) jobs.push([`hear-confirm-${SIDES[s]}-${n}`, 1.6, () => (sets.sampled as any).confirm(n, false, s)]);
  jobs.push([`hear-confirm-${SIDES[s]}-1-weak`, 1.6, () => (sets.sampled as any).confirm(1, true, s)]);
  GUARD.forEach((w, i) => jobs.push([`hear-guard-${SIDES[s]}-${w}`, 1.6, () => (sets.sampled as any).guard(s, i)]));
}
jobs.push(['hear-step-iron-heavy', 1, () => (sets.sampled as any).stepAt(.5, 0, 2, 0)]);
for (const k of Object.keys(CAST)) jobs.push(['ab-' + k, 3.2, () => CAST[k](1)]);
jobs.push(['ab-player.lownote', 3.2, () => lowNote(1)]);
for (const k of ['brew', 'buzz', 'veylhum', 'engine_low', 'engine_small', 'rotor', 'crickets', 'swamp']) jobs.push(['loop-' + k, 2.5, () => kit.S(k, .4, { jit: 0 })]);
// One spoken line for a few speakers of each side (0 Ironhold, 1 Veyl, 2 Gloam), so the voices can be measured and heard on the board.
for (const [who, side] of [['Quartermaster', 0], ['Lookout', 0], ['Linesman', 0], ['Breacher', 0], ['Conductor', 1], ['Watcher', 1], ['Cantor', 1], ['Lancer', 1], ['Overgrowth', 2], ['Rootwatch', 2], ['Snapper', 2], ['Mulcher', 2]] as [string, number][]) jobs.push([`voice-${side}-${who.toLowerCase()}`, 2.2, () => babble(who, 60, side)]);
// Each side's theme, calm and in a fight, 24 seconds each.
for (let s = 0; s < 3; s++) for (const [nm, heat] of [['calm', .25], ['fight', 1]] as [string, number][]) jobs.push([`music-${s}-${THEMES[s].name.toLowerCase()}-${nm}`, 24, () => playTheme(s, heat, 24)]);
const b64 = (f: Float32Array) => { const u = new Uint8Array(f.buffer); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
(window as any).renderAll = async (only?: string) => {
  initAudio(); for (let i = 0; i < 100 && !soundsReady(); i++) await new Promise(r => setTimeout(r, 100));
  const out: Record<string, [string, string]> = {};
  for (const [name, secs, f] of jobs) { if (only && !name.includes(only)) continue; const b = await renderOffline(secs, f); if (b) out[name] = [b64(b.getChannelData(0)), b64(b.getChannelData(1))]; }
  return out;
};
