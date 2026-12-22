// The placement engine: boards per slot + overrides -> a pin for every contact. Pure: same input, same result.
import type { Control } from '../generated/aircraft-pack';
import { type Board, type Catalog, type Choice, type Need, type NeedType, hostsOf, isAnalog, isMoved, presetOf } from './model';
import { type Project, boardIds, boardName } from './project';

export interface PlacedBoard {
  /** Slot id for the first board, slot id + "2" for the second, and so on */
  id: string;
  slot: string;
  board: Board;
  /** 0 = first, 1 = second … */
  nth: number;
  /** pin id -> contact keys on it. More than one key is a conflict. */
  used: Map<string, string[]>;
}

/** off = not wired by choice · no-board = slot is empty · full = no free pin left · unsupported = this board can't do it */
export type Status = 'placed' | 'off' | 'no-board' | 'full' | 'unsupported';
export interface Result {
  status: Status;
  board?: PlacedBoard;
  choice?: Choice;
  how?: 'override' | 'auto';
  /** Other contacts set on the same pin */
  conflicts?: string[];
}
export type Placed = Result & { board: PlacedBoard; choice: Choice };

export interface Placement {
  boards: PlacedBoard[];
  board: Map<string, PlacedBoard>;
  result: Map<string, Result>;
  /** Overrides that name a pin, board or contact that isn't there (any more) */
  stale: string[];
}

export const isPlaced = (r: Result | undefined): r is Placed => r?.status === 'placed';
export const keysOn = (b: PlacedBoard, pin: string): string[] => b.used.get(pin) ?? [];
export const boardsIn = (p: Placement, slot: string): PlacedBoard[] => p.boards.filter(b => b.slot === slot);

// What a contact asks of a pin. A flight axis is an analog input.
const CAP: Record<Exclude<NeedType, 'enc'>, string> = { sw: 'sw', swp: 'swp', an: 'an', ax: 'an', led: 'led', lamp: 'lamp', pwm: 'pwm' };
// Scarce kinds first, plain switches last.
const RANK: Record<NeedType, number> = { enc: 0, ax: 1, an: 2, pwm: 3, lamp: 4, led: 5, swp: 6, sw: 7 };
const NEXT_BOARD_COST = 100;

/** Every way this board can take the contact, free or not. A pin costs as much as it has abilities. */
export function choicesFor(n: Need, b: Board): Choice[] {
  if (n.follow && b.hidOnly) return [];
  if (n.hid === 'only' && !b.hid) return [];
  if (n.type === 'enc') return b.pairs;
  const cap = CAP[n.type];
  return b.pins.filter(p => (p.caps as string[]).includes(cap)).map(p => ({ id: p.id, pins: [p.id], cost: p.caps.length }));
}

/** Contacts that say together where a switch stands. One board has to read them all, or its firmware can't tell. */
const together = (cat: Catalog, n: Need): string[] => (cat.aircraft.together.get(n.key) ?? [n.key]).filter(k => cat.aircraft.need.get(k)?.slot === n.slot);

/** Switches of a slot with wires on more than one processor: not every firmware can tell where such a switch stands. */
export function splitIn(cat: Catalog, project: Project, placed: Pick<Placement, 'result'>, slot: string): Control[] {
  const hosts = hostsOf(cat, boardIds(project, slot)), at = (k: string) => { const r = placed.result.get(k); return isPlaced(r) ? [hosts[r.board.nth]] : []; };
  return [...new Set(cat.aircraft.needsOf.get(slot)!.filter(n => new Set(together(cat, n).flatMap(at)).size > 1).map(n => n.control!))];
}

