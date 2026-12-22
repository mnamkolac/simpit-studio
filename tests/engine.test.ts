import { describe, expect, it } from 'vitest';
import type { AircraftPack } from '../src/generated/aircraft-pack';
import { type Job, toCSV, whyNot } from '../src/core/describe';
import { buildCatalog, canBeSecond } from '../src/core/model';
import { choicesFor, isPlaced, place } from '../src/core/place';
import { type Project, asPreset, emptyProject, loadProject, presetProject, resetSlot, saveProject, setFirstBoard, setOverride, setSecondBoard } from '../src/core/project';
import { boardPacks, catalog, json, p51, randomProject, text } from './packs';

const cat = catalog();
const at = (p: Project, key: string) => { const r = place(cat, p).result.get(key)!; return isPlaced(r) ? `${r.board.id}:${r.choice.id}` : r.status; };
const job = (project: Project): Job => ({ cat, project, placed: place(cat, project) });
const draft = presetProject(cat), blank = emptyProject(cat);
const first = (slot: string, id: string, p = draft) => setFirstBoard(cat, p, slot, id);

describe('draft 2', () => {
  it('gives the same pin map as pinmap.csv, character by character', () => expect(toCSV(job(draft)) + '\n').toBe(text('tests/fixtures/p51map/pinmap.csv').replace(/\r\n/g, '\n')));
  it('has no conflicts and leaves only the K-14 wingspan without a pin', () => {
    const { result } = place(cat, draft);
    expect([...result.values()].filter(r => r.conflicts)).toEqual([]);
    expect([...result].filter(([, r]) => !isPlaced(r)).map(([k]) => k)).toEqual(['wingspan#0']);
  });
});

describe('overrides', () => {
  const a = 'coolant#0', b = 'coolant#1';
  it('moves a contact, and an automatic pin makes way', () => {
    const taken = at(draft, b), p = setOverride(draft, a, taken);
    expect(at(p, a)).toBe(taken);
    expect(at(p, b)).not.toBe(taken);
    expect(place(cat, p).result.get(a)!.conflicts).toBeUndefined();
  });
  it('flags two overrides on one pin, on both sides', () => {
    const p = setOverride(setOverride(draft, a, 'P:D8'), b, 'P:D8'), { result } = place(cat, p);
    expect(result.get(a)!.conflicts).toEqual([b]);
    expect(result.get(b)!.conflicts).toEqual([a]);
  });
  it('leaves a contact unwired on request, and frees its pin', () => {
    const pin = at(draft, a), p = setOverride(draft, a, 'none');
    expect(at(p, a)).toBe('off');
    expect(place(cat, p).board.get('P')!.used.has(pin.slice(2))).toBe(false);
  });
  it('reports overrides that point nowhere and places those contacts automatically', () => {
    const p = { ...draft, overrides: { [a]: 'P:Z9', [b]: 'P2:A2', 'nothing#0': 'P:A2' } };
    expect(place(cat, p).stale.sort()).toEqual([a, b, 'nothing#0'].sort());
    expect(at(p, a)).toBe(at(draft, a));
  });
  it('null brings back the automatic pin', () => expect(setOverride(setOverride(draft, a, 'P:D8'), a, null)).toEqual(draft));
});

