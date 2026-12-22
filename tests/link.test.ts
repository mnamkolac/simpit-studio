// The universal firmware without a chip: frames, who is the main board, the link map, and what the program makes of the bytes.
import { describe, expect, it } from 'vitest';
import { buildJobs } from '../src/core/jobs';
import { place } from '../src/core/place';
import { Boards } from '../src/link/boards';
import { type LinkMap, rolesOf } from '../src/link/map';
import { Decoder, crc, encode, helloOf } from '../src/link/protocol';
import { mapOf, numberOf, target } from '../src/targets/simpit-link';
import { catalog } from './packs';
import { universal } from './firmware/reference';

const mapIn = (u: ReturnType<typeof universal>): LinkMap => JSON.parse(u.shared.find(f => f.path === 'simpit-link.json')!.text);
const roles = (u: ReturnType<typeof universal>) => Object.fromEntries([...rolesOf(u.project)].map(([j, r]) => [j.name, r]));
const errors = (u: ReturnType<typeof universal>, name: string) => u.boards.find(b => b.job.name === name)!.problems.filter(p => p.level === 'error').map(p => p.text);

describe('frames', () => {
  it('checks like the Dallas chips do', () => expect(crc([0x02, 0x1c, 0xb8, 0x01, 0, 0, 0])).toBe(0xa2)); // example of Maxim's application note 27
  it('come out as they went in, whole or in pieces, with junk between them', () => {
    const a = encode(3, 'O', [1, 255, 0xa5, 7]), b = encode(0, '?'), stream = [1, 2, 0xa5, 200, ...a, 0xa5, 3, ...b, 0xa5, ...a];
    for (const size of [1, 2, 5, stream.length]) {
      const d = new Decoder(), got = [];
      for (let i = 0; i < stream.length; i += size) got.push(...d.push(stream.slice(i, i + size)));
      expect(got.map(f => [f.address, f.type, f.data])).toEqual([[3, 'O', [1, 255, 0xa5, 7]], [0, '?', []], [3, 'O', [1, 255, 0xa5, 7]]]);
      expect(d.skipped).toBe(7);
    }
  });
  it('are dropped when a bit is wrong', () => {
    const a = encode(3, 'O', [1, 255]);
    for (let i = 0; i < a.length; i++) { const bad = [...a]; bad[i]! ^= 0x10; expect(new Decoder().push([...bad, ...Array(60).fill(0)])).toEqual([]); }
  });
});

