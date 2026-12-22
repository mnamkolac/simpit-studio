// @vitest-environment jsdom
// DCS-BIOS control lists become aircraft packs; the page switches between aircraft and moves panels between boards.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { describe, expect, it } from 'vitest';
import type { AircraftPack } from '../src/generated/aircraft-pack';
import { validAircraftPack, validProject } from '../src/generated/validators';
import { buildJobs } from '../src/core/jobs';
import { controlsOf, movePanel, slotsOf, wiredPanels, withProject } from '../src/core/layout';
import { withAircraft } from '../src/core/model';
import { isPlaced, place } from '../src/core/place';
import { asPreset, emptyProject, loadProject, presetProject, resetSlot, saveProject, setFirstBoard, setOverride } from '../src/core/project';
import { importControls, importer, slotId } from '../src/importer/dcs-bios';
import { target as dcsBios } from '../src/targets/dcs-bios';
import { target as wiring } from '../src/targets/wiring-sheet';
import { build } from '../src/targets/types';
import { startApp } from '../src/ui/app';
import { catalog, json, p51 } from './packs';

const DAY = '2026-12-22', cat = catalog();
const spitfire: AircraftPack = json('tests/fixtures/spitfire-list.json'); // straight from the importer, without drawings
const out = (max: number, address = 1024) => ({ type: 'integer', max_value: max, address, mask: max > 1 ? 65535 : 1, shift_by: 0 });
const item = (identifier: string, control_type: string, inputs: object[], outputs: object[], more = {}) => ({ [identifier]: { identifier, category: 'Panel', control_type, description: identifier.toLowerCase().replace(/_/g, ' '), inputs, outputs, ...more } });
const step = { interface: 'fixed_step' }, set = (max_value: number) => ({ interface: 'set_state', max_value }), toggle = { interface: 'action', argument: 'TOGGLE' };
const LIST = {
  Panel: {
    ...item('MASTER', 'selector', [step, set(1), toggle], [out(1)]), ...item('FIRE', 'selector', [step, set(1), toggle], [out(1)], { api_variant: 'momentary_last_position' }),
    ...item('MASTER_COVER', 'selector', [step, set(1)], [out(1)]), ...item('ANTENNA', 'selector', [step, set(2)], [out(2)], { positions: ['UPPER', 'AUTO', 'LOWER'] }),
    ...item('TANK', 'selector', [step, set(4)], [out(4)]), ...item('CHANNEL', 'selector', [step, set(19)], [out(19)]), ...item('VOLUME', 'limited_dial', [set(65535), { interface: 'variable_step', max_value: 65535, suggested_step: 3200 }], [out(65535)]),
    ...item('BARO', 'analog_dial', [{ interface: 'variable_step', max_value: 65535, suggested_step: 1600 }], [out(65535)]), ...item('FREQ', 'discrete_dial', [step], [out(65535)]), ...item('HELD', 'electrically_held_switch', [step], [out(1)]),
  },
  Other: {
    ...item('WARN', 'led', [], [out(1)]), ...item('SPEED', 'analog_gauge', [], [out(65535)]), ...item('SCREEN', 'display', [], [{ type: 'string', max_length: 8, address: 2048 }]),
    ...item('EJECT', 'action', [toggle], []), ...item('RADIO', 'radio', [{ interface: 'set_string' }], [{ type: 'string', max_length: 7, address: 2060 }]), ...item('_ACFT_NAME', 'metadata', [], [{ type: 'string', max_length: 24, address: 0 }]),
  },
};

/** What every imported pack must be, whatever the aircraft */
function sound(p: AircraftPack) {
  expect(validAircraftPack(p), JSON.stringify(validAircraftPack.errors?.slice(0, 2))).toBe(true);
  const keys = p.controls.flatMap(c => (c.contacts ?? []).map(x => x.key)), slots = new Set(p.slots.map(s => s.id)), panels = new Set(p.panels.map(x => x.id));
  expect(new Set(keys).size).toBe(keys.length);
  expect(new Set(p.controls.map(c => c.id)).size).toBe(p.controls.length);
  for (const c of p.controls) {
    expect(panels.has(c.panel), c.id).toBe(true);
    const spots = new Set((c.contacts ?? []).map(x => x.slot)), l = c.logic?.[0], s = p.signals[c.signals![0]!]!;
    expect(spots.size, c.id).toBe(c.status === 'wired' ? 1 : 0);
    for (const x of spots) expect(slots.has(x!), c.id).toBe(true);
    if (l?.mode === 'position') { // every number exactly once, the rest position included
      const max = s.write?.setMax ?? s.read!.max, got = [...c.contacts!.map(x => x.value!), (l.noContact as { value: number }).value];
      expect(got.sort((a, b) => a - b), c.id).toEqual(Array.from({ length: max + 1 }, (_, i) => i));
    }
  }
}

