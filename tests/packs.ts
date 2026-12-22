// Shared by the tests: the real packs, straight from disk.
import { readFileSync, readdirSync } from 'node:fs';
import type { AircraftPack } from '../src/generated/aircraft-pack';
import type { BoardDesign } from '../src/generated/board-design';
import type { BoardPack } from '../src/generated/board-pack';
import { buildCatalog, canJoin, moreBoards } from '../src/core/model';
import { choicesFor, place } from '../src/core/place';
import { type Project, addBoard, boardIds, emptyProject, presetProject, setFirstBoard, setOverride } from '../src/core/project';

export const ROOT = process.cwd().replace(/\\/g, '/') + '/';
export const text = (path: string): string => readFileSync(ROOT + path, 'utf8');
export const json = (path: string): any => JSON.parse(text(path));
export const files = (dir: string): string[] => readdirSync(ROOT + dir, { recursive: true, withFileTypes: true })
  .filter(e => e.isFile()).map(e => `${e.parentPath}/${e.name}`.replace(/\\/g, '/').slice(ROOT.length));

export const boardPacks: BoardPack[] = files('packs/boards').map(json);
export const p51: AircraftPack = json('packs/aircraft/p-51d.json');
export const designs: BoardDesign[] = files('packs/designs').map(json);
export const catalog = () => buildCatalog(p51, boardPacks, designs);
/** Only the boards the original page knows */
export const originals = () => buildCatalog(p51, boardPacks.filter(b => b.aliases));

/** Small seeded generator, so a failing case can be repeated. */
export function random(seed: number): { int(n: number): number; pick<T>(a: readonly T[]): T } {
  let a = seed;
  const next = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const int = (n: number) => Math.floor(next() * n);
  return { int, pick: x => x[int(x.length)]! };
}

/** A setup somebody might make: any boards, some pins set by hand. `more`: also third boards and up. */
export function randomProject(seed: number, cat = catalog(), more = false): Project {
  const r = random(seed);
  let p = emptyProject(cat);
  for (const s of cat.aircraft.slots) {
    const main = r.pick(['', ...cat.boards.filter(b => b.pack.role === 'main').map(b => b.id), presetProject(cat).boards[s.id]?.[0]?.board ?? '']);
    p = setFirstBoard(cat, p, s.id, main);
    const seconds = main ? cat.boards.filter(b => canJoin(cat, [main, b.id])) : [];
    if (seconds.length && r.int(3) === 0) p = addBoard(cat, p, s.id, r.pick(seconds).id);
    while (more && main && r.int(3) === 0) p = addBoard(cat, p, s.id, r.pick(moreBoards(cat, boardIds(p, s.id))).id);
  }
  for (let i = r.int(12); i > 0; i--) {
    const n = r.pick(cat.aircraft.needs), boards = place(cat, p).boards.filter(b => b.slot === n.slot);
    const all = ['none', ...boards.flatMap(b => choicesFor(n, b.board).map(c => `${b.id}:${c.id}`))];
    p = setOverride(p, n.key, r.pick(all));
  }
  return p;
}