describe('roles', () => {
  it('a board on its own needs no bus', () => expect(roles(universal({ F: { board: 'simpanel28' } }))).toEqual({ FRONT: 'usb' }));
  it('without a choice the first board that can speaks for the others', () => expect(roles(universal({ P: { board: 'nano-28' }, F: { board: 'simpanel28' }, S: { board: 'simpanel28' }, Q: { board: 'pro-micro' } }))).toEqual({ PORT: 'sub', QUAD: 'usb', FRONT: 'main', STBD: 'sub' }));
  it('the choice counts', () => expect(roles(universal({ P: { board: 'simpanel28' }, F: { board: 'simpanel28' }, S: { board: 'simpanel28', link: 'main' } }))).toEqual({ PORT: 'sub', FRONT: 'sub', STBD: 'main' }));
  it('says what doesn\'t work', () => {
    const two = universal({ P: { board: 'simpanel28', link: 'main' }, F: { board: 'simpanel28', link: 'main' } });
    expect(errors(two, 'PORT')).toEqual([expect.stringMatching(/PORT and FRONT are both set as the main board/)]);
    const nanos = universal({ P: { board: 'nano-28' }, S: { board: 'nano-28' } });
    expect(errors(nanos, 'STBD')).toEqual([expect.stringMatching(/no board there can be the main board/)]);
    const nano = universal({ P: { board: 'nano-28', link: 'main' }, S: { board: 'simpanel28' } });
    expect(errors(nano, 'PORT')).toEqual([expect.stringMatching(/can't be the main board/)]);
    const twins = universal({ P: { board: 'simpanel28' }, F: { board: 'simpanel28' } }, p => ({ ...p, boards: { ...p.boards, P: [{ board: 'simpanel28', rs485: 3 }] } }));
    expect(errors(twins, 'PORT').concat(errors(twins, 'FRONT')).some(x => /Address 3 is also set/.test(x))).toBe(true);
  });
});

describe('link map', () => {
  const u = universal({ P: { board: 'panel-56', link: 'main' }, Q: { board: 'pro-micro' }, F: { board: 'simpanel28' }, S: { board: 'nano-28' } }), map = mapIn(u), { controls } = u.project.cat.aircraft.pack;
  it('has every contact, dial, encoder and lamp once, and a meaning for each', () => {
    const known = [...map.selectors.flatMap(s => s.contacts.map(c => c.key)), ...map.nones.flatMap(n => n.contacts)], inputs = map.boards.flatMap(b => b.inputs);
    expect(new Set(inputs).size).toBe(inputs.length);
    expect(new Set(known)).toEqual(new Set(inputs));
    expect(map.dials.map(d => d.key).sort()).toEqual(map.boards.flatMap(b => b.dials).sort());
    expect(map.turns.map(d => d.key).sort()).toEqual(map.boards.flatMap(b => b.turns).sort());
    expect(map.outs.map(d => d.key).sort()).toEqual(map.boards.flatMap(b => b.outs).sort());
    for (const x of [...map.selectors, ...map.dials, ...map.turns, ...map.nones, ...map.outs]) expect(map.signals[x.signal], x.signal).toBeDefined();
  });
  it('keeps the rules of the cockpit: rest positions, detents, trims', () => {
    const wants = controls.flatMap(c => c.logic ?? []).filter(l => l.mode === 'position' && l.noContact !== 'hold' && l.noContact.onlyFrom).map(l => l.signal), have = map.selectors.filter(s => s.onlyFrom).map(s => s.signal);
    expect(have.length).toBeGreaterThan(0);
    for (const s of have) expect(wants).toContain(s);
    expect(map.dials.filter(d => d.readback).map(d => d.readback).sort()).toEqual(['AILERON_TRIM_G', 'ELEVATOR_TRIM_G', 'RUDDER_TRIM_G']);
    for (const s of map.selectors) expect(s.afterMs).toBeGreaterThanOrEqual(50);
  });
  it('lights know the dial they follow, and who passes it on', () => {
    const f = Object.fromEntries(map.outs.filter(o => o.follows).map(o => [o.key, o.follows]));
    expect(f['light#3']).toEqual({ key: 'cockpitlt#0', when: 'dial', by: 'board' });
    const apart = mapIn(universal({ F: { board: 'simpanel28', link: 'usb' }, S: { board: 'nano' } }));
    expect(apart.outs.filter(o => o.follows).map(o => [o.key, o.follows!.by]).sort()).toEqual([['light#1', 'pc'], ['light#3', 'pc']]);
  });
  it('another wiring gives another number, a new name for a board doesn\'t matter', () => {
    const number = (x: ReturnType<typeof universal>) => mapIn(x).boards[0]!.number, a = universal({ F: { board: 'simpanel28' } }), key = mapIn(a).boards[0]!.inputs[0]!;
    expect(number(universal({ F: { board: 'simpanel28' } }))).toBe(number(a));
    expect(number(universal({ F: { board: 'simpanel28' } }, p => ({ ...p, overrides: { [key]: 'none' } })))).not.toBe(number(a));
    expect(numberOf('a')).toBe(0xe40c292c); // published value of the FNV-1a sum
  });
  it('the sketch holds the number the map has', () => {
    for (const b of u.boards) expect(b.files[0]!.text).toContain(`#define SIMPIT_MAP 0x${map.boards.find(x => x.name === b.job.name)!.number.toString(16).toUpperCase().padStart(8, '0')}UL`);
    expect(u.shared.map(f => f.path)).toEqual(['simpit-link.json', 'README.txt']);
  });
  it('works for every cockpit and every kind of board that is ready', () => {
    for (const id of ['simpanel28', 'panel-56', 'nano-28', 'uno', 'mega-2560']) {
      const cat = catalog();
      for (const s of cat.aircraft.slots) for (const b of universal({ [s.id]: { board: id } }).boards) expect(b.problems.filter(p => p.level === 'error' && !/Nothing is wired|address of|reads 0 or 1|no board there can be/.test(p.text)), `${id} in ${s.id}`).toEqual([]);
    }
    expect(target.supports(buildJobs(catalog(), u.project.project, place(u.project.cat, u.project.project)).jobs[0]!)).toBe(true);
    expect(mapOf(u.project, u.boards.map(b => b.job))).toEqual(map);
  });
});

describe('all boards as one', () => {
  const map = mapIn(universal({ F: { board: 'simpanel28', link: 'usb' }, S: { board: 'nano' } })), [a, c] = map.boards as [LinkMap['boards'][0], LinkMap['boards'][0]];
  const answer = (address: number, type: string, data: number[]) => encode(address | 0x80, type, data);
  const hello = (b: typeof a, number = b.number) => answer(b.address, 'H', [1, 0, b.inputs.length, b.dials.length, b.turns.length, b.outs.length, number & 255, number >> 8 & 255, number >> 16 & 255, number >>> 24, ...Buffer.from(b.name)]);
  const start = () => {
    const sent: [string, string, number[]][] = [], seen: string[] = [];
    const boards = new Boards(map, (port, bytes) => { for (const f of new Decoder().push(bytes)) sent.push([port, f.type, f.data]); }, { contact: (k, x) => seen.push(`${k} ${x}`), dial: (k, v) => seen.push(`${k} ${v}`), turn: (k, n) => seen.push(`${k} ${n}`) });
    return { boards, sent, seen };
  };
  it('asks a new port until a board answers, then shows it is alive', () => {
    const { boards, sent } = start();
    boards.open('COM3', 0);
    boards.tick(500); boards.tick(1000);
    expect(sent).toEqual([['COM3', '?', []], ['COM3', '?', []]]);
    boards.receive('COM3', hello(a));
    expect(boards.known('COM3')).toBe(true);
    expect(helloOf([1, 0, 1, 2, 3, 4, 1, 2, 3, 0xff, 65]).number).toBe(0xff030201);
    sent.length = 0;
    boards.tick(2100);
    expect(sent.map(s => s[1])).toEqual(['P']);
  });
  it('takes nothing from a board whose firmware is from another map', () => {
    const { boards, seen } = start();
    boards.open('COM3', 0);
    boards.receive('COM3', hello(a, 1234));
    boards.receive('COM3', answer(a.address, 'I', [0, 1, 0, 255, 255]));
    expect(boards.status.get(a.address)!.state).toBe('old');
    expect(seen).toEqual([]);
  });
  it('passes a dial on to the light on a board with another cable', () => {
    const { boards, sent } = start(), dial = a.dials.indexOf('cockpitlt#0'), light = c.outs.indexOf('light#3');
    boards.open('COM3', 0); boards.open('COM4', 0);
    boards.receive('COM3', hello(a)); boards.receive('COM4', hello(c));
    sent.length = 0;
    boards.receive('COM3', answer(a.address, 'D', [dial, 0, 0x80]));
    expect(sent).toEqual([['COM4', 'O', [light, 0x80]]]);
    boards.setOut('light#3', 3); boards.flush(); // a sim has no say in it
    expect(sent.length).toBe(1);
  });
  it('says so when a cable is pulled', () => {
    const { boards } = start();
    boards.open('COM3', 0);
    boards.receive('COM3', hello(a));
    boards.close('COM3');
    expect(boards.status.get(a.address)!.state).toBe('lost');
  });
});
