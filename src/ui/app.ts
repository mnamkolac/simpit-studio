// State and events. One project in, one page out; every change re-places everything and redraws.
import { strToU8, zipSync } from 'fflate';
import { render } from 'lit-html';
import { newDesign, resize } from '../core/design';
import { customise, fewestExpanders } from '../core/fit';
import type { AircraftPack } from '../generated/aircraft-pack';
import { validAircraftPack } from '../generated/validators';
import type { Importer } from '../importer/types';
import { followPack, movePanel, putBack, slotsOf, withProject } from '../core/layout';
import { type Catalog, withAircraft } from '../core/model';
import { place } from '../core/place';
import { newOwnBoard } from '../core/own-board';
import { setOwnField } from './own-board';
import { type Project, addDesign, addOwnBoard, dropOverrides, emptyProject, loadProject, ownBoards, ownDesigns, presetProject, removeDesign, resetSlot, saveProject, turnSignal, setBoardOption, setCalibration, setBoard, setFirstBoard, setOverride, updateDesign, updateOwnBoard } from '../core/project';
import { countControls, s, toCSV, unplaced } from '../core/describe';
import { legendSVG, notesSVG, stateSVG, tagSVG, zoneSVG } from './draw/zone';
import { buildJobs } from '../core/jobs';
import { type Target, build } from '../targets/types';
import { boxedIn, copyText, saveText, saveZip } from './files';
import { setField } from './designer';
import { countText, filesOf, sheetOf, zipName } from './firmware';
import type { AircraftEntry, View } from './page';
import { APP, type Stage, guide, isStage, listed, mainZone } from './guide';
import { addBoards, suggestAll, suggestOne } from '../core/suggest';
import { type Profile, profilesFor } from '../core/profile';
import { sizeAll } from '../core/size';
import { voltsOf } from './sizing';
import { copyCockpit, isCockpit, newCockpit } from '../maker/edit';
import { createMaker } from './maker';
import { type LiveParts, createLive } from './live';
import { createEditor } from './profiles';
import { createWorkshop } from './workshop';
import type { Workshop } from '../pc/tauri';
import { ownProfiles } from '../core/own-profile';
import type { SimInfo } from '../link/names';

type Store = Pick<Storage, 'getItem' | 'setItem'> & Partial<Pick<Storage, 'removeItem'>>;
/** Aircraft to choose from, and ways to add more */
export interface Library { /** Start page and steps in front of the whole page */ guide?: boolean; packs: AircraftPack[]; importers: Importer[]; profiles?: Profile[]; live?: LiveParts; /** Sims an aircraft can be added for */ sims?: SimInfo[]; /** Only in the Windows app */ workshop?: Workshop }
export interface App { view(): View; set(p: Project): void; show(id: string, scroll?: boolean): void }

// The single-page map kept its setup under these names; it is picked up once, on the first start.
const OLD_SETUP = 'p51map-cfg-v1', OLD_MODE = 'p51map-mode';

