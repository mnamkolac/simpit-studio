// The project file: one builder's choices. Edits return a new project, so the page can undo.
import type { Project } from '../generated/project';
import { validProject } from '../generated/validators';
import { type BoardDesign } from './design';
import { type OwnBoard, ownBoardPack } from './own-board';
import { type Catalog, canJoin, hostsOf, isMoved, presetOf } from './model';
import { ownSlots, resetPanels, tidy, withProject } from './layout';

export type { Project };
/** A board in a slot, with what the builder set on it: link, bus address, jumpers. */
export interface BoardEntry { board: string; link?: 'rs485' | 'usb' | 'main'; rs485?: number; chipAddresses?: Record<string, string> }
export interface Calibration { value?: number; min?: number; max?: number; reverse?: boolean; stepsPerDetent?: 1 | 2 | 4 | 8 }
export const VERSION = 2;

export const boardEntries = (p: Project, slot: string): BoardEntry[] => (p.boards[slot] ?? []) as BoardEntry[];
export const boardIds = (p: Project, slot: string): string[] => boardEntries(p, slot).map(e => e.board);

export function emptyProject(cat: Catalog, preset: string | null = cat.aircraft.pack.presets?.[0]?.id ?? null): Project {
  return { format: 'simpit-project', version: VERSION, aircraft: cat.aircraft.pack.id, preset, boards: Object.fromEntries(cat.aircraft.slots.map(s => [s.id, []])), overrides: {} };
}
/** The preset's boards and pins; without a preset, no boards. */
export function presetProject(cat: Catalog): Project {
  const p = emptyProject(cat), pre = presetOf(cat, p.preset);
  if (pre) for (const s of cat.aircraft.slots) { const b = pre.boards[s.id]; if (b) p.boards[s.id] = [{ board: b }]; }
  return p;
}

// ------------------------------------------------------------------ edits
const withEntries = (p: Project, slot: string, list: BoardEntry[]): Project => ({ ...p, boards: { ...p.boards, [slot]: list as Project['boards'][string] } });
/** Keeps what is known about a board (bus address, jumpers) while that board stays in its place. */
function withBoards(p: Project, slot: string, ids: string[]): Project {
  const old = boardEntries(p, slot);
  return withEntries(p, slot, ids.map((id, i) => (old[i]?.board === id ? old[i]! : { board: id })));
}
/** The name of a board in overrides and on tags: the slot, and a number from the second board on */
export const boardName = (slot: string, nth: number): string => (nth ? `${slot}${nth + 1}` : slot);
/** Takes one board out. Those behind it move up, with their settings and the pins set by hand. */
export function dropBoard(p: Project, slot: string, nth: number): Project {
  const list = boardEntries(p, slot), renamed = new Map(list.map((_, i) => [boardName(slot, i), i === nth ? null : boardName(slot, i > nth ? i - 1 : i)]));
  const overrides = Object.fromEntries(Object.entries(p.overrides).flatMap(([k, o]) => {
    const at = o.indexOf(':'), to = renamed.get(o.slice(0, at));
    return at < 0 || to === undefined ? [[k, o]] : to === null ? [] : [[k, to + o.slice(at)]];
  }));
  return { ...withEntries(p, slot, list.filter((_, i) => i !== nth)), overrides };
}
/** Boards that lost what they were plugged onto go as well. */
function settle(cat: Catalog, p: Project, slot: string): Project {
  const at = hostsOf(cat, boardIds(p, slot)).indexOf(-1);
  return at < 0 ? p : settle(cat, dropBoard(p, slot, at), slot);
}
/** `id` '' = this board goes. `nth` one past the last adds a board. */
export function setBoard(cat: Catalog, p: Project, slot: string, nth: number, id: string): Project {
  const ids = boardIds(p, slot);
  if (!id) return nth < ids.length ? settle(cat, dropBoard(p, slot, nth), slot) : p;
  return settle(cat, withBoards(p, slot, [...ids.slice(0, nth), id, ...ids.slice(nth + 1)]), slot);
}
export const addBoard = (cat: Catalog, p: Project, slot: string, id: string): Project => setBoard(cat, p, slot, boardIds(p, slot).length, id);
/** `id` '' = the slot has no board any more. The others stay if they still fit. */
export const setFirstBoard = (cat: Catalog, p: Project, slot: string, id: string): Project => (id ? setBoard(cat, p, slot, 0, id) : withBoards(p, slot, []));
/** `value` is "<board>:<pin>", "none", or null for automatic. */
export function setOverride(p: Project, key: string, value: string | null): Project {
  const { [key]: _, ...rest } = p.overrides;
  return { ...p, overrides: value === null ? rest : { ...rest, [key]: value } };
}
export const dropOverrides = (p: Project, keys: string[]): Project => keys.reduce((q, k) => setOverride(q, k, null), p);
export function resetSlot(cat: Catalog, p: Project, slot: string): Project {
  const q = resetPanels(dropOverrides(p, cat.aircraft.needsOf.get(slot)!.map(n => n.key)), cat, slot);
  return withBoards(q, slot, boardIds(presetProject(cat), slot));
}
// ------------------------------------------------------------------ own boards
export const ownDesigns = (p: Project): BoardDesign[] => (p.designs ?? []) as BoardDesign[];
const withDesigns = (p: Project, designs: BoardDesign[]): Project => { const { designs: _, ...rest } = p; return designs.length ? { ...rest, designs: designs as Project['designs'] } as Project : rest as Project; };
/** Adds a copy under an id of its own, and returns that id too. */
export function addDesign(p: Project, d: BoardDesign): { project: Project; id: string } {
  const list = ownDesigns(p), n = Math.max(0, ...list.map(x => Number(x.id.slice(4)) || 0)) + 1, id = `own-${n}`;
  let name = d.name;
  for (let i = 2; list.some(x => x.name === name); i++) name = `${d.name.replace(/ \(\d+\)$/, '')} (${i})`.slice(0, 60);
  const { about: _, order: __, ...plain } = d;
  return { project: withDesigns(p, [...list, { ...plain, id, name }]), id };
}
export const updateDesign = (p: Project, d: BoardDesign): Project => withDesigns(p, ownDesigns(p).map(x => (x.id === d.id ? d : x)));
export const ownBoards = (p: Project): OwnBoard[] => (p.ownBoards ?? []) as OwnBoard[];
const withBought = (p: Project, list: OwnBoard[]): Project => { const { ownBoards: _, ...rest } = p; return list.length ? { ...rest, ownBoards: list } as Project : rest as Project; };
export function addOwnBoard(p: Project, b: OwnBoard): { project: Project; id: string } {
  const list = ownBoards(p), id = `board-${Math.max(0, ...list.map(x => Number(x.id.slice(6)))) + 1}`;
  let name = b.name;
  for (let i = 2; list.some(x => x.name === name); i++) name = `${b.name.replace(/ \(\d+\)$/, '')} (${i})`.slice(0, 60);
  return { project: withBought(p, [...list, { ...b, id, name }]), id };
}
/** A board that lost all its pins leaves its slots: nothing can be placed on it. */
export const updateOwnBoard = (cat: Catalog, p: Project, b: OwnBoard): Project => withBought(ownBoardPack(b) ? p : takeOut(cat, p, b.id), ownBoards(p).map(x => (x.id === b.id ? b : x)));

