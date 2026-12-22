// One switch, knob or lamp of a cockpit: a short description <-> the full control of an aircraft pack with its contacts,
// logic, signals and drawing. Used by the cockpit maker on the page and by tools/build-cockpits.mjs. Imports only types.
import type { AircraftPack, Contact, Control, Slot } from '../generated/aircraft-pack';

type Pack = AircraftPack;
export type Signals = Pack['signals'];
export type Kind = 'sel' | 'dial' | 'axis' | 'enc' | 'lamp';
export type Symbol = 'tog' | 'rot' | 'push' | 'pull' | 'lever' | 'knob' | 'enc' | 'lamp';
export interface Item {
  id: string;
  /** As written on the panel; | starts a new line */
  label: string;
  kind: Kind;
  draw: Symbol;
  /** Selectors: every position, and which one closes no contact */
  positions?: string[];
  rest?: number;
  /** Selector: every position has a contact, so between two of them the last one counts */
  hold?: boolean;
  /** Selector with detents: a gap between two contacts isn't the rest position */
  detents?: boolean;
  guard?: boolean;
  pull?: boolean;
  red?: boolean;
  color?: string;
  /** Also a joystick button, where the board can be one */
  hid?: boolean;
  /** Dial that dims the light channel of every module */
  lights?: boolean;
  note?: string;
}
export const LIGHTS_NOTE = 'Also dims the light channel of every module, with or without a sim running.';
const EXTRA = [['guard', 'guard open (reed)', 'sw', 'GUARD', 'guard', ['closed', 'open']], ['pull', 'knob pulled or pressed', 'swp', 'PULL', 'pulled', ['in', 'pulled']]] as const;

export const round = (n: number): number => Math.round(n * 10) / 10;
export const plain = (label: string): string => label.replace(/\|/g, ' ');
/** Stay in capitals when a plate text becomes a name */
const ABBR = new Set('APU JFS RWR FCS AOA IFF IFFCC ILS TCN UFC GPS INS HUD ECM FLIR HMD ADF VHF UHF COM NAV WX TX CM AC DC T/O A/A A/G D/L F-ACK L R N X Y'.split(' '));
export const sentence = (label: string): string => { const t = plain(label).split(/([\s,()]+)/).map(w => (ABBR.has(w.toUpperCase()) ? w.toUpperCase() : w.toLowerCase())).join(''); return t.slice(0, 1).toUpperCase() + t.slice(1); };
export const signalOf = (id: string): string => id.toUpperCase();
const restText = (it: Item): string => (it.kind === 'sel' && !it.hold && (it.draw === 'rot' || it.positions!.length > 2) ? `${it.positions![it.rest!]} is no contact.` : '');

export function drawing(it: Item, x: number, y: number): NonNullable<Control['draw']> {
  const lines = it.label.split('|'), labels: [number, number, string, number][] = lines.map((t, i) => [0, -46 + (i - lines.length + 1) * 10, t, 10]), d: Record<string, unknown> = { symbol: it.draw, x: round(x), y: round(y) };
  if (it.draw === 'rot') {
    const n = it.positions!.length, from = n > 4 ? 215 : 190, span = n > 4 ? 250 : 200;
    Object.assign(d, { r: 15, angles: it.positions!.map((p, i) => [round(from - (i * span) / Math.max(1, n - 1)), p]), ptr: from });
    for (const l of labels) l[1] -= 6;
  } else if (it.draw === 'tog') labels.push([0, 30, it.positions!.join(' · '), 8]);
  else if (it.draw === 'lever') Object.assign(d, { top: round(y) - 32, bot: round(y) + 34, knob: it.red ? '#a3201b' : it.id.startsWith('gear') ? '#d7d9d2' : '#1d1d1b' });
  else if (it.draw === 'knob' || it.draw === 'enc') d.r = 13;
  else if (it.draw === 'lamp') d.color = it.color ?? '#ffb21e';
  if (it.guard) d.guard = true;
  if (it.red) d.red = true;
  return { ...d, tag: [round(x), round(y + 48)], labels } as unknown as NonNullable<Control['draw']>;
}

