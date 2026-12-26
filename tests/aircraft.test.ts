// The aircraft drawn by tools/aircraft: Spitfire, P-47D, F4U-1D, Bf 109 K-4, at the level of the P-51D.
import { describe, expect, it } from 'vitest';
import type { AircraftPack } from '../src/generated/aircraft-pack';
import type { Profile } from '../src/generated/profile';
import { buildJobs } from '../src/core/jobs';
import { withProject } from '../src/core/layout';
import { buildCatalog } from '../src/core/model';
import { isPlaced, place } from '../src/core/place';
import { boardIds, emptyProject, setFirstBoard } from '../src/core/project';
import { sizeAll } from '../src/core/size';
import { shopBoards, suggestAll } from '../src/core/suggest';
import { target as dcsBios } from '../src/targets/dcs-bios';
import { target as link } from '../src/targets/simpit-link';
import { build } from '../src/targets/types';
import { boardPacks, designs, files, json } from './packs';

const IDS = ['spitfirelfmkix', 'p-47d', 'f4u-1d', 'bf-109k-4'], profiles: Profile[] = files('packs/profiles').map(json);
const packOf = (id: string): AircraftPack => json(`packs/aircraft/${id}.json`), of = (id: string) => buildCatalog(packOf(id), boardPacks, designs);

describe.each(IDS)('%s', id => {
  const pack = packOf(id), base = of(id), suggested = suggestAll(base, emptyProject(base, null)), contacts = pack.controls.flatMap(c => c.contacts ?? []);
  it('draws every control on its panel, none on another', () => {
    const panels = new Map(pack.panels.map(p => [p.id, p])), drawn = pack.controls.filter(c => c.draw!.symbol !== 'none');
    for (const c of drawn) {
      const [x, y, w, h] = panels.get(c.panel)!.rect!, d = c.draw!;
      expect(d.x > x + 20 && d.x < x + w - 20 && d.y > y + 20 && d.y < y + h - 20, c.id).toBe(true);
      for (const o of drawn) if (o !== c && panels.get(o.panel)!.zone === panels.get(c.panel)!.zone) expect(Math.hypot(o.draw!.x - d.x, o.draw!.y - d.y), `${c.id} ${o.id}`).toBeGreaterThan(50);
    }
    for (const c of pack.controls.filter(x => x.draw!.symbol === 'none')) expect(c.contacts, c.id).toBeUndefined(); // what isn't drawn needs no wire
  });
  it('gives every number of a switch once, and names keys only where DCS has them', () => {
    const names = new Set<string>(json(`tools/aircraft/keys-${pack.source!.module}.json`).names);
    for (const c of pack.controls) for (const l of c.logic ?? []) if (l.mode === 'position') {
      const mine = l.contacts.map(k => contacts.find(x => x.key === k)!.value!), all = l.noContact === 'hold' ? mine : [...mine, l.noContact.value];
      expect(all.every(v => typeof v === 'number' && v >= 0 && v <= pack.signals[l.signal]!.write!.setMax!), c.id).toBe(true);
      expect(new Set(all).size, c.id).toBe(all.length);
      for (const k of l.contacts) { const x = contacts.find(y => y.key === k)!; if (c.id !== 'cbreset') expect(pack.signals[l.signal]!.read!.positions![x.value!], `${c.id}: the name shown is the name drawn`).toBe(x.text!.replace(' (spring)', '')); }
    }
    for (const c of pack.controls) for (const n of [...(c.contacts ?? []).flatMap(k => [k.binding, k.bindingMore]), ...(c.logic ?? []).map(l => (l.mode === 'position' ? l.noContactBinding : undefined))]) if (n) expect(names.has(n), `${c.id}: ${n}`).toBe(true);
  });
  it('fits on boards from the shop, one per place, and everything is in the firmware', () => {
    const cat = withProject(base, suggested), placed = place(cat, suggested), shop = new Set(shopBoards(cat).map(b => b.id)), jobs = buildJobs(cat, suggested, placed);
    expect([...placed.result].filter(([, r]) => r.status !== 'placed').map(([k]) => k)).toEqual([]);
    for (const s of cat.aircraft.slots) { expect(boardIds(suggested, s.id), s.id).toHaveLength(1); expect(shop.has(boardIds(suggested, s.id)[0]!), s.id).toBe(true); }
    for (const t of [dcsBios, link]) {
      const made = build(t, jobs);
      expect(made.boards.map(b => [b.job.name, b.files.length > 0, b.problems.filter(p => p.level === 'error' || /not in the sketch/.test(p.text)).map(p => p.text)])).toEqual(pack.slots.map(s => [s.name, true, []]));
    }
    const used = new Set(jobs.jobs.flatMap(b => b.tasks.map(t => t.logic.signal)));
    for (const c of contacts) if (c.signal && c.hid !== 'only') expect(used.has(c.signal) || c.hid === 'prefer', c.key).toBe(true);
  });
  it.each(['5 V', '24 V'] as const)('one made-to-fit %s board per place carries everything', volts => {
    const { project, sized } = sizeAll(base, emptyProject(base, null), () => ({ volts, bus: true, spare: 4 })), cat = withProject(base, project);
    expect([...sized.values()].flatMap(x => x.missing)).toEqual([]);
    expect([...place(cat, project).result.values()].every(isPlaced)).toBe(true);
  });
  it('has a profile for every sim, with names that were checked before', () => {
    const mine = profiles.filter(p => p.cockpit === id), old = JSON.stringify(profiles.filter(p => /^(p-51d|warbird|jet)-(xplane|msfs)$/.test(p.id)));
    expect(mine.map(p => p.sim).sort()).toEqual(['dcs', 'msfs', 'xplane']);
    expect(mine.find(p => p.sim === 'dcs')).toMatchObject({ same: true });
    for (const p of mine.filter(x => x.sim !== 'dcs')) for (const n of [...p.map.flatMap(w => [w.to, ...(w.acts ?? [])]), ...p.out.map(l => l.from)]) if (n) expect(old.includes(JSON.stringify(n).slice(1, -1)), n).toBe(true);
    for (const p of mine) for (const w of p.map) if (pack.controls.some(c => c.signals?.includes(w.from))) continue; else throw new Error(`${p.id}: no control for ${w.from}`);
  });
});

