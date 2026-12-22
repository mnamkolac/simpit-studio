// What every Arduino sketch shares: names in the IDE, where a contact is wired, tables in flash, and the game controller part.
// The C++ behind the tables is in firmware/simpit_io.h and firmware/simpit_joystick.h.
import io from '../../firmware/simpit_io.h?raw';
import joystickSupport from '../../firmware/simpit_joystick.h?raw';
import versions from '../../firmware/versions.json';
import { AXES, MAX_BUTTONS, buttonCount } from '../core/hid';
import { type BoardJob, type ProjectJob, type Wired, chipAddress } from '../core/jobs';
import type { PlacedBoard } from '../core/place';
import type { GeneratedFile, Problem } from './types';

export const CORE = versions.core;
export const DCS_LIB = `DCS-BIOS ${versions.libraries['DCS-BIOS']}`;
export const JOY_LIB = `ArduinoJoystickLibrary ${versions.fromGitHub.Joystick.version}`;
export const JOY_HOW = `${JOY_LIB} by Matthew Heironimus, from github.com/${versions.fromGitHub.Joystick.repo} (Sketch > Include Library > Add .ZIP Library). The library called "Joystick" in the Library Manager is a different one.`;
/** What the Arduino IDE calls each board */
const IDE: Record<string, string> = { 'arduino:avr:leonardo': 'Arduino Leonardo', 'arduino:avr:nano': 'Arduino Nano', 'arduino:avr:uno': 'Arduino Uno', 'arduino:avr:mega': 'Arduino Mega or Mega 2560' };
export const ideName = (j: BoardJob): string => IDE[j.main.board.pack.mcu?.fqbn ?? ''] ?? '?';
export const chipOf = (j: BoardJob): string => j.main.board.pack.mcu?.chip ?? '';
// Analog names of digital pins (core 1.8.8, variants/leonardo/pins_arduino.h). analogRead(4) would read A4, not D4.
const ANALOG: Record<string, string> = { D4: 'A6', D6: 'A7', D8: 'A8', D9: 'A9', D10: 'A10', D12: 'A11' };

export const sketchName = (j: BoardJob): string => j.name.replace(/[^A-Za-z0-9_]/g, '_');
export const digital = (pin: string): string => pin.replace(/^D/, '');
export const tagOf = (w: Wired): string => `${w.board.id}·${w.pins.map(p => p.id).join('+')}`;
export const mcuPin = (w: Wired): string => { const at = w.pins[0]!.at; if (at.on !== 'mcu') throw new Error(`${tagOf(w)} is no controller pin`); return at.pin; };
export const analogPin = (w: Wired): string => ANALOG[mcuPin(w)] ?? mcuPin(w);
const chipName = (j: BoardJob, b: PlacedBoard, chip: string) => (b === j.main ? chip : `${b.id}_${chip}`);
/** Where a contact or lamp is, as the tables write it */
export const placeOf = (j: BoardJob, w: Wired): string => { const at = w.pins[0]!.at; return at.on === 'chip' ? `${chipName(j, w.board, at.chip)} + ${at.bit}` : `PIN + ${digital(mcuPin(w))}`; };
export const pairOf = (w: Wired): [string, string] => { const at = w.pins[0]!.at; return at.on === 'mcu-pair' ? [digital(at.a), digital(at.b)] : w.pins.map(p => digital((p.at as { pin: string }).pin)) as [string, string]; };
export const rangeOf = (w: Wired): string => { const lo = w.cal.min ?? 0, hi = w.cal.max ?? 1023; return w.cal.reverse ? `${hi}, ${lo}` : `${lo}, ${hi}`; };
/** Which contacts of a selector may lead to "no contact": ANY, or one bit per contact */
export const fromBits = (keys: string[], onlyFrom?: string[]): string => (onlyFrom ? '0b' + keys.map(k => (onlyFrom.includes(k) ? '1' : '0')).reverse().join('') : 'ANY');

export interface Row { code: string; note: string }
export const table = (type: string, name: string, rows: Row[]): string => {
  const w = Math.min(64, Math.max(...rows.map(r => r.code.length)));
  return `const ${type} ${name}[] PROGMEM = {\n${rows.map(r => `  ${(r.code + ',').padEnd(w + 1)} // ${r.note}`).join('\n')}\n};\n`;
};
export const contactRow = (j: BoardJob, w: Wired, value: number): Row => ({ code: `{ ${placeOf(j, w)}, ${value} }`, note: `${tagOf(w)} ${w.need.label}: ${w.need.text}` });

