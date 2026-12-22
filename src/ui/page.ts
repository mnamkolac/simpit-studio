// The page as lit-html templates. State lives in app.ts; ids and classes match style.css.
// Dropdowns carry their value in data-v: app.ts applies it after each render, when the options exist.
import { type TemplateResult, html, nothing } from 'lit-html';
import { unsafeHTML } from 'lit-html/directives/unsafe-html.js';
import type { AircraftPack, Control, Slot } from '../generated/aircraft-pack';
import {
  type Job, countControls, hintOf, linkOf, needsOf, noteOf, ordinal, ordinalShort, pairPart, pinShort, resultOf, s, slotOfControl, statsOf, unplaced, valueOf, whyNot,
} from '../core/describe';
import { type Board, type Catalog, type Need, mainBoards, moreBoards, presetOf } from '../core/model';
import { type PlacedBoard, boardsIn, choicesFor, isPlaced, keysOn } from '../core/place';
import { asPreset, boardIds } from '../core/project';
import { aircraftBar, moves, panelList } from './aircraft';
import { designer } from './designer';
import { flies, inEach } from './flies';
import { boardSVG } from './draw/board';
import { round } from './draw/svg';
import { type TagMode, zoneSVG } from './draw/zone';
import { type Output, firmware, sheets } from './firmware';
import { sizing } from './sizing';
import { startFrom } from '../core/fit';
import type { ProjectJob } from '../core/jobs';
import type { Target } from '../targets/types';
import type { Profile } from '../core/profile';
import type { Editor } from './profiles';
import type { Volts } from '../core/size';
import type { Stage } from './guide';

/** `picture`, `second`: drawings of it; `about`: its size and what it can fly */
export interface AircraftEntry { id: string; name: string; imported: boolean; picture?: string; second?: string; about?: string }

export interface View extends Job { /** null: only the whole page */ stage: Stage | null; /** The drawing shown in a step */ zone: string; /** Name of the cockpit somebody already worked on */ known: string; /** Names of the sims */ sims: string[]; packs: Catalog; packVersion: number; profiles: Profile[]; maker: MakerView | null; /** The Fly section draws itself into #flyhost */ fly: boolean; /** So does compiling and uploading, into #shophost: only in the Windows app */ shop: boolean; editor: Editor | null; /** Kinds of firmware to choose from */ ways: Target[]; /** Just removed, for Undo */ removed: AircraftPack | null; volts: Record<string, Volts>; mode: TagMode; selected: string | null; open: boolean; message: string; canUndo: boolean; at: 'boards' | 'designer' | 'aircraft'; library: AircraftEntry[]; importHelp: string; find: string; sheet: string; csvMessage: string; outputs: Output[]; jobs: ProjectJob; outputMessage: string; outputAt: string }
export type T = TemplateResult | typeof nothing;
export interface MakerView { on: boolean; view(): T }

const STATUS: Record<string, string> = { mechanical: 'Mechanical only', 'not-simulated': 'Not simulated in ', 'no-pin': 'No pin left', implied: 'No contact (implied)' };
export const statusText = (v: Job, c: Control) => (STATUS[c.status] ?? '') + (c.status === 'not-simulated' ? v.cat.aircraft.pack.sim.name : '');
const presetName = (v: Job) => presetOf(v.cat, v.project.preset)?.name ?? null;
/** Pack texts may use **bold**. */
const rich = (t = '') => t.split('**').map((x, i) => (i % 2 ? html`<b>${x}</b>` : x));
export const badge = (slot: Slot, t: string) => html`<span class="bd" style="background:${slot.color};color:${slot.ink}">${t}</span>`;
export const whereOf = (v: Job, c: Control) => {
  const p = v.cat.aircraft.panel.get(c.panel)!, z = v.cat.aircraft.zone.get(p.zone ?? '');
  return z ? `${z.name} · ${p.name}` : p.name;
};

// ------------------------------------------------------------------ board menus
export const option = (value: string, label: string) => html`<option value=${value}>${label}</option>`;
/** Boards under their headings, in menu order */
export const grouped = (list: Board[], name: (b: Board) => string) => [...new Set(list.map(b => b.pack.menu ?? 'Other boards'))].map(m =>
  html`<optgroup label=${m}>${list.filter(b => (b.pack.menu ?? 'Other boards') === m).map(b => option(b.id, name(b)))}</optgroup>`);
