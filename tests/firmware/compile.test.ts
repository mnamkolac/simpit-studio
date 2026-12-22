// Every sketch of the reference setup must compile, without warnings of its own, and leave room to grow.
import { beforeAll, expect, it } from 'vitest';
import type { GeneratedFile } from '../../src/targets/types';
import { type Compiled, compile } from './arduino';
import { boardPacks, catalog, json } from '../packs';
import { asShipped, imported, reference, single, universal, variants } from './reference';

const MEGA = boardPacks.find(b => b.id === 'mega-2560')!.mcu!, SLOTS = ['P', 'Q', 'F', 'S', 'I'];
const design = (id: string) => json(`packs/designs/${id}.json`);
const r = reference(), v = variants(), a = asShipped(), m = imported();
// every board with a processor, ready-made designs too, each in the slot it comes to
const boards = catalog().boards.filter(b => b.pack.role === 'main' && b.pack.mcu).map((b, i) => ({ id: b.id, built: single(b.id, SLOTS[i % 5]!) }));
// the universal firmware: every role on every chip, and the reference setup
const links = [
  { id: 'link-mega', built: universal({ F: { board: 'mega-56', link: 'main' }, P: { board: 'simpanel56' }, S: { board: 'nano-28' } }, p => ({ ...p, designs: [{ ...design('mega-56'), id: 'own-1', link: 'rs485' }], boards: { ...p.boards, F: [{ board: 'own-1' }] } }) as typeof p) },
  { id: 'link-reference', built: universal({ P: { board: 'simpanel28' }, Q: { board: 'pro-micro' }, F: { board: 'simpanel28' }, S: { board: 'simpanel28' }, I: { board: 'simpanel56' } }) },
  { id: 'link-usb', built: universal({ P: { board: 'mega-2560' }, F: { board: 'uno' }, S: { board: 'leonardo' } }) },
];
const sets: [string, GeneratedFile[]][] = [
  ...links.map(({ id, built }): [string, GeneratedFile[]] => [id, built.boards.flatMap(b => b.files)]),
  ['reference', [...r.boards.flatMap(b => b.files), ...r.shared]],
  ['variants', v.boards.filter(b => /^(PORT|QUAD)$/.test(b.job.name)).flatMap(b => b.files)],
  ['imported', m.boards.flatMap(b => b.files)],
  ...boards.map(({ id, built }): [string, GeneratedFile[]] => [id, built.boards.flatMap(b => b.files)]),
];
const jobs = [...r.boards, ...v.boards, ...m.boards];
const all = sets.flatMap(([set, files]) => files.filter(f => f.path.endsWith('.ino')).map(f => ({ set, files, ino: f.path, chip: /master/i.test(f.path) ? MEGA : ([...boards, ...links].find(b => b.id === set)?.built.boards ?? jobs).find(b => b.files.includes(f))!.job.main.board.pack.mcu! })));
let done: Map<string, Compiled>;

beforeAll(async () => {
  const out = new Map<string, Compiled>();
  // the first of each kind builds the core, the rest reuse it
  const run = async (list: typeof all) => { await Promise.all(list.map(async x => out.set(x.set + x.ino, await compile(`compile-${x.set}`, x.files, x.ino, x.chip.fqbn)))); };
  for (let i = 0; i < all.length; i += 5) await run(all.slice(i, i + 5));
  done = out;
});

it('covers all five boards and the bus master', () => {
  expect(all.filter(x => x.set === 'reference').map(x => x.ino)).toEqual(['PORT/PORT.ino', 'QUAD/QUAD.ino', 'FRONT/FRONT.ino', 'STBD/STBD.ino', 'INSTR/INSTR.ino', 'RS485_MASTER/RS485_MASTER.ino']);
});
it.each(all)('$set: $ino compiles', ({ set, ino, chip }) => {
  const c = done.get(set + ino)!;
  expect(c.ok, c.output).toBe(true);
  expect(c.warnings).toEqual([]);
  expect(c.flash).toBeLessThan(chip.flash! * 0.75);
  expect(c.ram).toBeLessThan(chip.ram! * 0.6); // the rest is stack
});
it('the boards the app calls ready today are byte for byte the tested ones', () => {
  const ready = a.boards.filter(b => b.files.length);
  expect(ready.map(b => b.job.name)).toEqual(['PORT', 'QUAD', 'FRONT', 'STBD', 'INSTR']);
  for (const b of ready.filter(x => /QUAD|FRONT/.test(x.job.name))) expect(b.files).toEqual(r.boards.find(x => x.job.name === b.job.name)!.files);
});