export function header(j: BoardJob, { cat }: ProjectJob, libs: string[], note = j.main.board.pack.usbNote): string[] {
  const { pack } = cat.aircraft;
  return [
    `// ${j.name}: ${j.boards.map(b => b.board.pack.short).join(' + ')}, slot ${j.id}, for the ${pack.name} in ${pack.sim.name}.`,
    '// Made by SimPit I/O Studio. Change pins and values in the app and generate again, so the map and the sketch stay the same.',
    `// Arduino IDE: board "${ideName(j)}"${libs.length ? `, ${libs.length > 1 ? 'libraries' : 'library'} ${libs.join(' and ')}` : ', no library needed'}.`,
    ...(note ? [`// Before flashing: ${note}`] : []), '',
  ];
}
export const hasChips = (j: BoardJob): boolean => j.boards.some(b => b.board.pack.chips?.length);
export function chipTable(j: BoardJob, { cat, project }: ProjectJob): string[] {
  const chips = j.boards.flatMap(b => (b.board.pack.chips ?? []).map(c => ({ b, c })));
  if (!chips.length) return [];
  return ['// Expanders: address, inputs A and B, pull-ups A and B, what a closed switch reads', `enum { ${chips.map(({ b, c }, i) => `${chipName(j, b, c.id)} = ${i * 16}`).join(', ')} };`,
    table('Chip', 'chips', chips.map(({ b, c }) => {
      const [ia, ib] = c.iodir ?? ['0x7F', '0x7F'], [pa, pb] = c.pullups ?? (c.closedReads === 0 ? [ia, ib] : ['0x00', '0x00']); // to ground: a pull-up never hurts
      return { code: `{ ${chipAddress(cat, project, b, c.id)}, ${ia}, ${ib}, ${pa}, ${pb}, ${c.closedReads} }`, note: `${b.board.pack.short} ${c.id}` };
    }))];
}

// ------------------------------------------------------------------ checks that don't depend on the sim
export const problemList = () => {
  const list: Problem[] = [], add = (level: Problem['level']) => (text: string, key?: string) => { if (!list.some(p => p.text === text)) list.push({ level, text, ...(key ? { key } : {}) }); };
  return { list, error: add('error'), warn: add('warning') };
};
export function checkWiring(j: BoardJob, { cat, project }: ProjectJob, wired: Wired[], { error }: ReturnType<typeof problemList>): void {
  const addresses = new Map<string, string>();
  for (const b of j.boards) {
    const { chips = [], short, addressSets } = b.board.pack, unknown = chips.filter(c => !chipAddress(cat, project, b, c.id)).map(c => c.id);
    if (unknown.length) error(addressSets ? `${short}: choose how its address jumpers are set.` : `${short}: the I²C address of ${unknown.join(', ')} is not known yet. Add it to packs/boards/${b.board.id}.json.`);
    if (chips.some(c => c.closedReads === null)) error(`${short}: not known yet whether a closed switch reads 0 or 1. Add it to packs/boards/${b.board.id}.json.`);
    for (const c of chips) {
      const a = chipAddress(cat, project, b, c.id), who = `${short} ${c.id}`;
      if (a && addresses.has(a)) error(`${who} and ${addresses.get(a)} both have I²C address ${a}. Change ${b.board.own ? 'it in the designer' : 'the jumpers on one board'}.`);
      if (a) addresses.set(a, who);
    }
  }
  if (j.boards.flatMap(b => b.board.pack.chips ?? []).length > 8) error('More than 8 expanders on one controller: they have only 8 addresses.');
  for (const w of wired) {
    const other = cat.aircraft.need.get(w.pins.flatMap(p => w.board.used.get(p.id) ?? []).find(k => k !== w.need.key) ?? '');
    if (other) error(`${w.need.label} shares pin ${tagOf(w)} with ${other.label}.`, w.need.key);
    if ((w.cal.min ?? 0) >= (w.cal.max ?? 1023)) error(`${w.need.label}: the lowest reading must be below the highest.`, w.need.key);
  }
}

