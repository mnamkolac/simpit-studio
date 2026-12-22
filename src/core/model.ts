// Packs, indexed for the engine. Core knows no aircraft, board or sim by name: that is all pack data.
import type { AircraftPack, Contact, Control, Panel, Preset, Slot, Zone } from '../generated/aircraft-pack';
import type { BoardPack, Pin as PackPin } from '../generated/board-pack';
import { type BoardDesign, designBoard } from './design';
import { type OwnBoard, ownBoardPack } from './own-board';

export type NeedType = Contact['type'];
/** The six axes every sim and Windows agree on */
export const AXES = ['X', 'Y', 'Z', 'Rx', 'Ry', 'Rz'] as const;
export const isAnalog = (n: { type: NeedType }): boolean => n.type === 'an' || n.type === 'ax';
export interface Pin extends PackPin { index: number }
/** One way to connect a contact on a board: a single pin or header, or an encoder pair. */
export interface Choice { id: string; pins: string[]; cost: number }

export interface Board {
  id: string;
  pack: BoardPack;
  pins: Pin[];
  pin: Map<string, Pin>;
  pairs: Choice[];
  /** Can be a USB game controller */
  hid: boolean;
  /** Game controller only: no link to the sim, no outputs */
  hidOnly: boolean;
  /** So many pots it can report */
  axes: number;
  /** Where it came from, if it was made in the designer */
  design: BoardDesign | null;
  /** One of the builder's own boards */
  own: boolean;
  runs: RegExp[];
}

/** One contact that wants a pin. `order` is its rank among contacts of the same type. */
export interface Need {
  key: string;
  order: number;
  contact: Contact;
  control: Control | null;
  slot: string;
  type: NeedType;
  text: string;
  label: string;
  signal: string;
  hid: 'prefer' | 'only' | null;
  /** Follows a value the sim sends back, so it needs a board with a link to the sim */
  follow: boolean;
}
/** Moved to another slot than the pack has it in */
export const isMoved = (n: Need): boolean => n.slot !== (n.contact.slot ?? '');

export interface Aircraft {
  pack: AircraftPack;
  slots: Slot[];
  slot: Map<string, Slot>;
  controls: Control[];
  control: Map<string, Control>;
  panel: Map<string, Panel>;
  zone: Map<string, Zone>;
  needs: Need[];
  need: Map<string, Need>;
  needsOf: Map<string, Need[]>;
  /** Contacts that only say something together, such as the positions of a selector: contact -> all of them */
  together: Map<string, string[]>;
}

export interface Catalog {
  aircraft: Aircraft;
  /** In menu order */
  boards: Board[];
  board: Map<string, Board>;
  /** Board id or older name -> board id */
  alias: Map<string, string>;
  /** Ready-made designs to start from */
  designs: BoardDesign[];
  /** Controllers a board can be designed around */
  bases: BoardPack[];
}

const by = <T, K>(list: T[], key: (x: T) => K): Map<K, T> => new Map(list.map(x => [key(x), x]));

function indexBoard(pack: BoardPack, design: BoardDesign | null = null, own = false): Board {
  const pins = pack.pins.map((p, index) => ({ ...p, index }));
  const pin = by(pins, p => p.id);
  const cost = (id: string) => pin.get(id)!.caps.length;
  const links = pack.links ?? {};
  const hid = !!links.usbHid, hidOnly = hid && !links.usbSerial && !links.rs485, named = pins.filter(p => p.at.on === 'hid' && p.at.axis).length;
  return {
    id: pack.id, pack, pins, pin, hid, design, own,
    hidOnly, axes: hidOnly ? named || AXES.length : Infinity,
    pairs: (pack.pairs ?? []).map(p => ({ id: p.join('+'), pins: [...p], cost: p.length === 1 ? 0 : p.reduce((s, x) => s + cost(x), 0) })),
    runs: (pack.runs ?? []).map(r => new RegExp(r)),
  };
}

