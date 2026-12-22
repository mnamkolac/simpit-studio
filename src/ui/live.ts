// The Fly section: runs the PC program (src/link/service.ts) and shows boards, sim, every switch and what was sent.
// It draws itself, ten times a second at most, so the rest of the page stays still.
import { html, nothing, render } from 'lit-html';
import { live } from 'lit-html/directives/live.js';
import { clip, needsOf, noteOf } from '../core/describe';
import type { ProjectJob } from '../core/jobs';
import { turned, unsureSignals } from '../core/profile';
import type { Control } from '../generated/aircraft-pack';
import type { LinkDial, LinkMap, LinkOut, LinkSelector, LinkTurn } from '../link/map';
import { type PcIo, Service } from '../link/service';
import { NoSim, OnScreen } from '../link/virtual';
import { type T, type View, option } from './page';

export interface LiveParts {
  /** The link map of these boards, null if none of them can take part */
  map(jobs: ProjectJob): LinkMap | null;
  /** Ports and sockets. Only the Windows app has them; without, everything happens on screen. */
  io?: PcIo;
}
interface Deps extends LiveParts { view(): View; turn(profile: string, signal: string): void; /** Something moved while a drawing shows the positions */ moved?(): void }
export interface Live {
  /** `simple`: beside a drawing whose switches are clicked, always without hardware and sim */
  mount(host: Element | null, simple?: boolean): void;
  /** Starts on screen, if it isn't running */
  begin(): void;
  /** One click on a switch: its next position */
  press(id: string): void;
  state(id: string): { text: string; moved: boolean } | null;
  refresh(): void; stop(why?: string): void; service(): Service | null;
}
const SPRING = /\(spring\)|^pressed/; // how the packs call contacts that open again by themselves
/** Always in one of its positions. With a single contact it is a button instead. */
const stays = (x: LinkSelector): boolean => !!x.hold && x.contacts.length > 1;

const STATE = { ok: 'connected', waiting: 'not found yet', lost: 'gone', old: 'has other firmware: upload it again' };

