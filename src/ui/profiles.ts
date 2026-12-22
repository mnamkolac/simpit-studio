// The editor for the builder's own aircraft profiles: every switch of the cockpit, and what the sim calls it.
import { html, nothing } from 'lit-html';
import { live } from 'lit-html/directives/live.js';
import { addProfile, isOwn, lampFor, ownProfiles, removeProfile, setLamp, setMatch, setPart, setWay, updateProfile, wayFor } from '../core/own-profile';
import type { LampWay, Profile, Way } from '../core/profile';
import type { Project } from '../core/project';
import type { Control } from '../generated/aircraft-pack';
import { type Name, Names, type SimInfo } from '../link/names';
import { type T, type View, option } from './page';

interface Deps { sims: SimInfo[]; view(): View; root: HTMLElement; change(p: Project, message?: string, keep?: boolean): void; redraw(): void; today(): string }
export interface Editor { bar(v: View): T; tools(p: Profile): T; form(v: View, p: Profile): T; open: string | null }
const KIND = { selector: 'selector', dial: 'dial', 'endless-dial': 'encoder', indicator: 'lamp' } as const;

export function createEditor(deps: Deps): Editor {
  const loaded = new Map<string, Name[]>();
  let cache: { key: string; names: Names } | null = null, message = '';
  const self: Editor = { bar, tools, form, open: null };
  /** Names of a sim: those of the built-in profiles first, they are known to work; then the loaded lists */
  function names(sim: string): Names {
    const list = loaded.get(sim) ?? [], key = `${sim}:${list.length}:${deps.view().profiles.length}`;
    if (cache?.key === key) return cache.names;
    const mine = new Map<string, Name>();
    for (const p of deps.view().profiles) if (p.sim === sim && !isOwn(p.id) && !p.match) {
      for (const w of p.map) for (const n of [w.to, ...(w.acts ?? [])]) if (n && !mine.has(n)) mine.set(n, { name: n, text: w.text ?? '', kind: w.scale ? 'dial' : 'value' });
      for (const l of p.out) mine.set(l.from, { name: l.from, text: l.text ?? '', kind: 'lamp' });
    }
    cache = { key, names: new Names([...mine.values(), ...list.filter(n => !mine.has(n.name))]) };
    return cache.names;
  }
  const signalOf = (s: string) => deps.view().cat.aircraft.pack.signals[s]!;
  const wanted = (c: Control, s: string) => { const g = signalOf(s); return { label: g.text ?? c.label, panel: deps.view().cat.aircraft.panel.get(c.panel)!.name, kind: KIND[g.kind as 'dial'] ?? 'selector', positions: (g.read?.max ?? 0) + 1 }; };
  const edit = (id: string, f: (p: Profile) => Profile) => deps.change(updateProfile(deps.view().project, id, f));

  // ---------------------------------------------------------------- view
  function bar(): T {
    return html`<p class="cfgbar"><label>Add an aircraft for <select id="pfsim">${deps.sims.map(s => option(s.id, s.name))}</select></label><button class="lnk" data-pf="add">Add</button><span class="muted" aria-live="polite">${message}</span></p>`;
  }
  function tools(p: Profile): T {
    return html`<p class="cfgbar">${isOwn(p.id) ? html`<button class="lnk" data-pf=${self.open === p.id ? 'close' : 'open'} data-id=${p.id}>${self.open === p.id ? 'Done' : 'Change'}</button><button class="lnk" data-pf="delete" data-id=${p.id}>Delete</button>` : p.same ? nothing : html`<button class="lnk" data-pf="copy" data-id=${p.id}>Make my own version</button>`}</p>`;
  }
  const small = (value: string | number | null | undefined, label: string, path: string) => html`<label class="pn">${label}<input type="text" inputmode="decimal" data-pw=${path} .value=${live(value === null || value === undefined ? '' : String(value))}></label>`;
  const nameBox = (value: string, path: string, label: string) => html`<input type="text" class="nb" list="simnames" data-pw=${path} .value=${live(value)} placeholder="name in the sim" aria-label="${label}: name in the sim" spellcheck="false" autocomplete="off">`;
  /** A command for each position, or for down and up: one box each */
  const many = (w: Way) => !!w.acts && (signalOf(w.from).kind === 'endless-dial' || w.acts.filter(Boolean).length > 1);
  function parts(w: Way, i: number, s: string): T {
    const g = signalOf(s), pos = g.read?.positions ?? [];
    if (w.acts && many(w)) return html`${w.acts.map((a, n) => { const at = g.kind === 'endless-dial' ? ['down', 'up'][n]! : pos[n] ?? String(n); return html`<label class="pn">${at}${nameBox(a ?? '', `map|${i}|acts.${n}`, at)}</label>`; })}
      <button class="lnk small" data-pf="drop" data-n=${i}>Remove</button>`;
    if (w.acts) return html`<label class="pn">when<select data-pw="map|${i}|when" data-v=${String(w.acts.findIndex(Boolean))}>${w.acts.map((_, n) => option(String(n), pos[n] ?? String(n)))}</select></label>`;
    if (w.values) return html`${w.values.map((x, n) => small(x, pos[n] ?? String(n), `map|${i}|values.${n}`))}`;
    if (w.scale) return html`${small(w.scale[0], 'at 0', `map|${i}|scale.0`)}${small(w.scale[1], 'at full', `map|${i}|scale.1`)}`;
    return w.step !== undefined ? small(w.step, 'step', `map|${i}|step`) : nothing;
  }
  function row(p: Profile, c: Control): T {
    return html`${(c.signals ?? []).filter(s => signalOf(s)).map(s => {
      const lamp = signalOf(s).kind === 'indicator', label = c.signals!.length > 1 ? signalOf(s).text ?? c.label : c.label;
      const ways = lamp ? p.out.flatMap((l, i) => (l.to === s ? [{ l, i }] : [])) : [], moves = lamp ? [] : p.map.flatMap((w, i) => (w.from === s ? [{ w, i }] : []));
      return html`<li data-signal=${s} data-control=${c.id}><span class="what">${label}</span><span class="ways">
        ${ways.map(({ l, i }) => html`<span class="way">${nameBox(l.from, `out|${i}|name`, label)}${small(l.on?.[0], 'lit from', `out|${i}|on.0`)}${small(l.on?.[1], 'to', `out|${i}|on.1`)}</span>`)}
        ${moves.map(({ w, i }) => html`<span class="way">${many(w) ? nothing : nameBox(w.to ?? w.acts?.find(Boolean) ?? '', `map|${i}|name`, label)}${parts(w, i, s)}</span>`)}
        <span class="way">${nameBox('', `new|${s}|name`, label)}</span></span></li>`;
    })}`;
  }
  function form(v: View, p: Profile): T {
    if (self.open !== p.id) return nothing;
    const info = deps.sims.find(s => s.id === p.sim), list = loaded.get(p.sim)?.length ?? 0;
    return html`<div class="pform" data-profile=${p.id}>
      <p class="cfgbar"><label>Name <input type="text" data-pw="head||name" .value=${live(p.name)}></label>
        <label>Aircraft in the sim <input type="text" data-pw="head||match" .value=${live(p.match?.join(', ') ?? '')} placeholder="any; or names with commas, * at the end"></label></p>
      <p class="cfgbar"><button class="lnk" data-pf="names">Load the sim's list of names</button><input type="file" id="pffile" accept=".json,.txt" hidden><button class="lnk" data-pf="guess" ?disabled=${!list}>Fill in the clear ones</button><span class="muted">${list ? `${list} names loaded.` : info?.help ?? ''}</span></p>
      <p class="fine">Type a name or part of what it does, or pick a suggestion. Next to it: the value the sim wants in each position; empty = send nothing. Then try it in the Fly section.</p>
      <datalist id="simnames"></datalist>
      ${v.cat.aircraft.pack.panels.map(q => { const l = v.cat.aircraft.controls.filter(c => c.panel === q.id && c.signals?.length && c.contacts?.length); return l.length ? html`<h4>${q.name}</h4><ul class="pways">${l.map(c => row(p, c))}</ul>` : nothing; })}</div>`;
  }

  // ---------------------------------------------------------------- hands
  function put(id: string, path: string, typed: string): void {
    const [list, at, field] = path.split('|') as [string, string, string], t = typed.trim(), known = (sim: string) => names(sim).names.find(n => n.name === t) ?? { name: t };
    edit(id, p => {
      if (list === 'head') return field === 'match' ? setMatch(p, typed) : { ...p, name: t || p.name };
      if (list === 'new') return !t ? p : signalOf(at).kind === 'indicator' ? setLamp(p, -1, lampFor(at, known(p.sim))) : setWay(p, -1, wayFor(at, signalOf(at), known(p.sim)));
      const i = Number(at);
      if (list === 'out') { const l = p.out[i]!; return setLamp(p, i, field === 'name' ? (t ? { ...l, ...lampFor(l.to, known(p.sim)) } as LampWay : null) : setPart(l, field, typed)); }
      const w = p.map[i]!;
      if (field === 'name') return setWay(p, i, t ? wayFor(w.from, signalOf(w.from), known(p.sim)) : null);
      if (field === 'when') { const name = w.acts!.find(Boolean)!; return setWay(p, i, { ...w, acts: w.acts!.map((_, n) => (n === Number(t) ? name : null)) }); }
      return setWay(p, i, setPart(w, field, typed));
    });
  }
  /** Fills in only names that stand out clearly from the next best */
  function guess(id: string): void {
    const v = deps.view(), ix = names(ownProfiles(v.project).find(p => p.id === id)!.sim);
    let n = 0;
    message = '';
    deps.change(updateProfile(v.project, id, p => v.cat.aircraft.controls.filter(c => c.contacts?.length).flatMap(c => (c.signals ?? []).filter(s => signalOf(s)).map(s => [c, s] as const)).reduce((q, [c, s]) => {
      if (q.map.some(w => w.from === s) || q.out.some(l => l.to === s)) return q;
      const [a, b] = ix.fits(wanted(c, s), 2);
      if (!a || a.score <= 0.75 || (b && a.score - b.score <= 0.08)) return q;
      n++;
      return signalOf(s).kind === 'indicator' ? setLamp(q, -1, lampFor(s, a.name)) : setWay(q, -1, wayFor(s, signalOf(s), a.name));
    }, p)), '', true);
    message = `${n} filled in. About one in ten will be wrong: check them.`;
    deps.redraw();
  }
  async function load(input: HTMLInputElement): Promise<void> {
    const f = input.files?.[0], p = ownProfiles(deps.view().project).find(x => x.id === self.open);
    if (!f || !p) return;
    const got = deps.sims.find(s => s.id === p.sim)?.read(f.name, await f.text(), deps.today());
    if (got?.length) { const old = loaded.get(p.sim) ?? [], have = new Set(old.map(n => n.name)); loaded.set(p.sim, p.sim === 'xplane' || !old.length ? [...old, ...got.filter(n => !have.has(n.name))] : got); }
    message = got?.length ? '' : `${f.name} is not such a list.`;
    input.value = '';
    deps.redraw();
  }
  deps.root.addEventListener('click', e => {
    const b = (e.target as Element).closest<HTMLElement>('button[data-pf]'), v = deps.view(), id = b?.dataset.id ?? self.open ?? '';
    if (!b) return;
    message = '';
    const act = b.dataset.pf, sim = deps.sims.find(s => s.id === deps.root.querySelector<HTMLSelectElement>('#pfsim')!.value)!;
    if (act === 'add' || act === 'copy') { const next = addProfile(v.project, v.cat.aircraft.pack.id, sim, act === 'copy' ? v.profiles.find(p => p.id === id) : undefined); self.open = next.id; deps.change(next.project); }
    else if (act === 'open') { self.open = id; deps.redraw(); }
    else if (act === 'close') { self.open = null; deps.redraw(); }
    else if (act === 'delete') { message = 'Deleted. Undo is under Boards.'; deps.change(removeProfile(v.project, id), 'Deleted an aircraft.', true); }
    else if (act === 'names') deps.root.querySelector<HTMLInputElement>('#pffile')!.click();
    else if (act === 'guess') guess(id);
    else if (act === 'drop') edit(id, p => setWay(p, Number(b.dataset.n), null));
  });
  deps.root.addEventListener('change', e => { const t = e.target as HTMLInputElement; if (t.id === 'pffile') void load(t); else if (t.dataset.pw && self.open) put(self.open, t.dataset.pw, t.value); });
  /** Suggestions: what fits this switch while the box is empty, then what matches the words typed */
  const suggest = (e: Event) => {
    const t = e.target as HTMLInputElement, li = t.closest?.<HTMLElement>('li[data-signal]'), p = ownProfiles(deps.view().project).find(x => x.id === self.open), box = deps.root.querySelector('#simnames');
    if (!t.classList?.contains('nb') || !li || !p || !box) return;
    const ix = names(p.sim), list = t.value.trim() ? ix.search(t.value) : ix.fits(wanted(deps.view().cat.aircraft.control.get(li.dataset.control!)!, li.dataset.signal!)).map(f => f.name);
    box.replaceChildren(...list.map(n => { const o = document.createElement('option'); o.value = n.name; o.label = n.text ? `${n.text} · ${n.name}` : n.name; return o; }));
  };
  deps.root.addEventListener('focusin', suggest);
  deps.root.addEventListener('input', suggest);
  return self;
}