const firstMenu = (v: Job, slot: Slot) => html`<select class="kind" data-slot=${slot.id} data-v=${boardIds(v.project, slot.id)[0] ?? ''} aria-label="Board for ${slot.name}">
  ${option('', 'No board')}${grouped(mainBoards(v.cat), b => b.pack.label)}</select>`;
/** Every board after the first has a menu of its own, and there is always one more to add another */
export const nextMenu = (v: Job, slot: Slot, nth: number, name: (b: Board) => string, easy: Board[] = []) => {
  const ids = boardIds(v.project, slot.id), list = moreBoards(v.cat, ids.slice(0, nth));
  return html`<select class="kind2" data-slot=${slot.id} data-nth=${nth > 1 || easy.length ? nth : nothing} data-v=${ids[nth] ?? ''} aria-label="${ordinal(nth)[0]!.toUpperCase() + ordinal(nth).slice(1)} board for ${slot.name}">
    ${option('', 'none')}${easy.length ? html`<optgroup label="Easy to get">${easy.map(b => option(b.id, name(b)))}</optgroup>` : nothing}${grouped(list.filter(b => !easy.includes(b)), name)}</select>`;
};
/** Menus from the second board on. `extra`: what the first map didn't have */
const nextMenus = (v: Job, slot: Slot, label: (nth: number) => string, name: (b: Board) => string) =>
  boardIds(v.project, slot.id).map((_, i) => html`<label class=${i ? 'extra' : nothing}>${label(i + 1)} ${nextMenu(v, slot, i + 1, name)}</label>`);

// ------------------------------------------------------------------ cards
function bars(v: Job, b: PlacedBoard): T {
  const color = v.cat.aircraft.slot.get(b.slot)!.color;
  return html`${b.board.pack.groups.map(g => {
    const pins = b.board.pins.filter(p => p.group === g.id), used = pins.filter(p => keysOn(b, p.id).length).length;
    return html`<div class="bar${used === pins.length ? ' full' : ''}"><span>${g.name}</span><i><s style="width:${round((100 * used) / pins.length)}%;background:${color}"></s></i><em>${used}/${pins.length}</em></div>`;
  })}`;
}
/** Where the controls of a slot went that has none left */
const given = (v: Job, slot: Slot) => [...new Set(v.cat.aircraft.needs.filter(n => n.contact.slot === slot.id).map(n => v.cat.aircraft.slot.get(n.slot)!.name))].join(' and ');
function card(v: Job, slot: Slot): T {
  const empty = !v.cat.aircraft.needsOf.get(slot.id)!.length && !boardIds(v.project, slot.id).length && !!given(v, slot);
  const [first, ...others] = boardsIn(v.placed, slot.id), missing = countControls(unplaced(v, slot.id));
  const link = !first ? 'No board chosen yet' : first.board.id === presetOf(v.cat, v.project.preset)?.boards[slot.id] ? slot.link : first.board.pack.link;
  return html`<article class="card"><header>${badge(slot, `${slot.id} · ${slot.name}`)}${firstMenu(v, slot)}</header>
    ${empty ? html`<p class="muted">Needs no board: its controls are on ${given(v, slot)}.</p>` : html`<p>${slot.where}<br><span class="muted">${link}</span></p>
    ${first ? bars(v, first) : html`<p class="muted">${countControls(v.cat.aircraft.needsOf.get(slot.id)!)} controls wait for a board.</p>`}
    ${others.map(b => html`<div class="sub">+ ${b.id} · ${b.board.pack.short}</div>${bars(v, b)}`)}
    ${first && (missing || others.length) && !asPreset(v.cat, v.project, slot.id) ? html`<div class="more">
      ${missing ? html`<a class="warn" href="#boards-${slot.id.toLowerCase()}">${missing} control${s(missing)} without a pin</a>` : nothing}
      ${nextMenus(v, slot, i => `${ordinalShort(i)} board`, b => b.pack.short)}</div>` : nothing}`}
  </article>`;
}
function intro(v: Job): T {
  const { pack, slots, needs } = v.cat.aircraft, bs = v.placed.boards;
  const placed = needs.filter(n => isPlaced(resultOf(v, n)) && (n.control?.status === 'wired' || n.control?.status === 'no-pin'));
  const pins = bs.reduce((n, b) => n + b.used.size, 0), all = slots.every(x => asPreset(v.cat, v.project, x.id));
  const boards = (all && presetOf(v.cat, v.project.preset)?.boardsText) || (bs.length ? `${bs.length} board${s(bs.length)}` : 'no boards yet');
  const what = `${pack.shortName ?? pack.name} control that ${pack.sim.name} simulates`;
  return html`<p>${bs.length ? `Every ${what}, placed on a pin:` : `Pick a board for each slot below and every ${what} is placed on a pin:`}
    <span id="n-ctl">${countControls(placed)}</span> controls on <span id="n-in">${pins}</span> pins of <span id="n-boards">${boards}</span>.
    ${rich(pack.texts?.intro)} Tap any switch for its wiring, or read the pin tables below.</p>`;
}

