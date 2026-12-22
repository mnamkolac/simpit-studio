// What each controller has to do: its wired contacts with their values, grouped the way the aircraft pack says.
// The targets turn this into firmware. Nothing here knows a sim's protocol.
import type { AircraftPack, Contact, Control, Slot } from '../generated/aircraft-pack';
import { axesOf, buttonsOf, restButton } from './hid';
import { type Catalog, type Need, type Pin, hostsOf, isMain } from './model';
import { type Placement, type PlacedBoard, isPlaced } from './place';
import { type BoardEntry, type Calibration, type Project, boardEntries, boardIds } from './project';

export type Logic = NonNullable<Control['logic']>[number];
export type Position = Extract<Logic, { mode: 'position' }>;
export type Signal = AircraftPack['signals'][string];

export interface Wired {
  need: Need;
  board: PlacedBoard;
  pins: Pin[];
  /** What the sim gets while this contact is closed; null = nobody knows yet */
  value: number | null;
  cal: Calibration;
}
/** One piece of logic with the contacts that reach this controller. */
export interface Task {
  label: string;
  logic: Logic;
  signal: Signal | undefined;
  wired: Wired[];
  /** Contacts of the same logic without a pin, or on another controller */
  missing: Need[];
  elsewhere: Need[];
  /** Sent when no contact is closed; null = nobody knows yet */
  rest: number | null;
}
/** A contact that Windows sees as a game controller input. An encoder has two buttons: down, up. */
export interface HidInput extends Wired { buttons: number[]; axis: string | null }
/** A button the firmware holds while none of a switch's contacts is closed, so the sim hears about the rest position too */
export interface RestInput { label: string; logic: Position; wired: Wired[]; button: number }
/** One controller: a main board and the expansion boards that share its processor. */
export interface BoardJob {
  id: string;
  name: string;
  slot: Slot;
  project: Project;
  main: PlacedBoard;
  boards: PlacedBoard[];
  entry: BoardEntry;
  link: 'rs485' | 'usb' | 'main';
  /** On the RS-485 bus. Fixed by the slot, so other boards coming or going never change it. */
  address: number;
  tasks: Task[];
  /** Contacts this board reports as a USB game controller */
  asHid: HidInput[];
  rests: RestInput[];
}
export interface ProjectJob { cat: Catalog; project: Project; placed: Placement; jobs: BoardJob[] }

const contactsOf = (l: Logic): string[] => ('contacts' in l ? l.contacts : [l.contact]);
const lightLogic = (c: Contact): Logic => ({ mode: 'output', signal: c.signal!, contact: c.key });

/** A 0/1 switch with one contact rests on the other number. */
function restOf(l: Logic, wired: Wired[], signal: Signal | undefined, project: Project): number | null {
  if (l.mode !== 'position' || l.noContact === 'hold') return null;
  const known = project.restValues?.[l.signal] ?? l.noContact.value;
  if (known !== null) return known;
  const v = l.contacts.length === 1 ? wired[0]?.value ?? null : null;
  return v !== null && signal?.write?.setMax === 1 ? 1 - v : null;
}

export function buildJobs(cat: Catalog, project: Project, placed: Placement): ProjectJob {
  const { aircraft } = cat, slots = aircraft.slots;
  const jobs: BoardJob[] = placed.boards.filter(b => isMain(b.board)).map(main => {
    const slot = aircraft.slot.get(main.slot)!, entry = boardEntries(project, main.slot)[main.nth]!, links = main.board.pack.links ?? {};
    return {
      id: main.id, name: slot.name + (main.nth ? main.nth + 1 : ''), slot, project, main, entry, tasks: [], asHid: [], rests: [],
      boards: placed.boards.filter(b => b.slot === main.slot && hostsOf(cat, boardIds(project, main.slot))[b.nth] === main.nth),
      link: links.rs485 && entry.link !== 'usb' ? entry.link ?? 'rs485' : 'usb',
      address: entry.rs485 ?? slots.indexOf(slot) + 1 + main.nth * slots.length,
    };
  });
  const viaHid = (n: Need, b: PlacedBoard) => b.board.hidOnly || (!!n.hid && b.board.hid);
  const jobOf = (b: PlacedBoard) => jobs.find(j => j.boards.includes(b))!;

  const all: { label: string; logic: Logic }[] = [
    ...aircraft.controls.flatMap(c => (c.logic ?? []).map(logic => ({ label: c.label, logic }))),
    ...(aircraft.pack.lights ?? []).map(c => ({ label: c.label ?? c.key, logic: lightLogic(c) })),
  ];
  for (const { label, logic } of all) {
    const per = new Map<BoardJob, Wired[]>(), missing: Need[] = [], signal = aircraft.pack.signals[logic.signal];
    for (const key of contactsOf(logic)) {
      const need = aircraft.need.get(key)!, r = placed.result.get(key);
      if (!isPlaced(r)) { missing.push(need); continue; }
      if (viaHid(need, r.board)) continue;
      const cal = project.calibration?.[key] ?? {}, job = jobOf(r.board);
      per.set(job, [...(per.get(job) ?? []), { need, board: r.board, pins: r.choice.pins.map(p => r.board.board.pin.get(p)!), value: cal.value ?? need.contact.value ?? null, cal }]);
    }
    for (const [job, wired] of per) {
      const elsewhere = [...per].filter(([j]) => j !== job).flatMap(([, w]) => w.map(x => x.need));
      job.tasks.push({ label, logic, signal, wired, missing, elsewhere, rest: restOf(logic, wired, signal, project) });
    }
  }
  for (const need of aircraft.needs) {
    const r = placed.result.get(need.key);
    if (!isPlaced(r) || !viaHid(need, r.board)) continue;
    const pins = r.choice.pins.map(p => r.board.board.pin.get(p)!), numbers = buttonsOf(r.board.board), axis = need.type === 'an' || need.type === 'ax';
    jobOf(r.board).asHid.push({ need, board: r.board, pins, value: null, cal: project.calibration?.[need.key] ?? {}, buttons: axis ? [] : pins.flatMap(p => numbers.get(p.id) ?? []), axis: axis ? axesOf(r.board).get(pins[0]!.id) ?? null : null });
  }
  // Only a controller with our own firmware can hold a button for "nothing closed".
  for (const j of jobs) if (j.main.board.hidOnly && j.main.board.pack.mcu) for (const { label, logic } of all) {
    if (logic.mode !== 'position' || logic.noContact === 'hold') continue;
    const wired = logic.contacts.flatMap(k => j.asHid.filter(h => h.need.key === k)), button = wired[0] ? restButton(wired[0].board.board, wired[0].buttons[0]!) : null;
    if (button !== null) j.rests.push({ label, logic, wired, button });
  }
  return { cat, project, placed, jobs };
}

/** Address of an expander chip: the jumpers this builder set, else what the board pack knows. */
export const chipAddress = (cat: Catalog, project: Project, b: PlacedBoard, chip: string): string | null =>
  boardEntries(project, b.slot)[b.nth]?.chipAddresses?.[chip] ?? cat.board.get(b.board.id)!.pack.chips?.find(c => c.id === chip)?.address ?? null;
