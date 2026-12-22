// Which aircraft of which sim this cockpit can fly, and how much of it they use.
import { html, nothing } from 'lit-html';
import type { Control } from '../generated/aircraft-pack';
import { type Coverage, coverage, meaning } from '../core/profile';
import type { T, View } from './page';

const known = new WeakMap<object, WeakMap<object, Coverage>>(); // controls and profiles never change in place
function covered(v: View, p: View['profiles'][number]): Coverage {
  const m = known.get(v.cat.aircraft.controls) ?? new WeakMap<object, Coverage>();
  known.set(v.cat.aircraft.controls, m);
  if (!m.has(p)) m.set(p, coverage(v.cat.aircraft, p));
  return m.get(p)!;
}
const list = (title: string, text: string, controls: Control[]) => (controls.length ? html`<div><h4>${title} (${controls.length})</h4><p class="fine">${text}</p>
  <p class="names">${controls.map(c => html`<button class="nm" data-show=${c.id}>${c.label}</button>`)}</p></div>` : nothing);

export function flies(v: View): T {
  if (!v.profiles.length && !v.editor) return nothing;
  return html`<section class="sec" id="flies"><div class="wrap"><h2>Aircraft it can fly</h2>
    <p>The boards only report which contact is closed. A profile on the PC says what that means in each aircraft, so changing aircraft or sim never needs new firmware. Tap a control in the drawings to see what it does in each one.</p>
    ${v.editor?.bar(v) ?? nothing}
    ${v.profiles.map(p => {
      const c = covered(v, p), all = c.used.length + c.idle.length;
      return html`<details class="fly" ?open=${v.editor?.open === p.id}><summary><b>${p.name}</b><span class="muted">${p.simName ?? p.sim}</span><i><s style="width:${Math.round((100 * c.used.length) / all)}%"></s></i><em>${c.used.length} of ${all} controls in use</em></summary>
        ${p.about ? html`<p class="fine">${p.about}</p>` : nothing}${v.editor?.tools(p) ?? nothing}${v.editor?.form(v, p) ?? nothing}
        <div class="flygrid">${list('Do nothing here', 'This aircraft has nothing like them.', c.idle)}
          ${list('Try once in the sim', "The sim's list doesn't say which way round they are. The PC program can turn them around.", c.unsure)}
          ${p.left?.length ? html`<div><h4>Only on screen (${p.left.length})</h4><p class="fine">The aircraft has these, the cockpit doesn't. Use the mouse.</p><ul class="miss">${p.left.map(x => html`<li>${x}</li>`)}</ul></div>` : nothing}</div></details>`;
    })}</div></section>`;
}
/** For the box of one control */
export function inEach(v: View, c: Control): T {
  const rows = v.profiles.map(p => ({ p, texts: meaning(c, p) })).filter(x => x.texts.length && x.texts[0] !== 'the same');
  return rows.length ? html`<h4>In each aircraft</h4><table class="each"><tbody>${rows.map(({ p, texts }) => html`<tr><td>${p.name}</td><td>${texts.join(' + ')}</td></tr>`)}</tbody></table>`
    : v.profiles.length && c.contacts?.length && !v.profiles.some(p => p.same) ? html`<p class="muted">No aircraft uses it yet.</p>` : nothing;
}
