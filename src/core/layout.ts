// Which board works which panel: the aircraft pack suggests it, the project may move panels and add slots.
import type { Control, Panel, Slot } from '../generated/aircraft-pack';
import { type Catalog, withOwn, withSlots } from './model';
import { type Project, dropOverrides, ownBoards, ownDesigns } from './project';

export const ownSlots = (p: Project): Slot[] => (p.slots ?? []) as Slot[];
/** The packs with this project's own boards, slots and moved panels in them. */
export const withProject = (packs: Catalog, p: Project): Catalog => withOwn(withSlots(packs, ownSlots(p), p.slotOf ?? {}), ownDesigns(p), ownBoards(p));

export const controlsOf = (cat: Catalog, panel: string): Control[] => cat.aircraft.controls.filter(c => c.panel === panel && c.contacts?.length);
/** The slots that work a panel; usually one. */
export const slotsOf = (cat: Catalog, panel: string): string[] => [...new Set(controlsOf(cat, panel).map(c => cat.aircraft.need.get(c.contacts![0]!.key)!.slot))];
export const wiredPanels = (cat: Catalog): Panel[] => cat.aircraft.pack.panels.filter(p => controlsOf(cat, p.id).length);

const letters = (n: number): string => (n >= 26 ? letters(Math.floor(n / 26) - 1) : '') + String.fromCharCode(65 + (n % 26));
/** A new slot nobody uses yet: free letter, next number, next color of those in the pack. */
export function newSlot(cat: Catalog): Slot {
  const { slots } = cat.aircraft, colors = cat.aircraft.pack.slots;
  let i = 0, n = slots.length + 1;
  while (slots.some(s => s.id === letters(i))) i++;
  while (slots.some(s => s.name === `BOARD ${n}`)) n++;
  const like = colors[slots.length % colors.length]!;
  return { id: letters(i), name: `BOARD ${n}`, color: like.color, ink: like.ink };
}
/** Moves a panel to a slot, or to a new one for ''. Pins set by hand for its controls belong to the old board and go. */
export function movePanel(packs: Catalog, p: Project, panel: string, to: string): Project {
  const cat = withProject(packs, p), extra = to ? null : newSlot(cat), slot = extra?.id ?? to, moved = controlsOf(cat, panel);
  const slotOf = { ...p.slotOf };
  for (const c of moved) if ((c.contacts![0]!.slot ?? '') === slot) delete slotOf[c.id]; else slotOf[c.id] = slot;
  return tidy({ ...dropOverrides(p, moved.flatMap(c => c.contacts!.map(x => x.key))), slots: [...ownSlots(p), ...(extra ? [extra] : [])] as Project['slots'], slotOf });
}
/** Puts every panel of the slot, and those that left it, back where the pack has them. */
export function resetPanels(p: Project, cat: Catalog, slot: string): Project {
  const home = (id: string) => cat.aircraft.control.get(id)?.contacts?.[0]?.slot;
  const slotOf = Object.fromEntries(Object.entries(p.slotOf ?? {}).filter(([id, to]) => to !== slot && home(id) !== slot));
  return tidy({ ...p, slotOf });
}
/** The panels of an own slot go back to the slot the pack has them in, or to the one that shares its board with that. The slot goes. */
export function putBack(packs: Catalog, p: Project, slot: string): Project {
  const cat = withProject(packs, p);
  return wiredPanels(cat).filter(x => slotsOf(cat, x.id).includes(slot)).reduce((q, x) => {
    const home = controlsOf(cat, x.id)[0]!.contacts![0]!.slot ?? '';
    return movePanel(packs, q, x.id, q.boards[home]?.length ? home : packs.aircraft.pack.share?.[home] ?? home);
  }, p);
}
/** After the pack itself changed: moves stay only for controls that are still there and that the change didn't rewire. */
export function followPack(p: Project, before: Catalog, after: Catalog): Project {
  const home = (cat: Catalog, id: string) => cat.aircraft.control.get(id)?.contacts?.[0]?.slot, places = new Set([...after.aircraft.pack.slots, ...ownSlots(p)].map(s => s.id));
  return p.slotOf ? tidy({ ...p, slotOf: Object.fromEntries(Object.entries(p.slotOf).filter(([id, to]) => places.has(to) && home(after, id) !== undefined && home(after, id) === home(before, id))) }) : p;
}
/** Own slots without a panel disappear, with their boards. */
export function tidy(p: Project): Project {
  const { slots: _, slotOf: __, ...rest } = p, slotOf = p.slotOf ?? {}, used = new Set(Object.values(slotOf)), slots = ownSlots(p).filter(s => used.has(s.id)), gone = ownSlots(p).filter(s => !used.has(s.id));
  const boards = Object.fromEntries(Object.entries(rest.boards).filter(([id]) => !gone.some(s => s.id === id))) as Project['boards'];
  return { ...rest, boards, ...(slots.length ? { slots } : {}), ...(Object.keys(slotOf).length ? { slotOf } : {}) } as Project;
}
