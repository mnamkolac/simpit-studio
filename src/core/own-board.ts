// A bought board the app doesn't know: a short form -> an ordinary board pack, so placement, tables and sheets work with it.
// No firmware comes out of this: the board already has its own.
import type { BoardPack } from '../generated/board-pack';
import type { OwnBoard } from '../generated/own-board';

export type { OwnBoard };
type Pin = BoardPack['pins'][number];
type Caps = Pin['caps'];
export type PinField = 'inputs' | 'encoders' | 'analog' | 'leds' | 'pwm';
export const MOST = 256;
const PREFIX: Record<PinField, string> = { inputs: 'IN', encoders: 'ENC', analog: 'AX', leds: 'LED', pwm: 'PWM' };
const WINDOWS_AXES = ['X', 'Y', 'Z', 'Rx', 'Ry', 'Rz', 'Slider', 'Dial'];

/** "32" -> IN1 to IN32 · "D2-D13, A0" -> those names. A problem comes back as text. */
export function pinNames(text: string, field: PinField): { names: string[]; problem: string } {
  const t = text.trim(), bad = (problem: string) => ({ names: [], problem });
  if (!t) return { names: [], problem: '' };
  if (/^\d+$/.test(t)) return Number(t) > MOST ? bad(`${t} are more than ${MOST}.`) : { names: Array.from({ length: Number(t) }, (_, i) => `${PREFIX[field]}${i + 1}`), problem: '' };
  const names: string[] = [];
  for (const part of t.replace(/\s*[-–]\s*/g, '-').split(/[,;\s]+/).filter(Boolean)) {
    const m = /^([A-Za-z_]*)(\d+)-([A-Za-z_]*)(\d+)$/.exec(part);
    if (m) {
      const [, a, from, b, to] = m as unknown as [string, string, string, string, string];
      if ((b && b !== a) || Number(to) < Number(from)) return bad(`"${part}" is not a range such as D2-D13.`);
      if (Number(to) - Number(from) >= MOST) return bad(`"${part}" are more than ${MOST}.`);
      for (let n = Number(from); n <= Number(to); n++) names.push(a + n);
    } else if (/^[A-Za-z0-9_.]+$/.test(part)) names.push(part);
    else return bad(`"${part}" is neither a number of pins nor a pin name.`);
  }
  const twice = names.find((n, i) => names.indexOf(n) !== i);
  return twice ? bad(`${twice} is listed twice.`) : { names, problem: '' };
}
export const FIELDS: { id: PinField; name: string; hint: string }[] = [
  { id: 'inputs', name: 'Switch inputs', hint: '32 or D2-D13' }, { id: 'encoders', name: 'Encoder plugs', hint: '0' }, { id: 'analog', name: 'Analog inputs', hint: '8 or A0-A7' },
  { id: 'leds', name: 'LED outputs, on/off', hint: '0' }, { id: 'pwm', name: 'Dimmed outputs (PWM)', hint: '0' },
];
export const newOwnBoard = (link: OwnBoard['link']): OwnBoard =>
  ({ id: 'board-1', name: link === 'joystick' ? 'My joystick board' : 'My other board', link, volts: '5 V', inputs: link === 'joystick' ? '32' : '16', encoders: '0', analog: link === 'joystick' ? '8' : '0', leds: '0', pwm: '0' });

/** What is wrong with the form, in plain words */
export function ownBoardProblems(b: OwnBoard): string[] {
  const out = FIELDS.flatMap(f => { const { problem } = pinNames(b[f.id], f.id); return problem ? [`${f.name}: ${problem}`] : []; });
  const n = (f: PinField) => pinNames(b[f], f).names.length;
  if (b.link === 'joystick') {
    if (n('leds') + n('pwm')) out.push('A game controller gets nothing back from the sim, so its outputs stay out of the map.');
    if (n('analog') > WINDOWS_AXES.length) out.push(`Windows knows ${WINDOWS_AXES.length} axes per game controller; the others stay out of the map.`);
    if (n('inputs') + 2 * n('encoders') > 128) out.push('A game controller has at most 128 buttons; the others stay out of the map.');
  }
  if (!pinsOf(b).length) out.push('Give it at least one input or output.');
  return out;
}

