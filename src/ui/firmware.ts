// The Firmware section: what each target would generate, what is still missing, and the settings only the builder knows.
// It shows any target; what a target needs or warns about comes from the target itself.
import { type TemplateResult, html, nothing } from 'lit-html';
import { live } from 'lit-html/directives/live.js';
import type { BoardJob, ProjectJob, Wired } from '../core/jobs';
import { s } from '../core/describe';
import type { Calibration } from '../core/project';
import type { Built, GeneratedFile, Target } from '../targets/types';

export interface Output { target: Target; boards: Built[]; shared: GeneratedFile[] }
interface Shown { outputs: Output[]; ways: Target[]; jobs: ProjectJob; shop: boolean; outputMessage: string; outputAt: string; sheet: string }
type T = TemplateResult | typeof nothing;

export const filesOf = (o: Output): GeneratedFile[] => [...o.boards.flatMap(b => b.files), ...o.shared];
const errors = (b: Built) => b.problems.filter(p => p.level === 'error');
const names = (list: Built[]) => list.map(b => b.job.name).join(', ');

// ------------------------------------------------------------------ settings of a board
function settings(j: BoardJob, target: Target): T {
  const { links = {} } = j.main.board.pack, both = links.rs485 && links.usbSerial;
  const menus = j.boards.filter(b => b.board.pack.addressSets).map(b => {
    const now = JSON.stringify(j.project.boards[b.slot]?.[b.nth]?.chipAddresses ?? null);
    return html`<label>${b.id} address jumpers <select data-jumpers=${`${b.slot}:${b.nth}`} data-v=${now === 'null' ? '' : now}>
      <option value="">choose</option>${b.board.pack.addressSets!.map(x => html`<option value=${JSON.stringify(x.addresses)}>${x.name}</option>`)}</select></label>`;
  });
  if (!both && !menus.length && j.link === 'usb') return nothing;
  return html`<div class="ctrls">
    ${both ? html`<label>Link <select data-link=${`${j.main.slot}:${j.main.nth}`} data-v=${j.link}><option value="rs485">RS-485 bus</option>${target.mainBoard || j.link === 'main' ? html`<option value="main">Main board: USB and the bus</option>` : nothing}<option value="usb">USB cable</option></select></label>` : nothing}
    ${j.link !== 'usb' ? html`<label>Bus address <input type="number" min="1" max="126" data-address=${`${j.main.slot}:${j.main.nth}`} .value=${live(String(j.address))}></label>` : nothing}
    ${menus}</div>`;
}

// ------------------------------------------------------------------ numbers
const field = (w: Wired, f: keyof Calibration, hint: string, max: number, label: string) => html`<input type="number" min="0" max=${max} data-cal=${w.need.key} data-f=${f}
  placeholder=${hint} .value=${live(String(w.cal[f] ?? ''))} aria-label="${w.need.label}, ${w.need.text}: ${label}">`;
const reverse = (w: Wired) => html`<label class="rev"><input type="checkbox" data-cal=${w.need.key} data-f="reverse" .checked=${live(!!w.cal.reverse)}> reversed</label>`;
const pin = (w: Wired) => `${w.board.id}·${w.pins.map(p => p.id).join('+')}`;

