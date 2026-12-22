// The form for a bought board the app doesn't know.
import { type TemplateResult, html, nothing } from 'lit-html';
import { live } from 'lit-html/directives/live.js';
import { s } from '../core/describe';
import type { Catalog } from '../core/model';
import { FIELDS, type OwnBoard, ownBoardProblems, pinNames } from '../core/own-board';

export function setOwnField(b: OwnBoard, f: string, value: string): OwnBoard {
  if (f === 'name') return { ...b, name: value.trim().slice(0, 60) || b.name };
  if (f === 'encoderPairs') { const { encoderPairs: _, ...rest } = b; return value ? { ...rest, encoderPairs: true } : rest; }
  return { ...b, [f]: value.trim().slice(0, 400) };
}
export function ownBoardForm(cat: Catalog, b: OwnBoard): TemplateResult {
  const bad = ownBoardProblems(b), select = (f: string, value: string, options: [string, string][]) => html`<select data-ob=${b.id} data-of=${f} data-v=${value}>${options.map(([x, t]) => html`<option value=${x}>${t}</option>`)}</select>`;
  return html`<article class="bslot fw own" id=${b.id}>
    <h3><input type="text" maxlength="60" data-ob=${b.id} data-of="name" .value=${live(b.name)} aria-label="Name of this board"> <span class="muted">a bought board, as you describe it</span></h3>
    <div class="ctrls"><label>Windows sees it as ${select('link', b.link, [['joystick', 'a game controller'], ['other', 'something else, it has its own program']])}</label>
      <label>Its inputs carry ${select('volts', b.volts, ['3.3 V', '5 V', '12 V', '24 V'].map(x => [x, x]))}</label></div>
    ${bad.length ? html`<ul class="miss bad">${bad.map(x => html`<li>${x}</li>`)}</ul>` : nothing}
    <div class="obf">${FIELDS.map(f => { const n = pinNames(b[f.id], f.id).names.length; return html`<label><span>${f.name}</span><input type="text" data-ob=${b.id} data-of=${f.id} .value=${live(b[f.id])} placeholder=${f.hint} aria-label="${b.name}: ${f.name}"><em>${n} pin${s(n)}</em></label>`; })}
      <label class="rev"><input type="checkbox" data-ob=${b.id} data-of="encoderPairs" .checked=${live(!!b.encoderPairs)}> two neighbouring switch inputs can take an encoder</label></div>
    <p class="fine">Type how many it has (32), or the names printed on it (D2-D13, A0). One pin may stand in several fields.</p>
    <p class="cfgbar">${cat.board.has(b.id) ? cat.aircraft.slots.map(x => html`<button class="lnk" data-act="useboard" data-id=${b.id} data-slot=${x.id}>Use for ${x.name}</button> `) : nothing}<button class="lnk" data-act="delete" data-id=${b.id}>Delete</button></p>
  </article>`;
}
