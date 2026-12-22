// Words to describe a cockpit with, and what makes a pack and its profiles from the description. Run by build-cockpits.mjs.
//
// Every control says what it is in each aircraft: { C: 'BATTERY_SW', T: 'GUNS_SW:1,2 + OTHER_ID' }
//   ID          same positions in the same order; for a dial its whole range; for an encoder steps of the size the sim suggests
//   ID:0,2,x    what the sim gets in the first, second, third position of the cockpit's switch; x = nothing
//   A + B       works both
import { COCKPIT_SIM, lightsFor, makeControl, round, signalOf, slotLook, SLOT_ORDER } from '../src/maker/controls.ts';

const item = (kind, id, label, of, more = {}) => ({ kind, id, label, of, ...more });
/** Toggle. Two positions rest on the first, three on the middle one. */
export const tog = (id, label, positions, of) => item('sel', id, label, of, { positions, rest: of.rest ?? (positions.length === 3 ? 1 : 0), draw: of.lever ? 'lever' : 'tog' });
/** Rotary selector or detented lever, resting on the first position */
export const rot = (id, label, positions, of) => item('sel', id, label, of, { positions, rest: 0, draw: 'rot', wide: true });
export const btn = (id, label, of) => item('sel', id, label, of, { positions: ['released', 'pressed'], rest: 0, draw: 'push' });
export const pull = (id, label, of) => item('sel', id, label, of, { positions: ['in', 'pulled'], rest: 0, draw: 'pull' });
export const knob = (id, label, of) => item('dial', id, label, of, { draw: 'knob' });
/** A dial that also dims the light channel of every module */
export const light = (id, label, of) => item('dial', id, label, of, { draw: 'knob', lights: true });
export const lever = (id, label, of) => item('axis', id, label, of, { draw: 'lever' });
export const enc = (id, label, of) => item('enc', id, label, of, { draw: 'enc' });
export const lamp = (id, label, color, of) => item('lamp', id, label, of, { draw: 'lamp', color });

const ZONE = { L: 'left', F: 'front', R: 'right' };
const W = 1200, M = 20, GAP = 10, PAD = 8, HEAD = 34, ROW = 126;
/** The description as the maker knows it: without the aircraft */
const itemOf = ({ kind, id, label, draw, positions, rest, color, lights, of }) => ({
  id, label, kind, draw, ...(positions ? { positions, rest } : {}), ...(color ? { color } : {}), ...(lights ? { lights } : {}), ...(of.hold ? { hold: true } : {}), ...(of.lever && !of.hold ? { detents: true } : {}),
  ...(of.guard ? { guard: true } : {}), ...(of.pull ? { pull: true } : {}), ...(of.red ? { red: true } : {}), ...(of.hid ? { hid: true } : {}), ...(of.note ? { note: of.note } : {}),
});

export function buildPack(d) {
  const signals = {}, panels = [], controls = [], zones = [], used = new Set();
  for (const m of d.modules) {
    const zone = ZONE[m.slot];
    let y = 52;
    for (const shelf of m.shelves) {
      const units = shelf.reduce((n, p) => n + p.cols, 0), cw = (W - 2 * M - GAP * (shelf.length - 1) - 2 * PAD * shelf.length) / units;
      let x = M, deepest = 0;
      for (const p of shelf) {
        const w = p.cols * cw + 2 * PAD, slot = p.slot ?? m.slot, places = [];
        let row = 0, col = 0;
        for (const it of p.items) {
          const span = it.wide ? 2 : 1;
          if (col + span > p.cols) { row++; col = 0; }
          places.push({ it, row, col, span });
          col += span;
        }
        deepest = Math.max(deepest, row + 1);
        const panel = { id: p.id, name: p.name, title: p.name.toUpperCase(), zone, style: 'panel', rect: [round(x), y, round(w), 0] };
        panels.push(panel);
        used.add(slot);
        for (const { it, row: r, col: c, span } of places) if (controls.some(x => x.id === it.id)) throw new Error(`${it.id} is used twice`); else controls.push(makeControl(itemOf(it), panel, slot, x + PAD + (c + span / 2) * cw, y + HEAD + r * ROW + 58, signals));
        x += w + GAP;
      }
      const h = HEAD + deepest * ROW;
      for (const p of panels.slice(-shelf.length)) p.rect[3] = h;
      y += h + GAP;
    }
    zones.push({ id: zone, name: m.name, title: m.title, w: W, h: y + 46, ...(m.forward ? { forward: m.forward === 'end' ? { text: 'FORWARD  →', x: 1170, anchor: 'end' } : { text: '←  FORWARD', x: 420, anchor: 'start' } } : {}), slots: [m.slot, ...new Set(m.shelves.flat().flatMap(p => (p.slot ? [p.slot] : [])))] });
  }
  const dimmer = d.modules.flatMap(m => m.shelves.flat()).flatMap(p => p.items).find(i => i.lights);
  const lights = lightsFor(d.modules, dimmer);
  const slots = [...d.modules.map(m => ({ id: m.slot, name: m.name, where: m.where })), { id: 'T', name: 'THROTTLE', where: 'Throttle quadrant, a small board of its own' }]
    .filter(s => used.has(s.id)).sort((a, b) => SLOT_ORDER.indexOf(a.id) - SLOT_ORDER.indexOf(b.id)).map(({ id, name, where }) => ({ id, name, where, color: slotLook(id).color, ink: slotLook(id).ink }));
  return {
    $schema: '../../schemas/aircraft-pack.schema.json', format: 'simpit-aircraft-pack', version: 1, id: d.id, order: d.order, name: d.name, shortName: d.shortName, title: d.title,
    sim: COCKPIT_SIM, source: { kind: 'cockpit' }, signals, zones, panels, slots, controls, lights,
    texts: { intro: d.intro, unwired: 'Every control of the cockpit has a pin above. What an aircraft has on top of that is listed under Aircraft it can fly.', rules: d.rules, sources: 'Which control stands for what: the DCS-BIOS control list of each aircraft. Places on the drawings are ours, not those of a real aircraft.', drawingNote: 'Not to scale: a proposal for the modules. Move panels between boards below if you build it differently.' },
  };
}

