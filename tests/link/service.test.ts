// The PC program from the boards' bytes to the sims' messages and back.
import { describe, expect, it } from 'vitest';
import type { Profile } from '../../src/core/profile';
import type { LinkMap } from '../../src/link/map';
import { SIMS, Service, profileFor } from '../../src/link/service';
import { universal } from '../firmware/reference';
import { PaperDcs, PaperPc } from './paper';

const map: LinkMap = JSON.parse(universal({ P: { board: 'simpanel28', link: 'usb' }, Q: { board: 'pro-micro' }, F: { board: 'simpanel28', link: 'usb' }, S: { board: 'nano' }, I: { board: 'panel-56' } }).shared.find(f => f.path === 'simpit-link.json')!.text);
const profile = (sim: string, over: Partial<Profile>): Profile => ({ format: 'simpit-profile', version: 1, id: `t-${sim}`, cockpit: 'p-51d', name: 'Test', sim, simName: sim, map: [], out: [], ...over });

class World {
  pc = new PaperPc(map);
  ms = 0;
  s: Service;
  constructor(profiles: Profile[] = [], sims?: string[]) { this.s = new Service(this.pc, map, profiles, undefined, SIMS.filter(s => !sims || sims.includes(s.id))); }
  async run(ms: number) { for (const end = this.ms + ms; this.ms < end; this.ms += 20) { this.pc.beat(this.ms); this.s.tick(this.ms); await new Promise<void>(r => setImmediate(r)); } }
  static async dcs(profiles: Profile[] = []) { const w = new World(profiles, ['dcs']); w.pc.dcs = new PaperDcs('P-51D-30-NA', 'p-51d'); w.pc.dcs.on = true; await w.s.start(); return w; }
}
/** A plain switch of this cockpit: one contact, set directly */
const plain = map.selectors.find(s => s.contacts.length === 1 && !s.seek && s.rest !== null && s.contacts[0]!.value !== null)!;
const many = map.selectors.find(s => s.contacts.length > 1 && !s.seek && !s.hold && !s.onlyFrom && s.contacts.every(c => c.value !== null))!;

describe('boards', () => {
  it('opens only ports that can be a board, gives up on silent ones and says so', async () => {
    const w = new World([], []);
    w.pc.others = [{ name: 'COM9', usb: '1A86' }, { name: 'COM1' }, { name: 'COM12', usb: '0BDA' }];
    await w.s.start();
    await w.run(9000);
    expect(w.pc.opened.sort()).toEqual(['COM3', 'COM4', 'COM5', 'COM6', 'COM7', 'COM9']);
    expect([...w.s.boards.status.values()].map(b => b.state)).toEqual(['ok', 'ok', 'ok', 'ok', 'ok']);
    expect([...w.s.quiet]).toEqual(['COM9']);
    expect(w.s.log.map(l => l.text).join()).toMatch(/COM9 gives no answer/);
    w.pc.unplug('COM3');
    await w.run(100);
    expect([...w.s.boards.status.values()].map(b => b.state)).toEqual(['lost', 'ok', 'ok', 'ok', 'ok']);
  });
});