function numbers(j: BoardJob): T {
  const all = j.tasks.flatMap(t => t.wired.map(w => ({ t, w }))), of = (...modes: string[]) => all.filter(x => modes.includes(x.t.logic.mode));
  const open = of('position').filter(({ w }) => w.value === null || w.need.contact.valueSource === 'assumed' || w.cal.value !== undefined)
    .sort((a, b) => Number(b.w.value === null) - Number(a.w.value === null));
  const hid = j.asHid.map(w => ({ w })), pots = [...of('analog', 'follow'), ...hid.filter(({ w }) => w.axis)], encoders = [...of('encoder'), ...hid.filter(({ w }) => w.need.type === 'enc')];
  const changed = [...pots, ...encoders].filter(({ w }) => Object.keys(w.cal).length).length;
  return html`${open.length ? html`<h4>Check in the cockpit (${open.length})</h4>
      <p class="fine">Type the number you see for this position. A grey number is assumed; typing it confirms it.</p>
      <table class="cal"><tbody>${open.map(({ t, w }) => html`<tr class=${w.value === null ? 'ask' : nothing}><td>${w.need.label}<span class="v">${w.need.text} · ${pin(w)}${w.need.contact.valueNote ? html`<br>${w.need.contact.valueNote}` : nothing}</span></td>
        <td>${field(w, 'value', w.need.contact.value === null || w.need.contact.value === undefined ? '?' : String(w.need.contact.value), t.signal?.write?.setMax ?? 65535, 'value')}</td></tr>`)}</tbody></table>` : nothing}
    ${pots.length || encoders.length ? html`<details><summary>Calibrate pots and encoders${changed ? ` (${changed} set)` : ''}</summary>
      ${pots.length ? html`<p class="fine">Lowest and highest reading of each pot, 0 to 1023. Empty = the full range.</p>
        <table class="cal"><tbody>${pots.map(({ w }) => html`<tr><td>${w.need.label}<span class="v">${pin(w)}</span></td>
          <td class="two">${field(w, 'min', '0', 1023, 'lowest reading')}${field(w, 'max', '1023', 1023, 'highest reading')}${reverse(w)}</td></tr>`)}</tbody></table>` : nothing}
      ${encoders.length ? html`<p class="fine">Signal changes per click of each encoder: 4 on most, 2 or 1 on some.</p>
        <table class="cal"><tbody>${encoders.map(({ w }) => html`<tr><td>${w.need.label}<span class="v">${pin(w)}</span></td>
          <td class="two"><select data-cal=${w.need.key} data-f="stepsPerDetent" data-v=${String(w.cal.stepsPerDetent ?? 4)} aria-label="${w.need.label}: changes per click">${[1, 2, 4, 8].map(n => html`<option value=${n}>${n}</option>`)}</select>${reverse(w)}</td></tr>`)}</tbody></table>` : nothing}
    </details>` : nothing}`;
}

// ------------------------------------------------------------------ one board, one target
function card(b: Built, project: ProjectJob, target: Target): T {
  const { job: j } = b, bad = errors(b), notes = b.problems.filter(p => p.level === 'warning');
  const item = (p: Built['problems'][number]) => html`<li data-id=${project.cat.aircraft.need.get(p.key ?? '')?.control?.id ?? nothing}>${p.text}</li>`;
  return html`<article class="bslot fw" id="fw-${j.id.toLowerCase()}">
    <h3><span class="bd" style="background:${j.slot.color};color:${j.slot.ink}">${j.id} · ${j.name}</span> <span class="muted">${j.boards.map(x => x.board.pack.short).join(' + ')}</span>
      ${bad.length ? html`<span class="state bad">${bad.length} to solve</span>` : html`<span class="state ok">Ready</span>`}</h3>
    ${target.says ? html`<p class="fine">${target.says(j, project)}</p>` : nothing}${settings(j, target)}
    <div class="fgrid"><div>
      ${bad.length ? html`<h4 class="bad">To solve first</h4><ul class="miss">${bad.map(item)}</ul>` : nothing}
      ${notes.length ? html`<h4>Good to know</h4><ul class="miss">${notes.map(item)}</ul>` : nothing}
      ${!bad.length && !notes.length ? html`<p class="muted okk">Nothing open.</p>` : nothing}
      ${b.files[0] ? html`<details><summary>Show ${b.files[0].path}</summary><pre>${b.files[0].text}</pre></details>` : nothing}
    </div><div>${numbers(j)}</div></div></article>`;
}

