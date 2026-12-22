// @vitest-environment jsdom
// Adding an aircraft on the page, up to what the sim gets from it.
import { beforeEach, describe, expect, it } from 'vitest';
import { setPart, wayFor } from '../src/core/own-profile';
import { loadProject, saveProject } from '../src/core/project';
import type { AircraftPack } from '../src/generated/aircraft-pack';
import { validProfile } from '../src/generated/validators';
import { importer } from '../src/importer/dcs-bios';
import { Names, namesOfPack, simInfos } from '../src/link/names';
import { type App, startApp } from '../src/ui/app';
import { catalog, files, json } from './packs';

const packs: AircraftPack[] = ['p-51d', 'jet', 'warbird'].map(id => json(`packs/aircraft/${id}.json`)), sims = simInfos(importer), signals = packs[2]!.signals;
let root: HTMLElement, app: App;
const $ = <E extends HTMLElement>(sel: string) => { const e = root.querySelector<E>(sel); expect(e, sel).toBeTruthy(); return e!; };
const type = (sel: string, value: string) => { const e = $<HTMLInputElement>(sel); e.value = value; e.dispatchEvent(new Event('change', { bubbles: true })); };
const box = (signal: string, nth = 0) => `li[data-signal=${signal}] .way:nth-of-type(${nth + 1})`;
const own = () => app.view().project.profiles![0]!;
beforeEach(() => {
  root?.remove(); root = document.body.appendChild(document.createElement('div'));
  const m = new Map<string, string>(), store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } as Storage;
  app = startApp(root, catalog(), store, [], { packs, importers: [importer], profiles: files('packs/profiles').map(json), sims });
  type('#aircraft', 'warbird');
});

describe('a new aircraft', () => {
  it('gets names and values switch by switch, and is saved with the setup', () => {
    type('#pfsim', 'xplane'); $('[data-pf=add]').click();
    type('[data-pw="head||name"]', 'T-28B Trojan'); type('[data-pw="head||match"]', 'T-28B*, Trojan');
    type(`${box('GEAR')} .nb`, 'dref:sim/cockpit2/controls/gear_handle_down');
    type(`${box('GEAR')} [data-pw$="values.0"]`, '1'); type(`${box('GEAR')} [data-pw$="values.1"]`, '0');
    type(`${box('STARTER1')} .nb`, 'cmd:sim/starters/engage_starter_1');
    type(`${box('LGEARL')} .nb`, 'dref:sim/flightmodel2/gear/deploy_ratio[1]'); type(`${box('LGEARL')} [data-pw$="on.0"]`, '0,99');
    expect(own()).toMatchObject({ id: 'mine-1', name: 'T-28B Trojan', sim: 'xplane', match: ['T-28B*', 'Trojan'], out: [{ to: 'LGEARL', on: [0.99, 1] }] });
    expect(own().map.map(w => w.values ?? w.acts)).toEqual([[1, 0], [null, 'cmd:sim/starters/engage_starter_1']]);
    expect(validProfile(own()), JSON.stringify(validProfile.errors)).toBe(true);
    const again = loadProject(JSON.parse(saveProject(app.view().project, '2026-12-22')), app.view().packs).project;
    expect(again.profiles).toEqual(JSON.parse(JSON.stringify(app.view().project.profiles)));
    type(`${box('GEAR')} .nb`, '');
    expect(own().map).toHaveLength(1);
  });
  it('a built-in one is copied before it changes', () => {
    $('[data-pf=copy][data-id=warbird-f4u-1d]').click();
    expect(own().map.length).toBeGreaterThan(50);
    expect(own().name).toBe('F4U-1D Corsair (mine)');
    expect(app.view().profiles.at(-1)!.id).toBe('mine-1');
    $('[data-pf=delete]').click();
    expect(app.view().project.profiles).toBeUndefined();
  });
});

it('a switch with a command for each position shows them all, and keeps the others when one changes', () => {
  $('[data-pf=copy][data-id=warbird-xplane]').click();
  const boxes = () => [...root.querySelectorAll<HTMLInputElement>('li[data-signal=COWL] .way:first-child .nb')].map(b => b.value);
  expect(boxes()).toEqual(['cmd:sim/flight_controls/cowl_flaps_closed', '', 'cmd:sim/flight_controls/cowl_flaps_open']);
  type('li[data-signal=COWL] .way:first-child label:nth-of-type(2) .nb', 'cmd:sim/test');
  expect(own().map.find(w => w.from === 'COWL')!.acts).toEqual(['cmd:sim/flight_controls/cowl_flaps_closed', 'cmd:sim/test', 'cmd:sim/flight_controls/cowl_flaps_open']);
  const before = own().map.length;
  $('li[data-signal=COWL] [data-pf=drop]').click();
  expect(own().map).toHaveLength(before - 1);
});
it('suggests names while a box is empty, and finds by words', () => {
  type('#pfsim', 'xplane'); $('[data-pf=add]').click();
  const nb = $<HTMLInputElement>('li[data-signal=PITOT] .nb'), labels = () => [...root.querySelectorAll<HTMLOptionElement>('#simnames option')].map(o => o.value);
  nb.dispatchEvent(new Event('focusin', { bubbles: true }));
  expect(labels()[0]).toBe('dref:sim/cockpit2/ice/ice_pitot_heat_on_pilot');
  nb.value = 'parking'; nb.dispatchEvent(new Event('input', { bubbles: true }));
  expect(labels()).toEqual(['dref:sim/cockpit2/controls/parking_brake_ratio']);
});

describe('names', () => {
  it('suggest the right one for a plain switch, and find by words', () => {
    const ix = new Names(namesOfPack(json('packs/aircraft/p-51d.json')));
    expect(ix.fits({ label: 'Pitot heat', panel: 'Electrical', kind: 'selector', positions: 2 })[0]!.name.name).toBe('PITOT');
    expect(ix.search('landing light').map(n => n.name)).toContain('LANDING_LIGHT');
  });
  it('X-Plane lists are read, other files are not', () => {
    const line = (i: number) => `sim/test/v${i}\tfloat${i === 3 ? '[8]' : ''}\t${i % 2 ? 'y' : 'n'}\tratio\tValue ${i}`, got = sims[1]!.read('DataRefs.txt', ['2 1200', ...Array.from({ length: 30 }, (_, i) => line(i))].join('\n'), '')!;
    expect([got.length, got[3]!.name, got[3]!.kind, got[4]!.kind]).toEqual([30, 'dref:sim/test/v3[0]', 'value', 'lamp']);
    expect(sims[1]!.read('x.txt', 'hello', '')).toBeNull();
    expect(sims[0]!.read('x.json', '{', '')).toBeNull();
  });
  it('first values follow the names of the positions, then the numbers', () => {
    expect(wayFor('MIXTURE', signals.MIXTURE!, { name: 'MIX', max: 1 }).values).toEqual([0, 1, 1, 1]);
    expect(wayFor('BATTERY', signals.BATTERY!, { name: 'BAT', max: 1, positions: ['On', 'Off'] }).values).toEqual([1, 0]);
    expect(setPart({ from: 'A', to: 'B', values: [0, 1] }, 'values.1', 'x')).toEqual({ from: 'A', to: 'B', values: [0, 1] });
  });
});