function groupsOf(controls: Control[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const l of controls.flatMap(c => c.logic ?? [])) if (l.mode === 'position' || l.mode === 'press-when-none') {
    const all = [...new Set(l.contacts.flatMap(k => out.get(k) ?? [k]))];
    for (const k of all) out.set(k, all);
  }
  return out;
}
function indexAircraft(pack: AircraftPack, extra: Slot[] = [], slotOf: Record<string, string> = {}): Aircraft {
  const slots = [...pack.slots, ...extra];
  const need = (c: Contact, control: Control | null): Omit<Need, 'order'> => ({
    key: c.key, contact: c, control, slot: (control && slotOf[control.id]) ?? c.slot ?? '', type: c.type, text: c.text, label: control?.label ?? c.label ?? c.key,
    signal: c.signal ?? '', hid: c.hid ?? null, follow: !!control?.logic?.some(l => l.mode === 'follow' && l.contact === c.key),
  });
  const all = pack.controls.flatMap(c => (c.contacts ?? []).map(x => need(x, c)));
  const needs = [...all.filter(n => !n.contact.optional), ...all.filter(n => n.contact.optional), ...(pack.lights ?? []).map(l => need(l, null))]
    .map((n, order) => ({ ...n, order }));
  return {
    pack, slots, slot: by(slots, s => s.id), controls: pack.controls, control: by(pack.controls, c => c.id),
    panel: by(pack.panels, p => p.id), zone: by(pack.zones ?? [], z => z.id), needs, need: by(needs, n => n.key),
    needsOf: new Map(slots.map(s => [s.id, needs.filter(n => n.slot === s.id)])), together: groupsOf(pack.controls),
  };
}

const DESIGN_MENU = 'Ready-made designs', OWN_MENU = 'My boards';
export function buildCatalog(aircraft: AircraftPack, boards: BoardPack[], designs: BoardDesign[] = []): Catalog {
  const packs = [...boards].sort((a, b) => a.order - b.order), known = designs.filter(d => packs.some(b => b.id === d.base)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const list = [...packs.map(b => indexBoard(b)), ...known.map(d => indexBoard({ ...designBoard(d, packs.find(b => b.id === d.base)!), menu: DESIGN_MENU }, d))];
  return {
    aircraft: indexAircraft(aircraft), boards: list, board: by(list, b => b.id),
    alias: new Map(list.flatMap(b => [b.id, ...(b.pack.aliases ?? [])].map(name => [name, b.id] as const))),
    designs: known, bases: packs.filter(b => b.design),
  };
}
/** The same boards for another aircraft. */
export const withAircraft = (cat: Catalog, pack: AircraftPack): Catalog => ({ ...cat, aircraft: indexAircraft(pack) });
/** The catalog with more slots, and controls moved to other slots. */
export const withSlots = (cat: Catalog, extra: Slot[], slotOf: Record<string, string>): Catalog =>
  extra.length || Object.keys(slotOf).length ? { ...cat, aircraft: indexAircraft(cat.aircraft.pack, extra, slotOf) } : cat;
/** The catalog with the builder's own boards in it. */
export function withOwn(cat: Catalog, own: BoardDesign[] = [], bought: OwnBoard[] = []): Catalog {
  const packs = cat.boards.filter(b => !b.own);
  if (!own.length && !bought.length && packs.length === cat.boards.length) return cat;
  const mine = own.flatMap(d => { const base = cat.bases.find(b => b.id === d.base); return base ? [indexBoard({ ...designBoard(d, base), menu: OWN_MENU }, d, true)] : []; });
  mine.push(...bought.flatMap(b => { const pack = ownBoardPack(b); return pack ? [indexBoard({ ...pack, menu: OWN_MENU }, null, true)] : []; }));
  const boards = [...packs, ...mine];
  return { ...cat, boards, board: by(boards, b => b.id) };
}

export const isMain = (b: Board): boolean => b.pack.role === 'main';
export const mainBoards = (cat: Catalog): Board[] => cat.boards.filter(isMain);
/** The boards of a slot, in order -> for each the place of the main board whose processor it uses. An expansion joins the nearest
 *  one before it that it fits and that has none yet. -1 = it can't be there. */
export function hostsOf(cat: Catalog, ids: string[]): number[] {
  const hosts: number[] = [];
  ids.forEach((id, i) => {
    const b = cat.board.get(id);
    if (!b) return void hosts.push(-1);
    if (isMain(b)) return void hosts.push(i);
    let at = i - 1;
    while (at >= 0 && (hosts[at] !== at || hosts.includes(at, at + 1) || !b.pack.expands?.includes(ids[at]!))) at--;
    hosts.push(at);
  });
  return hosts;
}
/** Boards that may join these in a slot: expansions that fit one of them come first, then every main board. */
export const moreBoards = (cat: Catalog, ids: string[]): Board[] =>
  (ids.length ? [...cat.boards.filter(b => !isMain(b) && hostsOf(cat, [...ids, b.id]).at(-1)! >= 0), ...mainBoards(cat)] : mainBoards(cat));
export const canJoin = (cat: Catalog, ids: string[]): boolean => !hostsOf(cat, ids).includes(-1);
export const presetOf = (cat: Catalog, id: string | null | undefined): Preset | null =>
  cat.aircraft.pack.presets?.find(p => p.id === id) ?? null;