/** Slots that used it are left without that board. */
export function removeDesign(cat: Catalog, p: Project, id: string): Project {
  const q = takeOut(cat, p, id);
  return withBought(withDesigns(q, ownDesigns(p).filter(x => x.id !== id)), ownBoards(p).filter(x => x.id !== id));
}
function takeOut(cat: Catalog, p: Project, id: string): Project {
  let q = p;
  for (const s of cat.aircraft.slots) for (let i = boardIds(q, s.id).length; i--;) if (boardIds(q, s.id)[i] === id) q = setBoard(cat, q, s.id, i, '');
  return q;
}
const prune = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
/** Settings of one board. A value of undefined goes back to automatic. */
export function setBoardOption(p: Project, slot: string, nth: number, patch: { [K in keyof BoardEntry]?: BoardEntry[K] | undefined }): Project {
  const next = boardEntries(p, slot).map((e, i) => (i === nth ? prune({ ...e, ...patch }) : e));
  return { ...p, boards: { ...p.boards, [slot]: next as Project['boards'][string] } };
}
/** What was measured for one contact. A value of undefined goes back to the pack's. */
/** Turns a switch around in one profile, or back again */
export function turnSignal(p: Project, profile: string, signal: string): Project {
  const { turned: old = {}, ...rest } = p, now = old[profile] ?? [], next = now.includes(signal) ? now.filter(s => s !== signal) : [...now, signal], { [profile]: _, ...others } = old;
  const turned = next.length ? { ...others, [profile]: next } : others;
  return Object.keys(turned).length ? { ...rest, turned } : rest;
}
export function setCalibration(p: Project, key: string, patch: { [K in keyof Calibration]?: Calibration[K] | undefined }): Project {
  const { [key]: old, ...rest } = p.calibration ?? {}, next = prune({ ...old, ...patch });
  return { ...p, calibration: Object.keys(next).length ? { ...rest, [key]: next as Calibration } : rest };
}
/** True while the slot is exactly as in the preset. */
export function asPreset(cat: Catalog, p: Project, slot: string): boolean {
  const want = presetOf(cat, p.preset)?.boards[slot], ids = boardIds(p, slot);
  return ids.length === 1 && ids[0] === want && !cat.aircraft.needsOf.get(slot)!.some(n => n.key in p.overrides || isMoved(n)) && !(p.slotOf && cat.aircraft.needs.some(n => isMoved(n) && n.contact.slot === slot));
}

