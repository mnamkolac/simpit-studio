// The Designer section: plan a board before it is ordered. Every change goes through core/design.ts, so the drawing,
// the pin tables, the firmware and the sheets of the board follow at once.
import { type TemplateResult, html, nothing } from 'lit-html';
import { live } from 'lit-html/directives/live.js';
import { unsafeHTML } from 'lit-html/directives/unsafe-html.js';
import { type BoardDesign, MAX_EXPANDERS, type PinJob, busPins, chipNets, designProblems, fitBase, jobsOf, partsOf, resize } from '../core/design';
import { type Fit, fitOf } from '../core/fit';
import { type Job, countControls, s, whyNot } from '../core/describe';
import type { Board, Catalog } from '../core/model';
import { boardIds, ownBoards, ownDesigns } from '../core/project';
import { ownBoardForm } from './own-board';
import { boardSVG } from './draw/board';

type T = TemplateResult | typeof nothing;
const LINK: Record<BoardDesign['link'], string> = { rs485: 'RS-485 bus', usb: 'its own USB cable', joystick: 'USB, joystick only' };
const JOB: Record<PinJob, string> = { off: 'not used', sw: 'switch', an: 'analog', enc: 'encoder', led: 'LED', lamp: 'light or meter' };
const option = (value: string, label: string) => html`<option value=${value}>${label}</option>`;

// A design never changes in place, so its fit is worked out once.
const known = new WeakMap<BoardDesign, Map<string, Fit>>();
function fit(cat: Catalog, d: BoardDesign, slot: string): Fit {
  const m = known.get(d) ?? new Map<string, Fit>();
  if (!m.has(slot)) { m.set(slot, fitOf(cat, d, slot)); known.set(d, m); }
  return m.get(slot)!;
}

/** Applies one field of the form. `f` is "name", "link", "expanders", "address.0", "a.0", "pin.D5" and so on. */
export function setField(cat: Catalog, d: BoardDesign, f: string, value: string): BoardDesign {
  const [what, at = ''] = f.split('.') as [string, string?], base = cat.bases.find(b => b.id === d.base)!;
  const expander = (patch: object): BoardDesign => ({ ...d, expanders: d.expanders.map((x, i) => (i === +at ? { ...x, ...patch } : x)) as BoardDesign['expanders'] });
  switch (what) {
    case 'name': return { ...d, name: value.trim().slice(0, 60) || d.name };
    case 'base': return fitBase(d, cat.bases.find(b => b.id === value)!);
    case 'link': return fitBase({ ...d, link: value as BoardDesign['link'] }, base);
    case 'volts': return { ...d, volts: value as BoardDesign['volts'] };
    case 'closedReads': return { ...d, closedReads: value === '1' ? 1 : 0 };
    case 'expanders': return fitBase(resize(d, Math.max(0, Math.min(MAX_EXPANDERS, Math.round(Number(value) || 0)))), base);
    case 'address': return expander({ address: value });
    case 'a': case 'b': return expander({ [what]: value });
    case 'pin': { const { [at]: _, ...rest } = d.pins ?? {}; return { ...d, pins: value ? { ...rest, [at]: value as PinJob } : rest }; }
  }
  return d;
}

function fits(v: Job, d: BoardDesign): T {
  return html`<table class="fit"><tbody>${v.cat.aircraft.slots.map(slot => {
    const f = fit(v.cat, d, slot.id), n = countControls(f.missing), here = boardIds(v.project, slot.id).includes(d.id);
    return html`<tr><td><span class="bd" style="background:${slot.color};color:${slot.ink}">${slot.name}</span></td>
      <td>${n ? html`<details><summary>${n} control${s(n)} left over</summary><ul class="miss">${f.missing.map(x => html`<li><b>${x.label}</b> · ${x.text}<br><span>${whyNot(f.job, x)}</span></li>`)}</ul></details>` : html`<span class="yes">everything fits</span>`}<span class="v">${f.spare} pin${s(f.spare)} free</span></td>
      <td>${here ? html`<span class="muted">in use</span>` : html`<button class="lnk" data-act="use" data-id=${d.id} data-slot=${slot.id}>Use here</button>`}
        <button class="lnk" data-act="fewest" data-id=${d.id} data-slot=${slot.id} title="Find the smallest number of expanders for this slot">Fewest</button></td></tr>`;
  })}</tbody></table>
  <p class="fine">Each slot as if this were its only board. "Fewest" sets the smallest number of expanders that carries as much as ${MAX_EXPANDERS} would.</p>`;
}

