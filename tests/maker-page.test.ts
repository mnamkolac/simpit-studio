// @vitest-environment jsdom
// The cockpit maker on the page: picking, dragging, fields, undo, and what is kept in the browser.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AircraftPack } from '../src/generated/aircraft-pack';
import { validAircraftPack } from '../src/generated/validators';
import { type App, startApp } from '../src/ui/app';
import { catalog, files, json } from './packs';

const packs: AircraftPack[] = ['p-51d', 'jet', 'warbird'].map(id => json(`packs/aircraft/${id}.json`)), profiles = files('packs/profiles').map(json);
let root: HTMLElement, app: App, kept: Map<string, string>, full = false;
const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { if (full) throw new Error('full'); kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } };
const start = () => { root?.remove(); root = document.body.appendChild(document.createElement('div')); app = startApp(root, catalog(), store, [], { packs, importers: [], profiles }); };
beforeEach(() => {
  // jsdom draws nothing: one unit of the drawing is one pixel here
  vi.stubGlobal('DOMPoint', class { constructor(public x: number, public y: number) {} matrixTransform() { return this; } });
  Object.assign(SVGElement.prototype, { getScreenCTM: () => ({ inverse: () => null }), setPointerCapture: () => {} });
  Object.defineProperty(SVGElement.prototype, 'clientWidth', { configurable: true, value: 1200 });
  kept = new Map(); full = false; start();
});
afterEach(() => { root.remove(); vi.unstubAllGlobals(); });
const $ = <T extends Element = HTMLElement>(s: string) => root.querySelector<T>(s)!;
const pick = (id: string) => { const e = $<HTMLSelectElement>('#aircraft'); e.value = id; e.dispatchEvent(new Event('change', { bubbles: true })); };
const button = (text: string) => [...root.querySelectorAll('#maker button')].find(b => b.textContent!.trim() === text) as HTMLButtonElement;
const field = (label: string) => [...root.querySelectorAll('.mkside label')].find(l => l.textContent!.trim().startsWith(label))!.querySelector('input, select') as HTMLInputElement;
const enter = (label: string, value: string | boolean) => { const e = field(label); if (typeof value === 'boolean') e.checked = value; else e.value = value; e.dispatchEvent(new Event('change', { bubbles: true })); };
const pointer = (on: Element, type: string, x: number, y: number) => on.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }));
const drag = (on: Element, from: [number, number], to: [number, number]) => { pointer(on, 'pointerdown', ...from); pointer($('svg.mk'), 'pointermove', ...to); pointer($('svg.mk'), 'pointerup', ...to); };
const add = (name: string) => $(`.mkpart[title="${name}"]`).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
const pack = () => app.view().cat.aircraft.pack, stored = () => JSON.parse(kept.get(`simpit-aircraft:${pack().id}`)!);
const last = () => pack().controls.at(-1)!;

