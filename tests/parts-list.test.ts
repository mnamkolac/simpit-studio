// @vitest-environment jsdom
// The shopping list: every contact with a pin belongs to exactly one part.
import { describe, expect, it } from 'vitest';
import { buildJobs } from '../src/core/jobs';
import { withAircraft } from '../src/core/model';
import { withProject } from '../src/core/layout';
import { place } from '../src/core/place';
import { presetProject } from '../src/core/project';
import { sizeAll } from '../src/core/size';
import type { AircraftPack } from '../src/generated/aircraft-pack';
import { partsOf, target } from '../src/targets/parts-list';
import { build } from '../src/targets/types';
import { catalog, json } from './packs';

const made = (id: string) => {
  const packs = id === 'p-51d' ? catalog() : withAircraft(catalog(), json(`packs/aircraft/${id}.json`) as AircraftPack), base = presetProject(packs), p = id === 'p-51d' ? base : sizeAll(packs, base, () => ({ volts: '5 V', bus: true, spare: 6 })).project, cat = withProject(packs, p);
  const jobs = buildJobs(cat, p, place(cat, p)), html = build(target, jobs).shared[0]!.text, doc = new DOMParser().parseFromString(html, 'text/html');
  const table = (n: number) => [...doc.querySelectorAll('table')[n]!.querySelectorAll('tbody tr')].map(r => [...r.children].map(c => c.textContent!));
  return { jobs, doc, table };
};
const count = (rows: string[][], part: RegExp) => rows.filter(r => part.test(r[1]!)).reduce((n, r) => n + Number(r[0]), 0);

describe.each(['p-51d', 'warbird', 'jet'])('%s', id => {
  const { jobs, doc, table } = made(id), used = jobs.jobs.flatMap(j => j.boards.flatMap(b => [...new Set([...b.used.values()].flat())])).map(k => jobs.cat.aircraft.need.get(k)!), of = (t: string) => used.filter(n => n.type === t).length;
  it('counts every encoder, dial and lamp', () => {
    const all = table(1);
    expect(count(all, /encoder/i)).toBe(of('enc'));
    expect(count(all, /Potentiometer/)).toBe(of('an') + of('ax'));
    expect(count(all, /Indicator lamp/)).toBe(of('led'));
    expect(count(all, /Panel lighting/)).toBe(of('lamp'));
    expect(count(all, /guard/)).toBe(used.filter(n => /guard/i.test(n.text)).length);
  });
  it('the modules add up to the whole', () => {
    const sum = [...doc.querySelectorAll('table')].slice(2).flatMap(t => [...t.querySelectorAll('tbody tr')]).reduce((n, r) => n + Number(r.children[0]!.textContent), 0);
    expect(sum).toBe(table(1).reduce((n, r) => n + Number(r[0]), 0));
    expect(count(table(0), /./)).toBe(jobs.jobs.reduce((n, j) => n + j.boards.length, 0));
  });
  it('gives every control with a pin at least one part', () => {
    for (const n of used) if (n.control) expect(partsOf(n.control, new Set(used.filter(x => x.control === n.control).map(x => x.key)), '5 V').length, n.label).toBeGreaterThan(0);
  });
});