function editor(v: Job, d: BoardDesign, board: Board): T {
  const base = v.cat.bases.find(b => b.id === d.base)!, bus = busPins(d, base), bad = designProblems(d, base), links = Object.keys(base.design!.links) as BoardDesign['link'][];
  const select = (f: string, value: string, options: [string, string][], label: string) =>
    html`<select data-d=${d.id} data-df=${f} data-v=${value} aria-label="${d.name}: ${label}">${options.map(([x, t]) => option(x, t))}</select>`;
  const count = (caps: string[]) => board.pins.filter(p => p.caps.some(c => caps.includes(c))).length, n = d.expanders.length;
  const can = [`${count(['sw', 'swp'])} switch inputs`, `${count(['an'])} analog`, `${count(['led'])} LED`, `${count(['pwm'])} PWM`].filter(x => !x.startsWith('0 ')).join(', ');
  const nets = chipNets(board.pack, base.design!.i2c);
  return html`<article class="bslot fw own" id=${d.id}>
    <h3><input type="text" maxlength="60" data-d=${d.id} data-df="name" .value=${live(d.name)} aria-label="Name of this board"> <span class="muted">up to ${can}</span></h3>
    <div class="ctrls">
      <label>Controller ${select('base', d.base, v.cat.bases.map(b => [b.id, b.label]), 'controller')}</label>
      <label>Connects by ${select('link', d.link, links.map(l => [l, LINK[l]]), 'link')}</label>
      <span class="step">Expanders <button class="lnk" data-act="less" data-id=${d.id} aria-label="One expander less" ?disabled=${!n}>−</button><input type="number" min="0" max=${MAX_EXPANDERS} data-d=${d.id} data-df="expanders" .value=${live(String(n))} aria-label="Number of expanders"><button class="lnk" data-act="more" data-id=${d.id} aria-label="One expander more" ?disabled=${n === MAX_EXPANDERS}>+</button></span>
      ${n ? html`<label>Its switches carry ${select('volts', d.volts, [['5 V', '5 V'], ['24 V', '24 V']], 'switch voltage')}</label>
        <label>${d.volts === '24 V' ? 'A closed switch reads, after the optocoupler,' : 'A closed switch goes to'} ${select('closedReads', String(d.closedReads), d.volts === '24 V' ? [['0', '0'], ['1', '1']] : [['0', 'ground (reads 0)'], ['1', 'plus (reads 1)']], 'closed switch')}</label>` : nothing}</div>
    ${bad.length ? html`<ul class="miss bad">${bad.map(x => html`<li>${x}</li>`)}</ul>` : nothing}
    <div class="fgrid"><div>
      ${n ? html`<h4>Expanders, MCP23017</h4><table class="cal"><thead><tr><th>Chip</th><th>Address</th><th>Port A</th><th>Port B</th></tr></thead><tbody>${d.expanders.map((x, i) => {
        const ports: [string, string][] = [['in', '7 switches + 1 LED'], ['out', '8 LEDs']];
        return html`<tr><td>U${i + 1}</td><td>${select(`address.${i}`, x.address, Array.from({ length: 8 }, (_, k) => [`0x2${k}`, `0x2${k}`]), `U${i + 1} address`)}</td><td>${select(`a.${i}`, x.a, ports, `U${i + 1} port A`)}</td><td>${select(`b.${i}`, x.b, ports, `U${i + 1} port B`)}</td></tr>`;
      })}</tbody></table>` : nothing}
      <details><summary>Controller pins${Object.keys(d.pins ?? {}).length ? ` (${Object.keys(d.pins!).length} set)` : ''}</summary>
        <p class="fine">Leave a pin on "anything" and the app picks its job when it places the controls. Set it if your board fixes it.</p>
        <div class="pins">${base.pins.map(p => (bus.has(p.id) ? html`<label><b>${p.id}</b> <span class="muted">${bus.get(p.id)}</span></label>`
          : html`<label><b>${p.id}</b> ${select(`pin.${p.id}`, d.pins?.[p.id] ?? '', [['', 'anything'], ...jobsOf(p, base, d.link).map((j): [string, string] => [j, JOB[j]]), ['off', JOB.off]], `pin ${p.id}`)}</label>`))}</div></details>
      <details><summary>Drawing</summary><div class="scroll bdiag">${unsafeHTML(boardSVG(v, { id: base.short, slot: v.cat.aircraft.slots[0]!.id, board, nth: 0, used: new Map() }))}</div></details>
    </div><div>
      <h4>Does it fit?</h4>${fits(v, d)}
      <details><summary>Parts list</summary><p class="fine">A start for your schematic, not a finished one. The values are the usual ones; check them against your parts.</p>
        <table><tbody>${partsOf(d, base).map(p => html`<tr><td>${p.count} ×</td><td>${p.part}<span class="v">${p.note}</span></td></tr>`)}</tbody></table></details>
      ${n ? html`<details><summary>Connections of the expanders</summary><div class="scroll"><table><thead><tr><th>Chip</th><th>Pin</th><th>Name</th><th>Goes to</th></tr></thead><tbody>${nets.map(x => html`<tr><td>${x.chip}</td><td>${x.pin}</td><td>${x.name}</td><td>${x.to}</td></tr>`)}</tbody></table></div></details>` : nothing}
    </div></div>
    <p class="cfgbar"><button class="lnk" data-act="copy" data-id=${d.id}>Duplicate</button> <button class="lnk" data-act="delete" data-id=${d.id}>Delete</button></p>
  </article>`;
}

