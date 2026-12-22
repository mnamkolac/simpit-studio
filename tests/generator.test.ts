// The DCS-BIOS target: what it refuses, what it warns about, and the text it writes. Also the pack's switch logic.
import { describe, expect, it } from 'vitest';
import { buildJobs } from '../src/core/jobs';
import { place } from '../src/core/place';
import { type Project, emptyProject, presetProject, setBoardOption, setCalibration, setFirstBoard, setOverride, setSecondBoard } from '../src/core/project';
import { target } from '../src/targets/dcs-bios';
import { build } from '../src/targets/types';
import { catalog, p51, randomProject } from './packs';
import { asShipped, complete, reference } from './firmware/reference';

const cat = catalog(), full = cat;
const run = (p: Project, c = full) => build(target, buildJobs(c, p, place(c, p)));
const board = (p: Project, name: string, c = full) => run(p, c).boards.find(b => b.job.name === name)!;
const texts = (p: Project, name: string, level: 'error' | 'warning' = 'error') => board(p, name).problems.filter(x => x.level === level).map(x => x.text);
const ino = (p: Project, name: string) => board(p, name).files[0]!.text;
const base = complete(presetProject(full));

describe('the switch logic in the P-51D pack', () => {
  const logics = p51.controls.flatMap(c => (c.logic ?? []).map(l => ({ c, l })));
  const keysOf = (l: (typeof logics)[number]['l']) => ('contacts' in l ? l.contacts : [l.contact]);

  it('covers every wired contact that DCS knows, each in one piece of logic', () => {
    const count = new Map<string, number>();
    for (const { l } of logics) if (l.mode !== 'press-when-none') for (const k of keysOf(l)) count.set(k, (count.get(k) ?? 0) + 1);
    const contacts = p51.controls.flatMap(c => c.contacts ?? []);
    expect(contacts.filter(k => k.signal && count.get(k.key) !== 1).map(k => k.key)).toEqual([]);
    expect([...count.keys()].filter(k => !contacts.some(x => x.key === k))).toEqual([]);
  });
  it('uses signals that exist and take or give what the logic needs', () => {
    for (const { c, l } of logics) {
      const s = p51.signals[l.signal]!;
      expect(s, `${c.id} ${l.signal}`).toBeTruthy();
      if (l.mode === 'output') expect(s.read?.native, l.signal).toBeTruthy();
      else expect(s.write, l.signal).toBeTruthy();
      if (l.mode === 'analog') expect(s.write!.setMax, l.signal).toBe(65535);
      if (l.mode === 'follow') expect(p51.signals[l.readback]!.read?.native, l.readback).toBeTruthy();
      if (l.mode === 'position' && l.alternate) expect(p51.signals[l.alternate]?.write, l.alternate).toBeTruthy();
    }
  });
  it('gives every position its own value, inside the range, and the rest position another', () => {
    for (const { c, l } of logics) if (l.mode === 'position') {
      const own = c.contacts!.filter(k => l.contacts.includes(k.key)), max = p51.signals[l.signal]!.write!.setMax ?? p51.signals[l.signal]!.read!.max!;
      const values = own.map(k => k.value).filter(v => v !== null && v !== undefined), rest = l.noContact === 'hold' ? null : l.noContact.value;
      const list = rest === null ? values : [...values, rest];
      expect(new Set(list).size, l.signal).toBe(list.length);
      for (const v of list) expect(v! >= 0 && v! <= max, `${l.signal} ${v}`).toBe(true);
      for (const k of own) if (typeof k.value === 'number') expect(k.valueSource, k.key).toBeTruthy(); // no number without its source
    }
  });
  it('keeps the owner\'s rules', () => {
    const pos = (s: string) => logics.find(x => x.l.signal === s)!.l as Extract<(typeof logics)[number]['l'], { mode: 'position' }>;
    for (const { l } of logics) if (l.mode === 'position' && l.noContact !== 'hold') expect(l.noContact.afterMs ?? 50, l.signal).toBeGreaterThanOrEqual(50);
    expect(p51.controls.find(c => c.id === 'flaps')!.contacts!.map(k => k.value)).toEqual([52428, 39321, 26214, 13107, 0]); // one value per detent
    expect(pos('FLAPS_CONTROL_HANDLE').noContact).toMatchObject({ value: 65535 });
    const follows = logics.flatMap(({ l }) => (l.mode === 'follow' ? [[l.signal, l.readback]] : []));
    expect(follows.length).toBe(3);
    for (const [signal, gauge] of follows) expect(gauge).toBe(`${signal}_G`);
    expect(logics.find(x => x.l.mode === 'press-when-none')!.l).toMatchObject({ signal: 'VHF_RADIO_ON_OFF', contacts: ['vhfA#0', 'vhfB#0', 'vhfC#0', 'vhfD#0'] });
    for (const s of ['COOLANT_CONTROL_COVER', 'OIL_CONTROL_COVER', 'SUPERCHARGER_SWITCH_COVER', 'STARTER_COVER']) {
      const { c } = logics.find(x => x.l.signal === s)!;
      expect(c.logic!.findIndex(l => l.signal === s), s).toBe(0); // the guard opens before its switch moves
    }
  });
});