describe('other boards', () => {
  it('no board: nothing is placed', () => expect(new Set([...place(cat, blank).result.values()].map(r => r.status))).toEqual(new Set(['no-board'])));
  it('a Pro Micro runs out of pins, and says so', () => {
    const j = job(first('P', 'pro-micro')), full = cat.aircraft.needsOf.get('P')!.filter(n => j.placed.result.get(n.key)!.status === 'full');
    expect(j.placed.board.get('P')!.used.size).toBe(16);
    expect(full.length).toBeGreaterThan(0);
    expect(whyNot(j, full[0]!)).toMatch(/^no free .+ left on P$/);
  });
  it('a game controller board refuses trims and lamps', () => {
    const j = job(first('P', 'bu0836x')), trim = cat.aircraft.needs.find(n => n.follow)!, lamp = cat.aircraft.needs.find(n => n.slot === 'P' && n.type === 'lamp')!;
    expect([trim, lamp].map(n => j.placed.result.get(n.key)!.status)).toEqual(['unsupported', 'unsupported']);
    expect(whyNot(j, trim)).toContain('trim value, which needs DCS-BIOS');
  });
  it('a control outside DCS-BIOS needs a game controller board', () => {
    const j = job(first('Q', 'simpanel28')), n = cat.aircraft.needs.find(x => x.hid === 'only')!;
    expect(j.placed.result.get(n.key)!.status).toBe('unsupported');
    expect(whyNot(j, n)).toBe('not in DCS-BIOS, so it needs a HID board (Pro Micro, BU0836X and others)');
  });
  it('encoders take the headers first, then pairs of plain pins', () => {
    const enc = cat.aircraft.needs.filter(n => n.type === 'enc' && n.slot === 'I').map(n => at(first('I', 'simpanel28'), n.key));
    expect(enc.slice(0, 3)).toEqual(['I:J28', 'I:J29', expect.stringMatching(/^I:J2\d\+J2\d$/)]);
  });
});

describe('second board', () => {
  it('takes only what the first board has no room for', () => {
    const p = setSecondBoard(first('P', 'pro-micro'), 'P', 'simpanel56'), { result, board } = place(cat, p);
    expect(board.get('P')!.used.size).toBe(16);
    expect(cat.aircraft.needsOf.get('P')!.every(n => isPlaced(result.get(n.key)))).toBe(true);
  });
  it('a ribbon board joins only the boards it fits', () => {
    expect(canBeSecond(cat, 'simpanel28', 'simpanel56-ribbon')).toBe(true);
    expect(canBeSecond(cat, 'pro-micro', 'simpanel56-ribbon')).toBe(false);
    const p = setSecondBoard(draft, 'P', 'simpanel56-ribbon');
    expect(setFirstBoard(cat, p, 'P', 'simpanel56').boards.P).toHaveLength(2);
    expect(setFirstBoard(cat, p, 'P', 'pro-micro').boards.P).toHaveLength(1);
  });
  it('keeps the first board\'s own settings when a second one is added', () => {
    const p = { ...draft, boards: { ...draft.boards, P: [{ board: 'simpanel28', rs485: 3 }] } } as Project;
    expect(setSecondBoard(p, 'P', 'pro-micro').boards.P).toEqual([{ board: 'simpanel28', rs485: 3 }, { board: 'pro-micro' }]);
  });
});

describe('rules that hold for any setup', () => {
  it('300 random setups', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const p = randomProject(seed), before = JSON.stringify(p), pl = place(cat, p);
      expect(pl.stale, `seed ${seed}`).toEqual([]);
      expect(pl.result.size).toBe(cat.aircraft.needs.length);
      const seen = new Map<string, string[]>();
      for (const n of cat.aircraft.needs) {
        const r = pl.result.get(n.key)!;
        if (!isPlaced(r)) continue;
        expect(choicesFor(n, r.board.board).map(c => c.id)).toContain(r.choice.id);
        for (const pin of r.choice.pins) seen.set(`${r.board.id}:${pin}`, [...(seen.get(`${r.board.id}:${pin}`) ?? []), n.key]);
        if (r.how === 'auto') expect(r.conflicts, `seed ${seed} ${n.key}`).toBeUndefined();
      }
      for (const keys of seen.values()) for (const k of keys) expect(!!pl.result.get(k)!.conflicts || keys.length === 1).toBe(true);
      // nothing is called full while a free pin could take it
      for (const n of cat.aircraft.needs) if (pl.result.get(n.key)!.status === 'full')
        for (const b of pl.boards.filter(x => x.slot === n.slot)) expect(choicesFor(n, b.board).some(c => c.pins.every(x => !b.used.has(x)))).toBe(false);
      expect(JSON.stringify(p)).toBe(before);
      expect(place(cat, p)).toEqual(pl);
    }
  });
});