/** Writes the signals it needs into `signals` and returns the control. */
export function makeControl(it: Item, panel: { id: string; name: string }, slot: string, x: number, y: number, signals: Signals): Control {
  const sig = signalOf(it.id), group = panel.name, contacts: Contact[] = [], logic: NonNullable<Control['logic']> = [], used = [sig], key = (i: number) => `${it.id}#${i}`;
  const c = { id: it.id, label: sentence(it.label), panel: panel.id, status: 'wired' as const, signals: used, positions: undefined as string | undefined, note: undefined as string | undefined };
  if (it.kind === 'sel') {
    const positions = it.positions!, rest = it.rest ?? 0, last = positions.length - 1;
    signals[sig] = { kind: 'selector', text: c.label, group, write: { setMax: last }, read: { max: last, positions: [...positions] } };
    if (positions.length > 2 || it.draw === 'tog' || it.draw === 'lever') c.positions = positions.join(' / ');
    positions.forEach((text, value) => { if (it.hold || value !== rest) contacts.push({ key: key(contacts.length), type: 'sw', text, slot, signal: sig, value, ...(it.hid ? { hid: 'prefer', hidText: 'joystick button' } : {}) } as Contact); });
    logic.push({ mode: 'position', signal: sig, contacts: contacts.map(k => k.key), noContact: it.hold ? 'hold' : { value: rest, ...(it.detents ? { afterMs: 1500, onlyFrom: [key(0)] } : {}) } } as never);
    c.note = restText(it) || undefined;
  } else if (it.kind === 'dial' || it.kind === 'axis') {
    signals[sig] = { kind: 'dial', text: c.label, group, write: { setMax: 65535 }, read: { max: 65535 } };
    contacts.push((it.kind === 'axis' ? { key: key(0), type: 'ax', text: 'position', slot, signal: sig, hid: 'prefer', hidText: 'joystick axis' } : { key: key(0), type: 'an', text: 'dial', slot, signal: sig }) as Contact);
    logic.push({ mode: 'analog', signal: sig, contact: key(0) } as never);
    if (it.lights) c.note = LIGHTS_NOTE;
  } else if (it.kind === 'enc') {
    signals[sig] = { kind: 'endless-dial', text: c.label, group, write: { step: true } };
    contacts.push({ key: key(0), type: 'enc', text: 'encoder', slot, signal: sig } as Contact);
    logic.push({ mode: 'encoder', signal: sig, contact: key(0), dec: 'DEC', inc: 'INC' } as never);
  } else {
    signals[sig] = { kind: 'indicator', text: c.label, group, read: { max: 1 } };
    contacts.push({ key: key(0), type: 'led', text: 'lamp', slot, signal: sig } as Contact);
    logic.push({ mode: 'output', signal: sig, contact: key(0) } as never);
  }
  for (const [name, text, type, end, word, positions] of EXTRA) if (it[name]) {
    const s = `${sig}_${end}`, k = key(contacts.length);
    signals[s] = { kind: 'selector', text: `${c.label}, ${word}`, group, write: { setMax: 1 }, read: { max: 1, positions: [...positions] } };
    used.push(s);
    contacts.push({ key: k, type, text, slot, signal: s, value: 1 } as Contact);
    logic.push({ mode: 'position', signal: s, contacts: [k], noContact: { value: 0 } } as never);
  }
  if (it.note) c.note = [c.note, it.note].filter(Boolean).join(' ');
  return { ...Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined)), contacts, logic, draw: drawing(it, x, y) } as unknown as Control;
}

/** The description of a control that makeControl() made */
export function itemOf(c: Control, pack: Pack): Item {
  const sig = c.signals![0]!, l = c.logic![0]!, d = c.draw as unknown as Record<string, any>, first = c.contacts![0]!;
  const it: Item = { id: c.id, label: (d.labels as [number, number, string, number][]).filter(x => x[3] === 10).map(x => x[2]).join('|'), draw: d.symbol, kind: l.mode === 'position' ? 'sel' : l.mode === 'encoder' ? 'enc' : l.mode === 'output' ? 'lamp' : first.type === 'ax' ? 'axis' : 'dial' };
  if (l.mode === 'position') {
    it.positions = [...pack.signals[sig]!.read!.positions!];
    if (l.noContact === 'hold') { it.hold = true; it.rest = 0; } else { it.rest = l.noContact.value ?? 0; if (l.noContact.onlyFrom) it.detents = true; }
    if (first.hid) it.hid = true;
  }
  for (const [name, , , end] of EXTRA) if (c.signals!.includes(`${sig}_${end}`)) it[name] = true;
  if (d.red) it.red = true;
  if (it.kind === 'lamp') it.color = d.color;
  if (pack.lights?.some(x => x.signal === sig)) it.lights = true;
  const own = [restText(it), it.lights ? LIGHTS_NOTE : ''].filter(Boolean).reduce((t, x) => t.replace(x, ''), c.note ?? '').trim();
  if (own) it.note = own;
  return it;
}

/** A light channel for the board of every module, set by the dial that has `lights` */
export const lightsFor = (modules: { slot: string; name: string }[], dimmer: { id: string; label: string } | undefined): NonNullable<Pack['lights']> =>
  (dimmer ? modules.map((m, i) => ({ key: `light#${i}`, type: 'lamp', text: 'PWM', slot: m.slot, label: `Light of the ${m.name.toLowerCase()} module, set by ${plain(dimmer.label)}`, signal: signalOf(dimmer.id) })) : []) as unknown as NonNullable<Pack['lights']>;

const SLOTS: Omit<Slot, 'where'>[] = [{ id: 'L', name: 'LEFT', color: '#d8392d', ink: '#ffffff' }, { id: 'T', name: 'THROTTLE', color: '#7c55d4', ink: '#ffffff' }, { id: 'F', name: 'FRONT', color: '#2c6fdb', ink: '#ffffff' }, { id: 'R', name: 'RIGHT', color: '#16a34a', ink: '#ffffff' }];
export const slotLook = (id: string): Omit<Slot, 'where'> => SLOTS.find(s => s.id === id)!;
export const SLOT_ORDER = SLOTS.map(s => s.id).join('');
export const COCKPIT_SIM: Pack['sim'] = { id: 'simpit', name: 'the sim', link: 'PC program' };
/** The drawings: 2 units are 1 mm, one square of the grid is 20 mm */
export const PER_MM = 2;
