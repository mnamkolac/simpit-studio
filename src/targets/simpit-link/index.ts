// The universal firmware: a board reports its contacts, dials and encoders by number and knows no sim. The PC program makes
// something of them with the link map that comes along. A sketch is tables only; firmware/simpit_link.h does the work.
import support from '../../../firmware/simpit_link.h?raw';
import type { BoardJob, ProjectJob } from '../../core/jobs';
import { LINK_CHIPS, boardsShare, canBeMain, canLink, ioOf, linkMap, rolesOf, sourceOf } from '../../link/map';
import { CONTACTS_HEAD, CORE, JOY_HOW, JOY_LIB, type Row, analogPin, checkJoystick, checkWiring, chipOf, chipTable, digital, hasChips, header, ideName, joystickPart, pairOf, placeOf, problemList, rangeOf, sketchName, supportFiles, table, tagOf } from '../arduino';
import type { GeneratedFile, Problem, Target } from '../types';

function check(job: BoardJob, project: ProjectJob): Problem[] {
  const p = problemList(), { error, warn } = p, roles = rolesOf(project), role = roles.get(job)!, io = ioOf(job), boards = [...roles.keys()];
  if (!LINK_CHIPS[chipOf(job)]) error(`This firmware runs on ${Object.keys(LINK_CHIPS).join(', ')} only.`);
  checkWiring(job, project, [...Object.values(io).flat(), ...job.asHid], p);
  checkJoystick(job, p);
  const twin = boards.find(j => j !== job && j.address === job.address), mains = boards.filter(j => j.link === 'main');
  if (twin) error(`Address ${job.address} is also set for ${twin.name}. Every board needs its own, also with a USB cable.`);
  if (job.link === 'main' && mains.length > 1) error(`${mains.map(j => j.name).join(' and ')} are both set as the main board. Only one can be.`);
  if (role === 'main' && !canBeMain(job)) error(`This board can't be the main board: that takes USB and RS-485 at the same time.`);
  if (role === 'sub' && ![...roles.values()].includes('main')) error('It is on the RS-485 bus, but no board there can be the main board with the cable to the PC. Give one a Mega or an ATmega32U4, or use USB cables.');
  if (io.inputs.length > 255) error('More than 255 contacts on one board.');
  if (!Object.values(io).some(l => l.length) && !job.asHid.length) error('Nothing is wired to this board yet.');
  const unknown = job.tasks.flatMap(t => (t.logic.mode === 'position' ? t.wired.filter(w => w.value === null) : []));
  if (unknown.length) warn(`These numbers are not known yet: ${unknown.map(w => `${w.need.label}, ${w.need.text}`).join('; ')}. Read them in the DCS-BIOS Hub and fill them in here. Until then the PC program leaves these switches alone. The firmware doesn't change.`, unknown[0]!.need.key);
  const axes = job.tasks.filter(t => t.wired[0]!.need.type === 'ax');
  if (axes.length) warn(`${axes.map(t => t.label).join(', ')}: a flight axis works in every sim only as a joystick axis, and this board isn't one. Use an ATmega32U4 board with its own USB cable.`);
  if (job.asHid.length) warn(`${job.asHid.length === 1 ? 'One input is' : `${job.asHid.length} inputs are`} a game controller input of this board: bind ${job.asHid.length === 1 ? 'it' : 'them'} in the sim, see the binding sheet.`);
  return p.list;
}
const usbNote = (job: BoardJob, project: ProjectJob): string | undefined => { const { mainNote, usbNote } = job.main.board.pack; return rolesOf(project).get(job) === 'main' ? mainNote ?? usbNote : usbNote; };
function says(job: BoardJob, project: ProjectJob): string {
  const roles = rolesOf(project), role = roles.get(job), subs = [...roles].filter(([, r]) => r === 'sub').map(([j]) => j.name), main = [...roles].find(([, r]) => r === 'main')?.[0];
  return role === 'main' ? `Main board: USB cable to the PC, RS-485 bus to ${subs.join(', ')}.` : role === 'sub' ? `On the RS-485 bus${main ? `, through ${main.name}` : ''}.` : 'USB cable to the PC.';
}

