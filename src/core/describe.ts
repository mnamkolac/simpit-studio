// Words for a placement: what a contact is called, how it reaches the sim, why it has no pin. Shared by page, sheets and CSV.
import type { Control } from '../generated/aircraft-pack';
import { axesOf, buttonsOf } from './hid';
import { type Catalog, type Need, type NeedType, type Pin, isAnalog, mainBoards } from './model';
import { type Placed, type PlacedBoard, type Placement, type Result, boardsIn, isPlaced, keysOn } from './place';
import { type Project, asPreset, boardIds } from './project';

/** Everything a view needs: packs, choices, and the result. */
export interface Job { cat: Catalog; project: Project; placed: Placement }

export const s = (n: number): string => (n === 1 ? '' : 's');
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
/** 0 -> first */
export const ordinal = (nth: number): string => ORDINALS[nth] ?? `${nth + 1}.`;
/** 0 -> 1st */
export const ordinalShort = (nth: number): string => `${nth + 1}${['st', 'nd', 'rd'][nth] ?? 'th'}`;
export const resultOf = (j: Job, n: Need): Result => j.placed.result.get(n.key)!;
export const needsOf = (j: Job, c: Control): Need[] => (c.contacts ?? []).map(x => j.cat.aircraft.need.get(x.key)!);
export const pinShort = (r: Placed): string => r.choice.pins.map(p => r.board.board.pin.get(p)!.short).join('+');
export const slotOfControl = (j: Job, c: Control): string | undefined => needsOf(j, c)[0]?.slot;

export function noteOf(j: Job, c: Control): string {
  const slot = slotOfControl(j, c);
  return (slot && !asPreset(j.cat, j.project, slot) && c.noteOtherBoard) || c.note || '';
}
/** The position or sensor, as this board sees it. */
export function valueOf(j: Job, n: Need, b?: PlacedBoard): string {
  if (b && n.hid && !b.board.hid) return n.type === 'ax' ? `${j.cat.aircraft.pack.sim.link} pot` : 'pressed';
  return n.text;
}
/** " (A)" or " (B)" for one pin of an encoder pair. */
export const pairPart = (r: Placed, pin: string): string => (r.choice.pins.length > 1 ? (r.choice.pins[0] === pin ? ' (A)' : ' (B)') : '');

/** One contact may stand for several switches of the sim */
const signalsOf = (n: Need): string => {
  const more = new Set((n.control?.logic ?? []).flatMap(l => (l.mode === 'position' && l.contacts.length === 1 && l.contacts[0] === n.key ? [l.signal] : []))).size - 1;
  return more > 0 ? `${n.signal} and ${more} more` : n.signal;
};
/** How the contact reaches the sim: a sim id, or a game controller input. */
export function linkOf(n: Need, r: Result): string {
  if (!isPlaced(r)) return signalsOf(n) || n.contact.hidText || '';
  const b = r.board.board;
  if (b.hidOnly) {
    if (n.type === 'an' || n.type === 'ax') return `HID axis ${axesOf(r.board).get(r.choice.pins[0]!) ?? '— none left'}`;
    const numbers = r.choice.pins.flatMap(p => buttonsOf(b).get(p) ?? []);
    return n.type === 'enc' ? `HID buttons ${numbers.join('+')}, encoder` : `HID button ${numbers[0]}`;
  }
  return n.hid && b.hid ? n.contact.hidText ?? '' : signalsOf(n);
}
export function hintOf(j: Job, n: Need, r: Placed): string {
  const b = r.board.board, pin = b.pin.get(r.choice.pins[0]!)!, sim = j.cat.aircraft.pack.sim;
  if (n.hid && !b.hidOnly) return b.hid ? `HID ${n.type === 'ax' ? 'axis' : 'button'}, bound in ${sim.name} controls.` : `No HID on this board, so it goes through ${sim.link}.`;
  return b.pack.groups.find(g => g.id === pin.group)?.hints?.[n.type] ?? '';
}