// ------------------------------------------------------------------ boards section
function stats(v: Job, b: PlacedBoard): T {
  return html`<table class="stat"><thead><tr><th>${b.id} · ${b.board.pack.short}</th><th>Used</th><th>Free</th></tr></thead><tbody>
    ${statsOf(v, b).map(x => (x.has ? html`<tr><td>${x.name}</td><td>${x.used}</td><td>${x.free}</td></tr>` : html`<tr class="spare"><td>${x.name}</td><td colspan="2">not on this board</td></tr>`))}</tbody></table>`;
}
function problems(v: Job, slot: Slot): T {
  const needs = v.cat.aircraft.needsOf.get(slot.id)!, missing = needs.filter(n => !isPlaced(resultOf(v, n))), clash = needs.filter(n => resultOf(v, n).conflicts);
  if (!missing.length && !clash.length) return html`<p class="muted okk">Every control in this slot has a pin.</p>`;
  const item = (n: Need, t: string) => html`<li data-id=${n.control?.id ?? nothing}><b>${n.label}</b> · ${n.text}<br><span>${t}</span></li>`;
  const shares = (n: Need) => {
    const r = resultOf(v, n);
    return `shares ${r.board!.id}·${r.choice!.id} with ${r.conflicts!.map(k => v.cat.aircraft.need.get(k)!.label).join(', ')}`;
  };
  return html`${missing.length ? html`<h4>Not placed (${missing.length})</h4><ul class="miss">${missing.map(n => item(n, whyNot(v, n)))}</ul>` : nothing}
    ${clash.length ? html`<h4 class="bad">Conflicts (${clash.length})</h4><ul class="miss">${clash.map(n => item(n, shares(n)))}</ul>` : nothing}`;
}
function ownVersion(v: Job, slot: Slot, b?: PlacedBoard): T {
  if (!b || !v.cat.designs.length) return nothing;
  if (b.board.own) return html` <a class="lnk" href="#${b.board.id}">Edit this board</a>`;
  return startFrom(v.cat, b.board) ? html` <button class="lnk" data-act="customise" data-slot=${slot.id}>Make my own version</button>` : nothing;
}
function boardSlot(v: Job, slot: Slot): T {
  const bs = boardsIn(v.placed, slot.id), preset = presetName(v), same = asPreset(v.cat, v.project, slot.id);
  return html`<article class="bslot" id="boards-${slot.id.toLowerCase()}"><h3>${badge(slot, `${slot.id} · ${slot.name}`)} <span class="muted">${slot.where}</span></h3>
    <div class="ctrls"><label>Board ${firstMenu(v, slot)}</label>
      ${nextMenus(v, slot, i => `${ordinal(i)[0]!.toUpperCase()}${ordinal(i).slice(1)} board`, b => b.pack.label)}
      ${same ? html`<span class="muted">as in ${preset}</span>` : html`<button class="lnk" data-reset=${slot.id}>Reset ${slot.name}${preset ? ` to ${preset}` : ''}</button>`}${ownVersion(v, slot, bs[0])}</div>
    ${bs.length ? html`<div class="bgrid"><div>
        ${bs.map(b => html`<figure class="bdiag"><div class="scroll">${unsafeHTML(boardSVG(v, b))}</div><figcaption>${b.board.pack.note}</figcaption></figure>`)}</div>
      <div class="side">${bs.map(b => stats(v, b))}<p class="fine">Free counts overlap: one pin can count under several rows.</p>${problems(v, slot)}</div></div>`
    : html`<p class="muted">No board chosen yet. Pick one above and its ${countControls(v.cat.aircraft.needsOf.get(slot.id)!)} controls are placed automatically.</p>`}
  </article>`;
}

