import { describe, expect, it } from 'vitest';
import { validAircraftPack, validBoardPack, validProject, validProjectV1, type Validator } from '../src/generated/validators';
import { boardPacks, catalog, files, json, text } from './packs';
import { soundBoard } from './sound-board';

const ok = (v: Validator, data: unknown) => { v(data); return v.errors ?? []; };
const aircraft = files('packs/aircraft').map(json);

describe('schemas', () => {
  it.each([...files('packs/aircraft'), 'schemas/examples/p-51d.sample.json'])('%s is a valid aircraft pack', f => expect(ok(validAircraftPack, json(f))).toEqual([]));
  it.each([...files('packs/boards'), 'schemas/examples/simpanel28.sample.json'])('%s is a valid board pack', f => expect(ok(validBoardPack, json(f))).toEqual([]));
  it('the example projects are valid', () => {
    expect(ok(validProject, json('schemas/examples/project.sample.json'))).toEqual([]);
    expect(ok(validProjectV1, json('schemas/examples/p51-setup.v1.sample.json'))).toEqual([]);
  });
});

describe('board packs hang together', () => {
  it.each(boardPacks.map(b => [b.id, b] as const))('%s', (_, b) => {
    soundBoard(b);
    if (b.design) for (const p of [...b.design.i2c, ...(b.design.rs485 ?? [])]) expect(p).toMatch(/^[AD]\d+$/);
    for (const x of b.expands ?? []) expect(boardPacks.map(y => y.id)).toContain(x);
  });
});

describe('aircraft packs hang together', () => {
  it.each(aircraft.map(a => [a.id, a] as const))('%s', (_, a) => {
    const slots = a.slots.map((s: any) => s.id), panels = a.panels.map((p: any) => p.id), zones = (a.zones ?? []).map((z: any) => z.id);
    const contacts = [...a.controls.flatMap((c: any) => c.contacts ?? []), ...(a.lights ?? [])], keys = contacts.map((c: any) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const c of contacts) { expect(slots).toContain(c.slot); if (c.signal) expect(Object.keys(a.signals)).toContain(c.signal); else expect(c.hid).toBe('only'); }
    for (const c of a.controls) { expect(panels).toContain(c.panel); for (const s of c.signals ?? []) expect(Object.keys(a.signals)).toContain(s); }
    for (const p of a.panels) if (p.zone) expect(zones).toContain(p.zone);
    for (const z of a.zones ?? []) for (const l of (z.notes ?? []).flatMap((n: any) => n.lines)) if (l.contact) expect(keys).toContain(l.contact);
    for (const p of a.presets ?? []) for (const [key, pin] of Object.entries(p.pins)) {
      const c = contacts.find((x: any) => x.key === key), b = boardPacks.find(x => x.id === p.boards[c.slot])!;
      expect([...b.pins.map(x => x.id), ...(b.pairs ?? []).map(x => x.join('+'))]).toContain(pin);
    }
  });
});

describe('code stays free of aircraft, board and sim names', () => {
  const NAMES = /P-?51|Mustang|SimPanel|Pro ?Micro|BU0836|Bodnar|\bDCS\b|BIOS|\bQUAD\b|\bPORT\b|\bSTBD\b|\bINSTR\b/;
  // names of the older tool's storage and file format
  const ALLOWED = /p51map-(cfg-v1|mode|setup)/g;
  it.each([...files('src/core'), ...files('src/ui')])('%s', f => expect(text(f).replace(ALLOWED, '').match(NAMES)?.[0]).toBeUndefined());
  it('core imports nothing from the page or the targets', () => {
    for (const f of files('src/core')) for (const [, from] of text(f).matchAll(/from '([^']+)'/g)) expect(from).toMatch(/^(\.\/|\.\.\/generated\/)/);
  });
  it('the catalog finds boards by their older names', () => expect(catalog().alias.get('Pro Micro')).toBe('pro-micro'));
});