describe('what it refuses', () => {
  it('nothing in the reference setup; three switches wait for their number', () => {
    expect(asShipped().boards.map(b => [b.job.name, b.problems.filter(p => p.level === 'error')])).toEqual(['PORT', 'QUAD', 'FRONT', 'STBD', 'INSTR'].map(n => [n, []]));
    const open = asShipped().boards.flatMap(b => b.problems.filter(p => /not in the sketch yet/.test(p.text)).map(p => `${b.job.name}: ${p.text.split(' is not')[0]}`));
    expect(open).toEqual(['PORT: Landing gear handle', 'STBD: Oxygen diluter lever', 'INSTR: K-14 fixed reticle mask lever']);
  });
  it('a switch without its number stays out of the sketch, and comes in once the number is known', () => {
    const p = presetProject(cat);
    expect(ino(p, 'PORT')).not.toMatch(/LANDING_GEAR_CONTR0L_HANDLE|Landing gear handle/);
    expect(run(p).shared.find(f => f.path === 'README.txt')!.text).toMatch(/Left out until its number is known: Landing gear handle \(PORT\)/);
    const up1 = ino(setCalibration(p, 'gear#0', { value: 1 }), 'PORT'), up0 = ino(setCalibration(p, 'gear#0', { value: 0 }), 'PORT');
    expect(up1).toMatch(/GPB2, 1 }, .*Landing gear handle: UP/);
    expect(up0).toMatch(/GPB2, 0 }, .*Landing gear handle: UP/);
    expect(up1).toMatch(/N_LANDING_GEAR_CONTR0L_HANDLE, \d+, 1, 0, 50, ANY/); // rest is the other number
    expect(up0).toMatch(/N_LANDING_GEAR_CONTR0L_HANDLE, \d+, 1, 1, 50, ANY/);
  });
  it('two contacts on one pin', () => {
    const p = setOverride(setOverride(base, 'ldglt#0', 'P:D8'), 'gear#0', 'P:D8');
    expect(texts(p, 'PORT').join()).toMatch(/shares pin P·D8/);
  });
  it('a ribbon board without its jumpers, and two chips at one address', () => {
    const p = setSecondBoard(base, 'P', 'simpanel28-ribbon');
    expect(texts(p, 'PORT').join()).toMatch(/choose how its address jumpers are set/);
    expect(texts(setBoardOption(p, 'P', 1, { chipAddresses: { U2: '0x20', U3: '0x23' } }), 'PORT').join()).toMatch(/both have I²C address 0x20/);
    expect(texts(setBoardOption(p, 'P', 1, { chipAddresses: { U2: '0x22', U3: '0x23' } }), 'PORT')).toEqual([]);
  });
  it('one bus address twice, and a pot range that is upside down', () => {
    expect(texts(setBoardOption(base, 'P', 0, { rs485: 3 }), 'FRONT').join()).toMatch(/Bus address 3 is also set for PORT/);
    expect(texts(setCalibration(base, 'defrost#0', { min: 900, max: 100 }), 'PORT').join()).toMatch(/lowest reading must be below/);
  });
  it('one selector spread over two controllers', () => {
    const p = setOverride(setSecondBoard(base, 'P', 'simpanel28'), 'flaps#4', 'P2:A2');
    expect(texts(p, 'PORT').join()).toMatch(/spread over two controllers/);
  });
});