describe('project file', () => {
  it('reads today\'s p51-setup.json', () => {
    const v1 = json('schemas/examples/p51-setup.v1.sample.json'), { project, warnings } = loadProject(v1, cat);
    expect(warnings).toEqual([]);
    expect(project.version).toBe(2);
    expect(project.overrides).toEqual(v1.overrides);
    for (const s in v1.boards) expect(project.boards[s]).toEqual(v1.boards[s].map((name: string) => ({ board: cat.alias.get(name) })));
  });
  it('reads what the old page kept in the browser', () =>
    expect(loadProject({ b: { P: ['Pro Micro'], Q: [] }, ov: { 'coolant#0': 'none' } }, cat).project).toMatchObject({ boards: { P: [{ board: 'pro-micro' }], Q: [], F: draft.boards.F }, overrides: { 'coolant#0': 'none' } }));
  it('saves and loads without a change', () => {
    const p = { ...randomProject(7), calibration: { 'flaps#0': { value: 13107 } } };
    expect(loadProject(JSON.parse(saveProject(p, '2026-12-22')), cat).project).toEqual({ ...p, saved: '2026-12-22' });
  });
  it.each([[null], [[]], ['text'], [{}], [{ boards: [] }]])('refuses %j', x => expect(() => loadProject(x, cat)).toThrow('not a setup file'));
  it('refuses a newer version, a damaged file and another aircraft', () => {
    expect(() => loadProject({ ...draft, version: 3 }, cat)).toThrow('newer version');
    expect(() => loadProject({ ...draft, boards: { P: [{ bord: 'x' }] } }, cat)).toThrow('is damaged: /boards/P/0');
    expect(() => loadProject({ ...draft, aircraft: 'spitfire' }, cat)).toThrow('another aircraft (spitfire)');
  });
  it('resets a slot with an unknown board, drops unknown controls, and says so', () => {
    const { project, warnings } = loadProject({ boards: { P: ['Mystery'], Q: ['SimPanel28x'] }, overrides: { 'x#0': 'none' } }, cat);
    expect(project).toMatchObject({ boards: draft.boards, overrides: {} });
    expect(warnings).toHaveLength(3);
  });
  it('resets one slot and leaves the others', () => {
    const p = setOverride(first('F', 'pro-micro', first('P', 'pro-micro')), 'coolant#0', 'none');
    const q = resetSlot(cat, p, 'P');
    expect(asPreset(cat, q, 'P')).toBe(true);
    expect(q.boards.F).toEqual([{ board: 'pro-micro' }]);
  });
});

it('works for an aircraft without preset, drawings or lights', () => {
  const tiny: AircraftPack = {
    format: 'simpit-aircraft-pack', version: 1, id: 'tiny', name: 'Tiny', title: 'Tiny', sim: { id: 'x', name: 'X', link: 'X-LINK' }, signals: {}, panels: [{ id: 'main', name: 'Main' }],
    slots: [{ id: 'A', name: 'ALL', color: '#fff', ink: '#000' }],
    controls: [{ id: 'one', label: 'One', panel: 'main', status: 'wired', contacts: [{ key: 'one#0', type: 'sw', text: 'ON', slot: 'A', signal: 'ONE' }] }],
  };
  const c = buildCatalog(tiny, boardPacks), p = setFirstBoard(c, presetProject(c), 'A', 'pro-micro');
  expect(presetProject(c).boards).toEqual({ A: [] });
  expect(asPreset(c, p, 'A')).toBe(false);
  expect(toCSV({ cat: c, project: p, placed: place(c, p) })).toBe('board,pin,bit,function,position,x_link,notes\nALL,D2,Pro Micro D2 (digital),One,ON,ONE,');
  expect(p51.id).toBe('p-51d');
});