// ------------------------------------------------------------------ game controller part
export function checkJoystick(j: BoardJob, { error, warn }: ReturnType<typeof problemList>): void {
  for (const h of j.asHid) {
    if (h.buttons.some(n => n > MAX_BUTTONS)) error(`${h.need.label}: a game controller has at most ${MAX_BUTTONS} buttons, and this pin would be number ${Math.max(...h.buttons)}.`, h.need.key);
    if (!h.buttons.length && !h.axis) error(`${h.need.label}: all ${AXES.length} axes of the game controller are taken.`, h.need.key);
  }
  if (j.asHid.some(h => h.buttons.some(n => n > 32))) warn('Buttons above 32 work in the sim, but the joystick test page of Windows doesn\'t show them.');
}
/** The lines a sketch needs to be a game controller. `contacts` is the sketch's own table; button contacts join it. */
export function joystickPart(j: BoardJob, contacts: Row[]): { tables: string[]; setup: string[]; early: string[]; loop: string[] } | null {
  if (!j.asHid.length) return null;
  const buttons: Row[] = [], axes: Row[] = [], encoders: Row[] = [], done = new Set<string>();
  for (const r of j.rests) {
    const rule = r.logic.noContact as { onlyFrom?: string[]; afterMs?: number }, at = contacts.length;
    contacts.push(...r.wired.map(w => contactRow(j, w, j.asHid.find(h => h.need.key === w.need.key)!.buttons[0]!)));
    for (const w of r.wired) done.add(w.need.key);
    buttons.push({ code: `{ NULL, ${at}, ${r.wired.length}, ${r.button}, ${rule.afterMs ?? 50}, ${fromBits(r.wired.map(w => w.need.key), rule.onlyFrom)} }`, note: `${r.label}, button ${r.button} while no contact is closed` });
  }
  for (const h of j.asHid) {
    const note = `${tagOf(h)} ${h.need.label}: ${h.need.text}`;
    if (h.axis) axes.push({ code: `{ ${analogPin(h)}, ${rangeOf(h)}, AXIS_${h.axis.toUpperCase()} }`, note });
    else if (h.need.type === 'enc') {
      const [a, b] = pairOf(h), [less, more] = h.cal.reverse ? [h.buttons[1], h.buttons[0]] : h.buttons;
      encoders.push({ code: `{ ${a}, ${b}, ${h.cal.stepsPerDetent ?? 4}, ${less}, ${more} }`, note });
    } else if (!done.has(h.need.key)) {
      buttons.push({ code: `{ NULL, ${contacts.length}, 1, 0, SIMPIT_BUTTON_MS, ANY }`, note: `${note}, button ${h.buttons[0]}` });
      contacts.push(contactRow(j, h, h.buttons[0]!));
    }
  }
  // As many buttons as the board could ever have, so the sim keeps seeing the same device when a switch is added.
  const count = Math.min(MAX_BUTTONS, buttonCount(j.main.board) * (j.main.board.hidOnly ? 2 : 1)), used = new Set(j.asHid.map(h => h.axis));
  return {
    tables: [
      ...(buttons.length ? ['// Joystick buttons: -, first contact, how many, button at rest, after ms, from which contacts', table('Switch', 'buttons', buttons) + `SwitchState buttonsState[${buttons.length}];\n`] : []),
      ...(axes.length ? ['// Joystick axes: pin, reading at 0, reading at full, axis', table('Axis', 'axes', axes) + `AxisState axesState[${axes.length}];\n`] : []),
      ...(encoders.length ? ['// Encoders as buttons: pin A, pin B, signal changes per detent, button down, button up', table('ButtonEncoder', 'buttonEncoders', encoders) + `ButtonEncoderState buttonEncodersState[${encoders.length}];\n`] : []),
      `// ${count} buttons, no hat; axes ${AXES.join(', ')}`,
      `Joystick_ stick(JOYSTICK_DEFAULT_REPORT_ID, JOYSTICK_TYPE_JOYSTICK, ${count}, 0, ${AXES.map(a => used.has(a)).join(', ')}, false, false, false, false, false);`, '',
    ],
    setup: [...(buttons.length ? ['  start(buttonsState);'] : []), ...(axes.length ? ['  start(axesState);'] : []), ...(encoders.length ? ['  startButtonEncoders(buttonEncoders, buttonEncodersState);'] : []), '  startJoystick(stick);'],
    early: encoders.length ? ['  pollButtonEncoders(stick, buttonEncoders, buttonEncodersState);'] : [],
    loop: [...(buttons.length ? ['  pollButtons(stick, buttons, contacts, buttonsState);'] : []), ...(axes.length ? ['  pollAxes(stick, axes, axesState);'] : []), ...(encoders.length ? ['  pollButtonEncoders(stick, buttonEncoders, buttonEncodersState);'] : []), '  sendJoystick(stick);'],
  };
}
export const CONTACTS_HEAD = '// Contacts: where, and the value while closed (what the sim gets, or a joystick button number)';
export const supportFiles = (j: BoardJob): GeneratedFile[] => {
  const dir = sketchName(j);
  return [{ path: `${dir}/simpit_io.h`, text: io }, ...(j.asHid.length ? [{ path: `${dir}/simpit_joystick.h`, text: joystickSupport }] : [])];
};