// ------------------------------------------------------------------ profiles
const inputs = c => ({ set: c.inputs.find(i => i.interface === 'set_state')?.max_value, step: c.inputs.some(i => i.interface === 'fixed_step'), vstep: c.inputs.find(i => i.interface === 'variable_step') });
const outMax = c => c.outputs?.find(o => o.type === 'integer')?.max_value;

function ways(spec, from, it, find, fail) {
  return spec.split('+').map(s => s.trim()).map(part => {
    const [to, list] = part.split(':'), c = find(to), values = list?.split(',').map(v => (v === 'x' ? null : Number(v))), n = it.positions?.length;
    if (!c) return fail(`${to} is not in the list`);
    const { set, step, vstep } = inputs(c), max = set ?? outMax(c), way = { from, to, text: c.description };
    if (it.kind === 'sel') {
      if (set === undefined && !step) return fail(`${to} takes neither a value nor steps`);
      if (values ? values.length !== n || values.some(v => v > max) : max !== n - 1) return fail(`${to} has 0 to ${max}${c.positions ? ` (${c.positions.join(', ')})` : ''}, the cockpit has ${n} positions${values ? `, given ${list}` : ''}`);
      return { ...way, values: values ?? it.positions.map((_, i) => i), ...(set === undefined ? { seek: true } : {}), ...(c.positions || c.api_variant ? { sure: true } : {}) };
    }
    if (it.kind === 'dial' || it.kind === 'axis') return set === undefined ? fail(`${to} takes no value`) : { ...way, scale: [0, set], sure: true };
    if (vstep) return { ...way, step: vstep.suggested_step, sure: true };
    if (set === 2) return { ...way, nudge: [0, 2, 1] };
    return step ? { ...way, step: 0, sure: true } : fail(`${to} takes no steps`);
  }).filter(Boolean);
}

/** `list`: the DCS-BIOS list of the aircraft; `names`: what the sim calls it */
export function buildProfile(d, letter, plane, list, names) {
  const all = Object.entries(list).flatMap(([cat, cs]) => Object.values(cs).map(c => ({ cat, c }))), known = new Map(all.map(({ c }) => [c.identifier, c])), errors = [], map = [], out = [], seen = new Set();
  const find = id => { seen.add(id); return known.get(id); };
  for (const it of d.modules.flatMap(m => m.shelves.flat()).flatMap(p => p.items)) {
    const sig = signalOf(it.id), fail = text => { errors.push(`${plane.name}, ${it.id}: ${text}`); return null; };
    const spec = it.of[letter];
    if (spec && it.kind === 'lamp') { const c = find(spec); if (!c) fail(`${spec} is not in the list`); else out.push({ from: spec, to: sig, text: c.description, on: [1, outMax(c)] }); }
    else if (spec) map.push(...ways(spec, sig, it, find, fail));
    for (const [name, end] of [['guard', 'GUARD'], ['pull', 'PULL']]) if (it.of[name]?.[letter]) map.push(...ways(it.of[name][letter], `${sig}_${end}`, { kind: 'sel', positions: [0, 1] }, find, fail));
  }
  const rest = new Map();
  for (const { cat, c } of all) {
    if (!c.inputs.length || seen.has(c.identifier) || cat === 'Radio Frequencies' || (plane.only && !plane.only.test(c.identifier)) || c.inputs.every(i => i.interface === 'action')) continue;
    const key = /circuit|\bCB\b|_CB_/i.test(`${cat} ${c.identifier}`) ? 'Circuit breakers' : `${cat}: ${c.identifier.replace(/\d+/g, '#')}`;
    const e = rest.get(key) ?? { text: key === 'Circuit breakers' ? key : `${cat}: ${c.description}`, n: 0 };
    e.n++;
    rest.set(key, e);
  }
  return {
    errors,
    profile: {
      $schema: '../../schemas/profile.schema.json', format: 'simpit-profile', version: 1, id: `${d.id}-${plane.id}`, order: d.order * 100 + Object.keys(d.aircraft).indexOf(letter), cockpit: d.id, name: plane.name, sim: 'dcs', simName: 'DCS',
      match: names, map, out, left: [...rest.values()].map(e => e.text + (e.n > 1 ? ` (${e.n} of them)` : '')),
    },
  };
}
