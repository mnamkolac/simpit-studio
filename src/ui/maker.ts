// The cockpit maker: pick switches, drag them where they belong, set what they are. Handles like the owner's livery placer:
// drag a thing to move it, drag empty ground to pan, scroll to zoom, arrow keys to nudge, a photo of the real panel to trace.
import { type TemplateResult, html, nothing, svg } from 'lit-html';
import { live } from 'lit-html/directives/live.js';
import { unsafeSVG } from 'lit-html/directives/unsafe-svg.js';
import type { Aircraft } from '../core/model';
import type { AircraftPack } from '../generated/aircraft-pack';
import { type Item, PER_MM, itemOf, makeControl } from '../maker/controls';
import { PARTS, type Part, addItem, addModule, addPanel, changeItem, changeModule, changePanel, copyItem, drillSheet, missingModules, moveItem, panelAt, removeItem, removeModule, removePanel, renameCockpit, slotOf, zoneOf } from '../maker/edit';
import { zoneSVG } from './draw/zone';
import { controlSVG } from './draw/symbols';

type T = TemplateResult | typeof nothing;
type Box = [number, number, number, number];
interface Photo { src: string; w: number; h: number; x: number; y: number; scale: number; turn: number; opacity: number }
type Selected = { kind: 'item' | 'panel'; id: string } | null;
interface Drag { kind: 'item' | 'panel' | 'size' | 'pan' | 'photo'; id: string; from: DOMPoint; at: { x: number; y: number }; moved: boolean }

export interface MakerHost {
  aircraft(): Aircraft;
  /** Stores the cockpit; false when the browser has no room for it */
  keep(pack: AircraftPack): boolean;
  /** Works with the changed cockpit and draws the page again */
  set(pack: AircraftPack): void;
  redraw(): void;
  save(name: string, text: string, type: string): Promise<{ message: string }>;
  store: Pick<Storage, 'getItem' | 'setItem'> | null;
}
export interface Maker { view(): T; open(): void }

const mm = (n: number) => Math.round((n / PER_MM) * 10) / 10;
const SNAP = 5 * PER_MM;
const symbolOf = (p: Part) => controlSVG({ ...makeControl({ ...p.item, id: 'x', label: ' ' }, { id: 'p', name: 'p' }, 'L', 30, 34, {}) } as never).replace(/<text[^>]*>[^<]*<\/text>/g, '').replace(/ tabindex="0" role="button"/, '').replace(/<g class="tagslot".*$/, '');