const TYPE_NAME: Record<NeedType, string> = { sw: 'switch input', swp: '5 V input', an: 'analog input', ax: 'analog input', enc: 'encoder pair', led: 'LED output', lamp: 'light channel', pwm: 'PWM output' };
export function whyNot(j: Job, n: Need): string {
  const r = resultOf(j, n), bs = boardsIn(j.placed, n.slot), sim = j.cat.aircraft.pack.sim;
  if (r.status === 'no-board') return 'no board chosen for this slot yet';
  if (r.status === 'off') return 'not wired (your choice)';
  if (r.status === 'full' && isAnalog(n) && bs.some(b => b.board.axes < Infinity && b.board.pins.some(p => p.caps.includes('an') && !keysOn(b, p.id).length))) return `all ${bs[0]!.board.axes} axes of the game controller are taken`;
  if (r.status === 'full') return `no free ${TYPE_NAME[n.type]} left on ${bs.map(b => b.id).join(' + ')}`;
  if (n.follow && bs.every(b => b.board.hidOnly)) return `not available on this board: the firmware follows the ${sim.name} trim value, which needs ${sim.link}`;
  if (n.hid) return `not in ${sim.link}, so it needs a HID board (${hidBoards(j.cat)})`;
  return `not available on this board (no ${TYPE_NAME[n.type]}s)`;
}

const hidBoards = (cat: Catalog): string => { const names = mainBoards(cat).filter(b => b.hid && !b.design).map(b => b.pack.short); return names.length > 2 ? `${names.slice(0, 2).join(', ')} and others` : names.join(' or '); };

export const unplaced = (j: Job, slot: string): Need[] =>
  j.cat.aircraft.needsOf.get(slot)!.filter(n => ['full', 'unsupported'].includes(resultOf(j, n).status));
/** Controls, not contacts: a lamp without a control counts as one. */
export const countControls = (needs: Need[]): number => new Set(needs.map(n => n.control?.id ?? n.key)).size;

// ------------------------------------------------------------------ short pin lists
const NUMBERED = /^(.*?)(\d+)$/;
/** A2 A3 A4 -> A2–A4, for pin names the board pack allows to be shortened. */
export function compress(pins: string[], runs: RegExp[]): string {
  const next = (a: string, b: string) => {
    if (!runs.some(r => r.test(a) && r.test(b))) return false;
    const x = NUMBERED.exec(a), y = NUMBERED.exec(b);
    return !!x && !!y && x[1] === y[1] && +y[2]! === +x[2]! + 1;
  };
  return spans(pins, next).map(([a, z]) => (a === z ? a : `${a}–${z.includes('.') ? NUMBERED.exec(z)![2] : z}`)).join(' ');
}
function spans<T>(list: T[], next: (a: T, b: T) => boolean): [T, T][] {
  const out: [T, T][] = [];
  for (const x of list) { const l = out[out.length - 1]; if (l && next(l[1], x)) l[1] = x; else out.push([x, x]); }
  return out;
}
/** SW1 SW2 SW3 -> SW1–3 */
function compressSwitches(list: string[]): string {
  const n = list.map(x => /^SW(\d+)$/.exec(x)?.[1]).map(Number);
  return n.length > 1 && n.every((v, i) => v === n[0]! + i) ? `SW${n[0]}–${n[n.length - 1]}` : list.join(' ');
}
/** Pins in board order: A2–D8, J28–J29 */
export const pinRanges = (pins: Pin[]): string =>
  spans(pins, (a, b) => b.index === a.index + 1 && b.group === a.group).map(([a, z]) => (a === z ? a.id : `${a.id}–${z.id}`)).join(', ');

