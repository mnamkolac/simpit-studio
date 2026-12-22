// Changing a cockpit: every step takes a pack and returns a new one that is whole again, so boards, firmware and sheets
// follow at once and the page can undo. Pure.
import type { AircraftPack, Control, Panel, Slot, Zone } from '../generated/aircraft-pack';
import { COCKPIT_SIM, type Item, PER_MM, type Signals, SLOT_ORDER, itemOf, lightsFor, makeControl, plain, round, slotLook } from './controls';

type Pack = AircraftPack;
export interface Part { id: string; name: string; item: Omit<Item, 'id'> }
/** What the maker offers to pick */
export const PARTS: Part[] = [
  { id: 'toggle2', name: 'Toggle, 2 positions', item: { label: 'SWITCH', kind: 'sel', draw: 'tog', positions: ['OFF', 'ON'], rest: 0 } },
  { id: 'toggle3', name: 'Toggle, 3 positions', item: { label: 'SWITCH', kind: 'sel', draw: 'tog', positions: ['UP', 'OFF', 'DOWN'], rest: 1 } },
  { id: 'guarded', name: 'Toggle with guard', item: { label: 'GUARDED', kind: 'sel', draw: 'tog', positions: ['OFF', 'ON'], rest: 0, guard: true } },
  { id: 'rotary', name: 'Rotary switch', item: { label: 'SELECTOR', kind: 'sel', draw: 'rot', positions: ['OFF', '1', '2', '3'], rest: 0 } },
  { id: 'push', name: 'Push button', item: { label: 'BUTTON', kind: 'sel', draw: 'push', positions: ['released', 'pressed'], rest: 0 } },
  { id: 'pull', name: 'Pull handle', item: { label: 'HANDLE', kind: 'sel', draw: 'pull', positions: ['in', 'pulled'], rest: 0 } },
  { id: 'lever', name: 'Lever with detents', item: { label: 'LEVER', kind: 'sel', draw: 'lever', positions: ['UP', 'HALF', 'DOWN'], rest: 0, detents: true } },
  { id: 'dial', name: 'Dial (pot)', item: { label: 'DIAL', kind: 'dial', draw: 'knob' } },
  { id: 'encoder', name: 'Encoder', item: { label: 'ENCODER', kind: 'enc', draw: 'enc' } },
  { id: 'axis', name: 'Flight axis', item: { label: 'AXIS', kind: 'axis', draw: 'lever' } },
  { id: 'lamp', name: 'Lamp', item: { label: 'LAMP', kind: 'lamp', draw: 'lamp', color: '#ffb21e' } },
];
export const MAX_POSITIONS = 16;
export const MODULES = [{ slot: 'L', zone: 'left', name: 'LEFT', where: 'Left module' }, { slot: 'F', zone: 'front', name: 'FRONT', where: 'Front module' }, { slot: 'R', zone: 'right', name: 'RIGHT', where: 'Right module' }];
const homeOf = (z: Zone | undefined): string => z?.slots?.[0] ?? MODULES.find(m => m.zone === z?.id)?.slot ?? 'F';
export const slotOf = (c: Control): string => c.contacts?.[0]?.slot ?? '';
export const zoneOf = (p: Pack, panel: string): string => p.panels.find(x => x.id === panel)?.zone ?? '';
export const isCockpit = (p: Pack): boolean => p.source?.kind === 'cockpit';

/** Slots, light channels and legends as the controls need them */
function settle(p: Pack): Pack {
  const zones = p.zones ?? [], used = new Set(p.controls.map(slotOf)), homes = new Set(zones.map(homeOf)), old = new Map(p.slots.map(s => [s.id, s]));
  const slots = [...SLOT_ORDER].filter(id => used.has(id) || homes.has(id)).map((id): Slot => old.get(id) ?? { ...slotLook(id), where: MODULES.find(m => m.slot === id)?.where ?? 'Throttle quadrant, a small board of its own' });
  const dimmer = p.controls.find(c => p.lights?.some(l => l.signal === c.signals?.[0]));
  const lit = zones.map(z => ({ slot: homeOf(z), name: z.name })).filter(m => used.has(m.slot));
  return {
    ...p, slots: slots as Pack['slots'], lights: lightsFor(lit, dimmer && { id: dimmer.id, label: dimmer.label }),
    zones: zones.map(z => ({ ...z, slots: [homeOf(z), ...new Set(p.controls.filter(c => zoneOf(p, c.panel) === z.id).map(slotOf).filter(s => s !== homeOf(z)))] })) as Pack['zones'],
  };
}
const without = (signals: Signals, c: Control): Signals => Object.fromEntries(Object.entries(signals).filter(([id]) => !c.signals?.includes(id)));

