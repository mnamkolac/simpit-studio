// Game controller inputs: which button or axis each pin is. Numbers belong to pins, not to controls, so adding a switch
// never moves the bindings that were set up in the sim before.
import type { Board } from './model';
import type { PlacedBoard } from './place';
import { keysOn } from './place';

export const AXES = ['X', 'Y', 'Z', 'Rx', 'Ry', 'Rz'] as const; // the six every sim and Windows agree on
export const MAX_BUTTONS = 128; // DirectInput

/** Pin id -> its button numbers: one, or two for an encoder header with both lines on one plug */
export function buttonsOf(b: Board): Map<string, number[]> {
  const out = new Map<string, number[]>(), paired = new Set(b.pairs.filter(p => p.pins.length === 1).flatMap(p => p.pins));
  let next = 1;
  for (const p of b.pins) {
    if (p.at.on === 'hid') { if (p.at.button) out.set(p.id, [p.at.button]); continue; }
    if (paired.has(p.id)) out.set(p.id, [next++, next++]);
    else if (p.caps.some(c => c === 'sw' || c === 'swp' || c === 'enc')) out.set(p.id, [next++]);
  }
  return out;
}
export const buttonCount = (b: Board): number => Math.max(0, ...[...buttonsOf(b).values()].flat());

/** Pin id -> axis. The first six analog pins keep their own axis; a later one gets the first that is free. */
export function axesOf(b: PlacedBoard): Map<string, string> {
  const out = new Map<string, string>(), analog = b.board.pins.filter(p => p.caps.includes('an')), used = (id: string) => keysOn(b, id).length > 0;
  for (const p of analog) if (p.at.on === 'hid' && p.at.axis) out.set(p.id, p.at.axis);
  if (out.size) return out;
  analog.slice(0, AXES.length).forEach((p, i) => { if (used(p.id)) out.set(p.id, AXES[i]!); });
  const free = AXES.filter(a => ![...out.values()].includes(a));
  for (const p of analog.slice(AXES.length)) if (used(p.id) && free.length) out.set(p.id, free.shift()!);
  return out;
}
/** The button that is held while none of a switch's contacts is closed: the number of its first contact, one block higher. */
export const restButton = (b: Board, first: number): number | null => { const n = buttonCount(b) + first; return n <= MAX_BUTTONS ? n : null; };