export function designer(v: Job, sizing: T, message: string, canUndo: boolean): T {
  const list = ownDesigns(v.project), bought = ownBoards(v.project);
  return html`<section class="sec" id="designer"><div class="wrap"><h2>Board designer</h2>
    <p>Plan a board before you order it. Choose the controller, how it connects and how many I/O expanders it has. Its pins, drawing, firmware and wiring sheet follow, and you see at once whether a slot's controls fit. Your boards are saved with the setup and appear in every board menu. A bought board that is missing from the menus can be described here too: say how many inputs and outputs it has. If it is some kind of Arduino, start from the controller instead and switch off the pins it lacks, then the app writes its firmware.</p>
    ${sizing}
    <p class="cfgbar"><label class="muted">Start from <select id="dfrom" aria-label="Start from">
        <optgroup label="Ready-made designs">${v.cat.designs.map(d => option(`design:${d.id}`, d.name))}</optgroup>
        <optgroup label="Only a controller">${v.cat.bases.map(b => option(`base:${b.id}`, b.label))}</optgroup>
        <optgroup label="A bought board that is not in the list">${option('bought:joystick', 'A game controller board')}${option('bought:other', 'Any other board')}</optgroup></select></label>
      <button class="copy" data-act="new">New board</button>
      <span class="muted" aria-live="polite">${message}</span>${canUndo ? html`<button class="lnk" data-act="undo">Undo</button>` : nothing}</p>
    ${list.length ? list.map(d => { const b = v.cat.board.get(d.id); return b ? editor(v, d, b) : nothing; }) : nothing}${bought.map(b => ownBoardForm(v.cat, b))}${list.length || bought.length ? nothing : html`<p class="muted">No boards of your own yet.</p>`}
  </div></section>`;
}