// ------------------------------------------------------------------ tables
const HEAD = ['Pin', 'Bit', 'Function'];
function pinRows(v: Job, b: PlacedBoard, link: string): T[] {
  const rows: T[] = [], collapse = new Set(b.board.pack.groups.filter(g => g.collapse).map(g => g.id));
  // data-l labels the cells when a narrow screen stacks them
  const spare = (pin: string, bit: string, t: string) => rows.push(html`<tr class="spare"><td data-l="Pin">${pin}</td><td data-l="Bit">${bit}</td><td data-l="Function">${t}</td><td data-l=${link}></td></tr>`);
  let run: string[] = [];
  const flush = () => { if (run.length) spare(run.length === 1 ? run[0]! : `${run[0]}–${run.at(-1)}`, '', `spare (${run.length})`); run = []; };
  for (const p of b.board.pins) {
    const keys = keysOn(b, p.id);
    if (!keys.length && collapse.has(p.group)) { run.push(p.id); continue; }
    flush();
    if (!keys.length) { spare(p.id, p.text, 'spare'); continue; }
    const needs = keys.map(k => v.cat.aircraft.need.get(k)!), n = needs[0]!, r = resultOf(v, n);
    if (!isPlaced(r)) continue;
    rows.push(html`<tr data-id=${n.control?.id ?? nothing} class=${keys.length > 1 ? 'cf' : nothing}><td data-l="Pin"><b>${p.id}</b></td><td data-l="Bit">${p.text}</td>
      <td data-l="Function">${needs.map(x => x.label).join(' / ')}<span class="v">${valueOf(v, n, b) + pairPart(r, p.id)}</span></td><td data-l=${link}><code>${linkOf(n, r)}</code></td></tr>`);
  }
  flush();
  return rows;
}
function pinTable(v: Job, b: PlacedBoard): T {
  const slot = v.cat.aircraft.slot.get(b.slot)!, link = b.board.hidOnly ? 'HID' : v.cat.aircraft.pack.sim.link;
  return html`<section class="tbl" id="pins-${slot.name.toLowerCase()}${b.nth ? `-${b.nth + 1}` : ''}"><h3>${badge(slot, `${b.id} · ${slot.name}`)} ${b.board.pack.short}, ${b.board.pack.volts}</h3>
    <div class="scroll"><table class="stack"><thead><tr>${[...HEAD, link].map(x => html`<th>${x}</th>`)}</tr></thead><tbody>${pinRows(v, b, link)}</tbody></table></div></section>`;
}
function notWired(v: Job): T {
  const link = v.cat.aircraft.pack.sim.link;
  const list = v.cat.aircraft.controls.filter(c => c.status !== 'wired' && !(c.status === 'no-pin' && needsOf(v, c).some(n => isPlaced(resultOf(v, n)))));
  return html`<table class="stack"><thead><tr><th>Control</th><th>Status</th><th>${link}</th><th>Why</th></tr></thead><tbody id="nwbody">
    ${list.map(c => html`<tr data-id=${c.id}><td data-l="Control">${c.label}</td><td data-l="Status">${statusText(v, c)}</td><td data-l=${link}><code>${c.signals?.join(', ') || '—'}</code></td><td data-l="Why">${noteOf(v, c)}</td></tr>`)}</tbody></table>`;
}

