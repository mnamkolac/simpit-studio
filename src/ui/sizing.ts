// "How do the boards have to look?" One board per slot, sized to its controls, 5 V or 24 V each.
import { html, nothing } from 'lit-html';
import { countControls, s } from '../core/describe';
import { PER_PLUG } from '../core/design';
import type { NeedType } from '../core/model';
import { type Sized, type Volts, sizeBoards } from '../core/size';
import type { T, View } from './page';

const WORDS: [NeedType[], string][] = [[['sw', 'swp'], 'switch contact'], [['enc'], 'encoder'], [['an'], 'dial'], [['ax'], 'flight axis'], [['led'], 'lamp'], [['pwm', 'lamp'], 'dimmed light or meter']];
const many = (n: number, word: string) => `${n} ${n === 1 ? word : word.replace(/axis$/, 'axe').replace(/ or meter$/, '') + 's'}`;
export const contactText = (c: Sized['counts']): string => WORDS.map(([types, word]) => [types.reduce((n, t) => n + (c[t] ?? 0), 0), word] as const).filter(([n]) => n).map(([n, w]) => many(n, w)).join(', ');

// Sizing tries many boards, so the answer is kept while the controls stay where they are.
let last: { key: string; sized: ReturnType<typeof sizeBoards> } | null = null;
function sizes(v: View) {
  const key = JSON.stringify([v.cat.aircraft.pack.id, v.packVersion, v.project.slotOf, v.project.slots, v.volts]);
  if (last?.key !== key) last = { key, sized: sizeBoards(v.packs, v.project, slot => ({ volts: voltsOf(v, slot), bus: true, spare: 6 })) };
  return last.sized;
}
export const voltsOf = (v: View, slot: string): Volts => v.volts[slot] ?? '5 V';

export function sizing(v: View): T {
  if (!v.cat.bases.some(b => b.design!.rank !== undefined)) return nothing;
  const { sized, cat } = sizes(v), rows = [...sized], opto = rows.filter(([x]) => voltsOf(v, x) === '24 V').reduce((n, [, x]) => n + x.design.expanders.length * 2 * PER_PLUG, 0);
  const base = (id: string) => cat.bases.find(b => b.id === id)!;
  return html`<div class="bslot fw" id="sizing"><h3>How the boards need to look <span class="muted">${rows.length} board${s(rows.length)} for this cockpit</span></h3>
    <p class="fine">Worked out from the controls: the smallest controller that has enough pins, and as many I/O expanders as its switches need, with at least 6 inputs to spare. One board per module is only the start: move a panel to a new slot (above, "Move a panel to another board") and it gets a board of its own here.</p>
    <div class="scroll"><table class="size stack"><thead><tr><th>Module</th><th>What it carries</th><th>Controller</th><th>Expanders</th><th>Switches on</th><th>Free inputs</th></tr></thead><tbody>${rows.map(([id, x]) => {
      const slot = cat.aircraft.slot.get(id)!, n = x.design.expanders.length;
      return html`<tr><td data-l="Module"><span class="bd" style="background:${slot.color};color:${slot.ink}">${slot.name}</span></td><td data-l="Carries">${contactText(x.counts)}${x.missing.length ? html`<span class="v bad">${countControls(x.missing)} without a pin</span>` : nothing}</td>
        <td data-l="Controller">${base(x.design.base).label.replace(/ · .*/, '')}</td><td data-l="Expanders">${n ? html`${n} × MCP23017<span class="v">${n * 2} plugs, ${n * 2 * PER_PLUG} switch inputs</span>` : 'none'}</td>
        <td data-l="Switches on">${n ? html`<select data-volts=${id} data-v=${voltsOf(v, id)} aria-label="Switch voltage of ${slot.name}"><option value="5 V">5 V</option><option value="24 V">24 V</option></select>` : '5 V'}</td><td data-l="Free inputs">${x.spareInputs}</td></tr>`;
    })}</tbody></table></div>
    <p class="cfgbar"><button class="copy" id="usesized">Use these boards</button> <span class="muted">Replaces the boards above. You can still change each one below, and undo it.</span></p>
    <details><summary>5 V or 24 V: which is better for what?</summary><div class="scroll"><table class="volt"><thead><tr><th></th><th>5 V</th><th>24 V</th></tr></thead><tbody>
      <tr><td>Best for</td><td>New switches and buttons, short cables inside one module</td><td>Genuine and old aircraft switches, long cables</td></tr>
      <tr><td>Why</td><td>New contacts are clean, so a tiny current is enough. The expander's own pull-up gives about 0.05 mA; a 1 kΩ resistor per input makes it 5 mA.</td><td>Old contacts were made for 28 V and grow a thin skin of oxide. 24 V with a few milliamps breaks through it, 5 V often doesn't, and the switch then works only now and then.</td></tr>
      <tr><td>Price</td><td>Cheaper: nothing extra, or one resistor per input</td><td>Dearer: per input one optocoupler channel and one resistor, a bigger board, and a 24 V supply${opto ? `. For the boards above: ${opto} channels` : ''}</td></tr>
      <tr><td>Watch out</td><td>Try an old switch first: 20 times on and off, every one must register</td><td>24 V must never reach the controller or an expander: only the optocouplers may see it</td></tr>
      <tr><td>Always 5 V</td><td colspan="2">Encoders, their push contacts, dials, and the throttle board. Both kinds of board keep those on controller pins.</td></tr></tbody></table></div>
      <p class="fine">Rule of thumb: 5 V for modules with new parts, 24 V where genuine switches go. You can mix, one choice per board. This is general electronics knowledge, not measured on your switches.</p></details></div>`;
}