// ------------------------------------------------------------------ sketch
/** 32-bit FNV-1a: tells a sketch from another one, no more */
export function numberOf(text: string): number { let h = 0x811c9dc5; for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193); return h >>> 0; }
const ROLE = { usb: 'SIMPIT_USB', main: 'SIMPIT_MAIN', sub: 'SIMPIT_SUB' };

function sketchOf(job: BoardJob, project: ProjectJob): { text: string; number: number } {
  const io = ioOf(job), roles = rolesOf(project), role = roles.get(job)!, note = (w: (typeof io.inputs)[number]) => `${tagOf(w)} ${w.need.label}: ${w.need.text}`, contacts: Row[] = [], joy = joystickPart(job, contacts), chips = hasChips(job);
  const inputs: Row[] = io.inputs.map(w => ({ code: placeOf(job, w), note: note(w) }));
  const dials: Row[] = io.dials.map(w => ({ code: `{ ${analogPin(w)}, ${rangeOf(w)} }`, note: note(w) }));
  const turns: Row[] = io.turns.map(w => { const [a, b] = pairOf(w); return { code: `{ ${w.cal.reverse ? `${b}, ${a}` : `${a}, ${b}`}, ${w.cal.stepsPerDetent ?? 4} }`, note: note(w) }; });
  const outs: Row[] = io.outs.map(w => ({ code: `{ ${placeOf(job, w)}, ${w.need.type === 'led' ? 0 : 1} }`, note: note(w) }));
  // a board passes on its own values; the main board those between boards
  const shares: Row[] = [...roles.keys()].flatMap(to => ioOf(to).outs.flatMap((w, i) => {
    const from = sourceOf(project, w.need.signal), mine = from && (from.job === to ? to === job : role === 'main' && boardsShare(roles, from.job, to));
    if (!mine) return [];
    const { inputs: a, dials: b } = ioOf(from.job), index = (from.when === 'dial' ? b : a).findIndex(x => x.need.key === from.wired.need.key);
    return [{ code: `{ ${from.job.address}, ${{ dial: 'DIAL', closed: 'CLOSED', opened: 'OPENED' }[from.when]}, ${index}, ${to.address}, ${i} }`, note: `${w.need.label} (${to.name}) follows ${from.wired.need.label} (${from.job.name})` }];
  }));
  const subs = role === 'main' ? [...roles].filter(([, r]) => r === 'sub').map(([j]) => j) : [];
  const lists: [string, string, string, Row[], string][] = [
    ['INPUTS', 'uint8_t', 'inputs', inputs, '// Contacts, in the order of their numbers'], ['DIALS', 'Dial', 'dials', dials, '// Dials: pin, reading at 0, reading at full'],
    ['TURNS', 'Turn', 'turns', turns, '// Encoders: pin A, pin B, signal changes per detent'], ['OUTS', 'Out', 'outs', outs, '// Lamps and lights: where, 1 = can be dimmed'],
    ['SHARES', 'Share', 'shares', shares, '// Lights that follow an input without the PC: board, what, its number, board of the light, its number'],
    ['SUBS', 'uint8_t', 'subs', subs.map(j => ({ code: String(j.address), note: j.name })), '// Boards on the bus'],
  ];
  const used = lists.filter(([, , , rows]) => rows.length), wiring = chipTable(job, project);
  const number = numberOf([role, job.address, ...wiring, ...used.flatMap(([id, , , rows]) => [id, ...rows.map(r => r.code)]), ...[...io.inputs, ...io.dials, ...io.turns, ...io.outs].map(w => w.need.key)].join('\n'));
  const text = [
    ...header(job, project, joy ? [JOY_LIB] : [], usbNote(job, project)), `#define SIMPIT_ROLE ${ROLE[role]} // ${says(job, project)}`, `#define SIMPIT_ADDRESS ${job.address} // different on every board`,
    `#define SIMPIT_NAME "${job.name.replace(/[^ -~]|["\\]/g, '')}"`, `#define SIMPIT_MAP 0x${number.toString(16).toUpperCase().padStart(8, '0')}UL // belongs to this simpit-link.json`,
    ...(role === 'usb' ? [] : [`#define SIMPIT_BUS_ENABLE ${digital(job.main.board.pack.links!.rs485!.txEnable)} // DE and /RE of the transceiver`]), ...used.map(([id, , , rows]) => `#define SIMPIT_${id} ${rows.length}`),
    '#include "simpit_link.h"', ...(joy ? ['#include "simpit_joystick.h"'] : []), 'using namespace simpit;', '', ...wiring,
    ...used.flatMap(([, type, id, rows, head]) => [head, table(type, id, rows)]), ...(contacts.length ? [CONTACTS_HEAD, table('Contact', 'contacts', contacts)] : []), ...(joy?.tables ?? []),
    'void setup() {', ...(chips ? ['  startChips(chips);'] : []), '  begin();', ...(contacts.length ? ['  startContacts(contacts);'] : []), ...(joy?.setup ?? []), '}', '',
    'void loop() {', ...(chips ? ['  readChips(chips);', ...(joy?.early ?? [])] : []), '  run();', ...(joy?.loop ?? []), '}', '',
  ].join('\n');
  return { text, number };
}
const generate = (job: BoardJob, project: ProjectJob): GeneratedFile[] => {
  const dir = sketchName(job);
  return [{ path: `${dir}/${dir}.ino`, text: sketchOf(job, project).text }, { path: `${dir}/simpit_link.h`, text: support }, ...supportFiles(job)];
};
export const mapOf = (project: ProjectJob, ready: BoardJob[]) => linkMap(project, ready, new Map(ready.map(j => [j, sketchOf(j, project).number])));

