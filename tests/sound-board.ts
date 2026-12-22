import { expect } from 'vitest';
import type { BoardPack } from '../src/generated/board-pack';

/** The parts of a board pack that must agree with each other, beyond what the schema can say. */
export function soundBoard(b: BoardPack, note = b.id): void {
  const ids = b.pins.map(p => p.id), groups = b.groups.map(g => g.id), chips = (b.chips ?? []).map(c => c.id);
  expect(new Set(ids).size, note).toBe(ids.length);
  for (const p of b.pins) { expect(groups, note).toContain(p.group); if (p.at.on === 'chip') expect(chips, note).toContain(p.at.chip); }
  for (const p of (b.pairs ?? []).flat()) expect(ids, note).toContain(p);
  // the diagram shows every pin exactly once
  const rows = b.diagram.kind === 'blocks' ? b.diagram.blocks.flatMap(x => x.rows) : [...b.diagram.left, ...b.diagram.right];
  expect(rows.flatMap(r => ('pin' in r ? [r.pin] : [])).sort(), note).toEqual([...ids].sort());
  // two pins never share one place in the hardware
  const at = b.pins.map(p => JSON.stringify(p.at));
  expect(new Set(at).size, note).toBe(at.length);
}