// ------------------------------------------------------------------ inspector
const brief = (n: Need) => n.label + ((n.control?.contacts?.length ?? 0) > 1 ? ' ' + n.text : '');
function pinMenu(v: Job, n: Need): T {
  const r = resultOf(v, n), o = v.project.overrides[n.key];
  const group = (b: PlacedBoard) => {
    const choices = choicesFor(n, b.board);
    return choices.length ? html`<optgroup label="${b.id} · ${b.board.pack.label}">${choices.map(c => {
      const others = [...new Set(c.pins.flatMap(p => keysOn(b, p).filter(k => k !== n.key)))].map(k => brief(v.cat.aircraft.need.get(k)!));
      const pins = c.pins.map(p => b.board.pin.get(p)!);
      return option(`${b.id}:${c.id}`, `${c.id} · ${pins.length > 1 ? pins.map(p => p.short).join('+') : pins[0]!.text}${others.length ? ' — used by ' + others.join(', ') : ''}`);
    })}</optgroup>` : nothing;
  };
  return html`<div class="ovl"><select class="ovs" data-k=${n.key} data-v=${o ?? ''} aria-label="Pin for ${n.label}, ${n.text}">
      ${option('', 'Auto' + (o === undefined && isPlaced(r) ? ` (${r.board.id}·${r.choice.id})` : ''))}${boardsIn(v.placed, n.slot).map(group)}${option('none', 'Not wired')}</select>
    ${o === undefined ? nothing : html`<button class="lnk" data-rk=${n.key}>Reset to auto</button>`}</div>
    ${r.conflicts ? html`<p class="bad">Conflict: ${r.board!.id}·${r.choice!.id} is also set for ${r.conflicts.map(k => brief(v.cat.aircraft.need.get(k)!)).join(', ')}.</p>` : nothing}`;
}
function contactRows(v: Job, n: Need, hints: boolean): T {
  const r = resultOf(v, n), hint = hints && isPlaced(r) ? hintOf(v, n, r) : '';
  return html`${isPlaced(r)
    ? html`<tr><td>${badge(v.cat.aircraft.slot.get(r.board.slot)!, `${r.board.id}·${r.choice.id}`)}</td><td>${pinShort(r)}<br><span class="muted">${valueOf(v, n, r.board)}</span></td><td><code>${linkOf(n, r)}</code></td></tr>`
    : html`<tr><td><span class="bd nob">${r.status === 'off' ? 'off' : 'no pin'}</span></td><td>${n.text}<br><span class="muted">${whyNot(v, n)}</span></td><td><code>${linkOf(n, r)}</code></td></tr>`}
    <tr class="ov"><td colspan="3">${pinMenu(v, n)}${hint ? html`<p class="hint">${hint}</p>` : nothing}</td></tr>`;
}
/** Every contact with its pin, and a menu to change it */
export function pinsOf(v: View, c: Control): T {
  const needs = needsOf(v, c), slot = slotOfControl(v, c);
  const full = needs.length > 0 && (c.status === 'wired' || needs.some(n => isPlaced(resultOf(v, n))));
  return html`${full ? html`<table><tbody>${needs.map(n => contactRows(v, n, !!slot && !asPreset(v.cat, v.project, slot)))}</tbody></table>`
    : html`<p><b>${statusText(v, c)}</b></p>${c.signals?.length ? html`<p><code>${c.signals.join(', ')}</code></p>` : nothing}
      ${needs.length ? html`<table><tbody>${needs.map(n => html`<tr class="ov"><td colspan="3">${pinMenu(v, n)}</td></tr>`)}</tbody></table>` : nothing}`}`;
}
function inspector(v: View): T {
  const c = v.cat.aircraft.control.get(v.selected ?? '');
  if (!c) return nothing;
  const note = noteOf(v, c);
  return html`<h3>${c.label}</h3><div class="w">${whereOf(v, c)}</div>
    ${pinsOf(v, c)}
    ${c.positions ? html`<p><b>Positions:</b> ${c.positions}</p>` : nothing}${note ? html`<p>${note}</p>` : nothing}${inEach(v, c)}`;
}

export const license = (): T => html`<div class="wrap" id="license">© 2026 mnamkolac. Free software under the <a href="https://www.gnu.org/licenses/gpl-3.0.html" target="_blank" rel="noopener">GNU GPL 3</a>, without any warranty: an untested prototype, so check everything before you order or flash. <a href="https://github.com/mnamkolac/simpit-studio" target="_blank" rel="noopener">Source code and licenses</a></div>`;

