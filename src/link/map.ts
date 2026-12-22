// The link map: which input number of which board is which switch, and what the cockpit makes of it. The app writes it next to
// the universal firmware (simpit-link.json), the PC program reads it. It holds everything the program needs besides a profile.
import type { AircraftPack } from '../generated/aircraft-pack';
import type { BoardJob, Position, ProjectJob, Task, Wired } from '../core/jobs';

export type Role = 'usb' | 'main' | 'sub';
export interface LinkBoard { address: number; name: string; role: Role; number: number; inputs: string[]; dials: string[]; turns: string[]; outs: string[] }
/** A switch with positions. `rest`: value with no contact closed, null = not known yet; `hold`: then the last position stays. */
export interface LinkSelector { signal: string; label: string; contacts: { key: string; text: string; value: number | null }[]; rest: number | null; hold?: true; afterMs: number; onlyFrom?: string[]; max: number; seek?: true; alternate?: string }
export interface LinkDial { signal: string; label: string; key: string; /** The gauge a trim has to match */ readback?: string }
export interface LinkTurn { signal: string; label: string; key: string; dec: string; inc: string }
export interface LinkNone { signal: string; label: string; contacts: string[]; afterMs: number }
/** `follows`: the input on the same signal; `by`: who passes it on */
export interface LinkOut { signal: string; label: string; key: string; max: number; follows?: { key: string; when: 'dial' | 'closed' | 'opened'; by: 'board' | 'pc' } }
export interface LinkMap {
  format: 'simpit-link-map';
  version: 1;
  cockpit: string;
  /** The cockpit it was copied from: its profiles work too */
  from?: string;
  name: string;
  /** Sim the signals belong to; "simpit" = signals of the cockpit's own, a profile translates them */
  sim: string;
  boards: LinkBoard[];
  selectors: LinkSelector[];
  dials: LinkDial[];
  turns: LinkTurn[];
  nones: LinkNone[];
  outs: LinkOut[];
  signals: AircraftPack['signals'];
}

/** Chips the firmware runs on, and whether they can speak to the PC and the bus at once */
export const LINK_CHIPS: Record<string, { main: boolean }> = { ATmega32U4: { main: true }, ATmega2560: { main: true }, ATmega328P: { main: false } };
const chipOf = (j: BoardJob) => LINK_CHIPS[j.main.board.pack.mcu?.chip ?? ''];
export const canLink = (j: BoardJob): boolean => j.main.board.pack.targets.includes('simpit-link') && !j.main.board.hidOnly;
export const canBeMain = (j: BoardJob): boolean => !!(j.main.board.pack.links?.rs485 && j.main.board.pack.links.usbSerial && chipOf(j)?.main);

/** Who does what. Without a choice, one board on the bus becomes the main board: a Mega if there is one, else the first that can. */
export function rolesOf(project: ProjectJob): Map<BoardJob, Role> {
  const boards = project.jobs.filter(canLink), bus = boards.filter(j => j.link !== 'usb'), alone = bus.length === 1 && !!bus[0]!.main.board.pack.links?.usbSerial;
  const able = bus.filter(canBeMain), main = bus.find(j => j.link === 'main') ?? able.find(j => j.main.board.pack.mcu!.chip === 'ATmega2560') ?? able[0];
  return new Map(boards.map(j => [j, j.link === 'usb' || alone ? 'usb' : j === main ? 'main' : 'sub']));
}