describe('one of each kind', () => {
  const { pack, notes } = importControls(LIST, 'Test-1', DAY)!, c = (id: string) => pack.controls.find(x => x.id === id)!;
  const brief = (id: string) => c(id).contacts?.map(x => [x.type, x.text, x.value]), logic = (id: string) => c(id).logic![0];
  it('switches, guards, buttons, selectors', () => {
    sound(pack);
    expect([brief('MASTER'), brief('FIRE'), brief('MASTER_COVER')]).toEqual([[['sw', 'position 1', 1]], [['sw', 'pressed', 1]], [['sw', 'open (reed)', 1]]]);
    expect(brief('ANTENNA')).toEqual([['sw', 'UPPER', 0], ['sw', 'LOWER', 2]]);
    expect(logic('ANTENNA')).toEqual({ mode: 'position', signal: 'ANTENNA', contacts: ['ANTENNA#0', 'ANTENNA#1'], noContact: { value: 1 } });
    expect(c('ANTENNA')).toMatchObject({ positions: 'UPPER / AUTO / LOWER', note: 'AUTO is the one without a contact.' });
    expect(brief('TANK')!.map(x => x[2])).toEqual([1, 2, 3, 4]);
    expect(logic('HELD')).toMatchObject({ mode: 'position', send: 'step-until' });
  });
  it('dials and lights', () => {
    expect([brief('VOLUME'), brief('CHANNEL'), brief('WARN')]).toEqual([[['an', 'pot', undefined]], [['enc', 'encoder', undefined]], [['led', 'light', undefined]]]);
    expect(logic('BARO')).toMatchObject({ mode: 'encoder', dec: '-1600', inc: '+1600' });
    expect([logic('CHANNEL'), logic('FREQ')]).toMatchObject([{ dec: 'DEC', inc: 'INC' }, { dec: 'DEC', inc: 'INC' }]);
  });
  it('leaves out what no pin can do, and says so', () => {
    expect(pack.controls.map(x => x.id)).not.toContain('SPEED');
    expect(pack.signals.SCREEN).toMatchObject({ kind: 'text', read: { max: 8, native: { address: 2048, length: 8 } } });
    expect(pack.signals._ACFT_NAME).toBeUndefined();
    expect([c('EJECT').status, c('RADIO').status]).toEqual(['no-pin', 'no-pin']);
    expect(notes.join(' ')).toMatch(/^2 gauges and displays.* 2 controls have no way/);
  });
  it('knows other files from its own', () => {
    for (const x of [null, [], 7, {}, { a: 1 }, { a: { b: { c: 1 } } }, p51, json('packs/boards/nano.json')]) expect(importer.read(x, 'x.json', DAY)).toBeNull();
    expect(() => importControls({ A: item('X', 'analog_gauge', [], [out(65535)]) }, 'x', DAY)).toThrow(/no controls/);
  });
  it('counts slots in letters', () => expect([0, 25, 26, 52].map(slotId)).toEqual(['A', 'Z', 'AA', 'BA']));
});

const FOLDER = `${homedir()}/Saved Games/DCS/Scripts/DCS-BIOS/doc/json`;
describe.skipIf(!existsSync(FOLDER))('every list of the DCS-BIOS installed on this PC', () => {
  const lists = existsSync(FOLDER) ? readdirSync(FOLDER).filter(f => /\.json$/.test(f) && !/^(AircraftAliases|CommonData|Metadata|NS430|FC3)/.test(f)) : [];
  it.each(lists)('%s', f => {
    const got = importer.read(JSON.parse(readFileSync(`${FOLDER}/${f}`, 'utf8')), f, DAY)!;
    sound(got.pack);
    // the largest usual board in every slot: a panel larger than that is the only reason to run out
    const c = withAircraft(cat, got.pack);
    let p = emptyProject(c);
    for (const s of c.aircraft.slots) p = setFirstBoard(c, p, s.id, 'mega-56');
    const { shared, boards } = build(dcsBios, buildJobs(c, p, place(c, p)));
    expect(boards.length).toBe(c.aircraft.slots.length);
    expect(shared.length).toBeGreaterThan(0);
  });
  it('and the files that list no controls are turned down', () => { for (const f of ['AircraftAliases.json', 'MetadataEnd.json'].filter(x => existsSync(`${FOLDER}/${x}`))) { let got = null; try { got = importer.read(JSON.parse(readFileSync(`${FOLDER}/${f}`, 'utf8')), f, DAY); } catch { /* also fine */ } expect(got).toBeNull(); } });
});