function pinsOf(b: OwnBoard): Pin[] {
  const joy = b.link === 'joystick', low = b.volts === '3.3 V' || b.volts === '5 V', pins = new Map<string, Pin>();
  let button = 0;
  const add = (id: string, group: string, caps: Caps, text: string, at: Pin['at'], short = id) => {
    const had = pins.get(id); // one pin may do several jobs
    if (had) had.caps = [...new Set([...had.caps, ...caps])] as Caps; else pins.set(id, { id, group, text, short, caps, at });
  };
  const next = (id: string): Pin['at'] => (joy ? { on: 'hid', button: ++button } : { on: 'other', name: id });
  for (const id of pinNames(b.inputs, 'inputs').names) { if (joy && button >= 128) break; const at = next(id); add(id, 'in', low ? ['sw', 'swp'] : ['sw'], joy ? `input ${id} · button ${button}` : `input ${id}`, at, joy ? `BTN${button}` : id); }
  for (const id of pinNames(b.encoders, 'encoders').names) for (const line of ['A', 'B']) { if (joy && button >= 128) break; const at = next(id + line); add(id + line, 'enc', ['enc'], joy ? `encoder ${id}, line ${line} · button ${button}` : `encoder ${id}, line ${line}`, at, joy ? `BTN${button}` : id + line); }
  pinNames(b.analog, 'analog').names.slice(0, joy ? WINDOWS_AXES.length : MOST).forEach((id, i) => add(id, 'ax', ['an'], joy ? `analog ${id} · axis ${WINDOWS_AXES[i]}` : `analog ${id}`, joy ? { on: 'hid', axis: WINDOWS_AXES[i]! } : { on: 'other', name: id }, joy ? WINDOWS_AXES[i] : id));
  if (!joy) {
    for (const id of pinNames(b.leds, 'leds').names) add(id, 'led', ['led'], `output ${id}`, { on: 'other', name: id });
    for (const id of pinNames(b.pwm, 'pwm').names) add(id, 'pwm', ['pwm', 'lamp'], `dimmed output ${id}`, { on: 'other', name: id });
  }
  return [...pins.values()];
}
const GROUPS: [string, string][] = [['in', 'Switch inputs'], ['enc', 'Encoder plugs'], ['ax', 'Analog inputs'], ['led', 'LED outputs'], ['pwm', 'Dimmed outputs']];

/** Null while the form describes no pin at all */
export function ownBoardPack(b: OwnBoard): BoardPack | null {
  const pins = pinsOf(b), joy = b.link === 'joystick';
  if (!pins.length) return null;
  const has = new Set(pins.map(p => p.id)), inputs = pinNames(b.inputs, 'inputs').names.filter(x => has.has(x)), plugs = pinNames(b.encoders, 'encoders').names.filter(x => has.has(x + 'B'));
  const pairs = [...plugs.map(x => [x + 'A', x + 'B']), ...(b.encoderPairs ? inputs.flatMap((x, i) => (i % 2 ? [[inputs[i - 1]!, x]] : [])) : [])];
  const groups = GROUPS.filter(([id]) => pins.some(p => p.group === id));
  const blocks = groups.flatMap(([id, title]) => { const mine = pins.filter(p => p.group === id); return Array.from({ length: Math.ceil(mine.length / 16) }, (_, i) => ({ title: i ? `${title} (${i + 1})` : title, sub: b.volts, rows: mine.slice(i * 16, i * 16 + 16).map(p => ({ pin: p.id })) })); });
  return {
    format: 'simpit-board-pack', version: 1, id: b.id, order: 0, label: b.name, short: b.name, role: 'main', desc: `${b.name}, a board of your own`, volts: b.volts,
    link: joy ? 'USB: game controller' : 'Through the program of its maker', targets: joy ? ['bindings-sheet'] : [], links: joy ? { usbHid: true } : {},
    note: joy ? 'As you described it. Check the pin and button numbers against the board and the joystick test page of Windows.' : "As you described it. The app places and prints the wiring; the firmware is the maker's.",
    runs: ['^[A-Za-z_]*\\d+$'], groups: groups.map(([id, name]) => ({ id, name, collapse: true })) as BoardPack['groups'], pins: pins as BoardPack['pins'], pairs: pairs as [string, string][], diagram: { kind: 'blocks', blocks } as BoardPack['diagram'],
  };
}
