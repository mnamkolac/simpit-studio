// avr8js decodes every instruction with a chain of some ninety comparisons. Here the same code, taken from its own source,
// sits behind a table with one entry per instruction code, which runs faster. fast-avr.test.ts proves it equal.
import { type CPU, avrInstruction } from 'avr8js';

type Step = (cpu: CPU, opcode: number) => void;
function build(): { steps: Step[]; which: Uint8Array } {
  const source = avrInstruction.toString(), body = source.slice(source.indexOf('{') + 1, source.lastIndexOf('}')).split(/\r?\n/);
  const from = body.findIndex(l => /^    if \(/.test(l)), branches: { test: string; code: string[] }[] = [];
  let i = from;
  for (; i < body.length; i++) {
    if (/^\s*\/\*.*\*\/$/.test(body[i]!)) continue;
    if (!/^    (else )?if \(/.test(body[i]!)) break;
    let head = body[i]!;
    while (!head.endsWith(') {')) head += ` ${body[++i]!.trim()}`;
    const code: string[] = [];
    while (body[++i] !== '    }') code.push(body[i]!);
    branches.push({ test: head.replace(/^    (else )?if \(/, '').slice(0, -3), code });
  }
  const end = body.slice(i).join('\n');
  if (branches.length < 80 || /\bif\b|else/.test(end) || body.slice(0, from).join('').trim() !== 'const opcode = cpu.progMem[cpu.pc];') throw new Error(`avr8js changed, look at its avrInstruction again (${branches.length} branches)`);
  const twoWords = 'const isTwoWordInstruction = o => (o & 0xfe0f) === 0x9000 || (o & 0xfe0f) === 0x9200 || (o & 0xfe0e) === 0x940e || (o & 0xfe0e) === 0x940c;';
  const steps = [...branches.map(b => b.code.join('\n')), ''].map(code => new Function(`${twoWords}\nreturn function (cpu, opcode) {\n${code}\n${end}\n}`)() as Step);
  const find = new Function('opcode', `${branches.map((b, n) => `if (${b.test}) return ${n};`).join('\n')}\nreturn ${branches.length};`) as (opcode: number) => number;
  return { steps, which: Uint8Array.from({ length: 65536 }, (_, op) => find(op)) };
}
const { steps, which } = build();

/** One instruction, as avrInstruction() does it */
export const step = (cpu: CPU): void => { const op = cpu.progMem[cpu.pc]!; steps[which[op]!]!(cpu, op); };
/** Runs until the clock has reached `end`. */
export function runTo(cpu: CPU, end: number): void {
  const { progMem } = cpu, table = steps, w = which;
  while (cpu.cycles < end) { const op = progMem[cpu.pc]!; table[w[op]!]!(cpu, op); cpu.tick(); }
}