export interface Place { panel: string; slot: string; x: number; y: number }
export const placeOf = (c: Control): Place => ({ panel: c.panel, slot: slotOf(c), x: c.draw!.x, y: c.draw!.y });
function put(p: Pack, it: Item, at: Place, replaces?: Control): Pack {
  const signals = { ...(replaces ? without(p.signals, replaces) : p.signals) }, panel = p.panels.find(x => x.id === at.panel)!, c = makeControl(it, panel, at.slot, at.x, at.y, signals);
  const lights = (it.lights ? [{ signal: c.signals![0] }] : (p.lights ?? []).filter(l => l.signal !== c.signals![0])) as Pack['lights'];
  return settle({ ...p, signals, lights, controls: replaces ? p.controls.map(x => (x === replaces ? c : x)) : [...p.controls, c] });
}
const controlIn = (p: Pack, id: string): Control => { const c = p.controls.find(x => x.id === id); if (!c) throw new Error(`no control ${id}`); return c; };
/** A short id from the label that nothing uses yet */
export function freeId(p: Pack, label: string): string {
  const plainId = plain(label).toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '').slice(0, 14).replace(/^(?=\d|$)/, 'sw'), taken = (x: string) => p.controls.some(c => c.id === x) || p.panels.some(q => q.id === x);
  let id = plainId;
  for (let n = 2; taken(id); n++) id = plainId + (/\d$/.test(plainId) ? 'x' : '') + n;
  return id;
}

// ------------------------------------------------------------------ controls
export const panelAt = (p: Pack, zone: string, x: number, y: number): Panel | undefined =>
  p.panels.filter(q => q.zone === zone && q.rect && x >= q.rect[0]! && y >= q.rect[1]! && x <= q.rect[0]! + q.rect[2]! && y <= q.rect[1]! + q.rect[3]!).at(-1);
const slotIn = (p: Pack, panel: string): string => { const c = p.controls.find(x => x.panel === panel); return c ? slotOf(c) : homeOf(p.zones?.find(z => z.id === zoneOf(p, panel))); };
/** The first place in the panel that is clear of the others */
export function freePlace(p: Pack, panel: Panel): { x: number; y: number } {
  const [x0, y0, w, h] = panel.rect as [number, number, number, number], near = p.controls.filter(c => zoneOf(p, c.panel) === panel.zone && c.draw).map(c => c.draw!);
  for (let y = y0 + 90; y <= y0 + h - 40; y += 120) for (let x = x0 + 50; x <= x0 + w - 40; x += 80) if (near.every(d => Math.abs(d.x - x) >= 70 || Math.abs(d.y - y) >= 100)) return { x, y };
  return { x: x0 + w / 2, y: y0 + h / 2 };
}
export function addItem(p: Pack, part: Omit<Item, 'id'>, panel: string, at?: { x: number; y: number }): { pack: Pack; id: string } {
  const id = freeId(p, part.label), q = p.panels.find(x => x.id === panel)!, spot = at ?? freePlace(p, q);
  return { id, pack: put(p, { ...part, id }, { panel, slot: slotIn(p, panel), ...spot }) };
}
/** Its panel is the one it now lies on; between panels it keeps the old one. */
export function moveItem(p: Pack, id: string, x: number, y: number): Pack {
  const c = controlIn(p, id), from = placeOf(c), zone = zoneOf(p, c.panel), z = p.zones!.find(q => q.id === zone)!, nx = Math.min(Math.max(x, 20), z.w - 20), ny = Math.min(Math.max(y, 20), z.h - 20), panel = panelAt(p, zone, nx, ny)?.id ?? c.panel;
  return put(p, itemOf(c, p), { panel, slot: panel === c.panel ? from.slot : slotIn(p, panel), x: round(nx), y: round(ny) }, c);
}
export function changeItem(p: Pack, id: string, patch: Partial<Item>, slot?: string): Pack {
  const c = controlIn(p, id), next = { ...itemOf(c, p), ...patch };
  for (const k of Object.keys(next) as (keyof Item)[]) if (next[k] === false || next[k] === undefined || next[k] === '') delete next[k];
  next.label = next.label?.trim() || itemOf(c, p).label;
  if (next.kind === 'sel') {
    const positions = next.positions!.map(t => t.trim()).filter(Boolean).slice(0, MAX_POSITIONS);
    next.positions = positions.length >= 2 ? positions : itemOf(c, p).positions!;
    next.rest = Math.max(0, Math.min(next.positions.length - 1, next.rest ?? 0));
    if (next.hold) { delete next.detents; next.rest = 0; }
  }
  return put(p, next, { ...placeOf(c), ...(slot ? { slot } : {}) }, c);
}
export function copyItem(p: Pack, id: string): { pack: Pack; id: string } {
  const { id: _, lights: __, ...rest } = itemOf(controlIn(p, id), p);
  return addItem(p, rest, controlIn(p, id).panel);
}
export function removeItem(p: Pack, id: string): Pack {
  const c = controlIn(p, id);
  return settle({ ...p, signals: without(p.signals, c), lights: (p.lights ?? []).filter(l => l.signal !== c.signals?.[0]) as Pack['lights'], controls: p.controls.filter(x => x !== c) });
}