export function createMaker(host: MakerHost): Maker {
  let zone = '', sel: Selected = null, snap = true, message = '', drag: Drag | null = null, picked: Part | null = null, movePhoto = false;
  const views = new Map<string, Box>(), past: AircraftPack[] = [], photos = new Map<string, Photo | null>();
  const pack = () => host.aircraft().pack;
  const zoneNow = () => { const zs = pack().zones!; return zs.find(z => z.id === zone) ?? zs[0]!; };
  const canvas = () => document.querySelector<SVGSVGElement>('svg.mk');

  function put(p: AircraftPack, text: string): void { message = host.keep(p) ? text : 'This browser has no room to keep the cockpit. Save it as a file before you close the page.'; host.set(p); }
  function commit(next: AircraftPack, text = ''): void {
    if (next === pack()) return host.redraw();
    past.push(pack());
    if (past.length > 100) past.shift();
    put(next, text);
  }
  const undo = () => { const p = past.pop(); if (p) { if (sel && !(sel.kind === 'item' ? p.controls : p.panels).some(x => x.id === sel!.id)) sel = null; put(p, 'Undone.'); } };
  const select = (s: Selected) => { sel = s; host.redraw(); };

  // ---------------------------------------------------------------- photo
  const photoKey = () => `simpit-photo:${pack().id}:${zoneNow().id}`;
  function photoNow(): Photo | null {
    const k = photoKey();
    if (!photos.has(k)) { let p: Photo | null = null; try { p = JSON.parse(host.store?.getItem(k) ?? 'null'); } catch { /* unreadable: no photo */ } photos.set(k, p); }
    return photos.get(k)!;
  }
  function setPhoto(p: Photo | null): void {
    photos.set(photoKey(), p);
    try { host.store?.setItem(photoKey(), JSON.stringify(p)); } catch { message = 'The photo is too big to keep: it is gone when the page closes.'; }
    host.redraw();
  }
  async function loadPhoto(input: HTMLInputElement): Promise<void> {
    const f = input.files?.[0];
    if (!f) return;
    try {
      const img = await createImageBitmap(f), k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas'), z = zoneNow();
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      setPhoto({ src: c.toDataURL('image/jpeg', 0.82), w: c.width, h: c.height, x: 0, y: 0, scale: Math.min(z.w / c.width, z.h / c.height), turn: 0, opacity: 0.5 });
      movePhoto = true;
    } catch { message = `${f.name} is not a picture this browser can open.`; }
    input.value = '';
    host.redraw();
  }

  // ---------------------------------------------------------------- pointer
  const point = (e: { clientX: number; clientY: number }) => new DOMPoint(e.clientX, e.clientY).matrixTransform(canvas()!.getScreenCTM()!.inverse());
  const view = (): Box => { const z = zoneNow(); return views.get(z.id) ?? [0, 0, z.w, z.h]; };
  const step = (n: number) => (snap ? Math.round(n / SNAP) * SNAP : Math.round(n));
  /** Where the dragged thing is now */
  function goal(p: DOMPoint): { x: number; y: number } {
    const d = drag!, x = d.at.x + p.x - d.from.x, y = d.at.y + p.y - d.from.y;
    if (d.kind === 'photo' || d.kind === 'pan') return { x, y };
    const q = d.kind === 'item' ? pack().panels.find(o => o.id === pack().controls.find(c => c.id === d.id)!.panel)?.rect : null; // from the panel's own edge
    return q ? { x: q[0]! + step(x - q[0]!), y: q[1]! + step(y - q[1]!) } : { x: step(x), y: step(y) };
  }
  function down(e: PointerEvent): void {
    if (e.button) return;
    const t = e.target as Element, p = point(e), z = zoneNow(), id = t.closest<HTMLElement>('.ctl, .tagslot')?.dataset.id, photo = photoNow();
    canvas()!.setPointerCapture(e.pointerId);
    canvas()!.focus({ preventScroll: true });
    if (movePhoto && photo) { drag = { kind: 'photo', id: '', from: p, at: { x: photo.x, y: photo.y }, moved: false }; return; }
    if (t.closest('.mksize') && sel) { const r = pack().panels.find(q => q.id === sel!.id)!.rect!; drag = { kind: 'size', id: sel.id, from: p, at: { x: r[2]!, y: r[3]! }, moved: false }; return; }
    if (id) { const d = pack().controls.find(c => c.id === id)!.draw!; drag = { kind: 'item', id, from: p, at: { x: d.x, y: d.y }, moved: false }; return; }
    const q = panelAt(pack(), z.id, p.x, p.y);
    if (q && sel?.kind === 'panel' && sel.id === q.id) { drag = { kind: 'panel', id: q.id, from: p, at: { x: q.rect![0]!, y: q.rect![1]! }, moved: false }; return; }
    const v = view();
    drag = { kind: 'pan', id: q?.id ?? '', from: p, at: { x: v[0], y: v[1] }, moved: false };
  }
  function move(e: PointerEvent): void {
    if (!drag) return;
    const s = canvas()!, p = point(e);
    if (!drag.moved && Math.hypot(p.x - drag.from.x, p.y - drag.from.y) * (s.clientWidth / view()[2]) < 4) return; // a shaky click
    drag.moved = true;
    if (drag.kind === 'pan') { const v = view(); views.set(zoneNow().id, [v[0] - (p.x - drag.from.x), v[1] - (p.y - drag.from.y), v[2], v[3]]); s.setAttribute('viewBox', view().join(' ')); return; }
    const g = goal(p), dx = g.x - drag.at.x, dy = g.y - drag.at.y;
    if (drag.kind === 'photo') s.querySelector('.mkphoto')?.setAttribute('transform', photoAt({ ...photoNow()!, x: g.x, y: g.y }));
    else if (drag.kind === 'item') { for (const n of s.querySelectorAll(`[data-id=${JSON.stringify(drag.id)}]:is(.ctl, .tagslot), .mksel[data-of=${JSON.stringify(drag.id)}]`)) n.setAttribute('transform', `translate(${dx} ${dy})`); s.parentElement!.querySelector('.mkpos')!.textContent = where(g.x, g.y, drag.id); }
    else if (drag.kind === 'panel') s.querySelector('.mksel')?.setAttribute('transform', `translate(${dx} ${dy})`);
    else { const r = s.querySelector('.mksel rect'); r?.setAttribute('width', String(Math.max(80, g.x))); r?.setAttribute('height', String(Math.max(80, g.y))); }
  }
  function clear(): void {
    const s = canvas()!, r = sel?.kind === 'panel' ? pack().panels.find(q => q.id === sel!.id)?.rect : null, photo = photoNow();
    for (const n of s.querySelectorAll('.ctl[transform], .tagslot[transform], .mksel[transform]')) n.removeAttribute('transform');
    if (r) { s.querySelector('.mksel rect')?.setAttribute('width', String(r[2])); s.querySelector('.mksel rect')?.setAttribute('height', String(r[3])); }
    if (photo) s.querySelector('.mkphoto')?.setAttribute('transform', photoAt(photo));
    drag = null;
  }
  function up(e: PointerEvent): void {
    const d = drag;
    if (!d) return;
    const g = goal(point(e));
    clear();
    if (!d.moved) return select(d.kind === 'item' ? { kind: 'item', id: d.id } : d.kind === 'pan' ? (d.id ? { kind: 'panel', id: d.id } : null) : sel);
    if (d.kind === 'photo') return setPhoto({ ...photoNow()!, x: g.x, y: g.y });
    if (d.kind === 'pan') return host.redraw();
    if (d.kind === 'item') { sel = { kind: 'item', id: d.id }; return commit(moveItem(pack(), d.id, g.x, g.y)); }
    const r = pack().panels.find(q => q.id === d.id)!.rect as Box;
    commit(changePanel(pack(), d.id, { rect: d.kind === 'panel' ? [g.x, g.y, r[2], r[3]] : [r[0], r[1], g.x, g.y] }));
  }
  const cancel = () => { if (drag) clear(); host.redraw(); };
  function zoom(k: number, at?: DOMPoint): void {
    const z = zoneNow(), v = view(), w = Math.min(Math.max(v[2] * k, 150), z.w * 3), f = w / v[2], x = at?.x ?? v[0] + v[2] / 2, y = at?.y ?? v[1] + v[3] / 2;
    views.set(z.id, [x - (x - v[0]) * f, y - (y - v[1]) * f, w, v[3] * f]);
    host.redraw();
  }
  const wheel = { handleEvent(e: WheelEvent) { e.preventDefault(); zoom(Math.exp(Math.sign(e.deltaY) * 0.15), point(e)); }, passive: false };
  function key(e: KeyboardEvent): void {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); return undo(); }
    if (e.key === 'Escape') return select(null);
    const on = (e.target as Element).closest<HTMLElement>('.ctl')?.dataset.id;
    if (on && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); return select({ kind: 'item', id: on }); }
    if (!sel) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); return remove(); }
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key], n = (e.shiftKey ? 5 : 1) * PER_MM;
    if (!d) return;
    e.preventDefault();
    if (sel.kind === 'item') { const c = pack().controls.find(o => o.id === sel!.id)!.draw!; commit(moveItem(pack(), sel.id, c.x + d[0] * n, c.y + d[1] * n)); }
    else { const r = pack().panels.find(q => q.id === sel!.id)!.rect as Box; commit(changePanel(pack(), sel.id, { rect: [r[0] + d[0] * n, r[1] + d[1] * n, r[2], r[3]] })); }
  }
  function remove(): void {
    const s = sel!;
    sel = null;
    commit(s.kind === 'item' ? removeItem(pack(), s.id) : removePanel(pack(), s.id), 'Deleted.');
  }

  // ---------------------------------------------------------------- picking a part: click it, or drag it onto the drawing
  function add(part: Part, at?: { x: number; y: number }): void {
    const z = zoneNow(), p = pack(), own = sel?.kind === 'panel' ? sel.id : sel ? p.controls.find(c => c.id === sel!.id)?.panel : undefined;
    const panel = (at && panelAt(p, z.id, at.x, at.y)?.id) || (own && zoneOf(p, own) === z.id ? own : p.panels.find(q => q.zone === z.id)?.id);
    if (!panel) { message = 'Add a panel first.'; return host.redraw(); }
    const next = addItem(p, part.item, panel, at && { x: step(at.x), y: step(at.y) });
    sel = { kind: 'item', id: next.id };
    commit(next.pack, `Added: ${part.name}.`);
  }
  const ghost = () => document.querySelector<HTMLElement>('.mkghost');
  function pick(e: PointerEvent, part: Part): void { if (e.button) return; picked = part; (e.currentTarget as Element).setPointerCapture(e.pointerId); }
  function carry(e: PointerEvent): void { const g = ghost(); if (!picked || !g) return; g.textContent = picked.name; g.style.cssText = `display:block;left:${e.clientX + 12}px;top:${e.clientY + 12}px`; }
  function drop(e: PointerEvent): void {
    const part = picked, s = canvas(), g = ghost();
    picked = null;
    if (g) g.style.display = 'none';
    if (!part || !s) return;
    const r = s.getBoundingClientRect(), over = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (over) add(part, point(e));
    else if ((e.currentTarget as Element).contains(document.elementFromPoint(e.clientX, e.clientY))) add(part);
  }

  // ---------------------------------------------------------------- drawing
  const photoAt = (p: Photo) => `translate(${p.x} ${p.y}) rotate(${p.turn}) scale(${p.scale})`;
  const where = (x: number, y: number, id: string) => { const q = pack().panels.find(o => o.id === (panelAt(pack(), zoneNow().id, x, y)?.id ?? pack().controls.find(c => c.id === id)?.panel)); return q?.rect ? `${q.name}: ${mm(x - q.rect[0]!)} mm from the left, ${mm(y - q.rect[1]!)} mm from the top` : ''; };
  function marks(): T {
    if (sel?.kind === 'item') { const d = pack().controls.find(c => c.id === sel!.id)?.draw; return d ? svg`<g class="mksel" data-of=${sel.id}><rect x=${d.x - 32} y=${d.y - 58} width="64" height="118" rx="6"></rect></g>` as unknown as T : nothing; }
    if (sel?.kind === 'panel') { const r = pack().panels.find(q => q.id === sel!.id)?.rect as Box | undefined; return r ? svg`<g class="mksel"><rect x=${r[0]} y=${r[1]} width=${r[2]} height=${r[3]} rx="7"></rect><circle class="mksize" cx=${r[0] + r[2]} cy=${r[1] + r[3]} r="11"></circle></g>` as unknown as T : nothing; }
    return nothing;
  }
  const num = (label: string, value: number, on: (n: number) => void) => html`<label>${label}<input type="number" step="0.5" .value=${live(String(value))} @change=${(e: Event) => { const n = Number((e.target as HTMLInputElement).value); if (Number.isFinite(n)) on(n * PER_MM); }}></label>`;
  const text = (label: string, value: string, on: (t: string) => void, hint = '') => html`<label class="wide">${label}<input type="text" .value=${live(value)} placeholder=${hint} @change=${(e: Event) => on((e.target as HTMLInputElement).value)}></label>`;
  const check = (label: string, on: boolean, set: (b: boolean) => void) => html`<label class="rev"><input type="checkbox" .checked=${live(on)} @change=${(e: Event) => set((e.target as HTMLInputElement).checked)}> ${label}</label>`;
  const pickOne = (label: string, value: string, options: [string, string][], on: (v: string) => void) => html`<label>${label}<select data-v=${value} @change=${(e: Event) => on((e.target as HTMLSelectElement).value)}>${options.map(([x, t]) => html`<option value=${x}>${t}</option>`)}</select></label>`;
  const slots = (): [string, string][] => { const p = pack(), home = zoneNow().slots![0]!, look = (id: string) => p.slots.find(s => s.id === id)?.name ?? 'THROTTLE'; return [...new Set([home, 'T'])].map(id => [id, look(id)]); };

  function itemFields(id: string): T {
    const p = pack(), c = p.controls.find(x => x.id === id);
    if (!c) return nothing;
    const it = itemOf(c, p), d = c.draw!, q = p.panels.find(x => x.id === c.panel)!.rect as Box, set = (patch: Partial<Item>) => commit(changeItem(p, id, patch));
    return html`<h3>${c.label}</h3><div class="mkf">
      ${text('Label, | starts a new line', it.label, t => set({ label: t }))}
      ${it.positions ? html`${text('Positions, with commas', it.positions.join(', '), t => set({ positions: t.split(',') }))}
        ${it.hold ? nothing : pickOne('At rest, no contact closed', String(it.rest), it.positions.map((x, i) => [String(i), x]), x => set({ rest: Number(x) }))}` : nothing}
      ${num('mm from the left of the panel', mm(d.x - q[0]), n => commit(moveItem(p, id, q[0] + n, d.y)))}${num('mm from its top', mm(d.y - q[1]), n => commit(moveItem(p, id, d.x, q[1] + n)))}
      ${pickOne('Wired to the board', slotOf(c), slots(), x => commit(changeItem(p, id, {}, x)))}
      ${it.kind === 'lamp' ? pickOne('Color', it.color!, [['#4ade65', 'green'], ['#ffb21e', 'amber'], ['#ff4a3d', 'red'], ['#5aa9ff', 'blue'], ['#f4f5f1', 'white'], ...(['#4ade65', '#ffb21e', '#ff4a3d', '#5aa9ff', '#f4f5f1'].includes(it.color!) ? [] : [[it.color!, 'as now'] as [string, string]])], x => set({ color: x })) : nothing}</div>
      ${it.draw === 'tog' || it.draw === 'rot' ? check('Guard over it, with a reed contact', !!it.guard, b => set({ guard: b })) : nothing}
      ${it.draw === 'rot' || it.draw === 'enc' || it.draw === 'knob' ? check('The knob can be pulled or pressed too', !!it.pull, b => set({ pull: b })) : nothing}
      ${it.positions && it.positions.length > 2 ? html`${check('Every position has its own contact', !!it.hold, b => set({ hold: b }))}${it.hold ? nothing : check('Lever: wait between two detents', !!it.detents, b => set({ detents: b }))}` : nothing}
      ${it.kind === 'dial' ? check('Dims the light of every module', !!it.lights, b => set({ lights: b })) : nothing}
      ${it.draw === 'push' ? check('Red cap', !!it.red, b => set({ red: b })) : nothing}
      ${text('Note', it.note ?? '', t => set({ note: t.trim() }))}
      <p class="cfgbar"><button class="lnk" @click=${() => { const n = copyItem(p, id); sel = { kind: 'item', id: n.id }; commit(n.pack, 'Copied.'); }}>Copy</button><button class="lnk" @click=${remove}>Delete</button></p>`;
  }
  function panelFields(id: string): T {
    const p = pack(), q = p.panels.find(x => x.id === id);
    if (!q) return nothing;
    const r = q.rect as Box, mine = p.controls.filter(c => c.panel === id), put = (i: number, n: number) => commit(changePanel(p, id, { rect: r.map((x, k) => (k === i ? n : x)) as Box }));
    return html`<h3>${q.name}</h3><div class="mkf">${text('Name', q.name, t => commit(changePanel(p, id, { name: t })))}
      ${num('mm from the left', mm(r[0]), n => put(0, n))}${num('mm from the top', mm(r[1]), n => put(1, n))}${num('Width, mm', mm(r[2]), n => put(2, n))}${num('Height, mm', mm(r[3]), n => put(3, n))}
      ${mine.length ? pickOne('Wired to the board', new Set(mine.map(slotOf)).size === 1 ? slotOf(mine[0]!) : '', slots(), x => commit(changePanel(p, id, { slot: x }))) : nothing}</div>
      <p class="fine">${mine.length} control${mine.length === 1 ? '' : 's'}. Drag the panel to move it with everything on it, or its corner to resize it.</p>
      <p class="cfgbar"><button class="lnk" @click=${remove}>Delete panel${mine.length ? ' and its controls' : ''}</button></p>`;
  }
  function moduleFields(): T {
    const p = pack(), z = zoneNow(), count = p.controls.filter(c => zoneOf(p, c.panel) === z.id).length;
    return html`<h3>${z.name} module</h3><div class="mkf">${text('Name', z.name, t => commit(changeModule(p, z.id, { name: t })))}${num('Width, mm', mm(z.w), n => { views.delete(z.id); commit(changeModule(p, z.id, { w: n })); })}${num('Height, mm', mm(z.h), n => { views.delete(z.id); commit(changeModule(p, z.id, { h: n })); })}</div>
      <p class="fine">${count} controls. Tap one to change it, or a panel to move or resize it.</p>
      ${p.zones!.length > 1 ? html`<p class="cfgbar"><button class="lnk" @click=${() => { sel = null; commit(removeModule(p, z.id), `Deleted the ${z.name} module.`); }}>Delete this module</button></p>` : nothing}`;
  }
  const seg = (on: boolean, label: string, click: () => void, title = '') => html`<button class="lnk" aria-pressed=${on} title=${title} @click=${click}>${label}</button>`;

  function view_(): T {
    const ac = host.aircraft(), p = ac.pack, z = zoneNow(), photo = photoNow(), v = view(), slide = (label: string, value: number, min: number, max: number, by: number, on: (n: number) => Photo) => html`<label class="mkr">${label}<input type="range" min=${min} max=${max} step=${by} .value=${live(String(value))} @input=${(e: Event) => { const n = on(Number((e.target as HTMLInputElement).value)); photos.set(photoKey(), n); host.redraw(); }} @change=${() => setPhoto(photoNow())}></label>`;
    zone = z.id;
    return html`<section class="sec" id="maker" @click=${(e: Event) => { if (!(e.target as Element).closest('[data-page]')) e.stopPropagation(); }}><div class="wrap"><h2>Cockpit maker</h2>
      <p>Pick a switch below and drag it onto the drawing, or tap it to put it in the next free place. Drag things to move them, drag empty ground to pan, scroll to zoom. Arrow keys nudge by 1 mm, with Shift by 5. Boards, firmware and sheets follow at once.</p>
      <div class="cfgbar mkbar"><label>Name <input type="text" maxlength="50" .value=${live(p.name)} @change=${(e: Event) => commit(renameCockpit(p, (e.target as HTMLInputElement).value))}></label>
        <span class="mkseg" role="group" aria-label="Module">${p.zones!.map(x => seg(x === z, x.name, () => { zone = x.id; sel = null; host.redraw(); }))}${missingModules(p).map(m => seg(false, `+ ${m.name}`, () => { zone = m.zone; commit(addModule(p, m.zone)); }, `Add a ${m.name.toLowerCase()} module`))}</span>
        <button class="copy" data-page id="mkdone">Done</button></div>
      <div class="cfgbar mkbar"><button class="lnk" ?disabled=${!past.length} @click=${undo}>Undo</button><button class="lnk" @click=${() => { views.delete(z.id); host.redraw(); }}>Fit</button><button class="lnk" aria-label="Zoom in" @click=${() => zoom(0.8)}>+</button><button class="lnk" aria-label="Zoom out" @click=${() => zoom(1.25)}>−</button>
        ${check('Snap to 5 mm', snap, b => { snap = b; host.redraw(); })}
        <button class="lnk" @click=${() => { const n = addPanel(p, z.id); sel = { kind: 'panel', id: n.id }; commit(n.pack, 'Added a panel.'); }}>Add panel</button>
        <label class="lnk mkfile">Photo to trace<input type="file" accept="image/*" @change=${(e: Event) => void loadPhoto(e.target as HTMLInputElement)}></label>
        ${photo ? html`${seg(movePhoto, 'Move photo', () => { movePhoto = !movePhoto; host.redraw(); })}${slide('strength', photo.opacity, 0, 1, 0.05, n => ({ ...photo, opacity: n }))}${slide('size', Math.log(photo.scale), -3, 3, 0.01, n => ({ ...photo, scale: Math.exp(n) }))}${slide('turn', photo.turn, -20, 20, 0.1, n => ({ ...photo, turn: n }))}<button class="lnk" @click=${() => { movePhoto = false; setPhoto(null); }}>Remove photo</button>` : nothing}
        <span class="muted" aria-live="polite">${message}</span></div>
      <div class="mkparts" role="group" aria-label="Parts">${PARTS.map(x => html`<button class="mkpart" title=${x.name} @pointerdown=${(e: PointerEvent) => pick(e, x)} @pointermove=${carry} @pointerup=${drop} @pointercancel=${() => { picked = null; ghost()!.style.display = 'none'; }} @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); add(x); } }}><svg viewBox="0 0 60 60" aria-hidden="true">${unsafeSVG(symbolOf(x))}</svg>${x.name}</button>`)}</div><div class="mkghost"></div>
      <div class="mkmain"><div class="mkfig"><svg class="mk" tabindex="0" role="application" aria-label="${z.name} module" viewBox=${v.join(' ')} @pointerdown=${down} @pointermove=${move} @pointerup=${up} @pointercancel=${cancel} @wheel=${wheel} @keydown=${key}>
          <g>${unsafeSVG(zoneSVG(ac, z))}</g>${photo ? svg`<g class="mkphoto" transform=${photoAt(photo)} opacity=${photo.opacity}><image href=${photo.src} width=${photo.w} height=${photo.h}></image></g>` : nothing}${marks()}</svg>
          <p class="mkpos fine" .textContent=${live(sel?.kind === 'item' ? (() => { const d = p.controls.find(c => c.id === sel!.id)?.draw; return d ? where(d.x, d.y, sel!.id) : ''; })() : 'One square of the grid is 20 mm.')}></p></div>
        <aside class="mkside">${sel?.kind === 'item' ? itemFields(sel.id) : sel ? panelFields(sel.id) : moduleFields()}</aside></div>
      <p class="cfgbar"><button class="lnk" @click=${async () => { message = (await host.save(`${p.id}.json`, JSON.stringify(p, null, 1), 'application/json')).message; host.redraw(); }}>Save this cockpit as a file</button>
        <button class="lnk" @click=${async () => { message = (await host.save(`${p.id}-${z.id}-1to1.svg`, drillSheet(p, z.id), 'image/svg+xml')).message; host.redraw(); }}>Save a 1:1 drilling sheet of ${z.name}</button>
        <span class="muted">The file can be shared: others open it with "Import an aircraft".</span></p>
    </div></section>`;
  }
  return { view: view_, open: () => { sel = null; past.length = 0; message = ''; } };
}