describe('moving panels between boards', () => {
  const s = withAircraft(cat, spitfire), panel = wiredPanels(s)[0]!.id, other = s.aircraft.slots.find(x => x.id !== slotsOf(s, panel)[0])!.id;
  it('to another slot and back', () => {
    const key = controlsOf(s, panel)[0]!.contacts![0]!.key, p = movePanel(s, setOverride(emptyProject(s), key, 'none'), panel, other), c = withProject(s, p);
    expect(validProject(p), JSON.stringify(validProject.errors)).toBe(true);
    expect(slotsOf(c, panel)).toEqual([other]);
    expect(p.overrides).toEqual({});
    expect(c.aircraft.needsOf.get(other)!.length).toBe(s.aircraft.needsOf.get(other)!.length + controlsOf(s, panel).reduce((n, x) => n + x.contacts!.length, 0));
    expect(movePanel(s, p, panel, slotsOf(s, panel)[0]!)).toEqual(emptyProject(s));
  });
  it('to a new slot, which goes when its last panel leaves', () => {
    let p = movePanel(s, emptyProject(s), panel, '');
    const c = withProject(s, p), id = c.aircraft.slots.at(-1)!.id;
    expect([id, c.aircraft.slots.at(-1)!.name]).toEqual([slotId(s.aircraft.slots.length), `BOARD ${s.aircraft.slots.length + 1}`]);
    p = setFirstBoard(c, p, id, 'mega-56');
    const placed = place(c, p);
    expect(controlsOf(c, panel).every(x => isPlaced(placed.result.get(x.contacts![0]!.key)))).toBe(true);
    expect(loadProject(JSON.parse(saveProject(p, DAY)), s)).toMatchObject({ warnings: [], project: { slots: p.slots, slotOf: p.slotOf, boards: { [id]: [{ board: 'mega-56' }] } } });
    const back = movePanel(s, p, panel, other);
    expect(back.slots).toBeUndefined();
    expect(back.boards).not.toHaveProperty(id);
  });
  it('a preset pin stays with the board it was meant for', () => {
    const p = movePanel(cat, presetProject(cat), 'gear', 'F'), c = withProject(cat, p), placed = place(c, p), was = place(cat, presetProject(cat));
    for (const n of c.aircraft.needsOf.get('F')!.filter(x => x.contact.slot === 'F')) expect(placed.result.get(n.key)!.choice, n.key).toEqual(was.result.get(n.key)!.choice);
    expect([asPreset(c, p, 'P'), asPreset(c, p, 'F'), asPreset(c, p, 'S')]).toEqual([false, false, true]);
    expect(resetSlot(c, p, 'F')).toEqual(presetProject(cat));
  });
  it('a damaged setup keeps what makes sense', () => {
    const p = movePanel(s, emptyProject(s), panel, ''), odd = { ...p, slotOf: { ...p.slotOf, NOBODY: 'A', [Object.keys(p.slotOf!)[0]!]: 'QQ' } }, got = loadProject(JSON.parse(JSON.stringify(odd)), s);
    expect(got.warnings).toEqual(['some moved controls went back to their own board']);
    expect(Object.keys(got.project.slotOf ?? {}).length).toBe(Object.keys(p.slotOf!).length - 1);
  });
});

