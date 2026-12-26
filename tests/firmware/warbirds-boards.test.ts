// The drawn aircraft on boards other than the suggested ones: many small ones, and made-to-fit ones. Every sketch must compile.
// BOARDS=all takes every kind of board with both kinds of firmware: about 200 sketches, five minutes the first time.
import { beforeAll, expect, it } from 'vitest';
import { withProject } from '../../src/core/layout';
import { buildCatalog } from '../../src/core/model';
import { emptyProject, setFirstBoard } from '../../src/core/project';
import { sizeAll } from '../../src/core/size';
import { addBoards } from '../../src/core/suggest';
import { target as dcsBios } from '../../src/targets/dcs-bios';
import { target as simpitLink } from '../../src/targets/simpit-link';
import { boardPacks, designs, json } from '../packs';
import { type Compiled, compile } from './arduino';
import { buildAll } from './reference';

type Way = 'pro-micro' | 'nano' | '5 V' | '24 V';
const every: [Way, typeof dcsBios][] = (['pro-micro', 'nano', '5 V', '24 V'] as const).flatMap(w => [dcsBios, simpitLink].map(t => [w, t] as [Way, typeof dcsBios]));
const ways: [Way, typeof dcsBios][] = process.env.BOARDS === 'all' ? every : [['pro-micro', dcsBios], ['24 V', simpitLink]];
function made(id: string, way: Way, target: typeof dcsBios) {
  const cat = buildCatalog(json(`packs/aircraft/${id}.json`), boardPacks, designs), empty = emptyProject(cat, null);
  const p = way === '5 V' || way === '24 V' ? sizeAll(cat, empty, () => ({ volts: way, bus: way === '24 V', spare: 4 })).project
    : cat.aircraft.slots.filter(s => cat.aircraft.needsOf.get(s.id)!.length).reduce((q, s) => addBoards(cat, setFirstBoard(cat, q, s.id, way), s.id), empty);
  return buildAll(withProject(cat, p), p, target);
}
// A board that can't do a thing of its place stays empty, and the next one does the work: nothing to compile there.
const all = ['spitfirelfmkix', 'p-47d', 'f4u-1d', 'bf-109k-4'].flatMap(id => ways.flatMap(([way, t]) => made(id, way, t).boards.filter(b => b.job.boards.some(x => x.used.size)).map(b => ({
  set: `${id}-${way.replace(' ', '')}-${t.id}`, name: b.job.name, files: b.files, errors: b.problems.filter(p => p.level === 'error').map(p => p.text), ino: b.files.find(f => f.path.endsWith('.ino'))?.path, chip: b.job.main.board.pack.mcu! }))));
const done: (Compiled | undefined)[] = [];

beforeAll(async () => {
  for (let i = 0; i < all.length; i += 6) done.push(...await Promise.all(all.slice(i, i + 6).map(x => (x.ino ? compile(`boards-${x.set}`, x.files, x.ino, x.chip.fqbn!) : undefined))));
}, 900000);

it('has several boards of one kind in one place', () => expect(all.filter(x => /[2-9]$/.test(x.name)).length).toBeGreaterThan(5));
it.each(all.map((x, i) => ({ ...x, i })))('$set: $name compiles', ({ i, errors, chip }) => {
  expect(errors).toEqual([]);
  const c = done[i]!;
  expect(c.ok, c.output).toBe(true);
  expect(c.warnings).toEqual([]);
  expect(c.flash).toBeLessThan(chip.flash! * 0.95);
  expect(c.ram).toBeLessThan(chip.ram! * 0.8);
});
