// The guided way through the app: a start page, then four steps, one at a time and in plain words.
// Everything at once is still there: page.ts, shown for the stage "all".
import { html, nothing } from 'lit-html';
import { unsafeHTML } from 'lit-html/directives/unsafe-html.js';
import type { AircraftPack, Control, Slot, Zone } from '../generated/aircraft-pack';
import { countControls, needsOf, noteOf, resultOf, s, unplaced, valueOf, whyNot } from '../core/describe';
import { presetOf } from '../core/model';
import { boardsIn, isPlaced, splitIn } from '../core/place';
import { boardIds } from '../core/project';
import { ownSlots, slotsOf, wiredPanels } from '../core/layout';
import { countsOf } from '../core/size';
import { shopBoards } from '../core/suggest';
import { isCockpit } from '../maker/edit';
import { panelList } from './aircraft';
import { zoneSVG } from './draw/zone';
import { cards, noFirmware, sheetOf, sheetPaper } from './firmware';
import { inEach } from './flies';
import { type T, type View, badge, grouped, license, nextMenu, option, page, pinsOf, statusText, whereOf } from './page';
import { contactText } from './sizing';

export type Stage = 'start' | 'cockpit' | 'boards' | 'try' | 'build' | 'all';
export const APP = 'SimPit I/O Studio';
const STEPS: { id: Stage; name: string; next: string }[] = [
  { id: 'cockpit', name: 'Cockpit', next: 'choose the boards' }, { id: 'boards', name: 'Boards', next: 'try it' },
  { id: 'try', name: 'Try it', next: 'build it' }, { id: 'build', name: 'Build it', next: '' }];
export const isStage = (x: unknown): x is Stage => ['start', 'all', ...STEPS.map(p => p.id)].includes(x as Stage);
/** The drawing to show first */
/** The part to show first: the front, unless only other parts have something on them */
export const mainZone = (p: AircraftPack): Zone | undefined => {
  const zones = p.zones ?? [], full = zones.filter(z => p.controls.some(c => p.panels.find(x => x.id === c.panel)?.zone === z.id)), from = full.length ? full : zones;
  return from.find(z => z.id === 'front') ?? from[0];
};
export const listed = (names: string[]): string => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? '');

// ------------------------------------------------------------------ frame
function frame(v: View, body: T, wide = false): T {
  const at = STEPS.findIndex(p => p.id === v.stage), step = STEPS[at]!, before = STEPS[at - 1];
  return html`<nav class="steps" aria-label="Steps"><div class="wrap"><button class="home" data-stage="start">${APP}</button>
      <ol>${STEPS.map((p, i) => html`<li><button data-stage=${p.id} aria-current=${p.id === v.stage ? 'step' : nothing}><b>${i + 1}</b>${p.name}</button></li>`)}</ol>
      <button class="lnk" data-stage="all">Everything</button></div></nav>
    <main class="guided${wide ? ' wide' : ''}" id="step-${step.id}">${body}</main>
    ${v.stage === 'try' ? nothing : html`<aside id="insp" class=${v.open ? 'on' : ''} aria-live="polite"><button id="x" aria-label="Close">×</button><div id="ib">${plainBox(v)}</div></aside>`}
    <div class="next"><div class="wrap"><button class="lnk" data-stage=${before?.id ?? 'start'}>Back</button><span class="muted">${v.cat.aircraft.pack.name}</span>
      ${step.next ? html`<button class="copy" data-stage=${STEPS[at + 1]!.id}>Next: ${step.next}</button>` : html`<button class="lnk" data-stage="all">See everything on one page</button>`}</div></div>`;
}
const head = (title: string, text: T | string): T => html`<h1 tabindex="-1">${title}</h1><p class="lead">${text}</p>`;
/** Saving, loading, and what the last change said */
const said = (v: View): T => html`<span class="muted" id="cfgmsg" aria-live="polite">${v.message}</span>${v.canUndo ? html` <button class="lnk" id="undo">Undo</button>` : nothing}`;
const keep = (v: View, message = true): T => html`<p class="cfgbar keep"><span class="muted">Your cockpit is kept ${v.shop ? 'on this PC' : 'in this browser'}.</span>
  <button class="lnk" id="savecfg">Save it as a file</button><button class="lnk" id="loadcfg">Open a file</button><input type="file" id="cfgfile" accept=".json,application/json" hidden>${message ? said(v) : nothing}</p>`;