// ------------------------------------------------------------------ the page
export function page(v: View): T {
  const { pack, slots } = v.cat.aircraft, zones = pack.zones ?? [], preset = presetName(v), overrides = Object.keys(v.project.overrides).length;
  const keeps = preset ? `; a slot that keeps its ${preset.replace(/ /g, '-')} board keeps the ${preset.replace(/ /g, '-')} pins` : '';
  return html`
<header class="top"><div class="wrap">${v.library.length ? aircraftBar(v) : nothing}<h1>${pack.title}</h1>${intro(v)}<div class="cards" id="cards">${slots.map(x => card(v, x))}</div></div></header>
<nav class="links"><div class="wrap scroll">
  ${v.maker?.on ? html`<a href="#maker">Maker</a>` : zones.length ? zones.map(z => html`<a href="#${z.id}">${z.name.split(' ')[0]}</a>`) : html`<a href="#controls">Controls</a>`}${v.profiles.length || v.editor ? html`<a href="#flies">Aircraft</a>` : nothing}${v.fly ? html`<a href="#fly">Fly</a>` : nothing}<a href="#boards">Boards</a>${v.cat.designs.length ? html`<a href="#designer">Designer</a>` : nothing}<a href="#pins">Pin tables</a>${v.outputs.length ? html`<a href="#firmware">Firmware</a><a href="#sheets">Sheets</a>` : nothing}<a href="#unwired">Not wired</a><a href="#rules">Rules</a>
  <div class="mode" role="group" aria-label="Tag labels"><button id="m-pin" aria-pressed=${v.mode === 'pin'}>Plug pins</button><button id="m-sw" aria-pressed=${v.mode === 'sw'}>Switch numbers</button></div>
</div></nav>
${v.maker?.on ? v.maker.view() : zones.map(z => html`<section class="zone-wrap" id=${z.id}><h2>${z.name}</h2><div class="scroll zs">${unsafeHTML(zoneSVG(v.cat.aircraft, z))}</div></section>`)}
${zones.length ? nothing : panelList(v)}
${flies(v)}
${v.fly ? html`<section class="sec" id="fly"><div class="wrap" id="flyhost"></div></section>` : nothing}
<aside id="insp" class=${v.open ? 'on' : ''} aria-live="polite"><button id="x" aria-label="Close">×</button><div id="ib">${inspector(v)}</div></aside>
<section class="sec" id="boards"><div class="wrap"><h2>Boards</h2>
  <p>Pick the board for each slot. Its controls are then placed again by type, under the rules below${keeps}. If a board runs out, add as many more to the slot as you like. Tap a control to move any single pin. Your choices stay in this browser; Save setup writes them to a JSON file, and Load setup reads one back.</p>
  <p class="cfgbar"><button class="copy" id="savecfg">Save setup</button> <button class="copy" id="loadcfg">Load setup</button><input type="file" id="cfgfile" accept=".json,application/json" hidden>
    ${preset ? html`<button class="lnk" id="resetall">Reset all to ${preset}</button>` : nothing} <button class="lnk" id="clearall">Clear all boards</button>
    <span id="ovcount" class="muted">${overrides ? `${overrides} pin override${s(overrides)} set.` : ''}</span>
    <span id="cfgmsg" class="muted" aria-live="polite">${v.at === 'boards' ? v.message : ''}</span>${v.canUndo && v.at === 'boards' ? html`<button class="lnk" id="undo">Undo</button>` : nothing}</p>
  ${moves(v)}
  <div id="bslots">${slots.map(x => boardSlot(v, x))}</div></div></section>
${v.cat.designs.length ? designer(v, sizing(v), v.at === 'designer' ? v.message : '', v.canUndo && v.at === 'designer') : nothing}
<section class="sec" id="pins"><div class="wrap"><h2>Pin tables</h2>
  <p>One table per board, in plug order. What plug pin 1 carries is noted under each board above. Tap a row to find the control.</p>
  <p><button class="copy" id="csv">Copy all assignments as CSV</button> <span id="csvok" class="muted">${v.csvMessage}</span></p>
  <div class="tgrid" id="tgrid">${v.placed.boards.length ? v.placed.boards.map(b => pinTable(v, b)) : html`<p class="muted">Pick boards above to get their pin tables.</p>`}</div></div></section>
${v.outputs.length ? html`${firmware(v)}${sheets(v)}` : nothing}
<section class="sec" id="unwired"><div class="wrap"><h2>Not wired, and why</h2><p>${rich(pack.texts?.unwired)}</p><div class="scroll">${notWired(v)}</div></div></section>
<section class="sec" id="rules"><div class="wrap"><h2>Rules this map follows</h2>
  <ul class="rules">${pack.texts?.rules?.map(r => html`<li>${rich(r)}</li>`)}</ul>
  <h3 class="rh">When you change a board</h3>
  <ul class="rules">
    <li><b>Placement order:</b> encoders first (dedicated encoder headers, then pairs of free 5 V pins), then axes and analog inputs, PWM, lamp and LED outputs, encoder push contacts, and switches last, in panel order. Each takes the plainest free pin that can do the job, so pins that can also read analog or drive PWM stay free longest.</li>
    ${v.cat.boards.filter(b => b.pack.about && v.placed.boards.some(x => x.board === b)).map(b => html`<li>${rich(b.pack.about)}</li>`)}
    <li><b>Overrides</b> beat the automatic placement. Two overrides on one pin are flagged as a conflict; an automatic pin simply moves out of the way.</li></ul></div></section>
${license()}
<footer><div class="wrap">${rich(pack.texts?.sources)}</div></footer>`;
}
