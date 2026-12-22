// DCS-BIOS control reference (one JSON file per aircraft) -> aircraft pack without drawings.
// Only types are imported, so tools/import-aircraft.mjs can run this file as it is.
import type { AircraftPack, Contact, Control, Logic, Panel, Signal, Slot } from '../generated/aircraft-pack';
import type { Imported, Importer } from './types';

interface Input { interface: string; max_value?: number; suggested_step?: number; argument?: string }
interface Output { type: string; max_value?: number; max_length?: number; address?: number; mask?: number; shift_by?: number }
interface Item { identifier: string; category: string; description: string; control_type: string; api_variant?: string; positions?: string[]; inputs: Input[]; outputs: Output[] }

/** From nine positions up, an encoder that steps through them takes two pins instead of eight or more. */
const MANY = 8;
/** Contacts per suggested board: a 56-input board, with some room left */
const PER_BOARD = 48;
const COLORS: [string, string][] = [['#d8392d', '#ffffff'], ['#2f73d9', '#ffffff'], ['#1fa24a', '#ffffff'], ['#e5a50a', '#14140c'], ['#7c55d4', '#ffffff'], ['#0f9aa8', '#ffffff'], ['#d9670f', '#ffffff'], ['#c2408f', '#ffffff'], ['#6b7f2a', '#ffffff'], ['#8a5a3c', '#ffffff']];
const KIND: Record<string, Signal['kind']> = { limited_dial: 'dial', analog_dial: 'endless-dial', variable_step_dial: 'endless-dial', fixed_step_dial: 'endless-dial', discrete_dial: 'endless-dial', led: 'indicator', analog_gauge: 'gauge', display: 'text', action: 'action', radio: 'text', metadata: 'other' };

export const slug = (t: string): string => t.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'x';
/** A, B … Z, AA, AB … : letters only, because a second board adds a number to them. */
export const slotId = (n: number): string => (n >= 26 ? slotId(Math.floor(n / 26) - 1) : '') + String.fromCharCode(65 + (n % 26));
export const slotColor = (n: number): [string, string] => COLORS[n % COLORS.length]!;

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const isItem = (x: unknown): x is Item => isObj(x) && typeof x.identifier === 'string' && typeof x.control_type === 'string' && Array.isArray(x.inputs) && Array.isArray(x.outputs);
const find = (c: Item, name: string) => c.inputs.find(i => i.interface === name);

function signalOf(c: Item): Signal {
  const set = find(c, 'set_state'), vary = find(c, 'variable_step'), actions = c.inputs.filter(i => i.interface === 'action' && i.argument).map(i => i.argument!), out = c.outputs.find(o => o.address !== undefined);
  const write = { ...(set?.max_value ? { setMax: set.max_value } : {}), ...(find(c, 'fixed_step') ? { step: true } : {}), ...(vary ? { relativeStep: vary.suggested_step ?? 3200 } : {}), ...(actions.length ? { actions } : {}), ...(find(c, 'set_string') ? { text: true } : {}) };
  const max = out?.type === 'string' ? out.max_length : out?.max_value;
  return {
    kind: KIND[c.control_type] ?? (c.inputs.length ? 'selector' : 'other'), text: c.description || c.identifier, group: c.category,
    ...(Object.keys(write).length ? { write } : {}),
    ...(out && max ? { read: { max, ...(c.positions ? { positions: c.positions } : {}), native: out.type === 'string' ? { address: out.address!, length: max } : { address: out.address!, mask: out.mask!, shift: out.shift_by ?? 0 } } } : {}),
  } as Signal;
}

/** What a builder has to fit for one control, or null for a gauge or display. */
function controlOf(c: Item, panel: string): Control | null {
  const id = c.identifier, base = { id: id.replace(/[^A-Za-z0-9_-]/g, '_'), label: c.description || id, panel, signals: [id] };
  const set = find(c, 'set_state')?.max_value, step = !!find(c, 'fixed_step'), vary = find(c, 'variable_step'), read = c.outputs.find(o => o.type === 'integer');
  const key = (n: number) => `${base.id}#${n}`;
  const wired = (contacts: Contact[], logic: Logic, more: Partial<Control> = {}): Control => ({ ...base, status: 'wired', ...more, contacts, logic: [logic] });
  const encoder = (dec: string, inc: string, note?: string) => wired([{ key: key(0), type: 'enc', text: 'encoder', signal: id }], { mode: 'encoder', signal: id, contact: key(0), dec, inc }, note ? { note } : {});
  const positions = (max: number, how: 'set' | 'step-until'): Control => {
    const rest = max === 2 ? 1 : 0, name = (v: number) => c.positions?.[v] ?? (max > 1 ? `position ${v}` : /\b(cover|guard)\b/i.test(base.label) ? 'open (reed)' : c.api_variant === 'momentary_last_position' ? 'pressed' : 'position 1');
    const values = Array.from({ length: max + 1 }, (_, v) => v).filter(v => v !== rest);
    return wired(values.map((value, n) => ({ key: key(n), type: 'sw', text: name(value), signal: id, value, valueSource: 'dcs-bios' })),
      { mode: 'position', signal: id, contacts: values.map((_, n) => key(n)), noContact: { value: rest }, ...(how === 'set' ? {} : { send: how }) } as Logic,
      { ...(c.positions ? { positions: c.positions.join(' / ') } : {}), ...(max > 1 ? { note: `${name(rest)[0]!.toUpperCase() + name(rest).slice(1)} is the one without a contact.` } : {}) });
  };
  if (!c.inputs.length) return c.control_type === 'led' && read ? wired([{ key: key(0), type: 'led', text: 'light', signal: id }], { mode: 'output', signal: id, contact: key(0) }) : null;
  if (set === 65535) return wired([{ key: key(0), type: 'an', text: 'pot', signal: id }], { mode: 'analog', signal: id, contact: key(0) });
  if (set && set < MANY) return positions(set, 'set');
  if (step && set) return encoder('DEC', 'INC', `${set + 1} positions. The encoder steps through them.`);
  if (vary) return encoder(`-${vary.suggested_step ?? 3200}`, `+${vary.suggested_step ?? 3200}`);
  if (step && read?.max_value && read.max_value < MANY && !KIND[c.control_type]) return positions(read.max_value, 'step-until');
  if (step) return encoder('DEC', 'INC');
  return { ...base, status: 'no-pin', note: find(c, 'set_string') ? 'Takes a frequency as text, not a switch position.' : 'Only takes the command to toggle. The firmware has no way to send that yet.' };
}