// ------------------------------------------------------------------ start
const EMPTY = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 160"><rect width="320" height="160" fill="#55633b"/><rect x="40" y="26" width="240" height="108" rx="8" fill="#1b1c1a" stroke="#8c9874" stroke-width="2" stroke-dasharray="7 5"/><path d="M160 56v48M136 80h48" stroke="#ffd84a" stroke-width="6" stroke-linecap="round"/></svg>');
const pick = (attrs: { id?: string; stage?: Stage }, picture: string, title: string, text: string): T => html`<button class="pick" id=${attrs.id ?? nothing} data-stage=${attrs.stage ?? nothing}><img alt="" src=${picture}><b>${title}</b><span>${text}</span></button>`;
function start(v: View): T {
  const built = v.library.filter(a => !a.imported), first = built[0]!;
  return html`<main class="guided" id="step-start"><div class="wrap"><p class="brand">${APP}</p>
    ${head('Build your flight sim cockpit', `Pick the switches and the boards. You get the shopping list, the wiring plan and the firmware${v.sims.length ? ` for ${listed(v.sims)}` : ''}.`)}
    ${v.known ? html`<p><button class="copy big" id="continue">Continue with ${v.known}</button></p>` : nothing}
    <div class="picks three">
      ${pick({ stage: 'cockpit' }, first.picture || EMPTY, 'Start from a cockpit', listed(built.map(a => a.name)) + '.')}
      ${v.maker ? pick({ id: 'startown' }, EMPTY, 'Build your own', 'Drag switches, dials and lamps onto empty panels.') : nothing}
      ${v.fly ? pick({ id: 'example' }, first.second || first.picture || EMPTY, 'Try the example', 'Move switches on screen. No hardware needed.') : nothing}</div>
    <p class="note"><b>Early prototype.</b> Nothing has been tested on real hardware yet, so check everything before you order boards or put firmware on them.</p>
    <p class="cfgbar"><button class="lnk" data-stage="all">Everything on one page</button><span class="muted">For those who know their way around: pin tables, board designer, rules.</span></p>
    ${license()}</div></main>`;
}

// ------------------------------------------------------------------ 1 cockpit
/** One part of the cockpit at a time */
function drawing(v: View): T {
  const { pack } = v.cat.aircraft, zones = pack.zones ?? [], z = zones.find(x => x.id === v.zone) ?? mainZone(pack);
  return z ? html`${zones.length > 1 ? html`<div class="tabs" role="group" aria-label="Part of the cockpit">${zones.map(x => html`<button class="lnk" data-zonetab=${x.id} aria-pressed=${x === z}>${x.name[0] + x.name.slice(1).toLowerCase()}</button>`)}</div>` : nothing}
    <div class="scroll plan">${unsafeHTML(zoneSVG(v.cat.aircraft, z))}</div>` : nothing;
}
function cockpit(v: View): T {
  if (v.maker?.on) return v.maker.view();
  const { pack } = v.cat.aircraft, own = v.library.find(a => a.id === pack.id)?.imported;
  return html`<div class="wrap">${head('Which cockpit do you want to build?', 'Pick one to start from, or build your own from single switches. You can change it later.')}
    <div class="picks">${v.library.map(a => html`<button class="pick" data-cockpit=${a.id} aria-pressed=${a.id === pack.id}>${a.picture ? html`<img alt="" src=${a.picture}>` : html`<span class="nopic">No drawing: shown as a list</span>`}<b>${a.name}</b><span>${a.about}</span></button>`)}
      ${v.maker ? pick({ id: 'newcockpit' }, EMPTY, 'Build your own', 'Drag switches, dials and lamps onto empty panels.') : nothing}</div>
    <p class="cfgbar"><button class="lnk" id="importac">Import another aircraft</button><input type="file" id="acfile" accept=".json,application/json" hidden>
      ${own ? html`<button class="lnk" id="forgetac">Remove ${pack.name}</button>` : nothing}
      ${v.at === 'aircraft' && v.message ? html`<span class="muted" id="acmsg" aria-live="polite">${v.message}</span>${v.removed ? html`<button class="lnk" id="bringback">Undo</button>` : nothing}` : html`<span class="fine">${v.importHelp}</span>`}</p>
    <h2>${pack.name}</h2><p class="muted">${pack.zones?.length ? 'Click a switch to see what it does and where its wires go.' : ''}
      ${isCockpit(pack) ? html` <button class="lnk" id=${own ? 'mkopen' : 'copycockpit'}>${own ? 'Move or add switches' : 'Change it: make my own version'}</button>` : nothing}</p>
    ${pack.zones?.length ? drawing(v) : nothing}</div>${pack.zones?.length ? nothing : panelList(v)}<div class="wrap">${keep(v, v.at !== 'aircraft')}</div>`;
}

