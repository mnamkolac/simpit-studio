// Shopping list: which switches, encoders, dials, lamps and boards this cockpit takes, counted from the contacts that have a pin.
// It names kinds of parts, not products: what fits the panel is the builder's choice.
import type { BoardJob, ProjectJob } from '../../core/jobs';
import type { Control } from '../../generated/aircraft-pack';
import { document, esc, rows } from '../sheet';
import type { GeneratedFile, Target } from '../types';

const s = (n: number) => (n === 1 ? '' : 's');
interface Part { name: string; note: string; where: string[] }

/** The parts one control takes. `keys`: its contacts that have a pin. */
export function partsOf(c: Control, keys: Set<string>, volts: string): [string, string][] {
  const mine = (c.contacts ?? []).filter(x => keys.has(x.key)), out: [string, string][] = [], symbol = c.draw?.symbol ?? '';
  const guards = mine.filter(x => /guard/i.test(x.text)), sw = mine.filter(x => x.type === 'sw' && !guards.includes(x)), n = sw.length, spring = sw.some(x => /spring/i.test(x.text));
  if (n) out.push(
    symbol === 'push' || symbol === 'lamp' ? [n === 1 ? 'Push button, momentary' : `Push buttons or rocker, momentary, ${n} contacts`, 'closes while it is pressed']
    : symbol === 'pull' ? ['Pull handle with a microswitch', 'the switch closes when the handle is pulled']
    : symbol === 'lever' || symbol === 'plate' ? [`Lever with ${n} microswitch${n === 1 ? '' : 'es'}`, 'one per detent; the rest position needs none']
    : symbol === 'rot' || n > 2 ? [`Rotary switch, ${n + 1} positions or more`, 'one pole; the rest position stays unwired']
    : n === 2 ? [`Toggle switch ON-OFF-ON${spring ? ', with spring' : ''}`, spring ? 'momentary on the side the wiring sheet calls "spring"' : 'one pole, three positions']
    : [spring ? 'Toggle switch OFF-(ON), with spring' : 'Toggle switch ON-OFF', 'one pole']);
  for (let i = 0; i < guards.length; i++) out.push(['Switch guard with a reed switch and a magnet', 'the reed switch closes when the guard is open']);
  const push = mine.some(x => x.type === 'swp');
  for (const x of mine) {
    if (x.type === 'enc') out.push([push ? 'Rotary encoder with push button' : 'Rotary encoder', 'mechanical, two signals A and B']);
    if (x.type === 'an' || x.type === 'ax') out.push([symbol === 'lever' || x.type === 'ax' ? 'Potentiometer or Hall sensor on a lever' : 'Potentiometer', 'linear; 5 V, also on a 24 V board']);
    if (x.type === 'led') out.push([`Indicator lamp, ${volts}`, 'an LED needs its series resistor, unless the board has it']);
    if (x.type === 'pwm') out.push(['Pointer meter', 'moving coil, driven by PWM: see the note of this control']);
    if (x.type === 'lamp') out.push([`Panel lighting, ${volts}`, 'dimmed by the board']);
  }
  return out;
}
function section(j: BoardJob, all: Map<string, Part>, project: ProjectJob): string {
  const parts = new Map<string, Part>(), byControl = new Map<Control, { keys: Set<string>; volts: string }>();
  let lights = 0;
  for (const b of j.boards) for (const key of new Set([...b.used.values()].flat())) {
    const need = project.cat.aircraft.need.get(key);
    if (!need?.control) { lights++; continue; }
    const at = byControl.get(need.control) ?? { keys: new Set<string>(), volts: b.board.pack.volts };
    byControl.set(need.control, { ...at, keys: at.keys.add(key) });
  }
  const add = (map: Map<string, Part>, [name, note]: [string, string], where: string) => { const p = map.get(name) ?? { name, note, where: [] }; p.where.push(where); map.set(name, p); };
  for (const [c, { keys, volts }] of byControl) for (const part of partsOf(c, keys, volts)) { add(parts, part, c.label); add(all, part, c.label); }
  if (lights) { const part: [string, string] = [`Panel lighting, ${j.main.board.pack.volts}`, 'dimmed by the board']; for (let i = 0; i < lights; i++) { add(parts, part, 'module lighting'); add(all, part, `${j.name} lighting`); } }
  const list = [...parts.values()].sort((a, b) => b.where.length - a.where.length);
  return `<h2>${esc(j.name)} · ${esc(j.boards.map(b => b.board.pack.short).join(' + '))}</h2>${rows(['Pieces', 'Part', 'For'], list.map(p => [p.where.length, p.name, p.where.join(', ')]))}`;
}

function page(project: ProjectJob, jobs: BoardJob[]): string {
  const all = new Map<string, Part>(), sections = jobs.map(j => section(j, all, project)), boards = new Map<string, { n: number; label: string; at: string[] }>();
  for (const j of jobs) for (const b of j.boards) { const x = boards.get(b.board.id) ?? { n: 0, label: b.board.pack.label, at: [] }; x.n++; x.at.push(b.id); boards.set(b.board.id, x); }
  const bus = jobs.filter(j => j.link !== 'usb').length, total = [...all.values()].sort((a, b) => b.where.length - a.where.length);
  return document('Parts list', project, [
    `<p>Counted from the ${jobs.reduce((n, j) => n + j.boards.reduce((m, b) => m + b.used.size, 0), 0)} pins in use on ${jobs.length} board${s(jobs.length)}. A control without a pin is not in it. These are kinds of parts: check size, thread and rating against your panels before you order.</p>`,
    `<h2>Boards</h2>${rows(['Pieces', 'Board', 'Where'], [...boards.values()].map(b => [b.n, b.label, b.at.join(', ')]))}
     <p>${bus ? `${bus} board${s(bus)} on the RS-485 bus: two twisted wires and ground from board to board, a 120 Ω resistor at each end of the line. ` : ''}${jobs.length - bus ? `${jobs.length - bus} USB cable${s(jobs.length - bus)}.` : ''}</p>`,
    `<h2>Everything together</h2>${rows(['Pieces', 'Part', 'Good to know'], total.map(p => [p.where.length, p.name, p.note]))}`,
    ...sections,
  ]);
}
export const target: Target = {
  id: 'parts-list', name: 'Parts list', sheet: true,
  about: 'What to buy: switches by type, encoders, potentiometers, lamps and boards, for the whole cockpit and for each module.',
  task: { title: 'Get the parts', text: "Everything to buy: switches by type, dials, lamps and boards, for the whole cockpit and for each module.", order: 1 },
  supports: j => j.boards.some(b => b.used.size > 0),
  check: () => [],
  generate: (j, project): GeneratedFile[] => [{ path: `parts-${j.name}.html`, text: page(project, [j]) }],
  generateShared: (project, ready) => [{ path: 'parts.html', text: page(project, ready) }],
};