function readme(project: ProjectJob, ready: BoardJob[]): string {
  const roles = rolesOf(project), bus = ready.some(j => roles.get(j) === 'main'), open = [...roles.keys()].filter(j => !ready.includes(j)), row = (a: string, b: string, c: string) => `  ${a.padEnd(16)}${b.padEnd(28)}${c}`;
  const notes = [...new Set(ready.flatMap(j => { const n = usbNote(j, project); return n ? [`${sketchName(j)}: ${n}`] : []; }))];
  return [
    `Universal firmware for the ${project.cat.aircraft.pack.name}, made by SimPit I/O Studio`, '',
    row('Folder', 'Board in the Arduino IDE', 'Link'), ...ready.map(j => row(sketchName(j), ideName(j), `address ${j.address}. ${says(j, project)}`)), '',
    ...(open.length ? [`Not generated, see the Firmware section of the app: ${open.map(j => j.name).join(', ')}.`, ''] : []),
    `1. Open the .ino in a folder with the Arduino IDE, pick the board from the table and its port, and upload. Tested with AVR core ${CORE}.`,
    ...(ready.some(j => j.asHid.length) ? [`   For ${ready.filter(j => j.asHid.length).map(sketchName).join(', ')} first install ${JOY_HOW}`] : ['   No library is needed.']),
    ...notes.map(n => `   ${n}`),
    '2. Give simpit-link.json to the SimPit Link program on the PC. It finds the boards by itself and translates for the sim.',
    '   Firmware and simpit-link.json belong together: after a change of wiring upload again and use the new file.',
    ...(bus ? ['', 'RS-485: A to A and B to B along the line, and a common ground. 120 ohms across A and B on the first and the last board only.'] : []), '',
  ].join('\r\n');
}

export const target: Target = {
  id: 'simpit-link',
  name: 'Universal firmware',
  about: 'One firmware for every sim: the boards only report their switches, and the SimPit Link program on the PC translates for the sim you fly. No library is needed.',
  task: { title: 'For every sim', text: "DCS, X-Plane and MSFS with the same firmware. This app runs on the PC while you fly and translates.", order: 2 },
  pcProgram: true,
  group: 'sketch',
  mainBoard: true,
  supports: canLink,
  says, check, generate,
  generateShared: (project, ready) => [{ path: 'simpit-link.json', text: JSON.stringify(mapOf(project, ready), null, 1), note: 'tells the PC program which input is which switch. It belongs to this very firmware.' }, { path: 'README.txt', text: readme(project, ready) }],
};