// ------------------------------------------------------------------ 2 boards
function boardMenu(v: View, slot: Slot): T {
  const easy = shopBoards(v.cat), rest = v.cat.boards.filter(b => b.pack.role === 'main' && !easy.includes(b));
  return html`<select class="kind" data-slot=${slot.id} data-v=${boardIds(v.project, slot.id)[0] ?? ''} aria-label="Board for ${slot.name}">${option('', 'No board')}
    ${easy.length ? html`<optgroup label="Easy to get">${easy.map(b => option(b.id, b.pack.label))}</optgroup>` : nothing}${grouped(rest, b => b.pack.label)}</select>`;
}
function boardCard(v: View, slot: Slot): T {
  const needs = v.cat.aircraft.needsOf.get(slot.id)!, bs = boardsIn(v.placed, slot.id), left = unplaced(v, slot.id), n = countControls(left);
  const free = bs.reduce((x, b) => x + b.board.pins.length - b.used.size, 0), idle = bs.length > 1 ? bs.filter(b => !b.used.size).map(b => b.id) : [], split = splitIn(v.cat, v.project, v.placed, slot.id).map(c => c.label), easy = shopBoards(v.cat);
  const panels = wiredPanels(v.cat).filter(p => slotsOf(v.cat, p.id).includes(slot.id)), own = ownSlots(v.project).some(x => x.id === slot.id);
  return html`<article class="card bcard" id="card-${slot.id.toLowerCase()}"><h3>${badge(slot, `${slot.id} · ${slot.name}`)}</h3><p>${own ? listed(panels.map(p => p.name)) : slot.where ?? ''}</p><p class="muted">${contactText(countsOf(needs))}</p>
    <label>${bs.length > 1 ? 'Board 1' : 'Board'} ${boardMenu(v, slot)}</label>
    ${bs.slice(1).map(b => html`<label>Board ${b.nth + 1} ${nextMenu(v, slot, b.nth, x => x.pack.label, easy)}</label>`)}
    ${!bs.length ? html`<p class="warn">No board yet.</p><button class="lnk" data-suggest=${slot.id}>Suggest one</button>`
    : !n && split.length ? html`<p class="warn">Everything has a pin, but wires that belong together are on two boards: ${listed(split)}. Not every firmware can read that.</p><button class="lnk" data-fill=${slot.id}>Add another board like this</button>`
    : !n ? html`<p class="fits">Everything fits. ${free ? `${free} pin${s(free)} left.` : ''}</p>`
    : html`<p class="warn">${n} control${s(n)} do${n === 1 ? 'es' : ''}n't fit.</p><p class="cfgbar"><button class="lnk" data-suggest=${slot.id}>Suggest a board that fits</button><button class="lnk" data-fill=${slot.id}>Add more boards like this</button></p>
      <details><summary>What doesn't fit?</summary><ul class="miss">${left.map(x => html`<li data-id=${x.control?.id ?? nothing}><b>${x.label}</b> · ${x.text}<br><span>${whyNot(v, x)}</span></li>`)}</ul></details>`}
    ${idle.length ? html`<p class="muted">${listed(idle)} ${idle.length === 1 ? 'has' : 'have'} nothing to do here, so you can leave ${idle.length === 1 ? 'it' : 'them'} out.</p>` : nothing}
    ${own ? html`<p><button class="lnk" data-back=${slot.id}>Put it back on its old board</button></p>` : nothing}
    ${bs.length ? html`<details><summary>Use more boards</summary><label>Add a board: it takes what the others have no room for ${nextMenu(v, slot, bs.length, x => x.pack.label, easy)}</label>
      ${panels.length > 1 ? html`<label>Or give one panel a board of its own <select data-ownboard=${slot.id} data-v="" aria-label="Panel of ${slot.name} that gets a board of its own">${option('', 'Choose a panel')}${panels.map(p => option(p.id, p.name))}</select></label>` : nothing}</details>` : nothing}</article>`;
}
function cables(v: View): string {
  const jobs = v.jobs.jobs, bus = jobs.filter(j => j.link !== 'usb');
  if (!jobs.length) return '';
  if (!bus.length) return jobs.length === 1 ? 'The board plugs into the PC with a USB cable.' : 'Each board plugs into the PC with its own USB cable.';
  return `${bus.length} board${s(bus.length)} share${bus.length === 1 ? 's' : ''} one data cable (RS-485), and one board passes it on to the PC.`;
}
function boards(v: View): T {
  const slots = v.cat.aircraft.slots.filter(x => v.cat.aircraft.needsOf.get(x.id)!.length), preset = presetOf(v.cat, v.project.preset);
  return html`<div class="wrap">${head('Which boards will you use?', 'A board is the small computer that the switches are wired to. It tells the PC which switch you moved. Not sure what to get? Keep the suggested boards. You can use as many per part of the cockpit as you like.')}
    <p class="cfgbar"><button class="lnk" id="suggest">Suggest boards for me</button> ${said(v)}</p>
    ${slots.length ? html`<div class="cards">${slots.map(x => boardCard(v, x))}</div><p class="muted">${cables(v)}</p>` : html`<p class="note">This cockpit has no switches yet. <button class="lnk" data-stage="cockpit">Add some first</button></p>`}
    <details class="moves"><summary>I have other boards, old aircraft switches, or make my own circuit boards</summary>
      <p class="muted">Every known board is in the menus above, under its maker. The full view has more: a form for boards the app doesn't know, a designer for your own circuit boards with 5 V or 24 V inputs, and every single pin.</p>
      <p class="cfgbar"><button class="lnk" data-stage="all" data-to="designer">Open the board designer</button><button class="lnk" data-stage="all" data-to="boards">Set single pins</button>
        ${preset ? html`<button class="lnk" id="resetall">Use the boards of ${preset.name}</button>` : nothing}</p></details>
    ${keep(v, false)}</div>`;
}

// ------------------------------------------------------------------ 3 try it
const tryIt = (v: View): T => html`<div class="wrap">${head('Try it', v.cat.aircraft.pack.zones?.length ? 'Click a switch in the drawing: each click moves it one position. "Sent to the sim" shows what the sim would get.' : 'Move the switches and see what the sim would get.')}
  <div class="trygrid${v.cat.aircraft.pack.zones?.length ? '' : ' flat'}"><div>${drawing(v)}</div><div class="tryside" id="flyhost"></div></div></div>`;

// ------------------------------------------------------------------ 4 build it
function sheetTask(v: View, o: View['outputs'][number]): T {
  const open = v.sheet.startsWith(`${o.target.id}:`), now = open ? sheetOf(v.outputs, v.sheet) : null;
  return html`<li class="task"><h2>${o.target.task!.title}</h2><p>${o.target.task!.text}</p>
    <p class="cfgbar"><button class=${open ? 'lnk' : 'copy'} data-sheet=${open ? '' : `${o.target.id}:`} aria-expanded=${open}>${open ? 'Hide' : `Show the ${o.target.name.toLowerCase()}`}</button>
      ${now ? html`${o.boards.length > 1 ? html`<select id="sheet" data-v=${now.id} aria-label="Which boards"><option value="${o.target.id}:">All boards</option>${o.boards.map(b => html`<option value="${o.target.id}:${b.job.id}">${b.job.name}</option>`)}</select>` : nothing}
        <button class="copy" id="printsheet">Print</button><button class="lnk" id="savesheet">Save as a file</button><span class="muted" aria-live="polite">${v.outputAt === 'sheet' ? v.outputMessage : ''}</span>` : nothing}</p>
    ${now ? sheetPaper(now) : nothing}</li>`;
}
function firmwareTask(v: View): T {
  const all = v.outputs.filter(o => !o.target.sheet && o.boards.length), chosen = v.outputs.find(o => o.target.group)?.target.id;
  return html`<li class="task"><h2>Put the firmware on the boards</h2><p>Firmware is the program that runs on a board. It is made for the pins you chose, so make it last.</p>
    ${v.ways.length > 1 ? html`<div class="picks two" role="group" aria-label="Kind of firmware">${v.ways.map(t => html`<button class="pick" data-way=${t.id} aria-pressed=${t.id === chosen}><b>${t.task?.title ?? t.name}</b><span>${t.task?.text ?? t.about}</span></button>`)}</div>` : nothing}
    ${!v.shop && all.some(o => o.target.pcProgram) ? html`<p class="note">This firmware needs the Windows version of this app on the PC. It can't be downloaded yet; its source code is public.</p>` : nothing}
    ${v.shop ? html`<div id="shophost"></div>` : nothing}
    ${all.map(o => {
      const ready = o.boards.filter(b => b.files.length), open = o.boards.filter(b => !b.files.length), checks = o.boards.reduce((n, b) => n + b.problems.length, 0);
      return html`<p class="cfgbar"><button class=${v.shop ? 'lnk' : 'copy'} data-zip=${o.target.id} ?disabled=${!ready.length}>Download ${all.length > 1 ? `the ${o.target.name}` : 'the firmware'} (${ready.length} board${s(ready.length)})</button>
          <span class="muted" aria-live="polite">${v.outputAt === o.target.id ? v.outputMessage : o.shared.some(f => /readme/i.test(f.path)) ? 'README.txt in it says how to put it on the boards.' : ''}</span></p>
        ${open.length ? html`<p class="warn">Not ready yet: ${listed(open.map(b => b.job.name))}. The details below say what is missing.</p>` : nothing}
        <details class="moves"><summary>Settings and things to check${checks ? ` (${checks})` : ''}</summary>${cards(v, o)}</details>`;
    })}
    ${!all.length ? html`<p class="muted">${v.jobs.jobs.length ? '' : 'Choose the boards first.'}</p>` : nothing}${noFirmware(v)}</li>`;
}
function buildIt(v: View): T {
  const list = v.outputs.filter(o => o.target.sheet && o.target.task && o.boards.length).sort((a, b) => a.target.task!.order - b.target.task!.order), FIRMWARE = 3;
  return html`<div class="wrap">${head('Build it', 'From top to bottom: get the parts, wire them, then put the firmware on the boards.')}
    <ol class="tasks">${list.filter(o => o.target.task!.order < FIRMWARE).map(o => sheetTask(v, o))}${firmwareTask(v)}${list.filter(o => o.target.task!.order > FIRMWARE).map(o => sheetTask(v, o))}
      ${v.shop && v.fly ? html`<li class="task"><div id="flyhost"></div></li>` : nothing}</ol>${keep(v)}</div>`;
}

// ------------------------------------------------------------------ the box of one switch
function wires(v: View, c: Control): T {
  const needs = needsOf(v, c), wired = needs.map(n => ({ n, r: resultOf(v, n) }));
  if (!needs.length) return html`<p>${statusText(v, c)}</p>`;
  if (wired.every(x => x.r.status === 'no-board')) return html`<p class="muted">Its wires show here once the boards are chosen, in step 2.</p>`;
  return html`<h4>Its wires</h4><table class="each"><tbody>${wired.map(({ n, r }) => html`<tr><td>${valueOf(v, n, isPlaced(r) ? r.board : undefined)}</td><td>${isPlaced(r) ? html`pin <b>${r.choice.id}</b> on ${badge(v.cat.aircraft.slot.get(r.board.slot)!, `${r.board.id} · ${v.cat.aircraft.slot.get(r.board.slot)!.name}`)}` : whyNot(v, n)}</td></tr>`)}</tbody></table>`;
}
function plainBox(v: View): T {
  const c = v.cat.aircraft.control.get(v.selected ?? '');
  if (!c) return nothing;
  const note = noteOf(v, c);
  return html`<h3>${c.label}</h3><div class="w">${whereOf(v, c)}</div>${c.positions ? html`<p><b>Positions:</b> ${c.positions}</p>` : nothing}${wires(v, c)}${inEach(v, c)}
    <details><summary>Details: change pins, names in the sim</summary>${pinsOf(v, c)}${note ? html`<p>${note}</p>` : nothing}</details>`;
}

// ------------------------------------------------------------------ all of it
export function guide(v: View): T {
  switch (v.stage) {
    case 'start': return start(v);
    case 'cockpit': return frame(v, cockpit(v));
    case 'boards': return frame(v, boards(v));
    case 'try': return frame(v, tryIt(v), true);
    case 'build': return frame(v, buildIt(v));
    case 'all': return html`<div class="backbar"><div class="wrap"><button class="lnk" data-stage="start">${APP}</button><button class="lnk" data-stage="cockpit">Back to the steps</button><span class="muted">Everything on one page</span></div></div>${page(v)}`;
    default: return page(v);
  }
}
