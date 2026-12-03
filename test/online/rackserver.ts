// The rack on a real match server (dist/server.mjs, RACK_DIR set): a name's key, the browser's rack taken once on first join and refused after,
// the server's copy sent back on the next join (it wins over the browser's), a wrong key refused, the bring list kept on the server, and the
// lobby's Brought guns switch: off unless the host sets it, shown to everyone in the lobby, and what each kind of lobby's match is told
// (versus off, versus on, co-op).
// Needs a build (npm run build). Run: node tools/run-ts.mjs test/online/rackserver.ts
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// @ts-ignore: plain JavaScript helpers shared by the online tests
import { server, client, checker, sleep } from './lib.mjs';
import { emptyRack, addItem, pickBring, type Rack } from '../../src/loot/rack';
import { makeItem, itemCode } from '../../src/loot/items';

const { check, done } = checker();
const S = await server(8163, { RACK_DIR: mkdtempSync(join(tmpdir(), 'rackdir-')), ORE_TRUCE: '1' });
let r: Rack = emptyRack(1000); for (let i = 0; i < 3; i++) r = (addItem(r, { code: makeItem(itemCode({ family: 'rifle', grade: 'fitted', seed: 40 + i })).code, id: 'g' + i, at: 1000 + i }, 1000 + i) as any).rack;
r = (pickBring(r, ['g0', 'g2'], 1100) as any).rack;
try {
  const A = await client(S.url, 'Ada'); A.send({ t: 'create', name: 'Ada', key: '' });
  const first = await A.wait((m: any) => m.t === 'rack'); check(first.fresh === 1 && first.rack === null && /^[a-f0-9]{32}$/.test(first.key), 'first join: the server keeps no rack for the name yet and hands the browser a key');
  A.send({ t: 'rackup', rack: r }); const took = await A.wait((m: any) => m.t === 'rack' && m.took); check(took.rack.items.length === 3 && took.rack.bring.join() === 'g0,g2', 'the browser\'s rack is taken once: three guns, two marked');
  A.send({ t: 'rackup', rack: emptyRack(5) }); const no = await A.wait((m: any) => m.t === 'rack' && m.refused); check(/already/.test(no.refused) && no.rack.items.length === 3, `a second import is refused ("${no.refused}")`);
  A.send({ t: 'bring', ids: ['g1'] }); const br = await A.wait((m: any) => m.t === 'rack' && m.rack?.bring?.join() === 'g1'); check(!!br, 'marking guns to bring changes the server\'s copy');
  // the lobby switch: off unless set, and everyone sees it
  const code = (await A.wait((m: any) => m.t === 'lobby' && m.code)).code; const lob0 = A.last('lobby'); check(lob0.guns === 0, 'a new lobby has Brought guns off');
  const B = await client(S.url, 'Bo'); B.send({ t: 'join', code, name: 'Bo', key: '' }); await B.wait((m: any) => m.t === 'lobby' && m.code === code);
  B.send({ t: 'set', guns: true }); await sleep(300); check(B.last('lobby').guns === 0, 'only the host can turn it on');
  B.send({ t: 'team', v: 1 }); await A.wait((m: any) => m.t === 'lobby' && m.players.some((p: any) => p.name === 'Bo' && p.team === 1));
  B.send({ t: 'ready', v: true }); await A.wait((m: any) => m.t === 'lobby' && m.players.every((p: any) => p.ready || p.id === m.host));
  A.send({ t: 'start' }); const b1 = await A.wait((m: any) => m.t === 'begin'); check(b1.guns === 'off', `a versus match with the switch off is told guns '${b1.guns}': no racked gun comes in, whatever the browser asked`);
  A.send({ t: 'leave' }); B.send({ t: 'leave' }); await sleep(300);
  // the server's copy wins on the next join; a wrong key gets nothing
  const A2 = await client(S.url, 'Ada again'); A2.send({ t: 'create', name: 'Ada', key: first.key }); const back = await A2.wait((m: any) => m.t === 'rack');
  check(!back.fresh && back.rack.items.length === 3 && back.rack.bring.join() === 'g1', 'joining again with the key: the server sends its own copy (bring list as last set on the server)');
  const X = await client(S.url, 'Impostor'); X.send({ t: 'create', name: 'ada', key: 'a'.repeat(32) }); const xr = await X.wait((m: any) => m.t === 'rack');
  check(xr.rack === null && !!xr.err, `the same name with another key gets no rack ("${xr.err}")`);
  const code2 = (await A2.wait((m: any) => m.t === 'lobby' && m.code)).code; A2.send({ t: 'set', guns: true });
  const B2 = await client(S.url, 'Bo2'); B2.send({ t: 'join', code: code2, name: 'Bo', key: '' }); const seen = await B2.wait((m: any) => m.t === 'lobby' && m.code === code2 && m.guns === 1);
  check(!!seen, 'with the host\'s switch on, everyone in the lobby is shown it');
  B2.send({ t: 'team', v: 1 }); await A2.wait((m: any) => m.t === 'lobby' && m.players.some((p: any) => p.name === 'Bo' && p.team === 1)); B2.send({ t: 'ready', v: true }); await A2.wait((m: any) => m.t === 'lobby' && m.players.every((p: any) => p.ready || p.id === m.host));
  A2.send({ t: 'start' }); const b2 = await A2.wait((m: any) => m.t === 'begin'); check(b2.guns === 'bring', 'versus with the switch on: bring two');
  A2.send({ t: 'leave' }); B2.send({ t: 'leave' }); await sleep(300);
  const C = await client(S.url, 'Cy'); C.send({ t: 'create', name: 'Cy', key: '' }); const code3 = (await C.wait((m: any) => m.t === 'lobby' && m.code)).code;
  const D = await client(S.url, 'Di'); D.send({ t: 'join', code: code3, name: 'Di', key: '' }); await D.wait((m: any) => m.t === 'lobby' && m.code === code3); D.send({ t: 'ready', v: true }); await C.wait((m: any) => m.t === 'lobby' && m.players.length === 2 && m.players.every((p: any) => p.ready || p.id === m.host));
  C.send({ t: 'start' }); const b3 = await C.wait((m: any) => m.t === 'begin'); check(b3.guns === 'bring', 'co-op (both on one side), switch off: bring two all the same');
  for (const c of [A, B, A2, B2, X, C, D]) c.close();
} catch (e) { check(false, 'the test ran to the end: ' + ((e as Error)?.message || e)); }
S.stop(); done('rack server');
