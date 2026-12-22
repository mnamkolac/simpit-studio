// Does a planned board carry the controls of a slot? Answered by placing them, so the answer is the same as on the page.
import { type BoardDesign, MAX_EXPANDERS, newDesign, resize } from './design';
import type { Job } from './describe';
import { type Board, type Catalog, type Need, withOwn } from './model';
import { place } from './place';
import { type Project, addDesign, emptyProject, setFirstBoard } from './project';

/** `job`: the slot with only this board in it, to ask why something has no pin */
export interface Fit { job: Job; missing: Need[]; spare: number }
export function fitOf(cat: Catalog, d: BoardDesign, slot: string): Fit {
  const own = withOwn(cat, [d]), project = { ...setFirstBoard(own, emptyProject(own, null), slot, d.id) }, placed = place(own, project);
  const board = placed.boards[0]!;
  return { job: { cat: own, project, placed }, missing: cat.aircraft.needsOf.get(slot)!.filter(n => placed.result.get(n.key)!.status !== 'placed'), spare: board.board.pins.length - board.used.size };
}
/** The smallest number of expanders that carries as much of the slot as eight would. */
export function fewestExpanders(cat: Catalog, d: BoardDesign, slot: string): { count: number; missing: Need[] } {
  const best = fitOf(cat, resize(d, MAX_EXPANDERS), slot).missing.length;
  for (let count = 0; ; count++) { const { missing } = fitOf(cat, resize(d, count), slot); if (missing.length === best || count === MAX_EXPANDERS) return { count, missing }; }
}

/** Where an own version of this board starts, or null if it can't be redesigned here. */
export function startFrom(cat: Catalog, b: Board): BoardDesign | null {
  return b.design ?? cat.designs.find(d => d.id === b.pack.template) ?? (b.pack.design ? newDesign(b.pack) : null);
}
/** An own version of a board, put into the slot in its place. */
export function customise(cat: Catalog, p: Project, slot: string, b: Board): { project: Project; id: string } | null {
  const d = startFrom(cat, b);
  if (!d) return null;
  const { project, id } = addDesign(p, { ...d, name: b.design ? d.name : `My ${b.pack.short}`.slice(0, 60) });
  return { project: setFirstBoard(withOwn(cat, project.designs as BoardDesign[]), project, slot, id), id };
}
