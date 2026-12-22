// @vitest-environment jsdom
// The start page and the four steps, used the way a newcomer would.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AircraftPack } from '../src/generated/aircraft-pack';
import type { ProjectJob } from '../src/core/jobs';
import { withProject } from '../src/core/layout';
import { withAircraft } from '../src/core/model';
import { place } from '../src/core/place';
import { presetProject, setOverride } from '../src/core/project';
import { shopBoards, suggestAll, suggestOne } from '../src/core/suggest';
import type { LinkMap } from '../src/link/map';
import { target as bindings } from '../src/targets/bindings-sheet';
import { target as dcsBios } from '../src/targets/dcs-bios';
import { target as joystick } from '../src/targets/hid-joystick';
import { target as parts } from '../src/targets/parts-list';
import { target as link } from '../src/targets/simpit-link';
import { build } from '../src/targets/types';
import { target as wiring } from '../src/targets/wiring-sheet';
import { type App, startApp } from '../src/ui/app';
import { mainZone } from '../src/ui/guide';
import { PaperPc } from './link/paper';
import { catalog, files, json } from './packs';

const plain: AircraftPack = { ...json('tests/fixtures/spitfire-list.json'), id: 'plain', order: 90 }; // without drawings
const packs: AircraftPack[] = [...files('packs/aircraft').map(json), plain].sort((a, b) => (a.order ?? 99) - (b.order ?? 99)), profiles = files('packs/profiles').map(json);
const targets = [dcsBios, link, joystick, wiring, bindings, parts];
const map = (jobs: ProjectJob): LinkMap | null => { const f = build(link, jobs).shared.find(x => x.path.endsWith('simpit-link.json')); return f ? JSON.parse(f.text) : null; };
let root = document.createElement('div') as HTMLElement, app: App, store: Storage, listeners: EventListener[] = [];
const $ = <E extends Element = HTMLElement>(sel: string) => root.querySelector<E>(sel)!, all = (sel: string) => [...root.querySelectorAll<HTMLElement>(sel)];
const text = (sel: string) => root.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
const click = (sel: string) => { const e = $(sel); expect(e, sel).toBeTruthy(); e.dispatchEvent(new MouseEvent('click', { bubbles: true })); };
const pick = (sel: string, value: string) => { const e = $<HTMLSelectElement>(sel); e.value = value; expect(e.value, sel).toBe(value); e.dispatchEvent(new Event('change', { bubbles: true })); };
const run = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const start = (io?: PaperPc, guide = true) => {
  root?.remove(); root = document.body.appendChild(document.createElement('div'));
  app = startApp(root, catalog(), store, targets, { guide, packs, importers: [], profiles, sims: [{ id: 'a', name: 'Sim A' }, { id: 'b', name: 'Sim B' }] as never, live: { map, ...(io ? { io } : {}) }, ...(io ? { workshop: { ports: async () => [], ready: async () => true, setup: async () => {}, sketch: async () => '' } } : {}) } as never);
};
const missing = () => app.view().placed;
const zoneOf = (c: { panel: string }) => app.view().cat.aircraft.panel.get(c.panel)!.zone!;
const control = (signal: string) => app.view().cat.aircraft.pack.controls.find(c => c.signals?.includes(signal))!.id;
const tag = (id: string) => text(`g.tagslot[data-id="${id}"]`);

beforeEach(() => {
  vi.useFakeTimers();
  history.replaceState(null, '', '#');
  const m = new Map<string, string>(), add = window.addEventListener.bind(window);
  store = { getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: k => void m.delete(k) } as Storage;
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.spyOn(window, 'addEventListener').mockImplementation((type: string, l: any, o?: any) => { if (type === 'hashchange') listeners.push(l); add(type, l, o); });
});
afterEach(() => {
  if (root.querySelector('[data-stage=start]')) click('[data-stage=start]'); // stops what runs on screen
  for (const l of listeners) window.removeEventListener('hashchange', l);
  listeners = []; vi.restoreAllMocks(); vi.useRealTimers();
});

