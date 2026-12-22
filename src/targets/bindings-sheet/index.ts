// Binding sheets: which joystick button or axis each control is, and what to bind it to in the sim. For boards with ready
// firmware, such as Leo Bodnar's, also which inputs to set up as encoders in the maker's utility.
import type { BoardJob, HidInput, ProjectJob } from '../../core/jobs';
import { document, esc, heading, rows } from '../sheet';
import type { GeneratedFile, Target } from '../types';

const AXIS_ORDER = ['X', 'Y', 'Z', 'Rx', 'Ry', 'Rz', 'Slider', 'Dial'];
const pinOf = (h: HidInput) => `${h.board.id}·${h.pins.map(p => p.id).join('+')}`;
function section(j: BoardJob, project: ProjectJob): string {
  const { pack } = project.cat.aircraft, { sim } = pack, own = !!j.main.board.pack.mcu;
  const button = (n: number) => (sim.inputNames ? sim.inputNames.button.replace('{n}', String(n)) : `Button ${n}`), axis = (a: string) => sim.inputNames?.axes[a] ?? `Axis ${a}`;
  const text = (h: HidInput) => (h.need.contact.hidText && !j.main.board.hidOnly ? h.need.contact.hidText : '');
  const bind = (h: HidInput) => h.need.contact.binding ?? (text(h) || 'nothing to bind in this module');
  const body: { at: number; row: (string | number)[] }[] = [];
  for (const h of j.asHid) {
    const c = h.need.contact, name = `${h.need.label}: ${h.need.text}`;
    if (h.axis) body.push({ at: AXIS_ORDER.indexOf(h.axis) - 100, row: [axis(h.axis), pinOf(h), name, bind(h), h.cal.reverse && !own ? 'tick Invert' : ''] });
    else if (!h.buttons.length) body.push({ at: -50, row: ['no axis left', pinOf(h), name, bind(h), 'move it to another board'] });
    else if (h.need.type === 'enc') {
      const [less, more] = h.cal.reverse && !own ? [h.buttons[1]!, h.buttons[0]!] : [h.buttons[0]!, h.buttons[1]!];
      body.push({ at: less, row: [button(less), pinOf(h), `${h.need.label}: one step down`, c.binding ?? 'nothing to bind in this module', ''] }, { at: more, row: [button(more), pinOf(h), `${h.need.label}: one step up`, c.bindingMore ?? 'nothing to bind in this module', ''] });
    } else body.push({ at: h.buttons[0]!, row: [button(h.buttons[0]!), pinOf(h), name, bind(h), c.bindingFlips ? 'flips at every press *' : ''] });
  }
  for (const r of j.rests) body.push({ at: r.button, row: [button(r.button), 'no contact closed', `${r.label}: rest position`, r.logic.noContactBinding ?? 'nothing to bind in this module', ''] });
  const flips = j.asHid.some(h => h.need.contact.bindingFlips), encoders = j.asHid.filter(h => h.need.type === 'enc');
  // A ready-made joystick board can't press a button for "no contact", so the rest position needs a contact of its own.
  const silent = own ? [] : [...new Set(j.asHid.flatMap(h => (h.need.control?.logic ?? []).flatMap(l => (l.mode === 'position' && l.noContact !== 'hold' && l.noContactBinding && l.contacts.includes(h.need.key) ? [`${h.need.label}: ${l.noContactBinding}`] : []))))];
  return [
    heading(j), `<p>${esc(`In ${sim.name}: Options, Controls, ${pack.name}. Look for the function under the group before the › sign, and set it in the column of this board.`)}</p>`,
    rows(['Input', 'Pin', 'Control', `Bind in ${sim.name}`, 'Note'], body.sort((a, b) => a.at - b.at).map(x => x.row)),
    flips ? `<p>* ${esc(`${sim.name} flips this one each time the contact closes and does nothing when it opens. A push button works. A switch that stays closed gets out of step with the cockpit, so wire it to a board on ${sim.link} if you can.`)}</p>` : '',
    silent.length ? `<h3>Rest positions this board can't report</h3><p>It only sees closed contacts. Give these positions a contact of their own, or bind them to a key:</p><ul>${silent.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '',
    !own && encoders.length ? `<h3>Encoder settings</h3><p>In the encoder utility of the board's maker, set each pair to the type in the encoder's data sheet: 1, 2 or 4 pulses per detent. Leave all other inputs as buttons.</p>${rows(['Inputs', 'Control', 'Pins'], encoders.map(h => [h.buttons.join(' + '), h.need.label, pinOf(h)]))}` : '',
  ].filter(Boolean).join('\n');
}
const page = (project: ProjectJob, jobs: BoardJob[]) => document(jobs.length === 1 ? `Binding sheet ${jobs[0]!.name}` : 'Binding sheets', project, jobs.map(j => section(j, project)));

export const target: Target = {
  id: 'bindings-sheet', name: 'Binding sheet', sheet: true,
  about: 'For boards that are a game controller: which button or axis each control is, and what to bind it to.',
  task: { title: 'Set up the joystick inputs', text: "Some controls reach the sim as a joystick. This sheet says which button or axis is which, to set in the sim's own controls.", order: 4 },
  supports: j => j.asHid.length > 0,
  check: () => [],
  generate: (j, project): GeneratedFile[] => [{ path: `bindings-${j.name}.html`, text: page(project, [j]) }],
  generateShared: (project, ready) => [{ path: 'bindings.html', text: page(project, ready) }],
};
