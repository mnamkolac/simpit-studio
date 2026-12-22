// Boards for somebody who has none yet: per module the first board from the shops that takes all its controls, else one made to fit.
import type { BoardDesign } from './design';
import { withProject } from './layout';
import type { Board, Catalog } from './model';
import { place } from './place';
import { type Project, addDesign, dropOverrides, emptyProject, setFirstBoard } from './project';
import { countsOf, shareBoards, sizeBoard } from './size';

/** Boards that can be bought ready-made, in the order to try them */
export const shopBoards = (cat: Catalog): Board[] => cat.boards.filter(b => b.pack.suggest !== undefined).sort((a, b) => a.pack.suggest! - b.pack.suggest!);

const missingOn = (cat: Catalog, slot: string, board: string): number => {
  const placed = place(cat, setFirstBoard(cat, emptyProject(cat, null), slot, board));
  return cat.aircraft.needsOf.get(slot)!.filter(n => placed.result.get(n.key)!.status !== 'placed').length;
};
/** A board id, a design to add, or null if the slot needs nothing. Flight axes need a board that can be a joystick. */
export function suggestBoard(cat: Catalog, slot: string): string | BoardDesign | null {
  const needs = cat.aircraft.needsOf.get(slot) ?? [], axes = !!countsOf(needs).ax;
  if (!needs.length) return null;
  let least: { id: string; missing: number } | null = null;
  for (const b of shopBoards(cat)) {
    if (axes && !b.hid) continue;
    const missing = missingOn(cat, slot, b.id);
    if (!missing) return b.id;
    if (!least || missing < least.missing) least = { id: b.id, missing };
  }
  const sized = sizeBoard(cat, slot, { volts: '5 V', bus: false, spare: 6 });
  return sized && (!least || sized.missing.length < least.missing) ? sized.design : least?.id ?? null;
}

const put = (packs: Catalog, p: Project, slot: string): Project => {
  const what = suggestBoard(withProject(packs, p), slot);
  if (!what) return p;
  const { project, id } = typeof what === 'string' ? { project: p, id: what } : addDesign(p, what);
  return setFirstBoard(withProject(packs, project), project, slot, id);
};
/** Every module gets its suggested board. Pins set by hand belong to the old boards and go. */
export function suggestAll(packs: Catalog, p: Project): Project {
  const shared = shareBoards(packs, p), cat = withProject(packs, shared), { designs: old, ...rest } = shared, designs = old?.filter(d => !d.name.endsWith(', sized'));
  const start = { ...rest, ...(designs?.length ? { designs } : {}), boards: emptyProject(cat, null).boards, overrides: {} } as Project;
  return cat.aircraft.slots.reduce((q, s) => put(packs, q, s.id), start);
}
/** One module; the others stay as they are. */
export function suggestOne(packs: Catalog, p: Project, slot: string): Project {
  const keys = withProject(packs, p).aircraft.needsOf.get(slot)!.map(n => n.key);
  return put(packs, dropOverrides({ ...p, boards: { ...p.boards, [slot]: [] } }, keys), slot);
}