describe('DCS, the cockpit\'s own aircraft', () => {
  it('sends every switch when a mission starts, in the order of the cockpit, and then only what moves', async () => {
    const w = await World.dcs();
    await w.run(2500);
    expect(w.pc.dcs!.lines).toEqual([]); // DCS needs a moment after the start
    await w.run(6000);
    expect(w.s.active?.aircraft).toBe('P-51D-30-NA');
    const first = w.pc.dcs!.lines.filter(l => !/_TRIM /.test(l)), names = first.map(l => l.split(' ')[0]!), direct = map.selectors.filter(s => !s.seek && s.rest !== null).map(s => s.signal);
    expect(names.filter(n => direct.includes(n))).toEqual(direct);
    expect(first).toContain(`${plain.signal} ${plain.rest}`);
    w.pc.dcs!.clear();
    await w.run(1000);
    expect(w.pc.dcs!.lines.filter(l => !/_TRIM /.test(l))).toEqual([]);
    w.pc.of(plain.contacts[0]!.key).set(plain.contacts[0]!.key, true);
    await w.run(200);
    expect(w.pc.dcs!.lines.filter(l => !/_TRIM /.test(l))).toEqual([`${plain.signal} ${plain.contacts[0]!.value}`]);
  });
  it('doesn\'t report the gap between two contacts of a selector', async () => {
    const w = await World.dcs(), [a, b] = many.contacts as [LinkMap['selectors'][0]['contacts'][0], LinkMap['selectors'][0]['contacts'][0]];
    w.pc.of(a.key).set(a.key, true);
    await w.run(7000);
    w.pc.dcs!.clear();
    w.pc.of(a.key).set(a.key, false);
    await w.run(40);
    w.pc.of(b.key).set(b.key, true);
    await w.run(200);
    expect(w.pc.dcs!.lines.filter(l => l.startsWith(`${many.signal} `))).toEqual([`${many.signal} ${b.value}`]);
  });
  it('a lever waits at its detents: only the neighbour leads to the rest position', async () => {
    const lever = map.selectors.find(s => s.onlyFrom)!, near = lever.contacts.find(c => lever.onlyFrom!.includes(c.key))!, far = lever.contacts.find(c => !lever.onlyFrom!.includes(c.key))!, w = await World.dcs(), mine = () => w.pc.dcs!.lines.filter(l => l.startsWith(`${lever.signal} `)).map(l => l.split(' ')[1]);
    w.pc.of(far.key).set(far.key, true);
    await w.run(7000);
    expect(mine()).toEqual([String(far.value)]);
    w.pc.of(far.key).set(far.key, false);
    await w.run(lever.afterMs + 500);
    expect(mine()).toEqual([String(far.value)]);
    w.pc.of(near.key).set(near.key, true); await w.run(200);
    w.pc.of(near.key).set(near.key, false); await w.run(lever.afterMs + 500);
    expect(mine()).toEqual([String(far.value), String(near.value), String(lever.rest)]);
  });
  it('steps a stubborn switch until DCS shows the same', async () => {
    const seek = map.selectors.find(s => s.seek && s.contacts[0]!.value !== null && s.rest !== null)!, w = await World.dcs();
    w.pc.dcs!.stubborn.add(seek.signal);
    w.pc.dcs!.values.set(seek.signal, seek.rest!);
    await w.run(7000);
    w.pc.dcs!.clear();
    w.pc.of(seek.contacts[0]!.key).set(seek.contacts[0]!.key, true);
    await w.run(2500);
    expect(w.pc.dcs!.values.get(seek.signal)).toBe(seek.contacts[0]!.value);
    const n = w.pc.dcs!.lines.filter(l => l.startsWith(seek.signal)).length;
    expect(n).toBe(Math.abs(seek.contacts[0]!.value! - seek.rest!));
  });
  it.each([1, -1])('trims follow their gauge, whichever way DCS turns them (%i)', async by => {
    const trim = map.dials.find(d => d.readback)!, w = await World.dcs();
    w.pc.dcs!.values.set(trim.readback!, 32768);
    w.pc.dcs!.moves.set(trim.signal, { gauge: trim.readback!, by });
    w.pc.of(trim.key).dial(trim.key, 50000);
    await w.run(12000);
    expect(Math.abs(w.pc.dcs!.values.get(trim.readback!)! - 50000)).toBeLessThan(600);
  });
  it('an encoder sends one step per detent, none is lost', async () => {
    const t = map.turns.find(x => /3200/.test(x.inc))!, w = await World.dcs();
    await w.run(9000);
    w.pc.dcs!.clear();
    w.pc.of(t.key).turn(t.key, 3); w.pc.of(t.key).turn(t.key, 2);
    await w.run(400);
    w.pc.of(t.key).turn(t.key, -2);
    await w.run(400);
    expect(w.pc.dcs!.lines.filter(l => l.startsWith(`${t.signal} `))).toEqual([...Array(5).fill(`${t.signal} ${t.inc}`), ...Array(2).fill(`${t.signal} ${t.dec}`)]);
  });
  it('lamps show what DCS says, go dark when it stops, and come back', async () => {
    const lamp = map.outs.find(o => !o.follows)!, w = await World.dcs();
    w.pc.dcs!.values.set(lamp.signal, lamp.max);
    await w.run(7000);
    expect(w.pc.out(lamp.key)).toBe(255);
    w.pc.dcs!.on = false;
    await w.run(6000);
    expect(w.pc.out(lamp.key)).toBe(0);
    expect(w.s.active).toBeNull();
    w.pc.dcs!.clear();
    w.pc.dcs!.on = true;
    await w.run(8000);
    expect(w.pc.out(lamp.key)).toBe(255);
    expect(w.pc.dcs!.lines.length).toBeGreaterThan(20);
  });
});