describe('suggested boards', () => {
  it.each(packs.map(p => [p.name, p] as const))('take every contact of the %s', (_, pack) => {
    const cat = withAircraft(catalog(), pack), p = suggestAll(cat, presetProject(cat)), now = withProject(cat, p), placed = place(now, p);
    expect(now.aircraft.needs.filter(n => placed.result.get(n.key)!.status !== 'placed').map(n => n.key)).toEqual([]);
    expect(p.overrides).toEqual({});
    expect(suggestAll(cat, p)).toEqual(p); // asking twice changes nothing
  });
  it('are ones from the shops, and flight axes go to a joystick board', () => {
    const cat = catalog(), p = suggestAll(cat, presetProject(cat)), now = withProject(cat, p), shop = shopBoards(cat).map(b => b.id);
    const used = Object.fromEntries(Object.entries(p.boards).filter(([, b]) => b.length).map(([s, b]) => [s, b.map(x => x.board)]));
    expect(Object.values(used).flat().every(b => shop.includes(b))).toBe(true);
    for (const b of place(now, p).boards) if (now.aircraft.needsOf.get(b.slot)!.some(n => n.type === 'ax')) expect(b.board.hid).toBeTruthy();
  });
  it('change one module and leave the others', () => {
    const cat = catalog(), before = presetProject(cat), slot = cat.aircraft.slots[0]!.id, other = cat.aircraft.slots[2]!.id;
    const mine = cat.aircraft.needsOf.get(slot)![0]!.key, theirs = cat.aircraft.needsOf.get(other)![0]!.key;
    const p = suggestOne(cat, setOverride(setOverride(before, mine, 'none'), theirs, 'none'), slot);
    expect(p.boards[slot]).not.toEqual(before.boards[slot]);
    expect(p.boards[other]).toEqual(before.boards[other]);
    expect(p.overrides).toEqual({ [theirs]: 'none' });
  });
  it('are nothing for a cockpit without switches', () => {
    start(); click('#startown'); click('#mkdone'); click('.next .copy');
    expect(Object.values(app.view().project.boards).flat()).toEqual([]);
    expect(text('.guided')).toContain('no switches yet');
    click('#suggest');
    expect(text('#cfgmsg')).toContain('no switches yet');
  });
});