export interface Tag { board: PlacedBoard; pin: string; short: string; second: boolean }
/** The chip next to a control: its pins, or its switch numbers. Null when nothing is placed. */
export function tagOf(j: Job, c: Control): Tag | null {
  const groups = new Map<PlacedBoard, { ins: Placed[]; outs: Placed[] }>();
  for (const n of needsOf(j, c)) {
    const r = resultOf(j, n);
    if (!isPlaced(r)) continue;
    if (!groups.has(r.board)) groups.set(r.board, { ins: [], outs: [] });
    groups.get(r.board)![n.type === 'led' ? 'outs' : 'ins'].push(r);
  }
  if (!groups.size) return null;
  const join = (a: string, b: string) => [a, b].filter(Boolean).join(' · ');
  const text = (f: (g: { ins: Placed[]; outs: Placed[] }, b: PlacedBoard) => string) => [...groups].map(([b, g]) => `${b.id}·${f(g, b)}`).join(' ');
  return {
    board: [...groups.keys()][0]!,
    second: [...groups.keys()].some(b => b.nth > 0),
    pin: text((g, b) => join(compress(g.ins.map(r => r.choice.id), b.board.runs), g.outs.map(r => r.choice.id).join(' '))),
    short: text(g => join(compressSwitches([...new Set(g.ins.map(pinShort))]), g.outs.map(pinShort).join(' '))),
  };
}

const clip = (t: string, n: number): string => (t.length > n ? t.slice(0, Math.max(1, n - 1)) + '…' : t);
export { clip };
/** Slot name and what its boards are. */
export function boardLine(j: Job, slot: string): string {
  const name = j.cat.aircraft.slot.get(slot)!.name, ids = boardIds(j.project, slot);
  if (!ids.length) return `${name}: no board chosen yet`;
  return `${name}: ${ids.map(id => { const b = j.cat.board.get(id)!.pack; return b.desc ?? b.label; }).join(' + ')}`;
}
export function spareLine(j: Job, slot: string): string {
  const name = j.cat.aircraft.slot.get(slot)!.name, bs = boardsIn(j.placed, slot);
  if (!bs.length) return `${name}: no board chosen yet`;
  const spare = bs.map(b => b.board.pins.filter(p => !keysOn(b, p.id).length));
  if (!spare.some(f => f.length)) return `${name} is full`;
  return `Spare on ${name}: ${bs.map((b, i) => (b.nth ? `${b.id}: ` : '') + (pinRanges(spare[i]!) || 'none')).join('; ')}`;
}

// ------------------------------------------------------------------ free pins and CSV
const STATS: [string, NeedType[], string[] | null][] = [
  ['Switch inputs', ['sw', 'swp'], ['sw', 'swp']], ['Analog inputs', ['an', 'ax'], ['an']], ['Encoders', ['enc'], null],
  ['LED outputs', ['led'], ['led']], ['PWM outputs', ['pwm', 'lamp'], ['pwm', 'lamp']]];
export interface Stat { name: string; has: boolean; used: number; free: number }
export function statsOf(j: Job, b: PlacedBoard): Stat[] {
  const isFree = (p: string) => !keysOn(b, p).length;
  return STATS.map(([name, types, caps]) => {
    const used = new Set([...b.used.values()].flat().filter(k => types.includes(j.cat.aircraft.need.get(k)!.type))).size;
    if (caps) {
      const pins = b.board.pins.filter(p => p.caps.some(c => caps.includes(c)));
      return { name, used, has: pins.length > 0, free: pins.filter(p => isFree(p.id)).length };
    }
    const gone = new Set<string>();
    let free = 0;
    for (const pair of b.board.pairs) if (pair.pins.every(p => isFree(p) && !gone.has(p))) { free++; pair.pins.forEach(p => gone.add(p)); }
    return { name, used, has: b.board.pairs.length > 0, free };
  });
}

const quote = (x: string): string => (/[,"\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x);
export function toCSV(j: Job): string {
  const ac = j.cat.aircraft, rows = [`board,pin,bit,function,position,${ac.pack.sim.link.toLowerCase().replace(/\W+/g, '_')},notes`];
  for (const b of j.placed.boards) for (const p of b.board.pins) {
    const key = keysOn(b, p.id).at(-1);
    if (!key) continue;
    const n = ac.need.get(key)!, r = resultOf(j, n) as Placed;
    rows.push([ac.slot.get(b.slot)!.name + (b.nth ? ` ${b.nth + 1}` : ''), p.id, p.text, n.label, valueOf(j, n, b) + pairPart(r, p.id), linkOf(n, r), n.control ? noteOf(j, n.control) : ''].map(quote).join(','));
  }
  return rows.join('\n');
}
