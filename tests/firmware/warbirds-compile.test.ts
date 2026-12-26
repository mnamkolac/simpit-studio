// Every sketch of the drawn aircraft on the boards the app suggests must compile, both kinds of firmware.
import { beforeAll, expect, it } from 'vitest';
import { target as simpitLink } from '../../src/targets/simpit-link';
import { type Compiled, compile } from './arduino';
import { warbird } from './reference';

const all = ['spitfirelfmkix', 'p-47d', 'f4u-1d', 'bf-109k-4'].flatMap(id => [warbird(id, 'shop'), warbird(id, 'shop', simpitLink)].flatMap((built, n) => built.boards.map(b => ({ set: `${id}-${n ? 'link' : 'direct'}`, name: b.job.name, files: b.files, ino: b.files.find(f => f.path.endsWith('.ino'))!.path, chip: b.job.main.board.pack.mcu! }))));
let done: Compiled[];

beforeAll(async () => {
  const out: Compiled[] = [];
  // the first of each kind builds the core, the rest reuse it
  for (let i = 0; i < all.length; i += 5) out.push(...await Promise.all(all.slice(i, i + 5).map(x => compile(`compile-${x.set}`, x.files, x.ino, x.chip.fqbn!))));
  done = out;
}, 600000);

it('covers all nineteen boards twice', () => expect(all).toHaveLength(38));
it.each(all.map((x, i) => ({ ...x, i })))('$set: $name compiles', ({ i, chip }) => {
  const c = done[i]!;
  expect(c.ok, c.output).toBe(true);
  expect(c.warnings).toEqual([]);
  expect(c.flash).toBeLessThan(chip.flash! * 0.75);
  expect(c.ram).toBeLessThan(chip.ram! * 0.6);
});
