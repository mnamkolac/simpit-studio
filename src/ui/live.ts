// The Fly section: runs the PC program (src/link/service.ts) and shows boards, sim, every switch and what was sent.
// It draws itself, ten times a second at most, so the rest of the page stays still.
import { html, nothing, render } from 'lit-html';
import { live } from 'lit-html/directives/live.js';
import { needsOf } from '../core/describe';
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
interface Deps extends LiveParts { view(): View; turn(profile: string, signal: string): void }
export interface Live { mount(host: Element | null): void; refresh(): void; stop(why?: string): void; service(): Service | null }

const STATE = { ok: 'connected', waiting: 'not found yet', lost: 'gone', old: 'has other firmware: upload it again' };

export function createLive(deps: Deps): Live {
  let host: HTMLElement | null = null, service: Service | null = null, screen: OnScreen | null = null, map: LinkMap | null = null, timer: ReturnType<typeof setInterval> | undefined;
  let message = '', what = deps.io ? 'real' : '', onScreen = !deps.io, dirty = false, shownAt = 0, made = '', find = '', aircraft = '';

  // ---------------------------------------------------------------- start and stop
  const profiles = () => { const v = deps.view(); return v.profiles.map(p => turned(p, v.project.turned?.[p.id] ?? [])); };
  function start(): void {
    const v = deps.view();
    map = deps.map(v.jobs);
    if (!map?.boards.length) { message = 'None of the chosen boards can run the universal firmware yet. The Firmware section says why: choose "Universal" there as the kind.'; return draw(); }
    made = JSON.stringify(map);
    message = '';
    screen = onScreen ? new OnScreen(map, deps.io) : null;
    const chosen = what !== 'real' ? profiles().find(p => p.id === what) ?? null : null;
    service = new Service(screen ?? deps.io!, map, profiles(), { changed: () => { dirty = true; } },
      what === 'real' ? undefined : [{ id: chosen?.sim ?? 'none', make: (_io, on) => new NoSim(chosen?.sim ?? 'none', chosen?.simName ?? '', chosen?.name ?? null, on) }]);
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
  /** The project changed: other boards mean other numbers */
  function refresh(): void {
    const id = deps.view().cat.aircraft.pack.id;
    if (id !== aircraft) { aircraft = id; find = ''; if (what !== 'real') what = ''; }
    if (what !== 'real' && !deps.view().profiles.some(p => p.id === what)) what = deps.view().profiles[0]?.id ?? '';
    if (!service) return;
    if (JSON.stringify(deps.map(deps.view().jobs)) !== made) stop('The boards changed, so it stopped. Start it again.');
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
  function selector(v: View, s: Service, x: LinkSelector): T {
    const keys = x.contacts.map(c => s.boards.contacts.get(c.key)), known = keys.every(k => k !== undefined), closed = keys.indexOf(true);
    const rest = v.cat.aircraft.pack.signals[x.signal]?.read?.positions?.[x.rest ?? -1] ?? (x.contacts.length > 1 ? 'between' : 'off');
    const one = (text: string, key: string, on: boolean) => html`<button class="lnk" data-live="move" data-signal=${x.signal} data-key=${key} aria-pressed=${on} ?disabled=${!screen}>${text}</button>`;
    // in the order of the switch, as far as its numbers tell
    const all = [...(x.hold ? [] : [{ text: rest, key: '', value: x.rest, on: known && closed < 0 }]), ...x.contacts.map((c, i) => ({ text: c.text, key: c.key, value: c.value, on: closed === i }))];
    if (all.every(p => p.value !== null)) all.sort((a, b) => a.value! - b.value!);
    return html`<span class="seg">${all.map(p => one(p.text, p.key, p.on))}</span>`;
  }
  const dial = (s: Service, x: LinkDial): T => html`<input type="range" min="0" max="65535" data-live="dial" data-key=${x.key} .value=${live(String(s.boards.dials.get(x.key) ?? 0))} ?disabled=${!screen} aria-label=${x.label}>`;
  const turn = (x: LinkTurn): T => html`<span class="seg"><button class="lnk" data-live="turn" data-key=${x.key} data-by="-1" ?disabled=${!screen} aria-label="${x.label} down">−</button><button class="lnk" data-live="turn" data-key=${x.key} data-by="1" ?disabled=${!screen} aria-label="${x.label} up">+</button></span>`;

  function row(v: View, s: Service, m: LinkMap, c: Control, unsure: Set<string>): T {
    const keys = new Set(needsOf(v, c).map(n => n.key)), has = <X>(l: X[], f: (x: X) => string[]) => l.filter(x => f(x).some(k => keys.has(k)));
    const sel = has(m.selectors, x => x.contacts.map(y => y.key)), dials = has(m.dials, x => [x.key]), turns = has(m.turns, x => [x.key]), outs = has(m.outs, x => [x.key]);
    if (!sel.length && !dials.length && !turns.length && !outs.length) return nothing;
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
  function draw(): void { dirty = false; shownAt = performance.now(); if (host) render(view(deps.view()), host); }

  // ---------------------------------------------------------------- hands
  function click(e: Event): void {
    const b = (e.target as Element).closest<HTMLElement>('button[data-live]');
    if (!b) return;
    const { live: act, key, signal } = b.dataset;
    if (act === 'start') start();
    else if (act === 'stop') stop();
    else if (act === 'lamps') service?.lampTest();
    else if (act === 'move') { const s = map!.selectors.find(x => x.signal === signal && (key === '' || x.contacts.some(c => c.key === key)))!; screen?.move(s, key || null); }
    else if (act === 'turn') screen?.turn(key!, Number(b.dataset.by));
    else if (act === 'around') deps.turn(b.dataset.profile!, signal!);
  }
  function input(e: Event): void {
    const t = e.target as HTMLInputElement, act = t.dataset.live;
    if (act === 'dial') screen?.dial(t.dataset.key!, Number(t.value));
    else if (act === 'find') { find = t.value; draw(); }
  }
  function changed(e: Event): void {
    const t = e.target as HTMLInputElement, act = t.dataset.live;
    if (act === 'what') { what = t.value; draw(); }
    else if (act === 'screen') { onScreen = t.checked; draw(); }
    else if (act === 'profile') { service?.choose(t.value || null); draw(); }
  }
  return {
    mount(h) {
      if (h !== host) { host = h as HTMLElement | null; host?.addEventListener('click', click); host?.addEventListener('input', input); host?.addEventListener('change', changed); }
      draw();
    },
    refresh, stop, service: () => service,
  };
}