export function startApp(root: HTMLElement, first: Catalog, store: Store | null, targets: Target[] = [], library: Library = { packs: [], importers: [] }): App {
  let packs = first, cat = first; // the packs, and the same with what the builder changed
  const MODE = 'simpit-tags', AIRCRAFT = 'simpit-aircraft', CURRENT = 'simpit-current', keyOf = (id: string) => `simpit-project:${id}`;
  const read = (k: string) => { try { return store?.getItem(k) ?? null; } catch { return null; } };
  const write = (k: string, v: string) => { try { store?.setItem(k, v); return true; } catch { return false; /* private window or full: the page still works */ } };
  const forget = (k: string) => { try { store?.removeItem?.(k); } catch { /* as above */ } };

  let undo: Project | null = null, focusKey: string | null = null;
  const STAGE = 'simpit-stage';
  const v: View = { stage: null, zone: '', known: '', sims: library.sims?.map(x => x.name) ?? [], cat, packs, packVersion: 0, profiles: [], maker: null, fly: !!library.live, shop: !!library.workshop, editor: null, removed: null, volts: {}, project: presetProject(cat), placed: null!, mode: (read(MODE) ?? read(OLD_MODE)) === 'sw' ? 'sw' : 'pin', selected: null, open: false, message: '', canUndo: false, at: 'boards', library: [], ways: [], importHelp: library.importers.map(i => i.help).join(' '), find: '', sheet: '', csvMessage: '', outputs: [], jobs: null!, outputMessage: '', outputAt: '' };

  // ---------------------------------------------------------------- aircraft
  const parse = (t: string | null): unknown => { try { return t === null ? null : JSON.parse(t); } catch { return null; } };
  const imported = new Map<string, AircraftPack>();
  if (library.packs.length) for (const id of (parse(read(AIRCRAFT)) as string[] | null) ?? []) { const p = parse(read(`${AIRCRAFT}:${id}`)); if (validAircraftPack(p)) imported.set(id, p as unknown as AircraftPack); }
  const besides = (p: AircraftPack): AircraftPack => (library.packs.some(x => x.id === p.id) ? { ...p, id: `${p.id}-imported`, name: `${p.name} (imported)` } : p);
  // Imported before the app had this aircraft itself: it steps aside, and takes its setup along.
  for (const [id, old] of [...imported]) {
    const pack = besides(old), setup = parse(read(keyOf(id)));
    if (pack === old) continue;
    imported.delete(id);
    if (!imported.has(pack.id)) {
      imported.set(pack.id, pack); write(`${AIRCRAFT}:${pack.id}`, JSON.stringify(pack));
      if (setup && typeof setup === 'object') { write(keyOf(pack.id), JSON.stringify({ ...setup, aircraft: pack.id })); forget(keyOf(id)); }
      if (read(CURRENT) === id) write(CURRENT, pack.id);
    }
    forget(`${AIRCRAFT}:${id}`); write(AIRCRAFT, JSON.stringify([...imported.keys()]));
  }
  const packOf =(id: string) => library.packs.find(p => p.id === id) ?? imported.get(id);
  /** Takes the setup of this aircraft from the browser, or starts a new one. */
  function openAircraft(pack: AircraftPack): void {
    packs = cat = pack === first.aircraft.pack ? first : withAircraft(first, pack); v.volts = {}; v.packVersion++;
    undo = null; v.selected = null; v.open = false; v.message = ''; v.sheet = ''; v.csvMessage = ''; v.find = ''; v.canUndo = false;
    v.zone = '';
    v.project = library.guide ? suggestAll(packs, presetProject(cat)) : presetProject(cat);
    const key = keyOf(pack.id), stored = read(key) ?? (pack === first.aircraft.pack ? read(OLD_SETUP) : null);
    if (stored) try { v.project = loadProject(JSON.parse(stored), cat).project; }
    catch (e) { write(key + ':unreadable', stored); v.message = `The setup kept in this browser ${(e as Error).message}. Started from the built-in one.`; }
  }
  function chooseAircraft(id: string, message = ''): void {
    const pack = packOf(id);
    if (!pack) return;
    if (v.maker) v.maker.on = false;
    v.removed = null;
    if (v.stage === 'try') flying?.stop();
    write(CURRENT, id); openAircraft(pack);
    if (message) { v.message = message; v.at = 'aircraft'; }
    update();
  }
  async function importAircraft(input: HTMLInputElement): Promise<void> {
    const f = input.files?.[0];
    if (!f) return;
    const say = (t: string) => { v.message = t; v.at = 'aircraft'; draw(); };
    try {
      const json: unknown = JSON.parse(await f.text()), day = today();
      const got = validAircraftPack(json) ? { pack: json as unknown as AircraftPack, notes: [] } : library.importers.map(i => i.read(json, f.name, day)).find(x => x);
      if (!got) return say(`${f.name} is not a list of controls this app knows.`);
      if (!validAircraftPack(got.pack)) return say(`${f.name} is damaged: ${validAircraftPack.errors![0]!.instancePath} ${validAircraftPack.errors![0]!.message}.`);
      const pack = besides(got.pack);
      imported.set(pack.id, pack);
      write(AIRCRAFT, JSON.stringify([...imported.keys()])); write(`${AIRCRAFT}:${pack.id}`, JSON.stringify(pack));
      chooseAircraft(pack.id, [`Added ${pack.name} with ${pack.controls.length} controls.`, ...got.notes, ...(store && read(`${AIRCRAFT}:${pack.id}`) === null ? ['This browser has no room to keep it, so it is gone when the page closes.'] : [])].join(' '));
    } catch (e) { say(e instanceof SyntaxError ? `${f.name} is not a JSON file.` : `${f.name} ${(e as Error).message}.`); }
    finally { input.value = ''; }
  }
  function removeAircraft(id: string): void {
    const pack = imported.get(id);
    if (!pack) return;
    imported.delete(id);
    write(AIRCRAFT, JSON.stringify([...imported.keys()])); forget(`${AIRCRAFT}:${id}`);
    chooseAircraft(first.aircraft.pack.id, `Removed ${pack.name}. Its setup stays in this browser.`);
    v.removed = pack; draw();
  }

  if (library.sims) v.editor = createEditor({ sims: library.sims, view: () => v, root, change: (p, message = '', keep = false) => change(p, message, keep), redraw: () => draw(), today: () => today() });
  const flying = library.live && createLive({ ...library.live, view: () => v, moved: () => showTags(), turn: (profile, signal) => change(turnSignal(v.project, profile, signal)) });

  // ---------------------------------------------------------------- cockpit maker
  const keepOwn = (pack: AircraftPack): boolean => { imported.set(pack.id, pack); return write(AIRCRAFT, JSON.stringify([...imported.keys()])) && write(`${AIRCRAFT}:${pack.id}`, JSON.stringify(pack)); };
  const maker = createMaker({
    aircraft: () => cat.aircraft, store, redraw: () => draw(), save: (name, text, type) => saveText(name, text, type),
    keep: keepOwn, set: pack => { const before = packs; packs = withAircraft(first, pack); v.project = followPack(v.project, before, packs); undo = null; v.canUndo = false; v.packVersion++; update(); },
  });
  if (library.packs.length) v.maker = { on: false, view: maker.view };
  /** A new cockpit, or an own copy of one, opened in the maker */
  function makeCockpit(from: AircraftPack | null): void {
    let n = 1;
    while (packOf(`cockpit-${n}`)) n++;
    const id = `cockpit-${n}`, name = from ? `My ${from.name.toLowerCase()}` : `My cockpit${n > 1 ? ` ${n}` : ''}`, setup = from && isCockpit(from) ? read(keyOf(from.id)) : null;
    if (setup) write(keyOf(id), JSON.stringify({ ...JSON.parse(setup), aircraft: id })); // its boards come along
    keepOwn(from ? copyCockpit(from, id, name) : newCockpit(id, name));
    chooseAircraft(id, 'This is your own cockpit now. It is kept in this browser; save it as a file as well.');
    openMaker();
  }
  function openMaker(): void { if (v.stage && v.stage !== 'all') goStage('cockpit'); maker.open(); v.maker!.on = true; draw(); root.querySelector('#maker')?.scrollIntoView?.({ block: 'start' }); }
  const bench = library.workshop && createWorkshop({ shop: library.workshop, outputs: () => v.outputs, free: () => flying?.stop('Stopped, because a board gets new firmware.') });
  const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-'); };
  /** Parts of the fixed drawings that follow the boards. Only what changed is redrawn. */
  const drawn = new WeakMap<Element, string>();
  const fill = (g: Element, svg: string) => { if (drawn.get(g) !== svg) { drawn.set(g, svg); g.innerHTML = svg; } };
  const all = (sel: string) => root.querySelectorAll<HTMLElement>(sel);

  // ---------------------------------------------------------------- the steps
  function goStage(to: Stage, at = ''): void {
    if (v.maker?.on && to !== 'cockpit') v.maker.on = false;
    if ((v.stage === 'try') !== (to === 'try')) flying?.stop();
    if (v.stage !== to) v.selected = null;
    v.stage = to; v.open = false; v.known ||= cat.aircraft.pack.name;
    if (to === 'start') v.known = cat.aircraft.pack.name; else write(STAGE, to);
    if (location.hash !== `#/${to}`) location.hash = `#/${to}`; // so that the browser's Back goes one step back
    if (to === 'try' || to === 'boards' || to === 'build') if (cat.aircraft.needs.length && !v.placed.boards.length) { change(suggestAll(packs, v.project), 'Boards suggested for you.', true); }
    if (to === 'try') flying?.begin();
    draw();
    if (at) return void root.querySelector(`#${at}`)?.scrollIntoView?.({ block: 'start' });
    root.ownerDocument.defaultView?.scrollTo?.(0, 0);
    root.querySelector<HTMLElement>('.guided h1')?.focus({ preventScroll: true });
  }
  function suggest(slot = ''): void {
    change(slot ? suggestOne(packs, v.project, slot) : suggestAll(packs, v.project), '', true);
    const names = v.placed.boards.filter(b => !slot || b.slot === slot).map(b => b.board.pack.short), count = [...new Set(names)].map(x => { const n = names.filter(y => y === x).length; return n > 1 ? `${n} × ${x}` : x; });
    v.message = `Suggested: ${listed(count) || 'nothing, because there are no switches yet'}.`; draw();
  }
  /** More boards for a module that has too few pins */
  function more(slot: string): void {
    const before = v.placed.boards.filter(b => b.slot === slot).length;
    change(addBoards(packs, v.project, slot), '', true);
    const added = v.placed.boards.filter(b => b.slot === slot).slice(before).map(b => b.board.pack.short);
    v.message = added.length ? `Added ${listed([...new Set(added)].map(x => `${added.filter(y => y === x).length} × ${x}`))} to ${cat.aircraft.slot.get(slot)!.name}.` : unplaced(v, slot).length ? 'More boards would not help here: see what doesn\'t fit.' : 'More boards would not help here: a pin set by hand keeps these wires apart.'; draw();
  }
  /** A panel leaves its module and gets a board of its own */
  function ownBoardFor(panel: string): void {
    if (!panel) return;
    const moved = movePanel(packs, v.project, panel, ''), slot = slotsOf(withProject(packs, moved), panel)[0]!;
    change(suggestOne(packs, moved, slot), `${cat.aircraft.panel.get(panel)!.name} has a board of its own now.`, true);
  }
  /** A small picture of a cockpit, made from its own drawing */
  const pictures = new WeakMap<AircraftPack, Pick<AircraftEntry, 'picture' | 'second'>>();
  function pictureOf(p: AircraftPack): Pick<AircraftEntry, 'picture' | 'second'> {
    if (!pictures.has(p)) {
      const ac = withAircraft(first, p).aircraft, z = mainZone(p), other = p.zones?.find(x => x !== z), img = (x: typeof z) => (x ? `data:image/svg+xml,${encodeURIComponent(zoneSVG(ac, x))}` : '');
      pictures.set(p, { picture: img(z), second: img(other) });
    }
    return pictures.get(p)!;
  }
  function entry(p: AircraftPack, own: boolean): AircraftEntry {
    if (!library.guide) return { id: p.id, name: p.name, imported: own };
    const flies = profilesFor(library.profiles ?? [], p.id, p.source?.from), names = [...new Set(flies.map(x => x.name))], n = p.controls.filter(c => c.contacts?.length).length;
    const sims = [...new Set(flies.map(x => x.simName ?? x.sim))];
    const what = flies.length > sims.length ? `Flies ${names.length > 4 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : listed(names)}.` : sims.length ? `For ${listed(sims)}.` : '';
    return { id: p.id, name: p.name, imported: own, ...pictureOf(p), about: `${n} control${s(n)}. ${what}`.trim() };
  }

  /** `keep`: remember the old project for Undo. */
  function change(p: Project, message = '', keep = false, at: View['at'] = 'boards'): void {
    undo = keep ? v.project : null;
    v.project = p; v.message = message; v.canUndo = keep; v.at = at;
    update();
  }
  function update(): void {
    v.cat = cat = withProject(packs, v.project); v.packs = packs;
    v.profiles = [...profilesFor(library.profiles ?? [], cat.aircraft.pack.id, cat.aircraft.pack.source?.from), ...ownProfiles(v.project)];
    v.library = [...library.packs.map(p => entry(p, false)), ...[...imported.values()].map(p => entry(p, true))];
    v.placed = place(cat, v.project, !!library.guide);
    if (v.placed.stale.length) { // the pin is no longer on the chosen boards
      v.project = dropOverrides(v.project, v.placed.stale);
      v.placed = place(cat, v.project, !!library.guide);
    }
    write(keyOf(cat.aircraft.pack.id), JSON.stringify(v.project));
    v.jobs = buildJobs(cat, v.project, v.placed);
    const offered = targets.filter(t => !t.sims || t.sims.includes(cat.aircraft.pack.sim.id)), pick = (group: string) => offered.find(t => t.group === group && t.id === v.project.firmware) ?? offered.find(t => t.group === group);
    v.ways = offered.filter(t => t.group);
    v.outputs = offered.filter(t => !t.group || t === pick(t.group)).map(target => ({ target, ...build(target, v.jobs) }));
    v.outputMessage = '';
    flying?.refresh();
    bench?.refresh();
    draw();
  }
  /** The chip beside each switch: its pins on the whole page, its position while trying, nothing in the other steps */
  function showTags(): void {
    const steps = v.stage && v.stage !== 'all';
    for (const g of all('g.tagslot')) {
      const now = v.stage === 'try' ? flying?.state(g.dataset.id!) : null;
      fill(g, !steps ? tagSVG(v, cat.aircraft.control.get(g.dataset.id!)!, +g.dataset.x!, +g.dataset.y!, v.mode) : now ? stateSVG(g.dataset.id!, +g.dataset.x!, +g.dataset.y!, now.text, now.moved) : '');
    }
  }
  function draw(): void {
    if (library.packs.length) document.title = v.stage && v.stage !== 'all' ? APP : cat.aircraft.pack.title;
    render(guide(v), root);
    flying?.mount(root.querySelector('#flyhost'), v.stage === 'try');
    bench?.mount(root.querySelector('#shophost'));
    for (const x of root.querySelectorAll<HTMLSelectElement>('select[data-v]')) if (x.value !== x.dataset.v) x.value = x.dataset.v!;
    const steps = v.stage && v.stage !== 'all';
    showTags();
    for (const g of all('g.infobox')) fill(g, steps ? '' : notesSVG(v, cat.aircraft.zone.get(g.dataset.zone!)!.notes![+g.dataset.i!]!));
    for (const g of all('g.legend')) fill(g, steps ? '' : legendSVG(v, cat.aircraft.zone.get(g.dataset.zone!)!));
    for (const e of all('.sel, .hl')) e.classList.remove('sel', 'hl');
    if ((v.open || v.stage === 'try') && v.selected) for (const e of all(`[data-id=${JSON.stringify(v.selected)}]`)) e.classList.add(e.tagName === 'TR' ? 'hl' : 'sel');
    if (focusKey) { root.querySelector<HTMLElement>(`select[data-k=${JSON.stringify(focusKey)}]`)?.focus(); focusKey = null; }
  }
  function show(id: string, scroll = false): void {
    if (!cat.aircraft.control.has(id)) return;
    v.selected = id; v.open = v.stage !== 'try';
    if (v.stage === 'try') flying?.press(id);
    draw();
    if (scroll) root.querySelector(`.ctl[data-id=${JSON.stringify(id)}]`)?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  }
  const close = () => { v.open = false; draw(); };
  const setMode = (m: View['mode']) => { v.mode = m; write(MODE, m); draw(); };

  async function save(): Promise<void> {
    v.message = (await saveText(`${cat.aircraft.pack.id}-setup.json`, saveProject(v.project, today()))).message; v.at = 'boards';
    draw();
  }
  async function load(input: HTMLInputElement): Promise<void> {
    const f = input.files?.[0];
    if (!f) return;
    try {
      const json = JSON.parse(await f.text()), other = json?.aircraft;
      if (typeof other === 'string' && other !== packs.aircraft.pack.id && packOf(other)) chooseAircraft(other);
      const { project, warnings } = loadProject(json, packs);
      change(project, [`Loaded ${f.name}.`, ...warnings.map(w => w[0]!.toUpperCase() + w.slice(1) + '.')].join(' '), true);
    } catch (e) { v.message = e instanceof SyntaxError ? `${f.name} is not a setup file.` : `${f.name} ${(e as Error).message.replace(/^not /, 'is not ')}.`; v.at = 'boards'; draw(); }
    input.value = '';
  }
  async function copyCSV(): Promise<void> {
    const text = toCSV(v);
    v.csvMessage = await copyText(text) ? `Copied ${text.split('\n').length - 1} rows.` : 'Copy was blocked by the browser.';
    draw();
  }

  function zip(id: string): void {
    const o = v.outputs.find(x => x.target.id === id)!, files = filesOf(o);
    const saved = saveZip(zipName(o, cat.aircraft.pack.id), zipSync(Object.fromEntries(files.map(f => [f.path, strToU8(f.text)]))));
    v.outputMessage = saved.ok ? `${saved.message} ${countText(files.length)}.` : saved.message;
    v.outputAt = id;
    draw();
  }
  async function saveSheet(): Promise<void> {
    const f = sheetOf(v.outputs, v.sheet)!.file;
    v.outputMessage = (await saveText(`${cat.aircraft.pack.id}-${f.path}`, f.text, 'text/html')).message; v.outputAt = 'sheet';
    draw();
  }
  // ---------------------------------------------------------------- board designer
  const go = (id: string) => root.querySelector(`#${id}`)?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
  function design(act: string, id: string, slot: string): void {
    const d = ownDesigns(v.project).find(x => x.id === id), name = (x: string) => cat.aircraft.slot.get(x)!.name;
    const put = (p: Project, message = '', keep = false) => change(p, message, keep, 'designer');
    if (act === 'undo') return void (undo && put(undo, 'Undone.'));
    if (act === 'new') {
      const [kind, from] = root.querySelector<HTMLSelectElement>('#dfrom')!.value.split(':') as [string, string];
      if (kind === 'bought') { const b = addOwnBoard(v.project, newOwnBoard(from as 'other')); put(b.project, 'Added below.'); return go(b.id); }
      const next = addDesign(v.project, kind === 'design' ? cat.designs.find(x => x.id === from)! : newDesign(cat.bases.find(b => b.id === from)!));
      put(next.project, 'Added below.'); return go(next.id);
    }
    if (act === 'customise') {
      const next = customise(cat, v.project, slot, v.placed.boards.find(b => b.slot === slot)!.board)!;
      put(next.project, `${name(slot)} now uses your own version.`, true); return go(next.id);
    }
    const b = ownBoards(v.project).find(x => x.id === id);
    if (act === 'useboard') return put(setFirstBoard(cat, v.project, slot, id), `${name(slot)} now uses ${b!.name}.`, true);
    if (act === 'delete') return put(removeDesign(cat, v.project, id), `Deleted ${(d ?? b)!.name}.`, true);
    if (!d) return;
    if (act === 'copy') { const next = addDesign(v.project, d); put(next.project, 'Copied below.'); return go(next.id); }
    if (act === 'use') return put(setFirstBoard(cat, v.project, slot, id), `${name(slot)} now uses ${d.name}.`, true);
    if (act === 'more' || act === 'less') return put(updateDesign(v.project, resize(d, d.expanders.length + (act === 'more' ? 1 : -1))));
    if (act === 'fewest') {
      const { count, missing } = fewestExpanders(cat, d, slot), left = countControls(missing);
      put(updateDesign(v.project, resize(d, count)), `${name(slot)} needs ${count || 'no'} expander${s(count)}${left ? `; ${left} control${s(left)} still need something else` : ''}.`, true);
    }
  }
  /** "P:0" -> slot and place in the slot */
  const boardAt = (t: string): [string, number] => [t.slice(0, t.lastIndexOf(':')), +t.slice(t.lastIndexOf(':') + 1)];
  function setNumber(t: HTMLInputElement | HTMLSelectElement): void {
    const f = t.dataset.f!, off = t.value === '' || (t instanceof HTMLInputElement && t.type === 'checkbox' && !t.checked);
    const n = Math.round(Number(t.value)), ok = !(t instanceof HTMLInputElement) || t.type === 'checkbox' || (n >= +t.min && n <= +t.max);
    if (!off && !ok) return draw(); // back to the last good number
    change(setCalibration(v.project, t.dataset.cal!, { [f]: off ? undefined : f === 'reverse' ? true : n }));
  }

  const BUTTONS: Record<string, () => unknown> = {
    continue: () => { const at = read(STAGE); goStage(isStage(at) && at !== 'start' ? at : 'cockpit'); }, startown: () => makeCockpit(null), suggest: () => suggest(),
    example: () => { chooseAircraft(first.aircraft.pack.id); goStage('try'); },
    x: close, 'm-pin': () => setMode('pin'), 'm-sw': () => setMode('sw'), csv: copyCSV, savecfg: save,
    loadcfg: () => root.querySelector<HTMLInputElement>('#cfgfile')!.click(),
    // Own boards stay in the menu; a clear keeps moved panels as well
    resetall: () => change({ ...presetProject(packs), ...(v.project.designs ? { designs: v.project.designs } : {}), ...(v.project.ownBoards ? { ownBoards: v.project.ownBoards } : {}) }, 'Reset all boards and pins.', true),
    clearall: () => change({ ...v.project, boards: emptyProject(cat).boards, overrides: {} }, 'Cleared all boards and pins.', true),
    importac: () => root.querySelector<HTMLInputElement>('#acfile')!.click(), forgetac: () => removeAircraft(cat.aircraft.pack.id), bringback: () => { const p = v.removed!; keepOwn(p); chooseAircraft(p.id, `${p.name} is back.`); },
    undo: () => undo && change(undo, 'Undone.'),
    newcockpit: () => makeCockpit(null), copycockpit: () => makeCockpit(packs.aircraft.pack), mkopen: openMaker, mkdone: () => { v.maker!.on = false; draw(); if (v.stage && v.stage !== 'all') root.ownerDocument.defaultView?.scrollTo?.(0, 0); },
    usesized: () => { const { project, sized } = sizeAll(packs, v.project, slot => ({ volts: voltsOf(v, slot), bus: true, spare: 6 })); change(project, `${sized.size} boards made to fit, and every control placed on them.`, true, 'designer'); },
    savesheet: saveSheet, printsheet: () => boxedIn() ? (v.outputMessage = "This online copy can't print. The app's own file can.", v.outputAt = 'sheet', draw()) : root.querySelector<HTMLIFrameElement>('iframe.paper')!.contentWindow!.print(),
  };
  root.addEventListener('change', e => {
    const t = e.target as HTMLSelectElement & HTMLInputElement;
    if (t.matches('select.kind')) change(setFirstBoard(cat, v.project, t.dataset.slot!, t.value));
    else if (t.matches('select.kind2')) change(setBoard(cat, v.project, t.dataset.slot!, Number(t.dataset.nth ?? 1), t.value));
    else if (t.dataset.ownboard) ownBoardFor(t.value);
    else if (t.matches('select.ovs')) change(setOverride(v.project, t.dataset.k!, t.value || null));
    else if (t.id === 'cfgfile') void load(t);
    else if (t.id === 'aircraft') chooseAircraft(t.value);
    else if (t.id === 'acfile') void importAircraft(t);
    else if (t.dataset.panel) change(movePanel(packs, v.project, t.dataset.panel, t.value === '+' ? '' : t.value), '', true);
    else if (t.dataset.volts) { v.volts = { ...v.volts, [t.dataset.volts]: t.value as '5 V' }; draw(); }
    else if (t.id === 'sheet') { v.sheet = t.value; v.outputMessage = ''; draw(); }
    else if (t.dataset.d) { const d = ownDesigns(v.project).find(x => x.id === t.dataset.d); if (d) change(updateDesign(v.project, setField(cat, d, t.dataset.df!, t.value)), '', false, 'designer'); }
    else if (t.dataset.ob) { const b = ownBoards(v.project).find(x => x.id === t.dataset.ob); if (b) change(updateOwnBoard(cat, v.project, setOwnField(b, t.dataset.of!, t.matches('[type=checkbox]') ? (t.checked ? '1' : '') : t.value)), '', false, 'designer'); }
    else if (t.dataset.cal) setNumber(t);
    else if (t.dataset.link) change(setBoardOption(v.project, ...boardAt(t.dataset.link), { link: t.value === 'usb' || t.value === 'main' ? t.value : undefined }));
    else if (t.id === 'firmwareway') change({ ...v.project, firmware: t.value });
    else if (t.dataset.jumpers) change(setBoardOption(v.project, ...boardAt(t.dataset.jumpers), { chipAddresses: t.value ? JSON.parse(t.value) : undefined }));
    else if (t.dataset.address) { const n = Number(t.value); if (n >= 1 && n <= 126) change(setBoardOption(v.project, ...boardAt(t.dataset.address), { rs485: Math.round(n) })); else draw(); }
  });
  root.addEventListener('click', e => {
    const t = e.target as Element;
    if (t.closest('select, label, input, summary, pre')) return;
    const b = t.closest<HTMLElement>('button');
    if (b?.dataset.stage) return goStage(b.dataset.stage as Stage, b.dataset.to);
    if (b?.dataset.cockpit) return chooseAircraft(b.dataset.cockpit);
    if (b?.dataset.zonetab) { v.zone = b.dataset.zonetab; v.open = false; return draw(); }
    if (b?.dataset.suggest) return suggest(b.dataset.suggest);
    if (b?.dataset.fill) return more(b.dataset.fill);
    if (b?.dataset.back) return change(putBack(packs, v.project, b.dataset.back), 'The panel is back on its old board.', true);
    if (b?.dataset.way) return change({ ...v.project, firmware: b.dataset.way });
    if (b?.dataset.sheet !== undefined) { v.sheet = b.dataset.sheet; v.outputMessage = ''; return draw(); }
    if (b?.dataset.reset) return change(resetSlot(cat, v.project, b.dataset.reset));
    if (b?.dataset.rk) { focusKey = b.dataset.rk; return change(setOverride(v.project, b.dataset.rk, null)); }
    if (b?.dataset.zip) return zip(b.dataset.zip);
    if (b?.dataset.show) return show(b.dataset.show, true);
    if (b?.dataset.act) return design(b.dataset.act, b.dataset.id ?? '', b.dataset.slot ?? '');
    if (b) return void BUTTONS[b.id]?.();
    const h = t.closest<HTMLElement>('.ctl, .chip, tr[data-id], .pinrow, li[data-id]');
    if (h?.dataset.id) show(h.dataset.id, !h.closest('svg.zone'));
  });
  root.addEventListener('input', e => { const t = e.target as HTMLInputElement; if (t.id === 'find') { v.find = t.value; draw(); } });
  document.addEventListener('keydown', e => {
    const t = e.target as Element;
    if ((e.key === 'Enter' || e.key === ' ') && t.classList?.contains('ctl')) { e.preventDefault(); show((t as HTMLElement).dataset.id!); }
    if (e.key === 'Escape' && v.open) close();
  });

  if (library.guide) {
    const at = read(STAGE), page = location.hash.slice(2);
    // Somebody who used the app before the steps existed has a setup, but no stage
    const before = at ? at !== 'start' : read(CURRENT) !== null || read(keyOf(first.aircraft.pack.id)) !== null || read(OLD_SETUP) !== null;
    v.stage = isStage(page) ? page : 'start';
    if (before) v.known = (packOf(read(CURRENT) ?? '') ?? first.aircraft.pack).name; else write(STAGE, 'start');
    window.addEventListener('hashchange', () => { const to = location.hash.slice(2); if (location.hash.startsWith('#/') && isStage(to) && to !== v.stage) goStage(to); });
  }
  openAircraft((library.packs.length && packOf(read(CURRENT) ?? '')) || first.aircraft.pack);
  update();
  if (v.stage && v.stage !== 'start') goStage(v.stage);
  return { view: () => v, set: p => change(p), show };
}