export function createLive(deps: Deps): Live {
  let host: HTMLElement | null = null, service: Service | null = null, screen: OnScreen | null = null, map: LinkMap | null = null, timer: ReturnType<typeof setInterval> | undefined;
  let simple = false, quick = '', picked = ''; const lastAt = new Map<string, string>(), since = new Map<string, number>();
  let message = '', what = deps.io ? 'real' : '', onScreen = !deps.io, dirty = false, shownAt = 0, made = '', find = '', aircraft = '';

  // ---------------------------------------------------------------- start and stop
  const profiles = () => { const v = deps.view(); return v.profiles.map(p => turned(p, v.project.turned?.[p.id] ?? [])); };
  /** `only`: a profile to show the numbers of, on screen and without looking for a sim */
  function start(only = ''): void {
    const v = deps.view();
    map = deps.map(v.jobs);
    if (!map?.boards.length) { message = 'None of the chosen boards can run the universal firmware yet. The Firmware section says why: choose "Universal" there as the kind.'; return draw(); }
    made = JSON.stringify(map);
    message = '';
    screen = only || onScreen ? new OnScreen(map, only ? undefined : deps.io) : null;
    const use = only || what, chosen = use !== 'real' ? profiles().find(p => p.id === use) ?? null : null;
    service = new Service(screen ?? deps.io!, map, profiles(), { changed: () => { dirty = true; } },
      use === 'real' ? undefined : [{ id: chosen?.sim ?? 'none', make: (_io, on) => new NoSim(chosen?.sim ?? 'none', chosen?.simName ?? '', chosen?.name ?? null, on) }]);
    if (chosen) service.choose(chosen.id);
    const mine = service;
    void mine.start();
    timer = setInterval(() => { mine.tick(performance.now()); if (dirty && performance.now() - shownAt >= 100) draw(); }, 20);
    draw();
  }
  function stop(why = ''): void {
    clearInterval(timer);
    service?.stop(); screen?.close();
    service = null; screen = null; message = why;
    draw();
  }
  function begin(): void {
    if (service) return;
    const list = deps.view().profiles;
    if (!list.some(p => p.id === quick)) quick = list[0]?.id ?? '';
    picked = ''; lastAt.clear(); since.clear();
    start(quick || 'none');
    // A switch that always stands somewhere needs a place to start from
    for (const x of map?.selectors ?? []) if (stays(x)) screen?.move(x, x.contacts.reduce((a, b) => ((b.value ?? 0) < (a.value ?? 0) ? b : a)).key);
  }
  /** The project changed: other boards mean other numbers */
  function refresh(): void {
    const id = deps.view().cat.aircraft.pack.id;
    if (id !== aircraft) { aircraft = id; find = ''; if (what !== 'real') what = ''; }
    if (what !== 'real' && !deps.view().profiles.some(p => p.id === what)) what = deps.view().profiles[0]?.id ?? '';
    if (!service) return;
    if (JSON.stringify(deps.map(deps.view().jobs)) !== made) { stop('The boards changed, so it stopped. Start it again.'); if (simple) begin(); }
    else service.retune(profiles());
  }

  // ---------------------------------------------------------------- what it shows
  const menu = (v: View): T => html`<select data-live="what" .value=${live(what)} aria-label="Sim" ?disabled=${!!service}>
    ${deps.io ? html`<option value="real" ?selected=${what === 'real'}>The sim that is running</option>` : nothing}
    ${v.profiles.length ? html`<optgroup label="Without a sim: only show what it would get">${v.profiles.map(p => html`<option value=${p.id} ?selected=${what === p.id}>${p.name} · ${p.simName ?? p.sim}</option>`)}</optgroup>` : option('', 'No sim, only the switches')}</select>`;

  function sims(s: Service): T {
    if (what !== 'real') return nothing;
    const names = profiles().filter(p => p.sim === s.active?.id);
    return html`<p class="simline">${s.sims.map(x => html`<span class="pill ${x.state}">${x.name}: ${x.state === 'flying' ? x.aircraft : x.state === 'waiting' ? 'waiting for it' : 'off'}</span>`)}</p>
      ${s.active ? html`<p class="cfgbar"><label>Profile <select data-live="profile"><option value="">By the aircraft's name${s.choice ? '' : `: ${s.profile?.name ?? 'none fits'}`}</option>${names.map(p => html`<option value=${p.id} ?selected=${s.choice === p.id}>${p.name}</option>`)}</select></label></p>` : nothing}`;
  }
  const boards = (s: Service): T => html`<p class="simline">${[...s.boards.status.values()].map(b => html`<span class="pill ${b.state}">${b.name}: ${screen && b.state === 'ok' ? 'on screen' : STATE[b.state]}</span>`)}
    ${[...s.boards.strangers.values()].map(h => html`<span class="pill old">${h.name}: not in this setup</span>`)}</p>`;

  const lamp = (s: Service, o: LinkOut): T => { const on = s.boards.lamp(o.key) / 255; return html`<span class="lampdot" style="--on:${on.toFixed(2)}" role="img" aria-label="${o.label}: ${Math.round(on * 100)} %"></span>`; };
  interface Position { text: string; key: string; value: number | null; on: boolean }
  /** Every position, its rest included, in the order of the switch as far as its numbers tell */
  function positions(v: View, s: Service, x: LinkSelector): Position[] {
    const keys = x.contacts.map(c => s.boards.contacts.get(c.key)), known = keys.every(k => k !== undefined), closed = keys.indexOf(true);
    const rest = v.cat.aircraft.pack.signals[x.signal]?.read?.positions?.[x.rest ?? -1] ?? (x.contacts.length > 1 ? 'between' : x.hold ? 'released' : 'off');
    const all: Position[] = [...(stays(x) ? [] : [{ text: rest, key: '', value: x.rest ?? null, on: known && closed < 0 }]), ...x.contacts.map((c, i) => ({ text: c.text, key: c.key, value: c.value ?? null, on: closed === i }))];
    if (all.every(p => p.value !== null)) all.sort((a, b) => a.value! - b.value!);
    return all;
  }
  const selector = (v: View, s: Service, x: LinkSelector): T => html`<span class="seg">${positions(v, s, x).map(p => html`<button class="lnk" data-live="move" data-signal=${x.signal} data-key=${p.key} aria-pressed=${p.on} ?disabled=${!screen}>${p.text}</button>`)}</span>`;
  const dial = (s: Service, x: LinkDial): T => html`<input type="range" min="0" max="65535" data-live="dial" data-key=${x.key} .value=${live(String(s.boards.dials.get(x.key) ?? 0))} ?disabled=${!screen} aria-label=${x.label}>`;
  const turn = (x: LinkTurn): T => html`<span class="seg"><button class="lnk" data-live="turn" data-key=${x.key} data-by="-1" ?disabled=${!screen} aria-label="${x.label} down">−</button><button class="lnk" data-live="turn" data-key=${x.key} data-by="1" ?disabled=${!screen} aria-label="${x.label} up">+</button></span>`;

  function partsOf(v: View, m: LinkMap, c: Control) {
    const keys = new Set(needsOf(v, c).map(n => n.key)), has = <X>(l: X[], f: (x: X) => string[]) => l.filter(x => f(x).some(k => keys.has(k)));
    const same = (a: LinkSelector, b: LinkSelector) => a.contacts.length === b.contacts.length && a.contacts.every((y, i) => y.key === b.contacts[i]!.key);
    // One button for many switches of the sim is still one button
    const sel = has(m.selectors, x => x.contacts.map(y => y.key)).filter((x, i, l) => l.findIndex(y => same(x, y)) === i), dials = has(m.dials, x => [x.key]), turns = has(m.turns, x => [x.key]), outs = has(m.outs, x => [x.key]);
    return { sel, dials, turns, outs, none: !sel.length && !dials.length && !turns.length && !outs.length };
  }
  function row(v: View, s: Service, m: LinkMap, c: Control, unsure: Set<string>): T {
    const { sel, dials, turns, outs, none } = partsOf(v, m, c);
    if (none) return nothing;
    const doubt = c.signals?.find(x => unsure.has(x)), profile = s.profile?.id, around = profile && doubt && v.project.turned?.[profile]?.includes(doubt);
    return html`<li><span class="what">${outs.map(o => lamp(s, o))}<button class="plain" data-show=${c.id}>${c.label}</button></span>
      <span class="hand">${sel.map(x => selector(v, s, x))}${dials.map(x => dial(s, x))}${turns.map(turn)}
      ${doubt && profile ? html`<button class="lnk small" data-live="around" data-profile=${profile} data-signal=${doubt} aria-pressed=${!!around} title="The sim's list doesn't say which way round this one is">${around ? 'Turned around' : 'Wrong way round?'}</button>` : nothing}</span></li>`;
  }
  function switches(v: View, s: Service, m: LinkMap): T {
    const words = find.toLowerCase().split(/\s+/).filter(Boolean), unsure = new Set(s.profile ? unsureSignals(s.profile) : []);
    return html`<div class="lpanels">${v.cat.aircraft.pack.panels.map(p => {
      const list = v.cat.aircraft.controls.filter(c => c.panel === p.id && words.every(w => `${p.name} ${c.label}`.toLowerCase().includes(w))).map(c => row(v, s, m, c, unsure)).filter(x => x !== nothing);
      return list.length ? html`<section><h4>${p.name}</h4><ul>${list}</ul></section>` : nothing;
    })}</div>`;
  }
  const clock = (ms: number) => { const t = Math.floor(ms / 1000); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
  const from = () => (service ? service.began : 0);
  const log = (s: Service): T => html`<div class="lside"><h4>Sent to the sim</h4>
    <ol class="sent">${s.sent.slice(-14).reverse().map(x => html`<li><b>${x.label}</b><code>${x.text}</code></li>`)}${s.sent.length ? nothing : html`<li class="muted">Nothing yet.</li>`}</ol>
    ${s.log.length ? html`<h4>What happened</h4><ol class="sent">${s.log.slice(-8).reverse().map(x => html`<li><span class="muted">${clock(x.ms - from())}</span> ${x.from ? `${x.from}: ` : ''}${x.text}</li>`)}</ol>` : nothing}</div>`;

  const view = (v: View): T => html`<h2>Fly</h2>
    <p>${deps.io ? 'Plug in the boards with the universal firmware and start: the boards and the sim are found by themselves, and the profile follows the aircraft.' : 'Try the whole cockpit here without any hardware: move switches on screen and see what the sim would get. With real boards and a real sim this section works in the Windows app.'}</p>
    <p class="cfgbar">${menu(v)}
      ${deps.io ? html`<label class="chk"><input type="checkbox" data-live="screen" .checked=${live(onScreen)} ?disabled=${!!service}> Boards on screen</label>` : nothing}
      <button class="copy" data-live=${service ? 'stop' : 'start'}>${service ? 'Stop' : deps.io ? 'Start' : 'Try it on screen'}</button>
      ${service ? html`<button class="lnk" data-live="lamps">All lamps on for 3 s</button><label>Find <input type="search" data-live="find" .value=${live(find)} placeholder="switch or panel"></label>` : nothing}
      <span class="muted" aria-live="polite">${message}</span></p>
    ${service && map ? html`${sims(service)}${boards(service)}<div class="lgrid">${switches(v, service, map)}${log(service)}</div>` : nothing}`;
  // ---------------------------------------------------------------- the simple view
  /** Moves a switch. One that springs back does so by itself. */
  function go(x: LinkSelector, key: string): void {
    const mine = screen, c = x.contacts.find(y => y.key === key);
    if (!mine) return;
    lastAt.set(x.signal, key);
    touched(x, x.contacts.map(y => y.key));
    mine.move(x, key || null);
    if (c && !stays(x) && SPRING.test(c.text)) setTimeout(() => { if (screen === mine) mine.move(x, null); }, 700);
  }
  /** From now on the list shows this one. What the levers send by themselves at the start would only confuse. */
  function touched(x: { signal: string; alternate?: string }, keys: string[] = []): void {
    for (const name of [x.signal, x.alternate, ...(map?.nones.filter(n => n.contacts.some(k => keys.includes(k))).map(n => n.signal) ?? []), ...(map?.selectors.filter(y => y.contacts.some(k => keys.includes(k.key))).map(y => y.signal) ?? [])]) if (name && !since.has(name)) since.set(name, performance.now());
  }
  function press(id: string): void {
    const v = deps.view(), c = v.cat.aircraft.control.get(id);
    picked = id;
    if (service && screen && map && c) {
      const { sel, turns } = partsOf(v, map, c), x = sel[0];
      if (x) {
        const all = positions(v, service, x), n = all.length, now = all.findIndex(p => p.on), last = all.findIndex(p => p.key === lastAt.get(x.signal));
        let next = ((last < 0 ? now : last) + 1) % n;
        if (next === now) next = (next + 1) % n; // it sprang back there already
        go(x, all[next]!.key);
      } else if (turns[0]) { touched(turns[0]); screen.turn(turns[0].key, 1); }
    }
    draw();
  }
  function state(id: string): { text: string; moved: boolean } | null {
    const v = deps.view(), c = v.cat.aircraft.control.get(id);
    if (!service || !map || !c) return null;
    const { sel, dials, turns, outs, none } = partsOf(v, map, c), x = sel[0];
    if (none) return null;
    if (x) { const on = positions(v, service, x).find(p => p.on); return on ? { text: clip(on.text.replace(/ \(.*\)$/, ''), 14), moved: !!on.key } : { text: '…', moved: false }; }
    if (dials[0]) { const at = service.boards.dials.get(dials[0].key) ?? 0; return { text: `${Math.round(at / 655.35)} %`, moved: Math.abs(at - 32768) > 300 }; }
    if (turns[0]) return { text: 'turn', moved: false };
    const lit = outs.some(o => service!.boards.lamp(o.key) > 0);
    return { text: lit ? 'lit' : 'lamp', moved: lit };
  }
  function simpleView(v: View): T {
    const s = service, m = map, c = v.cat.aircraft.control.get(picked), drawn = !!v.cat.aircraft.pack.zones?.length;
    if (!s || !m) return html`<p>${map && !map.boards.length || !map ? 'These boards bring their own firmware, or none is chosen yet, so they can\'t be tried on screen. Pick a suggested board in step 2.' : message}</p><button class="lnk" data-live="begin">Start</button>`;
    const sent = s.sent.filter(x => x.at >= (since.get(x.signal) ?? Infinity)), unsure = new Set(s.profile ? unsureSignals(s.profile) : []), moves = c && partsOf(v, m, c), only = moves && !moves.none ? row(v, s, m, c, unsure) : nothing;
    const inputs = moves ? [...moves.sel.flatMap(x => [x.signal, x.alternate]), ...moves.dials.map(x => x.signal), ...moves.turns.map(x => x.signal)] : [], 
      // With `same`, the sim knows the switches by these very names, so nothing needs to be in the list
      unused = !!s.profile && !s.profile.same && inputs.length > 0 && !s.profile.map.some(w => inputs.includes(w.from)), open = moves?.sel.flatMap(x => x.contacts).find(x => x.value === null);
    const used = (x: LinkSelector) => s.profile!.map.some(w => w.from === x.signal || w.from === x.alternate), idle = s.profile && !s.profile.same && !unused ? moves?.sel.find(x => !used(x)) : undefined;
    const why = idle ? `${s.profile!.name}: has nothing like "${idle.contacts.map(x => x.text).join(' / ')}", so that part sends nothing.` : unused ? `${s.profile!.name}: has nothing like this, so nothing is sent.` : open ? `Nothing is sent yet: the number for "${open.text}" still has to be read in the sim.` : '';
    return html`${v.profiles.length > 1 ? html`<label class="asif">As if you fly <select data-live="quick">${v.profiles.map(p => html`<option value=${p.id} ?selected=${p.id === quick}>${p.name} · ${p.simName ?? p.sim}</option>`)}</select></label>` : nothing}
      ${drawn ? html`<div class="lpanels one"><section><h4>${c ? v.cat.aircraft.panel.get(c.panel)?.name : 'Click a switch in the drawing'}</h4>
        ${c ? only === nothing ? html`<p class="muted"><b>${c.label}</b> ${needsOf(v, c).length ? 'reaches the sim as a joystick button or axis, so there is nothing to see here.' : `isn't wired to a board. ${noteOf(v, c)}`}</p>` : html`<ul>${only}</ul>${why ? html`<p class="muted">${why}</p>` : nothing}` : html`<p class="muted">Yellow means: not in its rest position.</p>`}</section></div>` : nothing}
      <div class="lside"><h4>Sent to the sim</h4><ol class="sent" aria-live="polite">${sent.slice(-6).reverse().map(x => html`<li><b>${x.label}</b><code>${x.text}</code></li>`)}${!sent.length ? html`<li class="muted">Nothing yet.</li>` : nothing}</ol></div>
      ${drawn ? html`<details><summary>All switches as a list</summary>${switches(v, s, m)}</details>` : switches(v, s, m)}`;
  }

  function draw(): void {
    dirty = false; shownAt = performance.now();
    if (host) render(simple ? simpleView(deps.view()) : view(deps.view()), host);
    if (simple) deps.moved?.();
  }

  // ---------------------------------------------------------------- hands
  function click(e: Event): void {
    const b = (e.target as Element).closest<HTMLElement>('button[data-live]');
    if (!b) return;
    const { live: act, key, signal } = b.dataset;
    if (act === 'start') start();
    else if (act === 'begin') begin();
    else if (act === 'stop') stop();
    else if (act === 'lamps') service?.lampTest();
    else if (act === 'move') { const s = map!.selectors.find(x => x.signal === signal && (key === '' || x.contacts.some(c => c.key === key)))!; if (simple) go(s, key ?? ''); else screen?.move(s, key || null); }
    else if (act === 'turn') { touched(map!.turns.find(x => x.key === key)!); screen?.turn(key!, Number(b.dataset.by)); }
    else if (act === 'around') deps.turn(b.dataset.profile!, signal!);
  }
  function input(e: Event): void {
    const t = e.target as HTMLInputElement, act = t.dataset.live;
    if (act === 'dial') touched(map!.dials.find(x => x.key === t.dataset.key)!), screen?.dial(t.dataset.key!, Number(t.value));
    else if (act === 'find') { find = t.value; draw(); }
  }
  function changed(e: Event): void {
    const t = e.target as HTMLInputElement, act = t.dataset.live;
    if (act === 'what') { what = t.value; draw(); }
    else if (act === 'quick') { const id = picked; stop(); quick = t.value; begin(); picked = id; draw(); }
    else if (act === 'screen') { onScreen = t.checked; draw(); }
    else if (act === 'profile') { service?.choose(t.value || null); draw(); }
  }
  return {
    mount(h, asSimple = false) {
      simple = asSimple;
      if (h !== host) { host = h as HTMLElement | null; host?.addEventListener('click', click); host?.addEventListener('input', input); host?.addEventListener('change', changed); }
      draw();
    },
    begin, press, state, refresh, stop, service: () => service,
  };
}