describe('the page with more than one aircraft', () => {
  const data = new Map<string, string>(), store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
  const start = () => { const root = document.createElement('div'); return { root, app: startApp(root, cat, store, [dcsBios, wiring], { packs: [p51, spitfire], importers: [importer] }) }; };
  const pick = (root: HTMLElement, sel: string, value: string) => { const e = root.querySelector<HTMLSelectElement>(sel)!; e.value = value; e.dispatchEvent(new Event('change', { bubbles: true })); };
  const give = async (root: HTMLElement, name: string, content: string) => {
    const e = root.querySelector<HTMLInputElement>('#acfile')!, f = { name, text: async () => content };
    Object.defineProperty(e, 'files', { value: [f], configurable: true });
    e.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise(r => setTimeout(r, 20));
  };
  it('lists an aircraft without drawings, and keeps one setup per aircraft', () => {
    const { root, app } = start();
    expect(root.querySelector('#controls')).toBeNull();
    pick(root, '#aircraft', 'spitfirelfmkix');
    expect([document.title, root.querySelector('h1')!.textContent, root.querySelectorAll('.zone-wrap').length]).toEqual(['Spitfire LF Mk IX panel I/O map', 'Spitfire LF Mk IX panel I/O map', 0]);
    expect(root.querySelectorAll('#controls tr[data-id]').length).toBe(spitfire.controls.length);
    pick(root, '#cards select.kind[data-slot="A"]', 'mega-56');
    expect(root.querySelector('#controls tr[data-id] .bd')!.textContent).toMatch(/^A·/);
    root.querySelector<HTMLElement>('#controls tr[data-id="UC"]')!.click();
    expect(root.querySelector('#ib h3')!.textContent).toBe('Undercarriage Raise/Lower');
    const find = root.querySelector<HTMLInputElement>('#find')!; find.value = 'radio channel'; find.dispatchEvent(new Event('input', { bubbles: true }));
    expect([...root.querySelectorAll('#controls tr[data-id]')].map(x => (x as HTMLElement).dataset.id)).toEqual(['RCTRL_A', 'RCTRL_B', 'RCTRL_C', 'RCTRL_D', 'RCTRL_DIM']);
    pick(root, '#aircraft', 'p-51d');
    expect(app.view().project).toEqual(presetProject(cat));
    pick(root, '#aircraft', 'spitfirelfmkix');
    expect(app.view().project.boards.A).toEqual([{ board: 'mega-56' }]);
    expect(start().app.view().cat.aircraft.pack.id).toBe('spitfirelfmkix'); // the next start opens the same one
  });
  it('moves a panel by menu, with Undo', () => {
    const { root, app } = start(), id = wiredPanels(app.view().cat)[0]!.id;
    pick(root, `[data-panel="${id}"]`, '+');
    expect(app.view().cat.aircraft.slots.length).toBe(spitfire.slots.length + 1);
    expect(root.querySelector(`#boards-${app.view().cat.aircraft.slots.at(-1)!.id.toLowerCase()}`)).not.toBeNull();
    root.querySelector<HTMLElement>('#undo')!.click();
    expect(app.view().project.slotOf).toBeUndefined();
  });
  it('imports a list, keeps it, replaces it, removes it', async () => {
    const { root, app } = start();
    await give(root, 'Test-1.json', JSON.stringify(LIST));
    expect(app.view().cat.aircraft.pack).toMatchObject({ id: 'test-1', name: 'Test-1' });
    expect(root.querySelector('#acmsg')!.textContent).toMatch(/^Added Test-1 with 13 controls\. 2 gauges/);
    expect(start().app.view().library.filter(a => a.imported).map(a => a.name)).toEqual(['Test-1']);
    await give(root, 'Test-1.json', JSON.stringify(LIST));
    expect(app.view().library.filter(a => a.imported).length).toBe(1);
    root.querySelector<HTMLElement>('#forgetac')!.click();
    expect([app.view().cat.aircraft.pack.id, app.view().library.length, [...data.keys()].filter(k => k.startsWith('simpit-aircraft:'))]).toEqual(['p-51d', 2, []]);
  });
  it('an imported P-51D stands next to the built-in one; other files are turned down in plain words', async () => {
    const { root, app } = start();
    await give(root, 'notes.json', '{"a": 1}');
    expect(root.querySelector('#acmsg')!.textContent).toBe('notes.json is not a list of controls this app knows.');
    await give(root, 'notes.txt', 'hello');
    expect(root.querySelector('#acmsg')!.textContent).toBe('notes.txt is not a JSON file.');
    await give(root, 'P-51D.json', JSON.stringify(LIST));
    expect(app.view().library.map(a => a.id)).toEqual(['p-51d', 'spitfirelfmkix', 'p-51d-imported']);
  });
  it('loading a setup opens the aircraft it was made for', async () => {
    const { root, app } = start(), e = root.querySelector<HTMLInputElement>('#cfgfile')!;
    Object.defineProperty(e, 'files', { value: [{ name: 's.json', text: async () => saveProject(emptyProject(withAircraft(cat, spitfire)), DAY) }] });
    e.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise(r => setTimeout(r, 20));
    expect([app.view().cat.aircraft.pack.id, app.view().message]).toEqual(['spitfirelfmkix', 'Loaded s.json.']);
  });
});