/** Whole panels to boards, in the order of the list. Only a start: panels can be moved on the page. */
function spread(panels: Panel[], controls: Control[]): { slots: Slot[]; of: Map<string, string> } {
  const slots: Slot[] = [], of = new Map<string, string>(), names: string[][] = [];
  let room = 0;
  for (const p of panels) {
    const n = controls.filter(c => c.panel === p.id).reduce((s, c) => s + (c.contacts ?? []).reduce((t, x) => t + (x.type === 'enc' ? 2 : 1), 0), 0);
    if (!n) continue;
    if (n > room || !slots.length) {
      const [color, ink] = slotColor(slots.length);
      slots.push({ id: slotId(slots.length), name: `BOARD ${slots.length + 1}`, color, ink }); names.push([]); room = PER_BOARD;
    }
    room -= n;
    of.set(p.id, slots.at(-1)!.id); names.at(-1)!.push(p.name);
  }
  return { slots: slots.map((s, i) => ({ ...s, where: names[i]!.length > 3 ? `${names[i]!.slice(0, 3).join(', ')} and ${names[i]!.length - 3} more` : names[i]!.join(', ') })), of };
}

export function importControls(json: unknown, module: string, today: string, name = module): Imported | null {
  if (!isObj(json)) return null;
  const groups = Object.values(json).filter(isObj), all = groups.flatMap(g => Object.values(g)), items = all.filter(isItem);
  if (!items.length || items.length < all.length / 2) return null;
  const known = new Map<string, Item>();
  for (const c of items) if (c.control_type !== 'metadata' && !known.has(c.identifier)) known.set(c.identifier, c);
  const list = [...known.values()], panels: Panel[] = [], panelOf = new Map<string, string>();
  for (const c of list) if (!panelOf.has(c.category)) {
    let id = slug(c.category);
    for (let i = 2; panels.some(p => p.id === id); i++) id = `${slug(c.category)}-${i}`;
    panelOf.set(c.category, id); panels.push({ id, name: c.category.trim() || 'Other' });
  }
  const controls = list.flatMap(c => controlOf(c, panelOf.get(c.category)!) ?? []), shown = panels.filter(p => controls.some(c => c.panel === p.id));
  if (!controls.some(c => c.contacts)) throw new Error('has no controls a board could work');
  const { slots, of } = spread(shown, controls);
  for (const c of controls) for (const x of c.contacts ?? []) x.slot = of.get(c.panel)!;
  const gauges = list.filter(c => !c.inputs.length && c.control_type !== 'led').length, stuck = controls.filter(c => c.status === 'no-pin').length;
  const notes = [`${gauges} gauges and displays are left out: they need motors or screens, not pins.`, ...(stuck ? [`${stuck} controls have no way to be wired yet; they are listed under Not wired.`] : [])];
  const pack: AircraftPack = {
    format: 'simpit-aircraft-pack', version: 1, id: slug(module), name, title: `${name} panel I/O map`,
    sim: { id: 'dcs', name: 'DCS', link: 'DCS-BIOS', inputNames: { button: 'JOY_BTN{n}', axes: { X: 'JOY_X', Y: 'JOY_Y', Z: 'JOY_Z', Rx: 'JOY_RX', Ry: 'JOY_RY', Rz: 'JOY_RZ', Slider: 'JOY_SLIDER1', Dial: 'JOY_SLIDER2' } } },
    source: { kind: 'dcs-bios-json', module, imported: today },
    texts: {
      intro: `Made from the DCS-BIOS control list, without drawings. ${notes[0]}`,
      unwired: 'Controls of this aircraft that no pin can work.',
      rules: [
        '**The rest position has no contact.** With two positions that is position 0, with three the middle one, with more position 0. Any other position can be the resting one too: leave its contact away and move the wire.',
        '**Position numbers are the ones DCS uses.** Where the list has no names for them, move the switch in the cockpit and read the number in the DCS-BIOS Hub.',
        `**Selectors with more than ${MANY} positions are encoders**, stepping one position per detent.`,
        '**Covers and guards get a reed switch.**',
        '**Panels are spread over boards in list order.** That is only a start: move them under Boards.',
      ],
      sources: `Source: DCS-BIOS control list ${module}.json, imported ${today}.`,
    },
    signals: Object.fromEntries(list.map(c => [c.identifier, signalOf(c)])), panels: shown, slots, controls,
  };
  return { pack, notes };
}

export const importer: Importer = {
  id: 'dcs-bios',
  help: 'DCS-BIOS keeps one list per aircraft in Saved Games\\DCS\\Scripts\\DCS-BIOS\\doc\\json, for example FA-18C_hornet.json.',
  read: (json, fileName, today) => importControls(json, fileName.replace(/\.json$/i, '').replace(/ \(\d+\)$/, ''), today),
};