describe('the start page', () => {
  it('is what a newcomer sees: three ways in, few words', () => {
    start();
    expect(all('.pick b').map(b => b.textContent)).toEqual(['Start from a cockpit', 'Build your own', 'Try the example']);
    expect(text('.lead')).toContain('Sim A and Sim B');
    expect($('#continue')).toBeNull();
    expect(root.textContent!.trim().split(/\s+/).length).toBeLessThan(160);
    expect($('#front')).toBeNull();
    expect(document.title).toBe('SimPit I/O Studio');
  });
  it('knows somebody who was here before, and goes on where they were', () => {
    start(); click('[data-stage=cockpit]'); click('[data-cockpit=jet]'); click('.next .copy');
    history.replaceState(null, '', '#');
    start();
    expect(text('#continue')).toBe('Continue with Jet cockpit');
    click('#continue');
    expect([app.view().stage, app.view().cat.aircraft.pack.id]).toEqual(['boards', 'jet']);
  });
  it('keeps a setup made before there were steps', () => {
    start(undefined, false); // the app as it was
    const old = app.view().project;
    start();
    expect(app.view().project).toEqual(old);
    expect($('#continue')).toBeTruthy();
  });
  it('keeps an aircraft imported before the app had it itself, next to the new one', () => {
    const id = 'p-47d', old = { ...plain, id, name: 'My import' };
    store.setItem('simpit-aircraft', JSON.stringify([id])); store.setItem(`simpit-aircraft:${id}`, JSON.stringify(old)); store.setItem('simpit-current', id);
    const cat = withAircraft(catalog(), old), mine = suggestAll(cat, presetProject(cat));
    store.setItem(`simpit-project:${id}`, JSON.stringify(mine));
    for (let visit = 0; visit < 2; visit++) {
      start();
      expect(app.view().cat.aircraft.pack).toMatchObject({ id: `${id}-imported`, name: 'My import (imported)' });
      expect(app.view().project).toEqual({ ...mine, aircraft: `${id}-imported` });
      click('[data-stage=cockpit]');
      expect(all('[data-cockpit]').map(b => b.dataset.cockpit).filter(x => x!.startsWith(id))).toEqual([id, `${id}-imported`]);
    }
    click(`[data-cockpit="${id}"]`);
    expect(app.view().cat.aircraft.pack.zones?.length).toBeGreaterThan(0);
    expect(app.view().placed.boards.length).toBeGreaterThan(2);
  });
  it('suggests boards for a setup whose parts of the cockpit are gone', () => {
    const id = 'p-47d', cat = withAircraft(catalog(), packs.find(p => p.id === id)!), want = suggestAll(cat, presetProject(cat));
    store.setItem('simpit-current', id); store.setItem('simpit-stage', 'boards'); store.setItem(`simpit-project:${id}`, JSON.stringify({ ...want, boards: { Y: [{ board: 'uno' }], Z: [{ board: 'nano' }] } }));
    start(); click('#continue');
    expect(app.view().project).toEqual(want);
    expect(text('#cfgmsg')).toContain('Boards suggested for you');
  });
  it('opens an own cockpit where its switches are', () => {
    start(); click('#startown');
    const own = app.view().cat.aircraft.pack, zones = own.zones!, last = zones.at(-1)!, panel = own.panels.find(p => p.zone === last.id)!;
    expect(mainZone(own)!.id).toBe('front');
    expect(mainZone({ ...own, controls: [{ id: 'x', label: 'x', panel: panel.id }] as never })!.id).toBe(last.id);
  });
  it('opens the cockpit maker for "Build your own"', () => {
    start(); click('#startown');
    expect(app.view().stage).toBe('cockpit');
    expect($('#mkdone')).toBeTruthy();
    click('#mkdone');
    expect(text('h1')).toMatch(/Which cockpit/);
  });
});

describe('the steps', () => {
  it('lead through with one main button each', () => {
    start(); click('[data-stage=cockpit]');
    const seen = [];
    for (;;) { seen.push(`${app.view().stage}: ${text('.next .copy')}`); expect($('[aria-current=step]').dataset.stage).toBe(app.view().stage); expect(location.hash).toBe(`#/${app.view().stage}`); if (!$('.next .copy')) break; click('.next .copy'); }
    expect(seen).toEqual(['cockpit: Next: choose the boards', 'boards: Next: try it', 'try: Next: build it', 'build: ']);
    for (const s of ['try', 'boards', 'cockpit', 'start']) { click('.next .lnk'); expect(app.view().stage).toBe(s); }
  });
  it('follow the Back button of the browser', async () => {
    start(); click('[data-stage=cockpit]'); click('.next .copy');
    history.replaceState(null, '', '#/cockpit'); window.dispatchEvent(new Event('hashchange'));
    expect(app.view().stage).toBe('cockpit');
    history.replaceState(null, '', '#front'); window.dispatchEvent(new Event('hashchange'));
    expect(app.view().stage).toBe('cockpit');
  });
  it('explain a switch in plain words, with the technical part folded away', () => {
    start(); click('[data-stage=cockpit]');
    const c = app.view().cat.aircraft.pack.controls.find(x => zoneOf(x) === 'front' && x.contacts?.length)!;
    click(`.plan .ctl[data-id="${c.id}"]`);
    expect(text('#ib h3')).toBe(c.label);
    expect(text('#ib .each')).toMatch(/pin \S+ on/);
    expect($<HTMLDetailsElement>('#ib details').open).toBe(false);
    expect($('#ib details select')).toBeTruthy();
    click('.next .copy');
    expect($('#insp').className).toBe('');
  });
  it('show one part of the cockpit at a time', () => {
    start(); click('[data-stage=cockpit]');
    expect(all('.plan svg').length).toBe(1);
    click('[data-zonetab=left]');
    expect(all('.plan svg').length).toBe(1);
    expect($('[data-zonetab=left]').getAttribute('aria-pressed')).toBe('true');
  });
  it('show an aircraft without drawings as a list, all the way', async () => {
    start(); click('[data-stage=cockpit]'); click('[data-cockpit=plain]');
    expect(all('.pick .nopic').length).toBe(1);
    expect(all('.plist tr').length).toBeGreaterThan(40);
    click('.next .copy'); click('.next .copy'); await run(1500);
    expect(all('#flyhost .lpanels li').length).toBeGreaterThan(40);
  });
});