/** `whole` false: as the first map did it, contact by contact, even if that spreads a switch over two boards. */
export function place(cat: Catalog, project: Project, whole = true): Placement {
  const boards: PlacedBoard[] = [], result = new Map<string, Result>(), stale: string[] = [];
  const preset = presetOf(cat, project.preset);
  for (const s of cat.aircraft.slots) boardIds(project, s.id).forEach((id, nth) => {
    boards.push({ id: boardName(s.id, nth), slot: s.id, board: cat.board.get(id)!, nth, used: new Map() });
  });

  // A joystick board can have more analog pins than axes to report them with.
  const axisLeft = (n: Need, b: PlacedBoard) => !isAnalog(n) || b.board.axes === Infinity || [...b.used.values()].flat().filter(k => isAnalog(cat.aircraft.need.get(k)!)).length < b.board.axes;
  const free = (n: Need, b: PlacedBoard, c: Choice) => c.pins.every(p => !keysOn(b, p).length) && axisLeft(n, b);
  const put = (n: Need, board: PlacedBoard, choice: Choice, how: 'override' | 'auto') => {
    result.set(n.key, { status: 'placed', board, choice, how });
    for (const p of choice.pins) board.used.set(p, [...keysOn(board, p), n.key]);
  };

  for (const s of cat.aircraft.slots) {
    const mine = boards.filter(b => b.slot === s.id), needs = cat.aircraft.needsOf.get(s.id)!;
    if (!mine.length) { for (const n of needs) result.set(n.key, { status: 'no-board' }); continue; }
    // 1. Overrides claim their pins first. Two on one pin is a conflict.
    for (const n of needs) {
      const o = project.overrides[n.key];
      if (o === undefined) continue;
      if (o === 'none') { result.set(n.key, { status: 'off', how: 'override' }); continue; }
      const at = o.indexOf(':'), b = mine.find(x => x.id === o.slice(0, at));
      const c = b && choicesFor(n, b.board).find(x => x.id === o.slice(at + 1));
      if (b && c) put(n, b, c, 'override'); else stale.push(n.key);
    }
    // 2. The preset's pins, while the slot keeps the preset's board.
    const first = mine[0]!;
    if (preset && preset.boards[s.id] === first.board.id) for (const n of needs) {
      const pin = preset.pins[n.key];
      if (result.has(n.key) || !pin || isMoved(n)) continue;
      const c = choicesFor(n, first.board).find(x => x.id === pin);
      if (c && free(n, first, c)) put(n, first, c, 'auto');
    }
    // 3. The rest by type: the plainest free pin, first board before the second.
    const best1 = (n: Need, b: PlacedBoard, taken: Set<string>) => choicesFor(n, b.board).filter(c => free(n, b, c) && !c.pins.some(p => taken.has(p))).reduce<Choice | null>((a, c) => (a && a.cost <= c.cost ? a : c), null);
    const open = needs.filter(x => !result.has(x.key)), size = new Map(open.map(n => [n, whole && mine.length > 1 ? together(cat, n).length : 1]));
    const fill = (bigFirst: boolean) => { for (const n of [...open].sort((a, b) => RANK[a.type] - RANK[b.type] || (bigFirst ? size.get(b)! - size.get(a)! : 0) || a.order - b.order)) {
      if (result.has(n.key)) continue;
      // A switch with several contacts goes to the first board that takes them all: where some of them are already, if any.
      const group = whole && mine.length > 1 ? together(cat, n) : [n.key];
      if (group.length > 1) {
        const at = group.map(k => result.get(k)?.board).find(x => x), rest = group.filter(k => !result.has(k)).map(k => cat.aircraft.need.get(k)!).sort((a, b) => RANK[a.type] - RANK[b.type] || a.order - b.order);
        const b = [...(at ? [at] : []), ...mine.filter(x => x !== at)].find(x => { const taken = new Set<string>(); return rest.every(r => { const c = best1(r, x, taken); c?.pins.forEach(p => taken.add(p)); return !!c; }); });
        if (b) { for (const r of rest) put(r, b, best1(r, b, new Set())!, 'auto'); continue; }
      }
      let best: { b: PlacedBoard; c: Choice; cost: number } | null = null, able = false;
      for (const b of mine) for (const c of choicesFor(n, b.board)) {
        able = true;
        const cost = c.cost + b.nth * NEXT_BOARD_COST;
        if (free(n, b, c) && (!best || cost < best.cost)) best = { b, c, cost };
      }
      if (best) put(n, best.b, best.c, 'auto'); else result.set(n.key, { status: able ? 'full' : 'unsupported' });
    } };
    const undo = () => { for (const n of open) {
      const r = result.get(n.key);
      if (isPlaced(r)) for (const p of r.choice.pins) { const others = keysOn(r.board, p).filter(k => k !== n.key); if (others.length) r.board.used.set(p, others); else r.board.used.delete(p); }
      result.delete(n.key);
    } };
    const outcome = () => ({ split: splitIn(cat, project, { result }, s.id).length, lost: open.filter(n => !isPlaced(result.get(n.key))).length });
    fill(false);
    // A switch ended up on two boards: try again with those that need the most room first.
    const first1 = whole && mine.length > 1 ? outcome() : null;
    if (first1?.split) { undo(); fill(true); const now = outcome(); if (now.split >= first1.split || now.lost > first1.lost) { undo(); fill(false); } }
  }

  for (const b of boards) for (const keys of b.used.values()) if (keys.length > 1) for (const k of keys) {
    const r = result.get(k)!;
    r.conflicts = [...new Set([...(r.conflicts ?? []), ...keys.filter(x => x !== k)])];
  }
  for (const k in project.overrides) if (!cat.aircraft.need.has(k)) stale.push(k);
  return { boards, board: new Map(boards.map(b => [b.id, b])), result, stale };
}
