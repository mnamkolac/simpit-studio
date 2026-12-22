// @vitest-environment jsdom
// The Fly section: the whole chain on screen, without hardware and without a sim.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LinkMap } from '../src/link/map';
import { target as link } from '../src/targets/simpit-link';
import { build } from '../src/targets/types';
import { type App, startApp } from '../src/ui/app';
import type { AircraftPack } from '../src/generated/aircraft-pack';
import type { ProjectJob } from '../src/core/jobs';
import { catalog, files, json } from './packs';
import { PaperDcs, PaperPc } from './link/paper';

const packs: AircraftPack[] = ['p-51d', 'jet', 'warbird'].map(id => json(`packs/aircraft/${id}.json`)), profiles = files('packs/profiles').map(json);
const map = (jobs: ProjectJob): LinkMap | null => { const f = build(link, jobs).shared.find(x => x.path.endsWith('simpit-link.json')); return f ? JSON.parse(f.text) : null; };
let root: HTMLElement, app: App, store: Storage;
const $ = <E extends HTMLElement>(sel: string) => root.querySelector<E>(sel)!, text = (sel: string) => root.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
const click = (sel: string) => { const e = $(sel); expect(e, sel).toBeTruthy(); e.click(); };
const pick = (sel: string, value: string) => { const e = $<HTMLSelectElement>(sel); e.value = value; expect(e.value, sel).toBe(value); e.dispatchEvent(new Event('change', { bubbles: true })); };
const run = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const sent = () => [...root.querySelectorAll('.sent')][0]!.textContent!.replace(/\s+/g, ' ');
const move = (signal: string, name: string) => [...root.querySelectorAll<HTMLButtonElement>(`button[data-live=move][data-signal=${signal}]`)].find(b => b.textContent === name)!;
const start = (io?: PaperPc) => { root?.remove(); root = document.body.appendChild(document.createElement('div')); app = startApp(root, catalog(), store, [link], { packs, importers: [], profiles, live: { map, ...(io ? { io } : {}) } }); };

beforeEach(() => { vi.useFakeTimers(); const m = new Map<string, string>(); store = { getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: k => void m.delete(k) } as Storage; });
afterEach(() => { if (root.querySelector('[data-live=stop]')) click('[data-live=stop]'); vi.useRealTimers(); });

describe('on screen, without a sim', () => {
  beforeEach(async () => { start(); pick('#aircraft', 'warbird'); click('#usesized'); pick('[data-live=what]', 'warbird-f4u-1d'); click('[data-live=start]'); await run(1500); });

  it('finds the boards and sends every switch once', () => {
    expect([...root.querySelectorAll('.pill')].map(p => p.textContent)).toEqual(map(app.view().jobs)!.boards.map(b => `${b.name}: on screen`));
    expect(sent()).not.toMatch(/Nothing yet/);
    expect(root.querySelectorAll('.lpanels li').length).toBeGreaterThan(80);
  });
  it('a click on a position is what the sim gets', async () => {
    move('GEAR', 'UP').click();
    await run(300);
    const way = profiles.find(p => p.id === 'warbird-f4u-1d').map.find((w: { from: string }) => w.from === 'GEAR');
    expect(sent()).toMatch(new RegExp(`${way.to} ${way.values[1]}`));
    expect([move('GEAR', 'UP').getAttribute('aria-pressed'), move('GEAR', 'DOWN').getAttribute('aria-pressed')]).toEqual(['true', 'false']);
  });
  it('a switch that is the wrong way round is turned, and stays turned', async () => {
    const way = profiles.find(p => p.id === 'warbird-f4u-1d').map.find((w: { values?: number[]; sure?: boolean; to?: string }) => w.values?.length === 2 && !w.sure && w.to), name = way.from as string;
    const around = () => $<HTMLButtonElement>(`button[data-live=around][data-signal=${name}]`);
    expect(around().textContent).toBe('Wrong way round?');
    around().click();
    await run(1500);
    expect(around().textContent).toBe('Turned around');
    expect(app.view().project.turned).toEqual({ 'warbird-f4u-1d': [name] });
    const last = root.querySelectorAll<HTMLButtonElement>(`button[data-live=move][data-signal=${name}]`)[1]!;
    last.click();
    await run(300);
    expect(sent()).toContain(`${way.to} ${way.values[0]}`);
    around().click();
    expect(app.view().project.turned).toBeUndefined();
  });
  it('lamps can be tested, dials and encoders moved', async () => {
    const on = () => [...root.querySelectorAll<HTMLElement>('.lampdot')].filter(l => l.style.getPropertyValue('--on') === '1.00').length;
    expect(on()).toBe(0);
    click('[data-live=lamps]'); await run(200);
    expect(on()).toBeGreaterThan(8);
    await run(3200);
    expect(on()).toBe(0);
    const dial = $<HTMLInputElement>('input[data-live=dial]'); dial.value = '65535'; dial.dispatchEvent(new Event('input', { bubbles: true }));
    await run(300);
    expect($<HTMLInputElement>('input[data-live=dial]').value).toBe('65535');
  });
  it('stops when the boards change, and says so', async () => {
    pick('select.kind', '');
    expect(text('#flyhost')).toMatch(/boards changed, so it stopped/);
    expect(root.querySelector('.lpanels')).toBeNull();
  });
  it('search narrows the list', () => {
    const find = $<HTMLInputElement>('input[data-live=find]'); find.value = 'gear'; find.dispatchEvent(new Event('input', { bubbles: true }));
    const n = root.querySelectorAll('.lpanels li').length;
    expect(n).toBeGreaterThan(1); expect(n).toBeLessThan(25);
  });
});

it('says what to do when no board can take part', () => {
  start(); pick('#aircraft', 'warbird'); click('#clearall'); click('[data-live=start]');
  expect(text('#flyhost')).toMatch(/None of the chosen boards/);
});

it('with ports and a sim: real boards, read only, and the profile by the name of the aircraft', async () => {
  start(); // once without ports, to learn the boards
  const io = new PaperPc(map(app.view().jobs)!);
  io.dcs = new PaperDcs('P-51D-30-NA', 'p-51d'); io.dcs.on = true;
  start(io);
  click('[data-live=start]');
  for (let t = 0; t < 7000; t += 40) { io.beat(t); await run(40); }
  expect(text('.simline')).toMatch(/P-51D-30-NA/);
  expect(text('#flyhost')).toMatch(/P-51D Mustang/);
  expect([...root.querySelectorAll('.pill.ok')].length).toBeGreaterThan(1);
  expect($<HTMLButtonElement>('button[data-live=move]').disabled).toBe(true);
  expect(io.dcs.lines.length).toBeGreaterThan(20);
});