it('only cockpits can be changed, and a built-in one is copied first', () => {
  expect(pack().id).toBe('p-51d');
  expect([$('#copycockpit'), $('#mkopen')]).toEqual([null, null]);
  pick('jet');
  $('#copycockpit').click();
  expect([pack().id, pack().name, pack().controls.length]).toEqual(['cockpit-1', 'My jet cockpit', packs[1]!.controls.length]);
  expect(packs[1]!.name).toBe('Jet cockpit');
  expect(root.querySelectorAll('.mk .tagslot:empty')).toHaveLength(0); // every control shows its pin
  expect(app.view().profiles).toHaveLength(8);
  $('#mkdone').click();
  expect($('#maker')).toBeNull();
  expect($('#mkopen')).not.toBeNull();
});
it('a new cockpit: pick parts, set fields, undo', () => {
  $('#newcockpit').click();
  expect(pack().controls).toHaveLength(0);
  add('Rotary switch');
  enter('Label', 'FUEL|TANK');
  enter('Positions', 'OFF, MAIN, AUX, DROP, CROSS');
  enter('At rest', '1');
  enter('Guard over it', true);
  expect(last().label).toBe('Fuel tank');
  expect(last().contacts!.map(c => c.text)).toEqual(['OFF', 'AUX', 'DROP', 'CROSS', 'guard open (reed)']);
  enter('Positions', 'only one'); // refused, and the field shows the old text again
  expect(field('Positions').value).toBe('OFF, MAIN, AUX, DROP, CROSS');
  enter('mm from the left', '60');
  expect(last().draw!.x).toBe(20 + 120);
  add('Dial (pot)');
  enter('Dims the light', true);
  expect(pack().lights).toHaveLength(1);
  button('Undo').click(); button('Undo').click();
  expect(pack().controls).toHaveLength(1);
  expect(stored()).toEqual(pack());
  expect(validAircraftPack(pack())).toBe(true);
});
it('things are dragged with the pointer, and nothing of the drag is left in the drawing', () => {
  pick('warbird'); $('#copycockpit').click();
  const c = pack().controls[0]!, at = c.draw!;
  drag($(`.mk .ctl[data-id="${c.id}"]`), [at.x, at.y], [at.x + 63, at.y + 41]);
  const now = pack().controls.find(x => x.id === c.id)!, q = pack().panels.find(p => p.id === now.panel)!.rect!;
  expect([(now.draw!.x - q[0]!) % 10, (now.draw!.y - q[1]!) % 10]).toEqual([0, 0]); // 5 mm steps from the edge of the panel
  expect(Math.abs(now.draw!.x - at.x - 63)).toBeLessThanOrEqual(5);
  expect($('.mkside h3').textContent).toBe(c.label);
  expect(root.querySelectorAll('.mk .ctl[transform], .mk .tagslot[transform], .mksel[transform]')).toHaveLength(0);
  // a panel: the first tap selects it, then it moves with everything on it
  const p = pack().panels.at(-1)!, zone = pack().zones!.find(z => z.id === p.zone)!;
  button(zone.name).click();
  const [x, y] = [p.rect![0]! + 12, p.rect![1]! + p.rect![3]! - 6];
  drag($('svg.mk'), [x, y], [x, y]);
  expect($('.mkside h3').textContent).toBe(p.name);
  const before = pack().controls.filter(o => o.panel === p.id).map(o => o.draw!.x);
  drag($('svg.mk'), [x, y], [x - 40, y]);
  const moved = pack().panels.find(o => o.id === p.id)!.rect![0]! - p.rect![0]!;
  expect(pack().controls.filter(o => o.panel === p.id).map(o => Math.round((o.draw!.x - moved) * 10) / 10)).toEqual(before);
  // empty ground pans, and changes nothing
  const same = pack(), box = $('svg.mk').getAttribute('viewBox');
  drag($('svg.mk'), [2, 2], [102, 52]);
  expect($('svg.mk').getAttribute('viewBox')).not.toBe(box);
  expect(pack()).toBe(same);
  button('Fit').click();
  expect($('svg.mk').getAttribute('viewBox')).toBe(box);
});
it('keys nudge and delete', () => {
  $('#newcockpit').click();
  add('Lamp');
  const x = last().draw!.x, key = (k: string, more = {}) => $('svg.mk').dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...more }));
  key('ArrowRight'); key('ArrowRight', { shiftKey: true });
  expect(last().draw!.x).toBe(x + 12);
  key('Delete');
  expect(pack().controls).toHaveLength(0);
  key('z', { ctrlKey: true });
  expect(last().draw!.x).toBe(x + 12);
});
it('survives a panel moved to a slot that the maker then removes', () => {
  pick('jet'); $('#copycockpit').click();
  const front = pack().panels.find(q => q.zone === 'front' && pack().controls.some(c => c.panel === q.id))!, moved = pack().controls.filter(c => c.panel === front.id).map(c => c.id);
  const menu = $<HTMLSelectElement>(`select[data-panel="${front.id}"]`);
  menu.value = 'L'; menu.dispatchEvent(new Event('change', { bubbles: true }));
  expect(Object.keys(app.view().project.slotOf!).sort()).toEqual([...moved].sort());
  button('LEFT').click();
  button('Delete this module').click();
  expect(pack().slots.some(s => s.id === 'L')).toBe(false);
  expect(app.view().project.slotOf).toBeUndefined();
  button('Undo').click();
  expect(pack().slots.some(s => s.id === 'L')).toBe(true);
});
it('is there again after a reload, and a removed cockpit can be brought back', () => {
  $('#newcockpit').click();
  add('Push button');
  const mine = pack();
  start();
  expect(pack()).toEqual(mine);
  $('#forgetac').click();
  expect(pack().id).toBe('p-51d');
  $('#bringback').click();
  expect(pack()).toEqual(mine);
  start();
  expect(pack()).toEqual(mine);
});
it('says when the browser has no room', () => {
  $('#newcockpit').click();
  full = true;
  add('Lamp');
  expect($('#maker').textContent).toContain('no room to keep the cockpit');
  expect(pack().controls).toHaveLength(1);
});