describe('X-Plane', () => {
  const dial = map.dials.find(d => !d.readback)!, turn = map.turns[0]!, lamps = map.outs.filter(o => !o.follows);
  const p = profile('xplane', {
    map: [
      { from: plain.signal, to: 'dref:test/switch_int', values: plain.rest ? [1, 0] : [0, 1] },
      { from: many.signal, acts: many.contacts.reduce<(string | null)[]>((l, c, i) => { l[c.value!] = `cmd:test/pos${i}`; return l; }, Array(many.max + 1).fill(null)) },
      { from: dial.signal, to: 'dref:test/ratios[2]', scale: [0, 1] }, { from: turn.signal, to: 'dref:test/heading', step: 5 },
    ],
    out: [{ from: 'dref:test/lamp', to: lamps[0]!.signal, on: [0.5, 9] }],
  });
  const start = async () => {
    const w = new World([p], ['xplane']), x = w.pc.xplane;
    x.values = new Map<string, number | number[]>([['test/switch_int', 7], ['test/ratios', [0, 0, 0, 0]], ['test/heading', 90], ['test/lamp', 0]]);
    x.commands = many.contacts.map((_, i) => `test/pos${i}`);
    await w.s.start();
    return { w, x };
  };
  it('waits for the sim, looks the names up and sends what the profile says', async () => {
    const { w, x } = await start();
    await w.run(4000);
    expect(w.s.sims[0]!.state).toBe('waiting');
    x.on = true;
    await w.run(7000);
    expect([w.s.active?.aircraft, w.s.profile?.id]).toEqual(['Cessna Skyhawk', 't-xplane']);
    expect(x.values.get('test/switch_int')).toBe(0);
    expect((x.values.get('test/ratios') as number[])[2]).toBeCloseTo(0.5, 2);
    w.pc.of(dial.key).dial(dial.key, 65535);
    w.pc.of(turn.key).turn(turn.key, 3);
    await w.run(400);
    expect(x.values.get('test/ratios')).toEqual([0, 0, 1, 0]);
    expect(x.values.get('test/heading')).toBe(105); // three quick steps add up
    x.values.set('test/lamp', 1);
    await w.run(300);
    expect(w.pc.out(lamps[0]!.key)).toBe(255);
  });
  it('presses the command of a position, and is back after a restart', async () => {
    const { w, x } = await start(), c = many.contacts[1]!;
    x.on = true;
    await w.run(5000);
    x.pressed = [];
    w.pc.of(c.key).set(c.key, true);
    await w.run(200);
    expect(x.pressed).toEqual(['test/pos1 down']);
    x.quit();
    await w.run(1000);
    expect(w.s.active).toBeNull();
    x.on = true; x.pressed = []; x.values.set('test/switch_int', 7);
    await w.run(8000);
    expect(x.values.get('test/switch_int')).toBe(0);
    expect(x.pressed).toEqual(['test/pos1 down']);
  });
  it('says what is wrong instead of staying silent', async () => {
    const { w, x } = await start();
    x.on = x.refused = true;
    await w.run(8000);
    expect(w.s.log.map(l => l.text)).toEqual([expect.stringMatching(/Disable Incoming Traffic/)]);
    x.refused = false;
    x.values.delete('test/lamp');
    await w.run(6000);
    expect(w.s.log.some(l => /no value called test\/lamp/.test(l.text))).toBe(true);
    expect(x.values.get('test/switch_int')).toBe(0);
  });
  it('holds a command down while the switch is there, if only one position has one', async () => {
    const { w, x } = await start(), acts = plain.rest ? ['cmd:test/pos0', null] : [null, 'cmd:test/pos0'];
    w.s.profiles[0]!.map = [{ from: plain.signal, acts }];
    x.on = true;
    await w.run(5000);
    x.pressed = [];
    w.pc.of(plain.contacts[0]!.key).set(plain.contacts[0]!.key, true); await w.run(300);
    expect(x.pressed).toEqual(['test/pos0 down']);
    w.pc.of(plain.contacts[0]!.key).set(plain.contacts[0]!.key, false); await w.run(300);
    expect(x.pressed).toEqual(['test/pos0 down', 'test/pos0 up']);
  });
  it('taps, if every position has a command', async () => {
    const { w, x } = await start(), key = plain.contacts[0]!.key;
    w.s.profiles[0]!.map = [{ from: plain.signal, acts: plain.rest ? ['cmd:test/pos1', 'cmd:test/pos0'] : ['cmd:test/pos0', 'cmd:test/pos1'] }];
    x.on = true;
    await w.run(5000);
    w.pc.of(key).set(key, true); await w.run(300);
    w.pc.of(key).set(key, false); await w.run(300);
    expect(x.pressed).toEqual(['test/pos0 tap', 'test/pos1 tap', 'test/pos0 tap']);
  });
  it('a handle with values of its own becomes a ratio', async () => {
    const flaps = map.selectors.find(s => s.max > 1000 && s.contacts.length > 3)!, { w, x } = await start(), c = flaps.contacts[0]!;
    w.s.profiles[0]!.map = [{ from: flaps.signal, to: 'dref:test/switch_int', scale: [1, 0] }, { from: flaps.signal, to: 'dref:test/ratios[1]', scale: [1, 0] }];
    w.pc.of(c.key).set(c.key, true);
    x.on = true;
    await w.run(6000);
    expect((x.values.get('test/ratios') as number[])[1]).toBeCloseTo(1 - c.value! / flaps.max, 4);
  });
});

