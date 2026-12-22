// Sketches for boards that are a USB game controller and nothing else: no sim software needed on the PC.
// Boards that also talk to DCS-BIOS get their joystick part inside that sketch: one chip can hold only one.
import type { BoardJob, ProjectJob } from '../../core/jobs';
import { CONTACTS_HEAD, CORE, JOY_HOW, JOY_LIB, type Row, checkJoystick, checkWiring, chipTable, hasChips, header, ideName, joystickPart, problemList, sketchName, supportFiles, table } from '../arduino';
import type { GeneratedFile, Problem, Target } from '../types';

function check(job: BoardJob, project: ProjectJob): Problem[] {
  const p = problemList(), pack = job.main.board.pack;
  if (!pack.links?.usbHid) p.error('The USB port of this board can\'t be a game controller.');
  checkWiring(job, project, job.asHid, p);
  checkJoystick(job, p);
  if (!job.asHid.length) p.error('Nothing is wired to this board yet.');
  if (job.rests.length) p.warn(`${job.rests.length} switches also hold a button while none of their contacts is closed, so the sim hears about that position too. The binding sheet lists them.`);
  return p.list;
}

function sketch(job: BoardJob, project: ProjectJob): string {
  const contacts: Row[] = [], joy = joystickPart(job, contacts)!, chips = hasChips(job);
  return [
    ...header(job, project, [JOY_LIB]), '#include "simpit_joystick.h"', 'using namespace simpit;', '',
    ...chipTable(job, project), ...(contacts.length ? [CONTACTS_HEAD, table('Contact', 'contacts', contacts)] : []), ...joy.tables,
    'void setup() {', ...(chips ? ['  startChips(chips);'] : []), ...(contacts.length ? ['  startContacts(contacts);'] : []), ...joy.setup, '}', '',
    'void loop() {', ...(chips ? ['  readChips(chips);', ...joy.early] : []), ...joy.loop, '}', '',
  ].join('\n');
}

const generate = (job: BoardJob, project: ProjectJob): GeneratedFile[] => {
  const dir = sketchName(job);
  return [{ path: `${dir}/${dir}.ino`, text: sketch(job, project) }, ...supportFiles(job)];
};
const readme = ({ cat }: ProjectJob, ready: BoardJob[]): string => [
  `Joystick sketches for the ${cat.aircraft.pack.name}, made by SimPit I/O Studio`, '',
  ...ready.map(j => `  ${sketchName(j).padEnd(16)}board "${ideName(j)}"`), '',
  `1. Install ${JOY_HOW} These sketches were tested with that version and AVR core ${CORE}.`,
  '2. Open the .ino in a folder with the Arduino IDE, pick the board from the list above and its port, and upload.',
  `3. The board shows up in Windows as a game controller. Bind its buttons and axes in ${cat.aircraft.pack.sim.name} with the binding sheet from the app.`, '',
  'Button numbers belong to pins. Adding a switch later never moves the others, so your bindings stay.', '',
].join('\r\n');

export const target: Target = {
  id: 'hid-joystick',
  name: 'Joystick firmware',
  about: `Arduino sketches for boards that are only a USB game controller. They need the ${JOY_LIB}.`,
  supports: j => j.main.board.hidOnly && j.main.board.pack.targets.includes('hid-joystick'),
  check, generate,
  generateShared: (project, ready) => [{ path: 'README.txt', text: readme(project, ready) }],
};
