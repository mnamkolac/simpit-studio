// DCS-BIOS sketches for ATmega32U4, 328P and 2560 boards, and the RS-485 master that links boards on the bus to the PC.
// A sketch is tables only; firmware/simpit.h does the work and goes into every folder. A board that is a game controller
// too gets both in one sketch, because a chip holds only one.
import support from '../../../firmware/simpit.h?raw';
import type { BoardJob, ProjectJob, Task, Wired } from '../../core/jobs';
import { CONTACTS_HEAD, CORE, DCS_LIB as LIB, JOY_HOW, JOY_LIB, type Row, analogPin, checkJoystick, checkWiring, chipOf, chipTable, contactRow, digital, fromBits, hasChips, header, ideName, joystickPart, mcuPin, pairOf, placeOf, problemList, rangeOf, sketchName, supportFiles, table, tagOf } from '../arduino';
import type { GeneratedFile, Problem, Target } from '../types';

/** Chips these sketches run on. Those without USB of their own talk through UART 0, which the library drives by interrupt. */
const CHIPS: Record<string, { usb: string; rs485: boolean }> = { ATmega32U4: { usb: 'DCSBIOS_DEFAULT_SERIAL', rs485: true }, ATmega328P: { usb: 'DCSBIOS_IRQ_SERIAL', rs485: true }, ATmega2560: { usb: 'DCSBIOS_IRQ_SERIAL', rs485: false } };
const MASTER = 'RS485_MASTER';
// A message must fit the library's 64-byte buffer (name, space, value, line end) and the name simpit.h's 48.
const MAX_NAME = 47;
const MAX_CONTACTS = 16;
interface Native { address: number; mask: number; shift: number }
const nativeOf = (s: { read?: { native?: unknown } } | undefined): Native | null => (s?.read?.native as Native | undefined) ?? null;
const hex = (n: number, w = 4) => '0x' + n.toString(16).toUpperCase().padStart(w, '0');

// ------------------------------------------------------------------ checks
/** A number nobody knows yet keeps its whole switch out of the sketch: half a switch would send a wrong position. */
const unknown = (t: Task): boolean => t.logic.mode === 'position' && (t.wired.some(w => w.value === null) || (t.rest === null && t.logic.noContact !== 'hold'));

function check(job: BoardJob, project: ProjectJob): Problem[] {
  const p = problemList(), { error, warn } = p, { cat } = project, chip = CHIPS[chipOf(job)];
  if (!chip) error(`This target writes sketches for ${Object.keys(CHIPS).join(', ')} only.`);
  else if (job.link === 'rs485' && !chip.rs485) error(`The library has no RS-485 bus for the ${chipOf(job)}. Use its USB port.`);
  if (job.link === 'main') error('A main board that speaks for the others needs the universal firmware. Here the RS-485 master does that: set the link to the bus or to USB.');
  checkWiring(job, project, [...job.tasks.flatMap(t => t.wired), ...job.asHid], p);
  checkJoystick(job, p);
  if (job.link === 'rs485') {
    const twin = project.jobs.find(j => j !== job && j.link === 'rs485' && j.address === job.address);
    if (twin) error(`Bus address ${job.address} is also set for ${twin.name}.`);
  }
  // wiring and values
  for (const t of job.tasks) {
    const { logic: l, wired, label, signal } = t, first = wired[0]!.need.key, read = nativeOf(signal), id = l.signal;
    if (id.length > MAX_NAME) error(`${id} is longer than ${MAX_NAME} characters.`, first);
    if (t.elsewhere.length && l.mode !== 'output') error(`${label}: its contacts are spread over two controllers. Move them to one board.`, first);
    if (t.missing.length && (l.mode === 'position' || l.mode === 'press-when-none')) warn(`${label}: ${t.missing.map(n => (l.mode === 'position' ? n.text : n.label)).join(', ')} ${t.missing.length === 1 ? 'has' : 'have'} no pin, so DCS sees the rest position there.`, first);
    if (l.mode === 'position') {
      if (unknown(t)) { const w = wired.find(x => x.value === null); warn(`${label} is not in the sketch yet: ${w ? `the number for ${w.need.text}` : 'the number of its rest position'} is not known. ${w?.need.contact.valueNote ?? 'Read it in the DCS-BIOS Hub'}, and fill it in here.`, w?.need.key ?? first); }
      if (wired.length > MAX_CONTACTS) error(`${label} has more than ${MAX_CONTACTS} contacts.`, first);
      if (l.send === 'step-until' ? !read || !signal?.write?.step : !signal?.write?.setMax) error(`${label}: DCS-BIOS can't set ${id} this way.`, first);
      if (l.noContact !== 'hold' && l.noContact.onlyFrom) {
        const from = l.noContact.onlyFrom.map(k => project.cat.aircraft.need.get(k)!.text).join(' or ');
        warn(`${label}: no contact can mean the rest position or a gap between detents. After ${from} the sketch waits ${(l.noContact.afterMs ?? 50) / 1000} s before it takes it as the rest position. A microswitch at the rest position would settle it.`, first);
      }
    }
    if (l.mode === 'analog' && signal?.write?.setMax !== 65535) error(`${label}: DCS-BIOS doesn't take ${id} as a dial.`, first);
    if ((l.mode === 'output' || l.mode === 'follow') && !nativeOf(l.mode === 'follow' ? cat.aircraft.pack.signals[l.readback] : signal)) error(`${label}: DCS-BIOS doesn't export it.`, first);
  }
  const guessed = job.tasks.flatMap(t => (t.logic.mode === 'output' || unknown(t) ? [] : t.wired)).filter(w => w.need.contact.valueSource === 'assumed' && w.cal.value === undefined);
  if (guessed.length) warn(`These numbers are assumed, check them in the DCS-BIOS Hub: ${guessed.map(w => `${w.need.label}, ${w.need.text}`).join('; ')}.`);
  if (job.asHid.length) warn(`${job.asHid.length === 1 ? 'One input is' : `${job.asHid.length} inputs are`} a game controller input of this board: bind ${job.asHid.length === 1 ? 'it' : 'them'} in ${cat.aircraft.pack.sim.name}, see the binding sheet.`);
  return p.list;
}