// ------------------------------------------------------------------ panels and modules
const MIN = 80;
export function addPanel(p: Pack, zone: string): { pack: Pack; id: string } {
  const z = p.zones!.find(x => x.id === zone)!, mine = p.panels.filter(q => q.zone === zone && q.rect), id = freeId(p, 'panel'), y = Math.max(52, ...mine.map(q => q.rect![1]! + q.rect![3]! + 10)), h = 160;
  const panel = { id, name: 'New panel', title: 'NEW PANEL', zone, style: 'panel', rect: [20, y, Math.min(560, z.w - 40), h] } as Panel;
  return { id, pack: { ...p, panels: [...p.panels, panel] as Pack['panels'], zones: p.zones!.map(x => (x === z ? { ...z, h: Math.max(z.h, y + h + 50) } : x)) as Pack['zones'] } };
}
/** A panel takes its controls along when it moves. */
export function changePanel(p: Pack, id: string, patch: { name?: string; rect?: [number, number, number, number]; slot?: string }): Pack {
  const q = p.panels.find(x => x.id === id)!, z = p.zones!.find(x => x.id === q.zone)!, [x0, y0, w0, h0] = q.rect as [number, number, number, number], r = patch.rect ?? [x0, y0, w0, h0];
  const w = Math.min(Math.max(r[2], MIN), z.w), h = Math.min(Math.max(r[3], MIN), z.h), x = Math.min(Math.max(r[0], 0), z.w - w), y = Math.min(Math.max(r[1], 0), z.h - h), name = patch.name?.trim() || q.name;
  const panel = { ...q, name, title: name.toUpperCase(), rect: [round(x), round(y), round(w), round(h)] } as Panel;
  let next = { ...p, panels: p.panels.map(o => (o === q ? panel : o)) } as Pack;
  for (const c of p.controls.filter(o => o.panel === id)) { const at = placeOf(c); next = put(next, itemOf(c, p), { panel: id, slot: patch.slot ?? at.slot, x: round(at.x + x - x0), y: round(at.y + y - y0) }, next.controls.find(o => o.id === c.id)); }
  return settle(next);
}
export function removePanel(p: Pack, id: string): Pack {
  let next = p;
  for (const c of p.controls.filter(o => o.panel === id)) next = removeItem(next, c.id);
  return settle({ ...next, panels: next.panels.filter(q => q.id !== id) as Pack['panels'] });
}
export function changeModule(p: Pack, zone: string, patch: { name?: string; w?: number; h?: number }): Pack {
  const z = p.zones!.find(x => x.id === zone)!, mine = p.panels.filter(q => q.zone === zone && q.rect), name = patch.name?.trim().slice(0, 24) || z.name, home = homeOf(z);
  const w = Math.max(patch.w ?? z.w, 200, ...mine.map(q => q.rect![0]! + q.rect![2]!)), h = Math.max(patch.h ?? z.h, 160, ...mine.map(q => q.rect![1]! + q.rect![3]!));
  return settle({ ...p, zones: p.zones!.map(x => (x === z ? { ...z, name, title: name === z.name ? z.title ?? name : name, w, h } : x)) as Pack['zones'], slots: p.slots.map(s => (s.id === home ? { ...s, name: name.toUpperCase() } : s)) as Pack['slots'] });
}
export const missingModules = (p: Pack) => MODULES.filter(m => !p.zones?.some(z => z.id === m.zone));
export function addModule(p: Pack, zone: string): Pack {
  const m = MODULES.find(x => x.zone === zone)!, z = { id: m.zone, name: m.name, title: `${m.name} MODULE`, w: 1200, h: 700, slots: [m.slot] } as Zone;
  const next = { ...p, zones: [...(p.zones ?? []), z].sort((a, b) => MODULES.findIndex(x => x.zone === a.id) - MODULES.findIndex(x => x.zone === b.id)) as Pack['zones'] };
  return settle(addPanel(next, zone).pack);
}
export function removeModule(p: Pack, zone: string): Pack {
  if ((p.zones?.length ?? 0) < 2) return p;
  let next = p;
  for (const q of p.panels.filter(x => x.zone === zone)) next = removePanel(next, q.id);
  return settle({ ...next, zones: next.zones!.filter(z => z.id !== zone) as Pack['zones'] });
}