describe('MSFS', () => {
  const dial = map.dials.find(d => !d.readback)!, turn = map.turns[0]!, lamp = map.outs.find(o => !o.follows)!;
  const p = profile('msfs', {
    map: [{ from: plain.signal, to: 'event:LIGHT_SET', values: plain.rest ? [1, 0] : [0, 1] }, { from: dial.signal, to: 'var:LIGHT POTENTIOMETER:1,percent over 100', scale: [0, 1] }, { from: turn.signal, acts: ['event:HEADING_BUG_DEC', 'event:HEADING_BUG_INC'] }, { from: many.signal, to: 'event:NO_SUCH_EVENT', values: Array(many.max + 1).fill(1) }],
    out: [{ from: 'var:GEAR HANDLE POSITION,bool', to: lamp.signal }],
  });
  it('opens the pipe, names the aircraft, sends events and variables, shows lamps', async () => {
    const w = new World([p], ['msfs']), m = w.pc.msfs;
    m.known = new Set(['LIGHT_SET', 'HEADING_BUG_DEC', 'HEADING_BUG_INC']);
    m.values = new Map([['GEAR HANDLE POSITION', 1], ['LIGHT POTENTIOMETER:1', 0]]);
    await w.s.start();
    await w.run(3000);
    expect(w.s.active).toBeNull();
    m.on = true;
    await w.run(9000);
    expect(w.s.active?.aircraft).toBe('Cessna Skyhawk G1000');
    expect(m.events).toEqual(['LIGHT_SET 0']);
    expect(m.values.get('LIGHT POTENTIOMETER:1')).toBeCloseTo(0.5, 2);
    expect(m.units.get('LIGHT POTENTIOMETER:1')).toBe('percent over 100');
    expect(w.pc.out(lamp.key)).toBe(255);
    expect(w.s.log.some(l => /doesn't accept NO_SUCH_EVENT/.test(l.text))).toBe(true);
    m.events = [];
    w.pc.of(turn.key).turn(turn.key, -2);
    w.pc.of(plain.contacts[0]!.key).set(plain.contacts[0]!.key, true);
    await w.run(300);
    expect(m.events).toEqual(['HEADING_BUG_DEC 0', 'HEADING_BUG_DEC 0', 'LIGHT_SET 1']);
    m.events = [];
    m.flight(); // a new flight in the same aircraft
    await w.run(3000);
    expect(m.events).toEqual(['LIGHT_SET 1']);
    // a toggle: pressed until the sim shows the wanted state, not more
    m.known.add('TOGGLE_IT'); m.values.set('IT ON:1', plain.rest ? 0 : 1); m.toggles = { TOGGLE_IT: 'IT ON:1' };
    m.quit();
    await w.run(500);
    expect(w.s.active).toBeNull();
    expect(w.pc.out(lamp.key)).toBe(0);
    expect(m.faults).toEqual([]);
    w.s.profiles[0]!.map = [{ from: plain.signal, to: 'var:IT ON:1,bool', values: [0, 1], acts: ['event:TOGGLE_IT 1', 'event:TOGGLE_IT 1'], seek: true }];
    w.pc.of(plain.contacts[0]!.key).set(plain.contacts[0]!.key, false);
    m.events = []; m.on = true;
    await w.run(9000);
    const set = m.values.get('IT ON:1');
    w.pc.of(plain.contacts[0]!.key).set(plain.contacts[0]!.key, true);
    await w.run(1500);
    expect([set, m.values.get('IT ON:1')]).toEqual([plain.rest, plain.contacts[0]!.value]);
    expect(m.events).toEqual(['TOGGLE_IT 1', 'TOGGLE_IT 1']);
  });
});

describe('profiles', () => {
  const a = profile('dcs', { id: 'spit', match: ['SpitfireLFMkIX*'] }), b = profile('dcs', { id: 'corsair', match: ['F4U-1D'] }), any = profile('dcs', { id: 'any' });
  it('go by the name the sim gives, then by "any"', () => {
    expect(profileFor([any, a, b], 'dcs', 'SpitfireLFMkIXCW')?.id).toBe('spit');
    expect(profileFor([any, a, b], 'dcs', 'f4u-1d')?.id).toBe('corsair');
    expect(profileFor([any, a, b], 'dcs', 'MiG-21Bis')?.id).toBe('any');
    expect(profileFor([a, b], 'dcs', 'MiG-21Bis')).toBeNull();
    expect(profileFor([a, b], 'msfs', 'F4U-1D')).toBeNull();
  });
});
