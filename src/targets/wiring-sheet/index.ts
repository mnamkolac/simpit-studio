// Wiring sheets: what goes on every pin of every connector, board by board, with the settings the board itself needs.
import type { Row } from '../../generated/board-pack';
import { chipNets, partsOf, strapping } from '../../core/design';
import { ordinal, pairPart, resultOf, valueOf } from '../../core/describe';
import { type BoardJob, type ProjectJob, chipAddress } from '../../core/jobs';
import type { Need, Pin } from '../../core/model';
import { type Placed, type PlacedBoard, keysOn } from '../../core/place';
import { rolesOf } from '../../link/map';
import { document, esc, heading, rows } from '../sheet';
import type { GeneratedFile, Target } from '../types';

/** What the wire needs besides its pin. A note in the board pack goes first. */
function wireNote(b: PlacedBoard, n: Need, p: Pin): string {
  const { pack } = b.board, hint = pack.groups.find(g => g.id === p.group)?.hints?.[n.type], chip = p.at.on === 'chip' ? pack.chips?.find(c => c.id === (p.at as { chip: string }).chip) : null;
  if (p.wire) return p.wire;
  if (n.type === 'enc') return 'encoder; its common to GND';
  if (n.type === 'an' || n.type === 'ax') return 'wiper; the ends of the pot to 5 V and GND';
  if (n.type !== 'sw' && n.type !== 'swp') return hint ?? '';
  if (!chip) return `other side to GND${pack.mcu ? ' (internal pull-up)' : ''}`;
  return pack.volts === '24 V' ? 'other side to +24 V, pin 1' : chip.closedReads === 0 ? 'other side to GND, pin 1' : chip.closedReads === 1 ? 'other side to +5 V, pin 1' : '';
}
function connector(j: ProjectJob, b: PlacedBoard, title: string, list: Row[]): string {
  const used = list.filter(r => 'pin' in r && keysOn(b, r.pin).length), free = list.flatMap(r => ('pin' in r && !keysOn(b, r.pin).length ? [r.pin] : []));
  if (!used.length) return '';
  const body = list.flatMap((r): string[][] => {
    if ('fixed' in r) return r.text ? [[r.fixed, '', r.text, '', '']] : [];
    const pin = b.board.pin.get(r.pin)!;
    return keysOn(b, r.pin).map(k => { const n = j.cat.aircraft.need.get(k)!; return [r.pin, pin.text, n.label, valueOf(j, n, b) + pairPart(resultOf(j, n) as Placed, r.pin), wireNote(b, n, pin)]; });
  });
  return `<h3>${esc(title)}</h3>${rows(['Pin', 'On the board', 'Control', 'Position', 'Wire'], body)}${free.length ? `<p class="sub">Free: ${esc(free.join(', '))}</p>` : ''}`;
}
/** The main board has the USB cable and the bus: chosen by hand, or by the universal firmware */
const isMain = (project: ProjectJob, j: BoardJob) => j.link === 'main' || (project.project.firmware === 'simpit-link' && rolesOf(project).get(j) === 'main');
function settings(j: BoardJob, project: ProjectJob, b: PlacedBoard): string {
  const { pack } = b.board, out: string[] = [];
  const main = b === j.main && isMain(project, j);
  if (b === j.main) out.push(j.link !== 'usb' ? `${main ? 'Main board: USB cable to the PC, and ' : ''}RS-485, bus address ${j.address}. A to A and B to B along the line, and a common ground. 120 Ω across A and B on the first and last device only.` : pack.link ?? 'USB', ...((main && pack.mainNote) || pack.usbNote ? [(main && pack.mainNote) || pack.usbNote!] : []));
  if (b.board.design || !pack.note) return out.map(t => `<p>${esc(t)}</p>`).join('');
  return [...out, pack.note].map(t => `<p>${esc(t)}</p>`).join('');
}
function board(j: BoardJob, project: ProjectJob, b: PlacedBoard): string {
  const { pack, design } = b.board, d = pack.diagram;
  const chips = (pack.chips ?? []).map(c => { const a = chipAddress(project.cat, project.project, b, c.id); return [c.id, a ?? 'not known yet', ...(a ? strapping(a).map(x => (x ? '5 V' : 'GND')) : ['', '', ''])]; });
  const base = design ? project.cat.bases.find(x => x.id === design.base)! : null;
  return [
    heading(j, b.id, `${pack.label}${b.nth ? `, ${ordinal(b.nth)} board` : ''}`), settings(j, project, b),
    ...(d.kind === 'blocks' ? d.blocks.map(x => connector(project, b, x.title, x.rows)) : [connector(project, b, `${d.name}, left side`, d.left), connector(project, b, `${d.name}, right side`, d.right)]),
    ...(chips.length ? [`<h3>Expander addresses</h3>${rows(['Chip', 'Address', 'A0', 'A1', 'A2'], chips)}`] : []),
    ...(design && base ? [`<h3>Parts for this board</h3><p class="sub">A start for the schematic, not a finished one.</p>${rows(['Count', 'Part', 'For'], partsOf(design, base).map(p => [p.count, p.part, p.note]))}`,
      ...(chips.length ? [`<h3>Expander connections</h3>${rows(['Chip', 'Pin', 'Name', 'Goes to'], chipNets(pack, base.design!.i2c).map(x => [x.chip, x.pin, x.name, x.to]))}`] : [])] : []),
  ].join('\n');
}
const sections = (j: BoardJob, project: ProjectJob): string[] => project.placed.boards.filter(b => j.boards.includes(b)).map(b => board(j, project, b));
const page = (project: ProjectJob, jobs: BoardJob[]) => document(jobs.length === 1 ? `Wiring sheet ${jobs[0]!.name}` : 'Wiring sheets', project, jobs.flatMap(j => sections(j, project)));

export const target: Target = {
  id: 'wiring-sheet', name: 'Wiring sheet', sheet: true,
  about: 'Every connector, pin by pin: the control, the position, and what the wire needs.',
  task: { title: 'Wire the switches', text: "Which wire goes to which pin, board by board. Print it and take it to the workbench.", order: 2 },
  supports: () => true,
  check: () => [],
  generate: (j, project): GeneratedFile[] => [{ path: `wiring-${j.name}.html`, text: page(project, [j]) }],
  generateShared: (project, ready) => [{ path: 'wiring.html', text: page(project, ready) }],
};