// ------------------------------------------------------------------ whole cockpits
const titled = (name: string) => ({ name, shortName: name, title: `${name} I/O map` });
export const renameCockpit = (p: Pack, name: string): Pack => (name.trim() ? { ...p, ...titled(name.trim().slice(0, 50)) } : p);
export function newCockpit(id: string, name: string): Pack {
  const empty = {
    $schema: '../../schemas/aircraft-pack.schema.json', format: 'simpit-aircraft-pack', version: 1, id, ...titled(name), sim: COCKPIT_SIM, source: { kind: 'cockpit' }, signals: {}, zones: [], panels: [], slots: [], controls: [], lights: [],
    texts: { intro: 'Your own cockpit.', unwired: 'Every control of the cockpit has a pin above.', rules: ['**Rest positions** need no contact: when nothing is closed, the switch is at rest.', '**Every module has a board** of its own, and the throttle may have a small one.'], sources: 'Made in the cockpit maker.', drawingNote: 'One square is 20 mm.' },
  } as unknown as Pack;
  return MODULES.reduce((p, m) => addModule(p, m.zone), empty);
}
/** An own version of a cockpit. It remembers where it came from, so the profiles still work. */
export const copyCockpit = (p: Pack, id: string, name: string): Pack =>
  ({ ...p, id, order: undefined, ...titled(name), source: { kind: 'cockpit', from: p.source?.from ?? p.id }, texts: { ...p.texts, drawingNote: 'One square is 20 mm.' } }) as unknown as Pack;

// ------------------------------------------------------------------ drilling sheet
const xml = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** One module in true size: a cross for every hole. Print it at 100 % and measure the ruler before drilling. */
export function drillSheet(p: Pack, zone: string): string {
  const z = p.zones!.find(x => x.id === zone)!, mm = (n: number) => round(n / PER_MM), w = mm(z.w), h = mm(z.h), s: string[] = [];
  const text = (x: number, y: number, t: string, size: number, anchor = 'middle') => `<text x="${round(x)}" y="${round(y)}" font-size="${size}" text-anchor="${anchor}">${xml(t)}</text>`;
  for (const q of p.panels.filter(x => x.zone === zone && x.rect)) { const [x, y, pw, ph] = q.rect!.map(mm) as [number, number, number, number]; s.push(`<rect x="${x}" y="${y}" width="${pw}" height="${ph}"/>`, text(x + 2, y + 5, `${q.name}, ${pw} × ${ph} mm`, 3.2, 'start')); }
  for (const c of p.controls.filter(o => zoneOf(p, o.panel) === zone && o.draw)) {
    const x = mm(c.draw!.x), y = mm(c.draw!.y), [px, py] = p.panels.find(q => q.id === c.panel)!.rect!.map(mm) as [number, number];
    s.push(`<path d="M${round(x - 4)} ${y}h8M${x} ${round(y - 4)}v8"/>`, text(x, y - 6, c.label, 2.6), text(x, y + 8, `${round(x - px)} / ${round(y - py)}`, 2.2));
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h + 14}mm" viewBox="0 0 ${w} ${h + 14}" font-family="Arial, sans-serif" fill="#000"><title>${xml(`${p.name}, ${z.name}`)}</title><g fill="none" stroke="#000" stroke-width=".2">${s.filter(x => !x.startsWith('<text')).join('')}<path d="M10 ${h + 6}h100M10 ${h + 4}v4M60 ${h + 4}v4M110 ${h + 4}v4"/></g>${s.filter(x => x.startsWith('<text')).join('')}${text(114, h + 7.5, 'This line is 100 mm. Numbers: mm from the left and top edge of the panel. Hole sizes depend on your switches.', 3, 'start')}</svg>\n`;
}