describe('what it writes', () => {
  it('the same text for the same setup', () => expect(reference().boards.flatMap(b => b.files)).toEqual(reference().boards.flatMap(b => b.files)));
  it('bus address, transmit pin and link', () => {
    expect(ino(base, 'PORT')).toMatch(/#define DCSBIOS_RS485_SLAVE 1 [\s\S]*#define TXENABLE_PIN 7\n/);
    expect(ino(setBoardOption(base, 'P', 0, { rs485: 42 }), 'PORT')).toContain('#define DCSBIOS_RS485_SLAVE 42 ');
    const usb = ino(setBoardOption(base, 'P', 0, { link: 'usb' }), 'PORT');
    expect(usb).toContain('#define DCSBIOS_DEFAULT_SERIAL');
    expect(usb).not.toContain('RS485');
  });
  it('a moved pin, a reversed pot and an encoder with two steps', () => {
    expect(ino(setOverride(base, 'ldglt#0', 'P:D8'), 'PORT')).toMatch(/GPB6, 1 }, .*P·D8 Landing light/);
    expect(ino(setCalibration(base, 'defrost#0', { min: 20, max: 1000, reverse: true }), 'PORT')).toMatch(/N_DEFROSTER, \w+, 1000, 20 }/);
    expect(ino(setCalibration(base, 'altknob#0', { stepsPerDetent: 2, reverse: true }), 'INSTR')).toMatch(/N_SET_PRESSURE, S_PLUS3200, S_MINUS3200, \d+, \d+, 2 }/);
  });
  it('warns about levers that rest between detents, about assumed numbers, and drops the warning once confirmed', () => {
    expect(texts(base, 'PORT', 'warning').join()).toMatch(/Flap handle: no contact can mean/);
    expect(texts(base, 'FRONT', 'warning').join()).toMatch(/Starter, guard open/);
    expect(texts(setCalibration(base, 'starter#1', { value: 1 }), 'FRONT', 'warning').join()).not.toMatch(/Starter, guard open/);
  });
  it('a master only when a board is on the bus', () => {
    const paths = (p: Project) => run(p).shared.map(f => f.path);
    expect(paths(base)).toEqual(['RS485_MASTER/RS485_MASTER.ino', 'README.txt']);
    expect(paths(complete(setFirstBoard(full, emptyProject(full), 'Q', 'pro-micro')))).toEqual(['README.txt']);
    expect(paths(emptyProject(full))).toEqual([]);
  });
  it('nothing broken for 60 random setups: no missing name, no undefined, no empty table', () => {
    for (let seed = 1; seed <= 60; seed++) for (const b of run(complete(randomProject(seed))).boards) for (const f of b.files.filter(x => x.path.endsWith('.ino'))) {
      expect(f.text, `seed ${seed} ${f.path}`).not.toMatch(/undefined|NaN|null|\{\s*\};/);
      const used = new Set(f.text.match(/\bN_\w+/g)), made = new Set([...f.text.matchAll(/const char (N_\w+)\[\]/g)].map(m => m[1]));
      expect([...used].sort(), `seed ${seed} ${f.path}`).toEqual([...made].sort());
    }
  });
});
