// The two cockpits, their profiles, and the boards sized for them.
import { describe, expect, it } from 'vitest';
import { withProject } from '../src/core/layout';
import { buildCatalog } from '../src/core/model';
import { isPlaced, place } from '../src/core/place';
import { coverage, meaning, profilesFor } from '../src/core/profile';
import { boardIds, emptyProject, loadProject, presetProject } from '../src/core/project';
import { sizeAll, sizeBoards, type Volts } from '../src/core/size';
import type { Profile } from '../src/generated/profile';
import { validProfile, validProject } from '../src/generated/validators';
import { boardPacks, catalog, designs, files, json } from './packs';

const packOf = (id: string) => json(`packs/aircraft/${id}.json`), of = (id: string) => buildCatalog(packOf(id), boardPacks, designs);
const profiles: Profile[] = files('packs/profiles').map(json);
const wish = (volts: Volts) => () => ({ volts, bus: true, spare: 6 });

describe('profiles', () => {
  it.each(profiles.map(p => [p.id, p] as const))('%s fits its cockpit', (_, p) => {
    validProfile(p);
    expect(validProfile.errors ?? []).toEqual([]);
    const pack = packOf(p.cockpit);
    for (const w of p.map) {
      const s = pack.signals[w.from];
      expect(s, w.from).toBeDefined();
      expect(w.to ?? w.acts, w.from).toBeDefined();
      if (w.values) expect(w.values, w.from).toHaveLength(s.read.max + 1);
      if (s.kind === 'dial') expect(w.scale, w.from).toBeDefined();
      if (s.kind === 'endless-dial') expect(w.scale ?? w.step ?? w.nudge ?? w.acts, w.from).toBeDefined();
    }
    for (const l of p.out) expect(pack.signals[l.to], l.to).toBeDefined();
  });
  it('have ids of their own', () => expect(new Set(profiles.map(p => p.id)).size).toBe(profiles.length));
  it.each(['warbird', 'jet'])('%s: every control is of use in some aircraft', id => {
    const { aircraft } = of(id), all = profilesFor(profiles, id).map(p => coverage(aircraft, p));
    expect(aircraft.controls.filter(c => c.contacts?.length && all.every(x => x.idle.includes(c))).map(c => c.label)).toEqual([]);
  });
  it('say what a control is in an aircraft', () => {
    const { aircraft } = of('warbird'), gear = aircraft.controls.find(c => c.signals?.includes('GEAR'))!;
    expect(meaning(gear, profiles.find(p => p.id === 'warbird-f4u-1d')!)).toEqual(['Landing Gear/Dive Brake Handle']);
  });
});

describe('drawings', () => {
  it.each(['warbird', 'jet'])('%s: no two controls on one place, every one on its panel', id => {
    const pack = packOf(id), panels = new Map<string, any>(pack.panels.map((p: any) => [p.id, p]));
    for (const c of pack.controls) {
      const [x, y, w, h] = panels.get(c.panel).rect;
      expect(c.draw.x > x + 20 && c.draw.x < x + w - 20 && c.draw.y > y + 30 && c.draw.y < y + h - 30, c.id).toBe(true);
      for (const o of pack.controls) if (o !== c && panels.get(o.panel).zone === panels.get(c.panel).zone) expect(Math.hypot(o.draw.x - c.draw.x, o.draw.y - c.draw.y), `${c.id} ${o.id}`).toBeGreaterThan(50);
    }
  });
  it.each(['warbird', 'jet'])('%s: three modules and a throttle', id => expect(packOf(id).slots).toHaveLength(4));
});

describe('sizing', () => {
  it.each(['p-51d', 'warbird', 'jet'].flatMap(id => (['5 V', '24 V'] as const).map(v => [id, v] as const)))('%s at %s: three boards and a throttle board carry everything', (id, volts) => {
    const packs = of(id), { project, sized } = sizeAll(packs, emptyProject(packs, null), wish(volts)), cat = withProject(packs, project), placed = place(cat, project);
    expect(sized.size).toBe(4);
    expect([...placed.result.values()].filter(r => r.status !== 'placed')).toEqual([]);
    for (const [slot, x] of sized) {
      expect(x.missing).toEqual([]);
      expect(x.spareInputs, slot).toBeGreaterThanOrEqual(6);
      expect(boardIds(project, slot)).toHaveLength(1);
      if (volts === '24 V' && !x.counts.ax) for (const n of cat.aircraft.needsOf.get(slot)!.filter(y => y.type === 'sw')) { const r = placed.result.get(n.key)!; expect(isPlaced(r) && r.board.board.pin.get(r.choice.pins[0]!)!.at.on, n.key).toBe('chip'); }
    }
    validProject(project);
    expect(validProject.errors ?? []).toEqual([]);
    expect(loadProject(JSON.parse(JSON.stringify(project)), packs)).toEqual({ project, warnings: [] });
  });
  it('takes the voltage per module, and one expander less leaves too little', () => {
    const packs = of('jet'), { sized } = sizeBoards(packs, emptyProject(packs, null), s => ({ volts: s === 'L' ? '24 V' : '5 V', bus: true, spare: 6 }));
    expect([...sized].map(([s, x]) => [s, x.design.volts, x.design.base])).toEqual([['L', '24 V', 'pro-micro'], ['T', '5 V', 'pro-micro'], ['F', '5 V', 'mega-2560'], ['R', '5 V', 'pro-micro']]);
  });
  it('sizing twice leaves no old boards behind, and own ones stay', () => {
    const packs = catalog(), once = sizeAll(packs, presetProject(packs), wish('5 V')).project, twice = sizeAll(packs, once, wish('24 V')).project;
    expect(twice.designs).toHaveLength(4);
    const own = { ...once, designs: [{ ...once.designs![0]!, id: 'own-9', name: 'Mine' }] } as typeof once;
    expect(sizeAll(packs, own, wish('5 V')).project.designs!.map(d => d.name)).toContain('Mine');
  });
  it('the front of the P-51D takes over the instrument panel', () => {
    const packs = catalog(), { project } = sizeAll(packs, presetProject(packs), wish('5 V')), cat = withProject(packs, project);
    expect(cat.aircraft.needsOf.get('I')).toEqual([]);
    expect(boardIds(project, 'I')).toEqual([]);
  });
});
