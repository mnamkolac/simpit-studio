// The DCS test (npm run test:dcs) against a stand-in DCS: finds what is wrong, leaves the dangerous things alone, puts everything back.
import { describe, expect, it } from 'vitest';
import type { AircraftPack } from '../../src/generated/aircraft-pack';
import type { Profile } from '../../src/generated/profile';
import { type Care, Heard, check, report } from '../../src/link/check';
import type { Io } from '../../src/link/sim';
import { DcsBios } from '../../src/link/sims/dcs';
import { care as all } from '../../tools/aircraft/dcs-care.mjs';
import { files, json } from '../packs';
import { PaperDcs } from './paper';

const cares = all as Record<string, Care>, profiles: Profile[] = files('packs/profiles').map(json);
const packOf = (id: string): AircraftPack => json(`packs/aircraft/${id}.json`);

async function sit(id: string, prepare: (dcs: PaperDcs) => void = () => {}, answer: (text: string) => boolean | null = () => null) {
  const pack = packOf(id), dcs = new PaperDcs(profiles.find(p => p.cockpit === id && p.same)!.match![0]!, id), heard = new Heard(), said: string[] = [], asked: string[] = [];
  for (const [name, s] of Object.entries(pack.signals)) if (s.read) dcs.values.set(name, 0);
  for (const c of pack.controls) for (const l of c.logic ?? []) {
    if (l.mode === 'encoder') dcs.moves.set(l.signal, { gauge: l.signal, by: 1 });
    if (l.mode === 'encoder' && !Number.isFinite(Number(l.inc))) dcs.moves.delete(l.signal);
    if (l.mode === 'follow') { dcs.moves.set(l.signal, { gauge: l.readback, by: 0.2 }); dcs.values.set(l.readback, 32768); }
  }
  prepare(dcs);
  const before = new Map(dcs.values);
  let take: (d: Uint8Array) => void = () => {}, now = 0;
  const io = { udp: async (_o: unknown, on: typeof take) => { take = on; return { send: (d: Uint8Array) => dcs.hears(d), close() {} }; }, text: async (n: string) => dcs.files(n) } as unknown as Io;
  const sim = new DcsBios(io, { changed() {}, start() {}, value: (n, v) => heard.value(n, v), say: t => { said.push(t); } });
  const wait = async (ms: number) => { for (let t = 0; t < ms; t += 25) { now += 25; take(dcs.exports()); sim.tick(now); } await Promise.resolve(); };
  await sim.open();
  for (let i = 0; i < 40; i++) { await wait(200); await new Promise(r => setImmediate(r)); }
  sim.watch(pack.controls.flatMap(c => (c.logic ?? []).flatMap(l => (l.mode === 'follow' ? [l.signal, l.readback] : [l.signal]))));
  await wait(200);
  dcs.clear();
  const found = await check(pack, sim, heard, { wait, say: t => { said.push(t); }, ask: async t => { asked.push(t); return answer(t); } }, cares[id]!);
  await wait(200);
  return { pack, dcs, before, found, said, asked, bad: found.filter(f => f.verdict === 'bad' || f.verdict === 'look') };
}

describe.each(Object.keys(cares))('%s', id => {
  it('is tried completely, nothing dangerous is touched, and everything is put back', async () => {
    const care = cares[id]!, down = Object.entries(care.stands).map(([s, at]) => [s, Math.max(0, packOf(id).signals[s]!.read!.positions?.indexOf(at) ?? 0)] as const);
    const { pack, dcs, before, found, bad } = await sit(id, d => { for (const [s, v] of down) d.values.set(s, v); });
    expect(bad).toEqual([]);
    const signals = new Set(pack.controls.flatMap(c => (c.logic ?? []).filter(l => l.mode !== 'output').map(l => l.signal)));
    expect(new Set(found.map(f => f.signal))).toEqual(signals);
    for (const s of [...Object.keys(care.skip), ...Object.keys(care.stands)]) { expect(signals.has(s), s).toBe(true); expect(dcs.lines.filter(l => l.startsWith(`${s} `)), s).toEqual([]); }
    for (const [s, v] of before) if (!pack.controls.some(c => c.logic?.some(l => l.mode === 'follow' && l.readback === s))) expect(Math.abs(dcs.values.get(s)! - v), s).toBeLessThan(2000);
    // each position was sent
    for (const c of pack.controls) for (const l of c.logic ?? []) if (l.mode === 'position' && l.send !== 'step-until' && !care.skip[l.signal] && care.stands[l.signal] === undefined) for (const k of l.contacts) { const v = c.contacts!.find(x => x.key === k)!.value; if (typeof v === 'number') expect(dcs.lines, `${l.signal} ${v}`).toContain(`${l.signal} ${v}`); }
  }, 60000);
});

describe('what it finds', () => {
  it('switches that don\'t move, and only those', async () => {
    const { bad, said } = await sit('p-47d', d => { d.stubborn.add('MSB_GENERATOR'); d.stubborn.add('MIX_LVR'); d.values.set('GEAR_LVR', 1); });
    expect(bad.map(f => f.signal).sort()).toEqual(['MIX_LVR', 'MSB_GENERATOR']);
    expect(said.join('\n')).toContain('Generator (MSB_GENERATOR): doesn\'t go to 1 (ON); it stands at 0');
  }, 60000);
  it('a landing gear the wrong way round, without moving it', async () => {
    const { bad, dcs } = await sit('p-47d', d => { d.values.set('GEAR_LVR', 0); });
    expect(bad.map(f => f.text)).toEqual(['DOWN is 0 in the sim, but 1 in the pack']);
    expect(dcs.lines.some(l => l.startsWith('GEAR_LVR'))).toBe(false);
  }, 60000);
  it('the three numbers of the P-51D nobody knew', async () => {
    const { found, asked, pack } = await sit('p-51d', d => { d.values.set('LANDING_GEAR_CONTR0L_HANDLE', 1); }, t => (/diluter/i.test(t) ? true : /mask/i.test(t) ? false : null));
    const answers = Object.fromEntries(found.filter(f => f.verdict === 'answer').map(f => [f.signal, f.text]));
    expect(answers).toEqual({ LANDING_GEAR_CONTR0L_HANDLE: 'DOWN is 1, so the other position is 0', OXYGEN_AUTO_MIX: '"100% OXYGEN" is 1', RET_MASK_LVR: '"mask down" is not 1, so it is 0' });
    expect(asked.length).toBeLessThan(15);
    expect(report(pack, 'P-51D-30-NA', found)).toMatch(/NUMBERS FOUND OUT[^]*LEFT ALONE ON PURPOSE/);
  }, 60000);
});