// ------------------------------------------------------------------ sketch
function sketch(job: BoardJob, project: ProjectJob): string {
  const dcs = project.cat.aircraft.pack.signals, tasks = job.tasks.filter(t => !unknown(t));
  const names = new Map<string, string>(), steps = new Map<string, string>(), words = new Map<number, string>();
  const name = (id: string) => { names.set(id, `N_${id.replace(/\W/g, '_')}`); return names.get(id)!; };
  const word = (n: Native) => { words.set(n.address, `W_${n.address.toString(16).toUpperCase()}`); return words.get(n.address)!; };

  // tables
  const contacts: Row[] = [], switches: Row[] = [], steppers: Row[] = [], pots: Row[] = [], trims: Row[] = [], encoders: Row[] = [], lamps: Row[] = [], dimmers: Row[] = [];
  const group = (t: Task, value: (w: Wired) => number, rest: number, afterMs: number, from: string) => {
    const at = contacts.length;
    for (const w of t.wired) contacts.push(contactRow(job, w, value(w)));
    return `{ ${name(t.logic.signal)}, ${at}, ${t.wired.length}, ${rest}, ${afterMs}, ${from} }`;
  };
  for (const t of tasks) {
    const l = t.logic, w = t.wired[0]!, note = t.label;
    if (l.mode === 'position') {
      const rule = l.noContact === 'hold' ? null : l.noContact;
      const from = rule ? fromBits(t.wired.map(x => x.need.key), rule.onlyFrom) : '0';
      const code = group(t, x => x.value!, t.rest ?? 0, rule?.afterMs ?? 50, from);
      if (l.send === 'step-until') { const n = nativeOf(t.signal)!; steppers.push({ code: `{ ${code}, ${l.alternate ? name(l.alternate) : 'NULL'}, ${word(n)}, ${hex(n.mask)}, ${n.shift} }`, note }); }
      else switches.push({ code, note });
    } else if (l.mode === 'press-when-none') switches.push({ code: group(t, () => 0, 1, l.afterMs ?? 50, 'ANY'), note: `${l.signal} is pressed while none of these is closed` });
    else if (l.mode === 'analog') pots.push({ code: `{ ${name(l.signal)}, ${analogPin(w)}, ${rangeOf(w)} }`, note: `${tagOf(w)} ${note}` });
    else if (l.mode === 'follow') trims.push({ code: `{ ${name(l.signal)}, ${analogPin(w)}, ${rangeOf(w)}, ${word(nativeOf(dcs[l.readback])!)} }`, note: `${tagOf(w)} ${note}` });
    else if (l.mode === 'encoder') {
      const [a, b] = pairOf(w), args = w.cal.reverse ? [l.inc, l.dec] : [l.dec, l.inc];
      const [less, more] = args.map(x => (/^[+-]/.test(x) ? (x[0] === '+' ? 'PLUS' : 'MINUS') + x.slice(1) : x)) as [string, string];
      steps.set(less, args[0]!); steps.set(more, args[1]!);
      encoders.push({ code: `{ ${name(l.signal)}, S_${less}, S_${more}, ${a}, ${b}, ${w.cal.stepsPerDetent ?? 4} }`, note: `${tagOf(w)} ${note}` });
    } else {
      const n = nativeOf(t.signal)!, dims = w.need.type !== 'led' && t.signal!.read!.max === 65535;
      if (dims) dimmers.push({ code: `{ ${digital(mcuPin(w))}, ${word(n)} }`, note: `${tagOf(w)} ${note}` });
      else lamps.push({ code: `{ ${placeOf(job, w)}, ${word(n)}, ${hex(n.mask)} }`, note: `${tagOf(w)} ${note}` });
    }
  }
  const joy = joystickPart(job, contacts), has = { chips: hasChips(job), contacts: contacts.length > 0, words: words.size > 0 };
  const poll: [Row[], string, string, string, string][] = [
    [switches, 'Switch', 'switches', 'SwitchState', 'pollSwitches(switches, contacts, switchesState, all);'],
    [steppers, 'Stepper', 'steppers', 'StepperState', 'pollSteppers(steppers, contacts, words, steppersState);'],
    [pots, 'Pot', 'pots', 'PotState', 'pollPots(pots, potsState, all);'],
    [trims, 'Trim', 'trims', 'TrimState', 'pollTrims(trims, words, trimsState);'],
    [encoders, 'Encoder', 'encoders', 'EncoderState', 'pollEncoders(encoders, encodersState);'],
    [lamps, 'Lamp', 'lamps', '', 'showLamps(lamps, words);'],
    [dimmers, 'Dimmer', 'dimmers', '', 'showDimmers(dimmers, words);'],
  ];
  const used = poll.filter(([rows]) => rows.length);
  const lines = [
    ...header(job, project, joy ? [LIB, JOY_LIB] : [LIB]),
    ...(job.link === 'rs485'
      ? [`#define DCSBIOS_RS485_SLAVE ${job.address} // bus address, different on every board`, `#define TXENABLE_PIN ${digital(job.main.board.pack.links!.rs485!.txEnable)}`, '#define DCSBIOS_RS485_SLAVE_LARGE_BUFFER // some messages are longer than 32 characters']
      : [`#define ${CHIPS[chipOf(job)]!.usb} // talks to DCS-BIOS over its own USB port`]),
    '#define DCSBIOS_DISABLE_SERVO', '#include <DcsBios.h>', '#include "simpit.h"', ...(joy ? ['#include "simpit_joystick.h"'] : []), 'using namespace simpit;', '',
    ...chipTable(job, project),
  ];
  if (names.size) lines.push('// DCS-BIOS names', ...[...names].map(([id, n]) => `const char ${n}[] PROGMEM = "${id}";`));
  if (steps.size) lines.push(...[...steps].map(([n, x]) => `const char S_${n}[] PROGMEM = "${x}";`));
  if (names.size) lines.push('');
  if (has.words) lines.push('// Values DCS sends back', `enum { ${[...words.values()].join(', ')} };`, `Word words[] = { ${[...words.keys()].map(a => `{ ${hex(a)} }`).join(', ')} };`, '');
  if (has.contacts) lines.push(CONTACTS_HEAD, table('Contact', 'contacts', contacts));
  const HEAD: Record<string, string> = {
    switches: '// Switches: name, first contact, how many, rest value, after ms, from which contacts (ANY or bits)', steppers: '// Step-only switches: the same, then a second name, and where DCS reports the position',
    pots: '// Pots: name, pin, reading at 0, reading at full', trims: '// Trims: name, pin, reading at 0, at full, gauge to match', encoders: '// Encoders: name, step down, step up, pin A, pin B, signal changes per detent',
    lamps: '// Lamps: where, value, bit', dimmers: '// Dimmed lamps and meters: PWM pin, value',
  };
  for (const [rows, type, id, state] of used) lines.push(HEAD[id]!, table(type, id, rows) + (state ? `${state} ${id}State[${rows.length}];\n` : ''));
  if (joy) lines.push(...joy.tables);
  const wantsAll = switches.length || pots.length;
  lines.push('void setup() {', ...(has.words ? ['  listener.watch(words);'] : []), '  DcsBios::setup();', ...(has.chips ? ['  startChips(chips);'] : []), ...(has.contacts ? ['  startContacts(contacts);'] : []),
    ...used.map(([, , id, state]) => (id === 'encoders' ? '  startEncoders(encoders, encodersState);' : state ? `  start(${id}State);` : `  start${id[0]!.toUpperCase() + id.slice(1)}(${id});`)), ...(joy?.setup ?? []), '}', '',
    'void loop() {', '  DcsBios::loop();', ...(has.chips ? ['  readChips(chips);', ...(encoders.length ? ['  pollEncoders(encoders, encodersState); // here as well: a quick turn must not outrun the loop'] : []), ...(joy?.early ?? [])] : []),
    wantsAll ? '  const bool all = missionStarted(); // then every position is sent once' : '  missionStarted();', ...used.map(([, , , , call]) => '  ' + call), ...(joy?.loop ?? []), '}', '');
  return lines.join('\n');
}

