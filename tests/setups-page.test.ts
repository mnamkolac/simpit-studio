// @vitest-environment jsdom
// Setups nobody planned, opened in the page: every step and the full page must show them, for every aircraft.
import { expect, it, vi } from 'vitest';
import type { AircraftPack } from '../src/generated/aircraft-pack';
import type { ProjectJob } from '../src/core/jobs';
import type { LinkMap } from '../src/link/map';
import { target as link } from '../src/targets/simpit-link';
import { build } from '../src/targets/types';
import { startApp } from '../src/ui/app';
import { catalog, files, json } from './packs';
import { setup, targets } from './setups';

const plain: AircraftPack = { ...json('tests/fixtures/spitfire-list.json'), id: 'plain', order: 90 };
const packs: AircraftPack[] = [...files('packs/aircraft').map(json), plain].sort((a, b) => (a.order ?? 99) - (b.order ?? 99)), profiles = files('packs/profiles').map(json);
const map = (jobs: ProjectJob): LinkMap | null => { const f = build(link, jobs).shared.find(x => x.path.endsWith('simpit-link.json')); return f ? JSON.parse(f.text) : null; };
const count = Number(process.env.SETUPS ?? 1);

it.each(packs.map(p => [p.id, p] as const))('%s: every step shows any setup', async (id, pack) => {
  vi.useFakeTimers();
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  const failed: string[] = [], onError = (e: ErrorEvent) => { failed.push(e.message); e.preventDefault(); };
  window.addEventListener('error', onError);
  for (let seed = 101; seed < 101 + count; seed++) {
    history.replaceState(null, '', '#');
    const root = document.body.appendChild(document.createElement('div')), m = new Map<string, string>([['simpit-current', id]]);
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
    const app = startApp(root, catalog(), store, targets, { guide: true, packs, importers: [], profiles, sims: [{ id: 'a', name: 'Sim A' }, { id: 'b', name: 'Sim B' }] as never, live: { map } } as never);
    const click = (sel: string) => { const e = root.querySelector(sel); expect(e, `${id} ${seed} ${sel}`).toBeTruthy(); e!.dispatchEvent(new MouseEvent('click', { bubbles: true })); };
    if (app.view().cat.aircraft.pack.id !== id) { click('[data-stage=cockpit]'); click(`[data-cockpit="${id}"]`); }
    app.set(setup(pack, seed).p);
    for (const stage of ['cockpit', 'boards', 'try', 'build', 'all']) {
      click(`[data-stage=${stage}]`);
      await vi.advanceTimersByTimeAsync(stage === 'try' ? 2500 : 100);
      expect(app.view().stage).toBe(stage);
      expect(root.textContent!.length, `${id} ${seed} ${stage}`).toBeGreaterThan(300);
      const odd = root.textContent!.match(/.{0,60}(\bundefined\b|\bNaN\b|\[object).{0,40}/);
      expect(odd?.[0], `${id} ${seed} ${stage}`).toBeUndefined();
      if (stage === 'build') for (const b of [...root.querySelectorAll<HTMLElement>('.task [data-sheet]')].map(x => x.dataset.sheet!)) if (root.querySelector(`.task [data-sheet="${b}"]`)) { click(`.task [data-sheet="${b}"]`); if (b) expect(root.querySelector<HTMLIFrameElement>('iframe.paper')?.srcdoc, `${id} ${seed} ${b}`).toContain('<html'); }
    }
    click('.backbar [data-stage=start]'); root.remove();
  }
  window.removeEventListener('error', onError);
  vi.useRealTimers(); vi.restoreAllMocks();
  expect(failed).toEqual([]);
});