// ------------------------------------------------------------------ inputs and outputs of one board, in the order of its tables
export interface Io { inputs: Wired[]; dials: Wired[]; turns: Wired[]; outs: Wired[] }
export function ioOf(j: BoardJob): Io {
  const of = (...modes: Task['logic']['mode'][]) => [...new Map(j.tasks.filter(t => modes.includes(t.logic.mode)).flatMap(t => t.wired.map(w => [w.need.key, w] as const))).values()];
  return { inputs: of('position', 'press-when-none'), dials: of('analog', 'follow'), turns: of('encoder'), outs: of('output') };
}
const isPosition = (t: Task): t is Task & { logic: Position } => t.logic.mode === 'position';
/** The dial or two-position switch on the same signal as an output */
export function sourceOf(project: ProjectJob, signal: string): { job: BoardJob; wired: Wired; when: 'dial' | 'closed' | 'opened' } | null {
  for (const job of project.jobs.filter(canLink)) for (const t of job.tasks) if (t.logic.signal === signal) {
    const w = t.wired[0]!;
    if (t.logic.mode === 'analog') return { job, wired: w, when: 'dial' };
    if (isPosition(t) && t.logic.contacts.length === 1 && w.value !== null && t.rest !== null && !w.value !== !t.rest) return { job, wired: w, when: w.value ? 'closed' : 'opened' };
  }
  return null;
}
/** Boards pass a value on themselves when they are the same board or share a bus. */
export const boardsShare = (roles: Map<BoardJob, Role>, a: BoardJob, b: BoardJob): boolean => a === b || (roles.get(a) !== 'usb' && roles.get(b) !== 'usb');

/** `numbers`: the map number of each board's firmware */
export function linkMap(project: ProjectJob, ready: BoardJob[], numbers: Map<BoardJob, number>): LinkMap {
  const { pack } = project.cat.aircraft, roles = rolesOf(project), tasks = ready.flatMap(j => j.tasks), logics = new Map<Task['logic'], Task[]>();
  for (const t of tasks) logics.set(t.logic, [...(logics.get(t.logic) ?? []), t]); // a switch may be spread over boards
  const map: LinkMap = {
    format: 'simpit-link-map', version: 1, cockpit: pack.id, ...(pack.source?.from ? { from: pack.source.from } : {}), name: pack.name, sim: pack.sim.id,
    boards: ready.map(j => { const io = ioOf(j), keys = (l: Wired[]) => l.map(w => w.need.key); return { address: j.address, name: j.name, role: roles.get(j)!, number: numbers.get(j)!, inputs: keys(io.inputs), dials: keys(io.dials), turns: keys(io.turns), outs: keys(io.outs) }; }),
    selectors: [], dials: [], turns: [], nones: [], outs: [], signals: {},
  };
  const keep = (id: string | undefined) => { const s = id && pack.signals[id]; if (s) map.signals[id] = s; };
  for (const [l, parts] of logics) {
    const { label, signal: s } = parts[0]!, wired = parts.flatMap(t => t.wired), signal = l.signal, base = { signal, label };
    keep(signal);
    if (l.mode === 'position') {
      const rule = l.noContact === 'hold' ? null : l.noContact, order = l.contacts as string[];
      wired.sort((a, b) => order.indexOf(a.need.key) - order.indexOf(b.need.key));
      map.selectors.push({
        ...base, contacts: wired.map(w => ({ key: w.need.key, text: w.need.text, value: w.value })), rest: parts.find(t => t.rest !== null)?.rest ?? null, ...(rule ? {} : { hold: true as const }), afterMs: rule?.afterMs ?? 50,
        ...(rule?.onlyFrom ? { onlyFrom: rule.onlyFrom } : {}), max: s?.write?.setMax ?? s?.read?.max ?? Math.max(1, ...wired.map(w => w.value ?? 0)), ...(l.send === 'step-until' ? { seek: true as const } : {}), ...(l.alternate ? { alternate: l.alternate } : {}),
      });
      keep(l.alternate);
    } else if (l.mode === 'press-when-none') map.nones.push({ ...base, contacts: wired.map(w => w.need.key), afterMs: l.afterMs ?? 50 });
    else if (l.mode === 'analog') map.dials.push({ ...base, key: l.contact });
    else if (l.mode === 'follow') { map.dials.push({ ...base, key: l.contact, readback: l.readback }); keep(l.readback); }
    else if (l.mode === 'encoder') map.turns.push({ ...base, key: l.contact, dec: l.dec, inc: l.inc });
    else {
      const from = sourceOf(project, signal), job = ready.find(j => j.tasks.includes(parts[0]!))!;
      map.outs.push({ ...base, key: l.contact, max: s?.read?.max ?? 1, ...(from && ready.includes(from.job) ? { follows: { key: from.wired.need.key, when: from.when, by: boardsShare(roles, from.job, job) ? 'board' as const : 'pc' as const } } : {}) });
    }
  }
  return map;
}