// ------------------------------------------------------------------ load and save
type Json = Record<string, any>;
const isObj = (x: unknown): x is Json => !!x && typeof x === 'object' && !Array.isArray(x);

/** from version -> next version. Shape only; whether boards and pins exist is checked afterwards. */
const MIGRATIONS: Record<number, (j: Json, cat: Catalog) => Json> = {
  // The single-page map: {boards: {slot: [name, name?]}, overrides}. Its browser storage spells them b and ov.
  1: (j, cat) => ({
    ...emptyProject(cat),
    ...(typeof j.saved === 'string' ? { saved: j.saved } : {}),
    boards: Object.fromEntries(Object.entries(j.boards ?? j.b).filter(([, v]) => Array.isArray(v))
      .map(([s, v]) => [s, (v as unknown[]).map(name => ({ board: cat.alias.get(String(name)) ?? String(name) }))])),
    overrides: Object.fromEntries(Object.entries(j.overrides ?? j.ov ?? {}).filter(([, v]) => typeof v === 'string')),
  }),
};

export interface Loaded { project: Project; warnings: string[] }

/** Reads a setup of any version. Throws with a plain message if it isn't one. A bad slot falls back to the preset. */
export function loadProject(raw: unknown, packs: Catalog): Loaded {
  let cat = packs;
  let j = raw;
  if (!isObj(j)) throw new Error('not a setup file');
  if (j.format !== 'simpit-project') {
    if (!isObj(j.boards ?? j.b)) throw new Error('not a setup file');
    j = { ...j, version: 1 };
  }
  if (!Number.isInteger((j as Json).version)) throw new Error('has no version number');
  if ((j as Json).version > VERSION) throw new Error('was made by a newer version of this app');
  while ((j as Json).version < VERSION) j = MIGRATIONS[(j as Json).version]!(j as Json, cat);
  if (!validProject(j)) { const e = validProject.errors![0]!; throw new Error(`is damaged: ${e.instancePath || '/'} ${e.message}`); }
  let p = j as unknown as Project;
  if (p.aircraft !== cat.aircraft.pack.id) throw new Error(`is for another aircraft (${p.aircraft})`);

  const warnings: string[] = [], base = presetProject(cat), boards: Json = {};
  const own = ownDesigns(p), good = own.filter((d, i) => /^own-\d+$/.test(d.id) && own.findIndex(x => x.id === d.id) === i && !!cat.bases.find(b => b.id === d.base)?.design!.links[d.link]);
  if (good.length < own.length) warnings.push(`${own.length - good.length} own board${own.length - good.length === 1 ? '' : 's'} this app can't build left out`);
  p = withDesigns(p, good);
  const bought = ownBoards(p).filter((b, i, l) => ownBoardPack(b) && l.findIndex(x => x.id === b.id) === i);
  if (bought.length < ownBoards(p).length) warnings.push('some described boards without any pin left out');
  p = withBought(p, bought);
  // moved panels: only to slots that exist, and own slots never under the name of another one
  const slots = ownSlots(p).filter((s, i, l) => !cat.aircraft.slot.has(s.id) && l.findIndex(x => x.id === s.id) === i), places = new Set([...cat.aircraft.slots, ...slots].map(s => s.id));
  const moves = Object.entries(p.slotOf ?? {}), kept = moves.filter(([id, to]) => cat.aircraft.control.get(id)?.contacts?.length && places.has(to));
  if (kept.length < moves.length || slots.length < ownSlots(p).length) warnings.push('some moved controls went back to their own board');
  p = tidy({ ...p, slots: slots as Project['slots'], slotOf: Object.fromEntries(kept) });
  cat = withProject(cat, p);
  for (const s of cat.aircraft.slots) {
    const list = p.boards[s.id] as BoardEntry[] | undefined, ids = (list ?? []).map(e => e.board);
    const ok = list && canJoin(cat, ids);
    if (list && !ok) warnings.push(`${s.name}: ${ids.join(' + ')} is not a board choice this app knows, so the slot was reset`);
    boards[s.id] = ok ? list : base.boards[s.id] ?? [];
  }
  const gone = Object.entries(p.boards).filter(([s, list]) => list.length && !cat.aircraft.slot.has(s)).map(([s]) => s);
  if (gone.length) warnings.push(`the boards of ${gone.join(', ')} left out: this cockpit has no such part any more`);
  const unknown = Object.keys(p.overrides).filter(k => !cat.aircraft.need.has(k));
  if (unknown.length) warnings.push(`${unknown.length} override${unknown.length === 1 ? '' : 's'} for unknown controls left out`);
  p = dropOverrides({ ...p, boards }, unknown);
  return { project: p, warnings };
}

export const saveProject = (p: Project, saved: string): string => JSON.stringify({ ...p, saved }, null, 2) + '\n';
