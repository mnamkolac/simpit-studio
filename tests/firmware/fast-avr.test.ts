// The faster instruction decoder does exactly what avr8js does: every instruction code, from random states.
import { CPU, avrInstruction } from 'avr8js';
import { expect, it } from 'vitest';
import { random } from '../packs';
import { step } from './fast-avr';

it('every instruction code leaves the same registers, memory, program counter and clock', () => {
  const r = random(11), a = new CPU(new Uint16Array(0x4000), 2560), b = new CPU(new Uint16Array(0x4000), 2560), wrong: string[] = [];
  const memory = Uint8Array.from({ length: a.data.length }, () => r.int(256)), pointer = () => 0x100 + r.int(0x8f0);
  for (let round = 0; round < 3; round++) for (let op = 0; op < 65536; op++) {
    const at = 1 + r.int(0x3ff0), next = r.int(65536);
    for (let i = 0; i < 24; i++) memory[i] = r.int(256);
    for (const p of [26, 28, 30, 93]) { const v = pointer(); memory[p] = v & 0xff; memory[p + 1] = v >> 8; }
    memory[95] = r.int(256);
    for (const c of [a, b]) { c.data.set(memory); c.progMem[at] = op; c.progMem[at + 1] = next; c.pc = at; c.cycles = op; }
    avrInstruction(a); step(b);
    if (a.pc !== b.pc || a.cycles !== b.cycles || Buffer.compare(a.data, b.data)) wrong.push(op.toString(16));
    for (const c of [a, b]) c.progMem[at] = c.progMem[at + 1] = 0;
  }
  expect(wrong).toEqual([]);
});