describe('choosing boards', () => {
  const card = () => $(`#card-${app.view().cat.aircraft.slots[0]!.id.toLowerCase()}`);
  beforeEach(() => { start(); click('[data-stage=cockpit]'); click('.next .copy'); });
  it('starts with boards that fit', () => {
    expect(all('.bcard').length).toBeGreaterThan(2);
    expect(all('.bcard .fits').length).toBe(all('.bcard').length);
    expect(all('.bcard:first-child optgroup').map(o => (o as HTMLOptGroupElement).label)[0]).toBe('Easy to get');
  });
  it('says what doesn\'t fit, and helps', () => {
    const slot = app.view().cat.aircraft.slots[0]!.id, good = app.view().project.boards[slot];
    pick(`select.kind[data-slot=${slot}]`, 'pro-micro');
    expect(card().textContent).toMatch(/\d+ controls don't fit/);
    expect(card().querySelectorAll('.miss li').length).toBeGreaterThan(0);
    click(`[data-suggest=${slot}]`);
    expect(app.view().project.boards[slot]).toEqual(good);
    expect(text('#cfgmsg')).toMatch(/^Suggested: /);
    pick(`select.kind[data-slot=${slot}]`, '');
    expect(card().textContent).toMatch(/No board yet/);
  });
  it('takes as many boards as somebody wants', () => {
    const slot = app.view().cat.aircraft.slots[0]!.id, ids = () => app.view().project.boards[slot]!.map(b => b.board), menus = () => [...card().querySelectorAll<HTMLSelectElement>('select.kind2')];
    pick(`select.kind[data-slot=${slot}]`, 'pro-micro');
    click(`[data-fill=${slot}]`);
    expect(ids().length).toBeGreaterThan(1);
    expect(new Set(ids())).toEqual(new Set(['pro-micro']));
    expect(card().querySelector('.fits')).toBeTruthy();
    expect(text('#cfgmsg')).toMatch(/^Added \d × /);
    const n = ids().length;
    expect(menus().map(m => m.value)).toEqual([...Array(n - 1).fill('pro-micro'), '']);
    menus().at(-1)!.value = 'uno'; menus().at(-1)!.dispatchEvent(new Event('change', { bubbles: true }));
    expect(ids()).toHaveLength(n + 1);
    expect(card().textContent).toContain('nothing to do');
    menus()[0]!.value = ''; menus()[0]!.dispatchEvent(new Event('change', { bubbles: true }));
    expect(ids()).toEqual([...Array(n - 1).fill('pro-micro'), 'uno']);
  });
  it('says when wires that belong together are on two boards', () => {
    const slot = app.view().cat.aircraft.slots[0]!.id;
    pick(`select.kind[data-slot=${slot}]`, 'pro-micro'); click(`[data-fill=${slot}]`);
    expect(card().querySelector('.fits')).toBeTruthy();
    const { cat, project, placed } = app.view(), many = cat.aircraft.needsOf.get(slot)!.map(n => cat.aircraft.together.get(n.key) ?? []).find(k => k.length > 1)!, [a, b] = many;
    const spare = (board: string) => { const x = placed.boards.find(y => y.id === board)!; return x.board.pins.find(p => (p.caps as string[]).includes('sw') && !x.used.get(p.id)?.some(k => !many.includes(k)))!.id; };
    app.set(setOverride(setOverride(project, a!, `${slot}:${spare(slot)}`), b!, `${slot}2:${spare(`${slot}2`)}`));
    expect(card().querySelector('.fits')).toBeNull();
    expect(card().textContent).toContain('belong together are on two boards');
    click(`#card-${slot.toLowerCase()} [data-fill]`);
    expect(text('#cfgmsg')).toContain('a pin set by hand keeps these wires apart');
  });
  it('gives a panel a board of its own, and takes it back', () => {
    const was = app.view().project, before = all('.bcard').length, slot = app.view().cat.aircraft.slots[0]!.id, menu = `[data-ownboard=${slot}]`, panel = $<HTMLSelectElement>(menu).options[1]!;
    const name = panel.textContent!;
    pick(menu, panel.value);
    expect(all('.bcard').length).toBe(before + 1);
    expect(all('.bcard').at(-1)!.textContent).toContain(name);
    expect(all('.bcard .fits').length).toBe(before + 1);
    click('[data-back]');
    expect(all('.bcard').length).toBe(before);
    expect(app.view().project).toEqual(was);
    // a panel of a module without a board of its own goes back to the board it shared
    const shared = Object.values(app.view().cat.aircraft.pack.share!)[0]!, home = Object.keys(app.view().cat.aircraft.pack.share!)[0]!, m = `[data-ownboard=${shared}]`;
    const theirs = app.view().cat.aircraft.controls.find(c => c.contacts?.[0]?.slot === home)!.panel;
    pick(m, theirs); click('[data-back]');
    expect(app.view().project).toEqual(was);
  });
  it('replaces everything on request, and Undo brings it back', () => {
    const slot = app.view().cat.aircraft.slots[0]!.id;
    pick(`select.kind[data-slot=${slot}]`, 'uno');
    const before = app.view().project;
    click('#suggest');
    expect(missing().boards.some(b => b.board.id === 'uno')).toBe(false);
    click('#undo');
    expect(app.view().project).toEqual(before);
  });
});

describe('trying it on screen', () => {
  const sent = () => all('#flyhost .sent li').map(l => l.textContent!.replace(/\s+/g, ' ').trim());
  beforeEach(async () => { start(); click('[data-stage=cockpit]'); click('[data-cockpit=warbird]'); click('[data-stage=try]'); await run(1500); });
  it('runs by itself and is quiet until something is moved', () => {
    expect(sent()).toEqual(['Nothing yet.']);
    expect($('[data-live=stop]')).toBeNull();
    expect(all('g.tagslot').filter(g => g.textContent).length).toBeGreaterThan(20);
  });
  it('a click on a drawn switch moves it and shows what the sim gets', async () => {
    const id = control('GEAR'), zone = zoneOf(app.view().cat.aircraft.control.get(id)!), way = profiles.find(p => p.id === app.view().profiles[0]!.id).map.find((w: { from: string }) => w.from === 'GEAR');
    click(`[data-zonetab="${zone}"]`);
    const before = tag(id);
    click(`.plan .ctl[data-id="${id}"]`); await run(300);
    expect(tag(id)).not.toBe(before);
    expect(sent()[0]).toContain(way.to);
    expect($('#insp')).toBeNull(); // no box over the drawing here
    expect(before).toBe('DOWN');
    click(`.plan .ctl[data-id="${id}"]`); await run(300);
    expect(tag(id)).toBe(before);
    expect(sent().length).toBe(2);
  });
  it('a push button springs back, and can be pressed again', async () => {
    const ways = map(app.view().jobs)!.selectors.filter(x => x.contacts.length === 1 && x.contacts[0]!.text === 'pressed').map(x => x.contacts[0]!.key);
    const c = app.view().cat.aircraft.pack.controls.find(x => x.contacts?.length === 1 && ways.includes(x.contacts[0]!.key))!;
    click(`[data-zonetab="${zoneOf(c)}"]`);
    for (let i = 0; i < 2; i++) {
      const rest = tag(c.id);
      click(`.plan .ctl[data-id="${c.id}"]`); await run(200);
      expect(tag(c.id)).toBe('pressed');
      await run(1200);
      expect(tag(c.id)).toBe(rest);
    }
  });
  it('another aircraft can be flown, and leaving stops it', async () => {
    const other = app.view().profiles[1]!.id;
    pick('[data-live=quick]', other); await run(1500);
    expect($<HTMLSelectElement>('[data-live=quick]').value).toBe(other);
    expect(sent()).toEqual(['Nothing yet.']);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    click('.next .copy'); await run(5000);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('says so when the aircraft has no such switch', async () => {
    const known = new Set(app.view().profiles[0]!.map.map(w => w.from)), all = map(app.view().jobs)!.selectors, odd = all.filter(x => !known.has(x.signal)).map(x => x.contacts[0]!.key), used = all.filter(x => known.has(x.signal)).flatMap(x => x.contacts.map(y => y.key));
    const c = app.view().cat.aircraft.pack.controls.find(x => x.contacts?.some(y => odd.includes(y.key)) && !x.contacts.some(y => used.includes(y.key)))!;
    click(`[data-zonetab="${zoneOf(c)}"]`); click(`.plan .ctl[data-id="${c.id}"]`); await run(300);
    expect(text('#flyhost')).toContain('has nothing like this');
  });
  it('works for the example on the start page', async () => {
    click('[data-stage=start]'); click('#example'); await run(1500);
    expect([app.view().stage, app.view().cat.aircraft.pack.id]).toEqual(['try', packs[0]!.id]);
    const axis = app.view().cat.aircraft.needs.find(n => n.type === 'ax')!, c = app.view().cat.aircraft.pack.controls.find(x => x.contacts?.some(y => y.key === axis.key))!;
    click(`[data-zonetab="${zoneOf(c)}"]`); click(`.plan .ctl[data-id="${c.id}"]`);
    expect(text('#flyhost')).toContain('reaches the sim as a joystick');
  });
  it('says of every switch of every aircraft that sends nothing why, and of no other', async () => {
    const wrong: string[] = [];
    for (const pack of packs.filter(p => p.zones?.length)) {
      click('[data-stage=cockpit]'); click(`[data-cockpit=${pack.id}]`); click('[data-stage=try]'); await run(3000);
      const ways = map(app.view().jobs)!.selectors, mine = app.view().profiles[0]!;
      for (const c of pack.controls) {
        const s = ways.filter(x => x.contacts.some(y => c.contacts?.some(k => k.key === y.key)));
        if (s.length !== 1 || !app.view().cat.aircraft.panel.get(c.panel)?.zone) continue;
        click(`[data-zonetab="${zoneOf(c)}"]`);
        for (let i = 0; i < 2; i++) { click(`.plan .ctl[data-id="${c.id}"]`); await run(250); }
        const said = [...root.querySelectorAll('#flyhost .sent li b')].some(b => b.textContent === s[0]!.label), why = /has nothing like|Nothing is sent yet/.test(text('#flyhost .one'));
        if (said === why) wrong.push(`${pack.id} ${mine.id} ${c.id}: sent ${said}, explained ${why}`);
      }
    }
    expect(wrong).toEqual([]);
  });
  it.each([['p-47d', 20, ['1', '0']], ['f4u-1d', 23, ['0']]] as const)('%s: one button resets all breakers, at every press', async (id, count, says) => {
    click('[data-stage=cockpit]'); click(`[data-cockpit="${id}"]`); click('[data-stage=try]'); await run(3000);
    const c = app.view().cat.aircraft.control.get('cbreset')!;
    click(`[data-zonetab="${zoneOf(c)}"]`);
    for (let press = 0; press < 3; press++) {
      click('.plan .ctl[data-id="cbreset"]'); await run(300);
      expect(text('#flyhost .one [aria-pressed=true]')).toBe('pressed');
      await run(1500);
      expect(all('#flyhost .one li')).toHaveLength(1); // one button, not one for each breaker
      expect(text('#flyhost .one [aria-pressed=true]')).toMatch(/^(released|off|OUT|IN|in)$/i);
      const sent = [...root.querySelectorAll('#flyhost .sent li')].map(x => x.textContent!);
      expect(sent.every(x => x.startsWith('Reset all breakers') && says.some(v => x.endsWith(` ${v}`))), sent.join()).toBe(true);
    }
    expect(app.view().cat.aircraft.control.get('cbreset')!.signals).toHaveLength(count);
  });
  it('explains the numbers still missing', async () => {
    click('[data-stage=start]'); click('#example'); await run(1500);
    const open = map(app.view().jobs)!.selectors.filter(x => x.contacts.some(y => y.value === null)), pack = app.view().cat.aircraft.pack;
    expect(open.length).toBe(3);
    for (const x of open) {
      const c = pack.controls.find(y => y.contacts?.some(k => k.key === x.contacts[0]!.key))!;
      click(`[data-zonetab="${zoneOf(c)}"]`); click(`.plan .ctl[data-id="${c.id}"]`); await run(200);
      expect(text('#flyhost .one')).toContain(`the number for "${x.contacts[0]!.text}" still has to be read`);
    }
  });
});

describe('building it', () => {
  beforeEach(() => { start(); click('[data-stage=cockpit]'); click('[data-stage=build]'); });
  it('goes from the parts to the firmware', () => {
    expect(all('.task h2').map(h => h.textContent).slice(0, 3)).toEqual(['Get the parts', 'Wire the switches', 'Put the firmware on the boards']);
    expect(root.querySelector('iframe')).toBeNull();
  });
  it('shows a sheet when asked', () => {
    click('.task [data-sheet="parts-list:"]');
    expect($<HTMLIFrameElement>('iframe.paper').srcdoc).toContain('<html');
    expect($('#printsheet')).toBeTruthy();
    click('.task [data-sheet=""]');
    expect($('iframe.paper')).toBeNull();
  });
  it('offers both kinds of firmware, and says which one needs the PC program', () => {
    expect(all('[data-way]').map(b => b.dataset.way)).toEqual(['dcs-bios', 'simpit-link']);
    click('[data-way=simpit-link]');
    expect($('[data-way=simpit-link]').getAttribute('aria-pressed')).toBe('true');
    expect(text('.guided')).toMatch(/needs the Windows version/);
    expect($<HTMLButtonElement>('[data-zip=simpit-link]').disabled).toBe(false);
  });
  it('has the real Fly section in the Windows app', async () => {
    start(new PaperPc(map(app.view().jobs)!)); click('[data-stage=build]');
    expect($('#flyhost [data-live=start]')).toBeTruthy();
    expect($<HTMLSelectElement>('#flyhost [data-live=what]').value).toBe('real');
  });
});

describe('everything on one page', () => {
  it('is the page as it was, with a way back', () => {
    start(undefined, false);
    const was = root.innerHTML;
    start(); click('[data-stage=all]');
    const bar = $('.backbar'), clean = (x: string) => x.replace(/<!--.*?-->/g, '').replace(/lit\$\d+\$/g, '');
    expect(bar).toBeTruthy();
    bar.remove();
    expect(clean(root.innerHTML)).toBe(clean(was));
    expect(document.title).toBe(app.view().cat.aircraft.pack.title);
  });
  it('leads back to the steps', () => {
    start(); click('[data-stage=all]'); click('.backbar [data-stage=cockpit]');
    expect(text('h1')).toMatch(/Which cockpit/);
  });
});