/** One card per board: what is open, settings, numbers, the sketch itself */
export const cards = (v: Shown, o: Output): T => html`${o.boards.map(b => card(b, v.jobs, o.target))}`;
export function noFirmware({ outputs, jobs: project }: Shown): T {
  const targets = outputs.filter(o => !o.target.sheet), none = project.jobs.filter(j => !targets.some(o => o.boards.some(b => b.job === j)));
  return none.length ? html`<p class="note">${none.map(j => `${j.name}: ${j.main.board.pack.short}`).join(', ')}. No firmware needed: ${none.length === 1 ? 'this board is' : 'these boards are'} ready to use. See the binding sheet below.</p>` : nothing;
}
export function firmware(v: Shown): T {
  const { outputs, ways, shop, outputMessage, outputAt } = v, targets = outputs.filter(o => !o.target.sheet);
  return html`<section class="sec" id="firmware"><div class="wrap"><h2>Firmware</h2>
    ${shop ? html`<div id="shophost"></div>` : nothing}
    ${ways.length > 1 ? html`<p class="cfgbar"><label>Kind <select id="firmwareway" data-v=${outputs.find(o => o.target.group)!.target.id}>${ways.map(t => html`<option value=${t.id}>${t.name}</option>`)}</select></label></p>` : nothing}
    ${targets.filter((o, i) => !i || o.boards.length).map(o => {
      const message = outputAt === o.target.id ? outputMessage : '';
      const ready = o.boards.filter(b => b.files.length), open = o.boards.filter(b => !b.files.length), notes = o.shared.filter(f => f.note);
      return html`<p>${o.target.about}</p>
        <p class="cfgbar"><button class="copy" data-zip=${o.target.id} ?disabled=${!ready.length}>Download firmware (${ready.length} board${s(ready.length)})</button>
          <span class="muted">${!o.boards.length ? 'Pick a board above first.' : [ready.length ? `Ready: ${names(ready)}.` : '', open.length ? `Waiting: ${names(open)}, see below.` : ''].join(' ')}</span>
          <span class="muted" aria-live="polite">${message}</span></p>
        ${notes.map(f => html`<p class="note"><b>${f.path.split('/').at(-1)}</b> ${f.note}</p>`)}
        ${cards(v, o)}`;
    })}
    ${noFirmware(v)}</div></section>`;
}
/** The document the Sheets section shows: a target and one board, or all of them */
export function sheetOf(outputs: Output[], want: string): { output: Output; file: GeneratedFile; id: string } | null {
  const [id, job] = want.split(':'), list = outputs.filter(o => o.target.sheet && o.boards.length), output = list.find(o => o.target.id === id) ?? list[0];
  if (!output) return null;
  const b = output.boards.find(x => x.job.id === job);
  return { output, file: b ? b.files[0]! : output.shared[0]!, id: `${output.target.id}:${b ? b.job.id : ''}` };
}
export const sheetPaper = (now: NonNullable<ReturnType<typeof sheetOf>>): T => html`<iframe class="paper" title=${now.output.target.name} .srcdoc=${live(now.file.text)}></iframe>`;
export function sheets({ outputs, sheet, outputMessage, outputAt }: Shown): T {
  const now = sheetOf(outputs, sheet);
  return html`<section class="sec" id="sheets"><div class="wrap"><h2>Sheets to print</h2>
    ${now ? html`<p>${now.output.target.about}</p><p class="cfgbar"><select id="sheet" data-v=${now.id} aria-label="Sheet">${outputs.filter(o => o.target.sheet && o.boards.length).map(o => html`<optgroup label=${o.target.name}>
        <option value="${o.target.id}:">${o.target.name}: all boards</option>${o.boards.map(b => html`<option value="${o.target.id}:${b.job.id}">${o.target.name}: ${b.job.name}</option>`)}</optgroup>`)}</select>
        <button class="copy" id="printsheet">Print</button> <button class="lnk" id="savesheet">Save as a file</button>
        <span class="muted" aria-live="polite">${outputAt === 'sheet' ? outputMessage : ''}</span></p>
      ${sheetPaper(now)}`
    : html`<p class="muted">Pick a board above first.</p>`}</div></section>`;
}
export const zipName = (o: Output, aircraft: string) => `${aircraft}-${o.target.id}.zip`;
export const countText = (n: number) => `${n} file${s(n)}`;
