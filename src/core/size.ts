// How a board must look to carry a slot: the cheapest controller with enough pins, and as many expanders as its switches need.
import { type BoardDesign, MAX_EXPANDERS, PER_PLUG, fitBase, newDesign, resize } from './design';
import { fitOf } from './fit';
import type { Catalog, Need, NeedType } from './model';
import { type Project, addDesign, emptyProject, setFirstBoard } from './project';
import { withProject } from './layout';

export type Volts = BoardDesign['volts'];
export interface Wishes {
  volts: Volts;
  /** On the bus as well as USB, so one board can speak for the others */
  bus: boolean;
  /** Free switch inputs to keep, so a switch thought of later needs no new board */
  spare: number;
}
export interface Sized {
  design: BoardDesign;
  /** Contacts even the largest board can't take */
  missing: Need[];
  counts: Partial<Record<NeedType, number>>;
  /** Pins left that can take a switch */
  spareInputs: number;
}
export const countsOf = (needs: Need[]): Sized['counts'] => {
  const n: Sized['counts'] = {};
  for (const x of needs) n[x.type] = (n[x.type] ?? 0) + 1;
  return n;
};
const spareInputs = (cat: Catalog, d: BoardDesign, slot: string): { free: number; missing: Need[] } => {
  const { job, missing } = fitOf(cat, d, slot), b = job.placed.boards[0]!;
  return { free: b.board.pins.filter(p => (p.caps as string[]).includes('sw') && !b.used.has(p.id)).length, missing };
};

/** Null if the slot needs nothing. Flight axes ask for a controller that can be a joystick, on its own USB cable. */
export function sizeBoard(cat: Catalog, slot: string, w: Wishes): Sized | null {
  const needs = cat.aircraft.needsOf.get(slot) ?? [], counts = countsOf(needs);
  if (!needs.length) return null;
  const axes = !!counts.ax, name = cat.aircraft.slot.get(slot)!.name;
  const bases = [...cat.bases].filter(b => b.design!.rank !== undefined).sort((a, b) => a.design!.rank! - b.design!.rank!);
  let best: Sized | null = null;
  for (const base of bases) {
    if (axes && !base.links?.usbHid) continue;
    const bus = w.bus && !axes && !!base.design!.links.rs485;
    // An encoder's own push contact needs 5 V, and so do its two signals: those stay on controller pins either way.
    const start = fitBase({ ...newDesign(base), name: `${name}, sized`.slice(0, 60), volts: w.volts, link: bus ? 'rs485' : 'usb' }, base);
    // 24 V must never reach the controller, so every plain switch needs an expander input. A throttle's microswitches are new parts: 5 V.
    const atLeast = w.volts === '24 V' && !axes && counts.sw ? Math.min(MAX_EXPANDERS, Math.ceil((counts.sw + w.spare) / (2 * PER_PLUG))) : 0;
    const most = spareInputs(cat, resize(start, MAX_EXPANDERS), slot).missing;
    for (let n = atLeast; n <= MAX_EXPANDERS; n++) {
      const design = resize(start, n), { free, missing } = spareInputs(cat, design, slot);
      if (missing.length > most.length || (n < MAX_EXPANDERS && free < w.spare)) continue;
      const sized = { design, missing, counts, spareInputs: free };
      if (!missing.length) return sized;
      if (!best || missing.length < best.missing.length) best = sized;
      break;
    }
  }
  return best;
}

/** Slots that give their controls to another slot's board, as the aircraft pack suggests. */
export function shareBoards(packs: Catalog, p: Project): Project {
  const share = packs.aircraft.pack.share ?? {}, slotOf = { ...p.slotOf };
  for (const n of withProject(packs, p).aircraft.needs) if (n.control && share[n.slot]) slotOf[n.control.id] = share[n.slot]!;
  return Object.keys(slotOf).length ? { ...p, slotOf } : p;
}
/** The board every slot needs. `cat` is the catalog with shared slots in it. */
export function sizeBoards(packs: Catalog, p: Project, wishes: (slot: string) => Wishes): { sized: Map<string, Sized>; project: Project; cat: Catalog } {
  const project = shareBoards(packs, p), cat = withProject(packs, project);
  return { project, cat, sized: new Map(cat.aircraft.slots.flatMap(s => { const x = sizeBoard(cat, s.id, wishes(s.id)); return x ? [[s.id, x] as const] : []; })) };
}
/** Puts those boards in place of what is there. */
export function sizeAll(packs: Catalog, p: Project, wishes: (slot: string) => Wishes): { project: Project; sized: Map<string, Sized> } {
  const { sized, project: shared, cat } = sizeBoards(packs, p, wishes);
  let project: Project = { ...shared, boards: { ...emptyProject(cat, null).boards }, overrides: {}, designs: p.designs?.filter(d => !d.name.endsWith(', sized')) } as Project;
  if (!project.designs?.length) delete project.designs;
  for (const [slot, { design }] of sized) {
    const added = addDesign(project, design);
    project = setFirstBoard(withProject(packs, added.project), added.project, slot, added.id);
  }
  return { project, sized };
}
