// Which aircraft, its panels as lists where there are no drawings, and which board works which panel.
import { html, nothing } from 'lit-html';
import type { Control } from '../generated/aircraft-pack';
import { needsOf, resultOf, tagOf } from '../core/describe';
import { controlsOf, slotsOf, wiredPanels } from '../core/layout';
import { isCockpit } from '../maker/edit';
import { type T, type View, badge, option } from './page';

export function aircraftBar(v: View): T {
  const { pack } = v.cat.aircraft, own = v.library.find(a => a.id === pack.id)?.imported, list = (imported: boolean) => v.library.filter(a => a.imported === imported).map(a => option(a.id, a.name));
  return html`<div class="cfgbar acbar"><label>Aircraft <select id="aircraft" data-v=${pack.id}>${v.library.some(a => a.imported) ? html`<optgroup label="Built in">${list(false)}</optgroup><optgroup label="Mine">${list(true)}</optgroup>` : list(false)}</select></label>
    <button class="lnk" id="importac">Import an aircraft</button>${v.maker ? html`<button class="lnk" id="newcockpit">Make a cockpit</button>${isCockpit(pack) && !v.maker.on ? (own ? html`<button class="lnk" id="mkopen">Change this cockpit</button>` : html`<button class="lnk" id="copycockpit">Change it: make my own version</button>`) : nothing}` : nothing}<input type="file" id="acfile" accept=".json,application/json" hidden>
    ${own ? html`<button class="lnk" id="forgetac">Remove ${pack.name}</button>` : nothing}
    ${v.at === 'aircraft' && v.message ? html`<span class="muted" id="acmsg" aria-live="polite">${v.message}</span>${v.removed ? html`<button class="lnk" id="bringback">Undo</button>` : nothing}` : html`<span class="fine">${v.importHelp}</span>`}</div>`;
}

function row(v: View, c: Control): T {
  const tag = tagOf(v, c), slot = tag && v.cat.aircraft.slot.get(tag.board.slot)!, needs = needsOf(v, c);
  const what = needs.length ? (needs.length > 4 ? `${needs.length} positions` : needs.map(n => n.text).join(', ')) : 'not wired';
  return html`<tr data-id=${c.id}><td>${c.label}<span class="v">${what}</span></td><td>${tag ? badge(slot!, v.mode === 'pin' ? tag.pin : tag.short) : html`<span class="muted">${!needs.length ? '' : resultOf(v, needs[0]!).status === 'no-board' ? 'no board yet' : 'no pin'}</span>`}</td></tr>`;
}
/** Every panel as a list. A tap on a row opens the same box as a tap on a drawing. */
export function panelList(v: View): T {
  const ac = v.cat.aircraft, words = v.find.toLowerCase().split(/\s+/).filter(Boolean);
  const panels = ac.pack.panels.map(p => ({ p, list: ac.controls.filter(c => c.panel === p.id && words.every(w => `${p.name} ${c.label} ${c.signals?.join(' ')}`.toLowerCase().includes(w))) })).filter(x => x.list.length);
  return html`<section class="sec" id="controls"><div class="wrap"><h2>Controls</h2>
    <p>Panel by panel, because this aircraft has no drawings. Tap a control for its wiring.</p>
    <p class="cfgbar"><label>Find <input type="search" id="find" .value=${v.find} placeholder="name, panel or id"></label><span class="muted">${panels.reduce((n, x) => n + x.list.length, 0)} controls</span></p>
    <div class="plist">${panels.map(({ p, list }) => html`<section class="tbl"><h3>${p.name}</h3><table><tbody>${list.map(c => row(v, c))}</tbody></table></section>`)}</div></div></section>`;
}

/** Panels are usually on the board the pack suggests; here they can be moved. */
export function moves(v: View): T {
  const { slots } = v.cat.aircraft, panels = wiredPanels(v.cat), moved = Object.keys(v.project.slotOf ?? {}).length;
  return html`<details class="moves"><summary>Move a panel to another board${moved ? ` (${moved} control${moved === 1 ? '' : 's'} moved)` : ''}</summary>
    <div class="scroll"><table class="stat"><thead><tr><th>Panel</th><th>Contacts</th><th>Slot</th></tr></thead><tbody>${panels.map(p => {
      const at = slotsOf(v.cat, p.id);
      return html`<tr><td>${p.name}</td><td>${controlsOf(v.cat, p.id).reduce((n, c) => n + c.contacts!.length, 0)}</td><td><select data-panel=${p.id} data-v=${at.length === 1 ? at[0]! : ''} aria-label="Slot for ${p.name}">
        ${at.length === 1 ? nothing : option('', at.join(' + '))}${slots.map(s => option(s.id, `${s.id} · ${s.name}`))}${option('+', 'A new slot')}</select></td></tr>`;
    })}</tbody></table></div></details>`;
}