describe.each([['p-47d', 20, /^(MSB_CB_|PROP_CB$)/], ['f4u-1d', 23, /^(CB_L_|RIGHT_CIRCUIT_BREAKER_)/]] as const)('circuit breakers of the %s', (id, count, name) => {
  const pack = packOf(id), base = of(id), all = Object.keys(pack.signals).filter(s => name.test(s)), reset = pack.controls.find(c => c.id === 'cbreset')!;
  it('are a group of their own', () => {
    expect(all).toHaveLength(count);
    const mine = pack.controls.filter(c => c !== reset && c.signals?.some(s => name.test(s)));
    expect(mine).toHaveLength(count);
    expect(new Set(mine.flatMap(c => c.contacts!.map(k => k.slot)))).toEqual(new Set(['B']));
    expect(pack.controls.flatMap(c => c.contacts ?? []).filter(k => k.slot === 'B')).toHaveLength(count);
  });
  it('one button resets them all, also with no board for the group', () => {
    expect([...reset.signals!].sort()).toEqual([...all].sort());
    expect(reset.contacts).toHaveLength(1);
    let p = suggestAll(base, emptyProject(base, null));
    p = setFirstBoard(base, p, 'B', '');
    const jobs = buildJobs(withProject(base, p), p, place(withProject(base, p), p)), board = jobs.jobs.find(b => b.slot.id === reset.contacts![0]!.slot)!;
    expect(jobs.jobs).toHaveLength(pack.slots.length - 1);
    expect(new Set(board.tasks.filter(t => t.label === reset.label).map(t => t.logic.signal))).toEqual(new Set(all));
  });
});