const generate = (job: BoardJob, project: ProjectJob): GeneratedFile[] => {
  const dir = sketchName(job);
  return [{ path: `${dir}/${dir}.ino`, text: sketch(job, project) }, { path: `${dir}/simpit.h`, text: support }, ...supportFiles(job)];
};

// ------------------------------------------------------------------ master and read-me
const master = `// RS-485 master: links the boards on the bus to DCS-BIOS on the PC. No switches here.
// Needs an Arduino Mega 2560 (or Mega 1280): the library's master runs on nothing else.
// RS-485 transceiver: DI to pin 18 (TX1), RO to pin 19 (RX1), DE and /RE together to pin 2.
// Arduino IDE: board "Arduino Mega or Mega 2560", library ${LIB}.
#define DCSBIOS_RS485_MASTER
#define UART1_TXENABLE_PIN 2
#define DCSBIOS_DISABLE_SERVO
#include <DcsBios.h>

void setup() {
  DcsBios::setup();
}

void loop() {
  DcsBios::loop();
}
`;

function readme({ cat, jobs }: ProjectJob, ready: BoardJob[]): string {
  const bus = ready.filter(j => j.link === 'rs485'), open = jobs.filter(j => target.supports(j) && !ready.includes(j)), left = ready.flatMap(j => j.tasks.filter(unknown).map(t => `${t.label} (${j.name})`));
  const row = (a: string, b: string, c: string) => `  ${a.padEnd(16)}${b.padEnd(28)}${c}`;
  const notes = [...new Set(ready.flatMap(j => (j.main.board.pack.usbNote ? [`${j.main.board.pack.short}: ${j.main.board.pack.usbNote}`] : [])))];
  return [
    `Sketches for the ${cat.aircraft.pack.name}, made by SimPit I/O Studio`, '',
    row('Folder', 'Board in the Arduino IDE', 'Link'), ...ready.map(j => row(sketchName(j), ideName(j), j.link === 'usb' ? 'USB, its own COM port' : `RS-485, address ${j.address}`)),
    ...(bus.length ? [row(MASTER, 'Arduino Mega or Mega 2560', 'USB to the PC, RS-485 to the boards')] : []), '',
    ...(open.length ? [`Not generated, see the Firmware section of the app: ${open.map(j => j.name).join(', ')}.`, ''] : []),
    ...(left.length ? [`Left out until its number is known: ${left.join(', ')}. The app says how to find it.`, ''] : []),
    `1. Arduino IDE, Library Manager: install ${LIB} by DCS-Skunkworks. These sketches were tested with that version and AVR core ${CORE}.`,
    ...(ready.some(j => j.asHid.length) ? [`   For ${ready.filter(j => j.asHid.length).map(sketchName).join(', ')} also ${JOY_HOW}`] : []),
    '2. Open the .ino in a folder, pick the board from the table and its port, and upload.',
    ...notes.map(n => `   ${n}`),
    `3. ${bus.length ? `Connect the ${MASTER} board and every USB board` : 'Connect the boards'} in the DCS-BIOS Hub, start a mission, and compare each switch with the cockpit.`,
    ...(bus.length ? ['', 'RS-485: A to A and B to B along the line, and a common ground. Terminate the first and the last device only.'] : []), '',
    'When a mission starts, each board sends the position of all its switches, so DCS matches the cockpit. To switch that off, put',
    '#define SIMPIT_SYNC 0 above the line #include "simpit.h".', '',
  ].join('\r\n');
}

export const target: Target = {
  id: 'dcs-bios',
  name: 'DCS-BIOS',
  about: `Arduino sketches, one folder per board. Flash them with the Arduino IDE and the library ${LIB}.`,
  task: { title: 'For DCS only', text: "The boards talk to DCS-BIOS, a free add-on that runs inside DCS.", order: 1 },
  sims: ['dcs'],
  group: 'sketch',
  supports: j => j.main.board.pack.targets.includes('dcs-bios') && !j.main.board.hidOnly,
  check, generate,
  generateShared: (project, ready) => [
    ...(ready.some(j => j.link === 'rs485') ? [{ path: `${MASTER}/${MASTER}.ino`, text: master, fqbn: 'arduino:avr:mega', note: 'links the boards on the RS-485 bus to the PC. It needs an Arduino Mega 2560 (or 1280) and an RS-485 transceiver: DI to pin 18, RO to pin 19, DE and /RE to pin 2.' }] : []),
    { path: 'README.txt', text: readme(project, ready) },
  ],
};
