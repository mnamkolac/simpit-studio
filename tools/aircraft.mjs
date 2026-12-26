// Words to describe a drawn aircraft with, and what makes a pack from the description. Run by build-aircraft.mjs.
//
// A control stands in a cell of its panel's grid: at = [column, row], fractions allowed. What it is called in the sim's own
// controls menu comes from tools/aircraft/keys-<module>.json; `bind` replaces that. Everything is checked: names, numbers, places.
import { importControls } from '../src/importer/dcs-bios.ts';

// ------------------------------------------------------------------ words
/** Two positions: [printed on top, value], [printed below, value]. The one below has no contact; `restUp`: the one on top. */
export const tog = (signal, label, at, up, down, o = {}) => ({ kind: 'tog', signal, label, at, positions: [up, down], rest: o.restUp ? 0 : 1, ...o });
/** Three positions from top to bottom; the middle one has no contact */
export const three = (signal, label, at, up, mid, down, o = {}) => ({ kind: 'tog', signal, label, at, positions: [up, mid, down], rest: 1, ...o });
/** Positions as [angle, text, value]; `rest`: number of the one without a contact, normally the first */
export const rot = (signal, label, at, positions, o = {}) => ({ kind: 'rot', signal, label, at, angles: positions.map(p => p[0]), positions: positions.map(p => p.slice(1)), rest: 0, ...o });
/** Positions from top to bottom, one microswitch each except at `rest` */
export const lever = (signal, label, at, positions, o = {}) => ({ kind: 'lever', signal, label, at, positions, rest: positions.length - 1, ...o });
export const push = (signal, label, at, o = {}) => ({ kind: 'push', signal, label, at, positions: [['pressed', 1], ['released', 0]], rest: 1, quiet: true, ...o });
export const pull = (signal, label, at, o = {}) => ({ kind: 'pull', signal, label, at, positions: [['pulled', 1], ['in', 0]], rest: 1, quiet: true, ...o });
/** A circuit breaker. `reset`: it pops out by itself and is pushed to reset; otherwise it can be pulled out as well */
export const breaker = (signal, label, at, o = {}) => ({ kind: 'push', signal, label, at, positions: o.reset ? [['pressed (reset)', 1], ['released', 0]] : [['pulled out', 1], ['in', 0]], rest: 1, quiet: true, ...o });
export const knob = (signal, label, at, o = {}) => ({ kind: 'knob', signal, label, at, ...o });
export const turn = (signal, label, at, o = {}) => ({ kind: 'enc', signal, label, at, ...o });
export const wheel = (signal, label, at, o = {}) => ({ kind: 'wheel', signal, label, at, r: 44, ...o });
/** A lever you fly with: a game controller axis where the board can, else DCS-BIOS; without a signal only the former. bind null: DCS's own name for it is not known here */
export const axis = (signal, label, at, bind, o = {}) => ({ kind: 'axis', signal, label, at, bind, ...o });
/** DCS-BIOS can't reach it: game controller buttons. contacts: [text, binding]; `restBind`: what to bind for the rest position */
export const joy = (label, at, contacts, o = {}) => ({ kind: 'joy', label, at, contacts, ...o });
export const lamp = (signal, label, at, color, o = {}) => ({ kind: 'lamp', signal, label, at, color, ...o });
/** Works without a wire */
export const mech = (label, at, note, o = {}) => ({ kind: 'mech', label, at, note, ...o });
/** Nothing happens in the sim */
export const dead = (label, at, o = {}) => ({ kind: 'dead', label, at, note: 'Not simulated in DCS, so left out. Build it as a dummy for looks.', ...o });
export const gauge = (label, at, r = 36) => ({ kind: 'gauge', label, at, r });
/** One button for many breakers. `each`: [value while pressed, value after, or 'hold' to say nothing then] */
export const resetAll = (id, label, at, signals, each, o = {}) => ({ kind: 'reset', id, label, at, signals, each, ...o });

export const CW = 72, RH = 108, PAD = 8, HEAD = 28;
/** at: [x, y] of the panel on its sheet, grid: [columns, rows] */
export const panel = (id, name, at, grid, items, o = {}) => ({ id, name, at, grid, items, ...o });

// ------------------------------------------------------------------ help
const slug = t => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const round = v => Math.round(v);
/** Breaks a name into lines that fit */
function wrap(t, chars) {
  const lines = [];
  for (const w of t.split(' ')) if (lines.length && `${lines.at(-1)} ${w}`.length <= chars) lines[lines.length - 1] += ` ${w}`; else lines.push(w);
  return lines;
}
const BLACK = '#1b1b1b';

export function buildAircraft(d, list, keys, today) {
  const errors = [], fail = t => { errors.push(t); return null; };
  const { pack: { signals } } = importControls(list, d.module, today, d.name), seen = new Set(), names = new Set(keys.names);
  const controls = [], panels = [], zones = [], ids = new Set(), boxes = [];
  const inputs = new Map(Object.values(list).flatMap(cs => Object.values(cs)).map(c => [c.identifier, c.inputs]));

  const bindings = it => { const b = { ...(keys.switches[it.signal] ?? {}), ...(typeof it.bind === 'object' ? it.bind : {}) }; for (const n of Object.values(b)) if (n && !names.has(n)) fail(`${it.label}: DCS has no "${n}"`); return b; };
  const use = (id, label) => { if (!signals[id]) return fail(`${label}: ${id} is not in the list`); seen.add(id); return signals[id]; };

  // ---------------------------------------------------------------- one control
  function make(it, p, slot, x, cy, span) {
    const id = it.id ?? slug(it.signal ?? it.label).replace(/-/g, '_'), contacts = [], logic = [], uses = [];
    if (ids.has(id)) fail(`${id} is used twice`);
    ids.add(id);
    const board = it.slot ?? slot, key = () => `${id}#${contacts.length}`;
    const bound = (c, name, flips) => { if (!name) return c; if (!names.has(name)) fail(`${it.label}: DCS has no "${name}"`); c.binding = name; if (flips) c.bindingFlips = true; return c; };
    /** One switch with positions */
    const position = (signal, positions, rest, o = {}) => {
      const s = use(signal, it.label), max = s?.write?.setMax ?? s?.read?.max, b = bindings({ ...it, signal, bind: o.bind }), mine = [];
      if (!s?.write?.setMax) fail(`${it.label}: ${signal} takes no value`);
      uses.push(signal);
      positions.forEach(([text, value], i) => {
        if (value > max) fail(`${it.label}: ${signal} has no ${value}`);
        if (i === rest) return;
        const spring = o.spring === true || o.spring === text ? ' (spring)' : '', c = { key: key(), type: o.type ?? 'sw', text: text + spring, slot: board, signal, value };
        c.valueSource = o.assumed ? 'assumed' : b[value] ? 'dcs-input' : s?.read?.positions ? 'dcs-bios' : 'dcs-input';
        if (o.assumed) c.valueNote = o.assumed;
        bound(c, b[value] ?? b.flip, !b[value]);
        contacts.push(c); mine.push(c.key);
      });
      // The list names few positions and sometimes the wrong way round; the numbers of the drawing were checked against DCS itself
    const named = Array.from({ length: (max ?? 0) + 1 }, (_, v) => positions.find(p => p[1] === v)?.[0] ?? `position ${v}`);
    if (s?.read && positions[rest]) s.read = { ...s.read, positions: named };
    const [, no] = positions[rest], near = o.detents ? positions.flatMap((_, i) => (Math.abs(i - rest) === 1 ? [mine[i < rest ? i : i - 1]] : [])) : null;
      logic.push({ mode: 'position', signal, contacts: mine, noContact: { value: no, ...(near ? { afterMs: 1500, onlyFrom: near } : {}) }, ...(b[no] ? { noContactBinding: b[no] } : {}) });
    };
    if (it.guard) position(it.guard, [['guard open (reed)', 1], ['guard closed', 0]], 1);
    const c = { id, label: it.label, panel: p.id, status: 'wired' };
    if (it.positions) {
      const many = it.kind === 'lever' && it.positions.some((_, i) => Math.abs(i - it.rest) > 1);
      position(it.signal, it.positions, it.rest, { spring: it.spring, assumed: it.assumed, bind: it.bind, type: it.type, detents: many });
      if (!it.quiet) c.positions = it.positions.map(q => q[0]).join(' / ');
      if (many) c.note = `One microswitch per position except ${it.positions[it.rest][0]}.`;
      else if (it.positions.length > 2) c.note = `${it.positions[it.rest][0]} is the position without a contact.`;
    }
    if (it.kind === 'knob' || it.kind === 'wheel') {
      const s = use(it.signal, it.label), b = bindings(it);
      if (s?.write?.setMax !== 65535) fail(`${it.label}: ${it.signal} is no dial`);
      uses.push(it.signal);
      const k = { key: key(), type: 'an', text: it.text ?? 'pot', slot: board, signal: it.signal };
      contacts.push(bound(k, b.axis));
      logic.push({ mode: 'analog', signal: it.signal, contact: k.key });
    }
    if (it.pulled) position(it.pulled, [[it.pulledText ?? 'knob pulled', 1], ['in', 0]], 1, { type: 'swp' });
    if (it.kind === 'enc') {
      const s = use(it.signal, it.label), b = bindings(it), by = s?.write?.relativeStep, k = { key: key(), type: 'enc', text: 'encoder', slot: board, signal: it.signal };
      if (!by && !s?.write?.step) fail(`${it.label}: ${it.signal} takes no steps`);
      uses.push(it.signal);
      if (b.dec) { bound(k, b.dec); k.bindingMore = b.inc; }
      contacts.push(k);
      logic.push({ mode: 'encoder', signal: it.signal, contact: k.key, dec: by ? `-${by}` : 'DEC', inc: by ? `+${by}` : 'INC' });
    }
    if (it.kind === 'axis') {
      if (it.bind && !names.has(it.bind)) fail(`${it.label}: DCS has no "${it.bind}"`);
      const k = { key: key(), type: 'ax', text: 'HID axis', slot: board, ...(it.signal ? { signal: it.signal, hid: 'prefer', hidText: `HID axis (${it.signal} unused)` } : { hid: 'only', hidText: 'HID axis (not in DCS-BIOS)' }), ...(it.bind ? { binding: it.bind } : {}) };
      contacts.push(k);
      if (it.signal) {
        if (use(it.signal, it.label)?.write?.setMax !== 65535) fail(`${it.label}: ${it.signal} is no dial`);
        uses.push(it.signal); logic.push({ mode: 'analog', signal: it.signal, contact: k.key });
        c.note = 'A sensor on a USB game-controller axis, bound in DCS controls. DCS-BIOS is not used for it.'; c.noteOtherBoard = `On a board that can be a game controller it is an axis bound in DCS controls; on any other it sends ${it.signal}.`;
      } else c.note = 'DCS-BIOS has no way to set it, so it needs a board that can be a game controller: an axis bound in DCS controls.';
    }
    if (it.kind === 'joy') {
      for (const [text, bind] of it.contacts) contacts.push(bound({ key: key(), type: 'sw', text, slot: board, hid: 'only', hidText: 'HID button (not in DCS-BIOS)' }, bind, it.flips));
      if (it.restBind && !names.has(it.restBind)) fail(`${it.label}: DCS has no "${it.restBind}"`);
      c.note = `DCS-BIOS can't move it, so it is a game controller button bound in DCS controls.${it.restBind ? ` For the position without a contact bind "${it.restBind}", if your DCS binding can act on release.` : ''}`;
      if (it.positionsText) c.positions = it.positionsText;
    }
    if (it.kind === 'lamp') {
      if (it.test) position(it.test, [['pressed (test)', 1], ['released', 0]], 1);
      const s = use(it.signal, it.label), k = { key: key(), type: 'led', text: 'lamp', slot: board, signal: it.signal };
      if (!s?.read) fail(`${it.label}: ${it.signal} is no output`);
      uses.push(it.signal); contacts.push(k); logic.push({ mode: 'output', signal: it.signal, contact: k.key });
    }
    if (it.kind === 'reset') {
      const [on, off] = it.each, k = key();
      for (const s of it.signals) { if (!use(s, it.label)?.write?.setMax) fail(`${it.label}: ${s} takes no value`); uses.push(s); logic.push({ mode: 'position', signal: s, contacts: [k], noContact: off === 'hold' ? 'hold' : { value: off } }); }
      contacts.push({ key: k, type: 'sw', text: 'pressed', slot: board, signal: it.signals[0], value: on, valueSource: 'dcs-input' });
    }
    if (it.none) { // pressed while none of the others is closed
      const s = use(it.none.signal, it.label);
      if (!s?.write?.setMax) fail(`${it.label}: ${it.none.signal} takes no value`);
      c.status = 'implied'; uses.push(it.none.signal);
      logic.push({ mode: 'press-when-none', signal: it.none.signal, contacts: it.none.contacts, afterMs: 300 });
    }
    if (it.kind === 'mech') { c.status = it.none ? 'implied' : 'mechanical'; for (const s of it.signals ?? []) { use(s, it.label); uses.push(s); } }
    if (it.kind === 'dead') { c.status = 'not-simulated'; for (const s of it.signals ?? []) { use(s, it.label); uses.push(s); } }
    if (it.note) c.note = c.note && it.kind !== 'dead' && it.kind !== 'mech' ? `${c.note} ${it.note}` : it.note;
    if (uses.length) c.signals = [...new Set(uses)];
    if (contacts.length) c.contacts = contacts;
    if (logic.length) c.logic = logic;
    c.draw = drawing(it, p, x, cy, span);
    // the order the schema and the P-51D use
    const { id: i, label, panel: q, status, signals: sg, positions, note, noteOtherBoard, contacts: cs, logic: lo, draw } = c;
    controls.push(Object.fromEntries(Object.entries({ id: i, label, panel: q, status, signals: sg, positions, note, noteOtherBoard, contacts: cs, logic: lo, draw }).filter(([, v]) => v !== undefined)));
  }

  // ---------------------------------------------------------------- its drawing
  function drawing(it, p, x, cy, span) {
    const cw = (it.cols ?? 1) * (p.cw ?? CW), printed = wrap(it.name ?? it.label.toUpperCase(), Math.floor((cw - 4) / 5.1)), n = printed.length, labels = [], box = [];
    const sizeOf = (t, s) => t.length * s * 0.56;
    const put = (dx, dy, t, s = 8.5, y = cy) => { if (!t) return; labels.push([round(dx), round(dy), t, s]); box.push([x + dx - sizeOf(t, s) / 2, y + dy - s, sizeOf(t, s), s + 1]); };
    const title = (dy, y = cy) => printed.forEach((t, i) => put(0, dy - 10 * (n - 1 - i), t, 9, y));
    const symbol = (dx, dy, w, h, y = cy) => box.push([x + dx, y + dy, w, h]);
    if (it.draw === 'none') return { symbol: 'none', x: 0, y: 0 };
    const kind = it.kind === 'joy' || it.kind === 'mech' || it.kind === 'dead' ? it.draw ?? 'tog' : it.kind === 'axis' ? it.draw ?? 'axis' : it.kind === 'reset' ? 'push' : it.kind;
    let draw, tag;
    if (kind === 'tog') {
      const g = !!it.guard, ps = it.positions ?? it.printed ?? [];
      const top = ps[0]?.[0] ?? '', bottom = ps.length > 1 ? ps.at(-1)[0] : '';
      put(0, g ? -31 : -26, top, 8); put(0, g ? 27 : 20, bottom, 8);
      title((g ? -31 : -26) - (top ? 11 : 0));
      tag = [x, cy + (g ? 43 : 37)];
      draw = { symbol: 'tog', ...(g ? { guard: true } : {}), ...(ps.length > 2 ? { three: true } : {}) };
      symbol(-13, g ? -27 : -21, 26, g ? 44 : 30);
    } else if (kind === 'rot') {
      const r = it.r ?? 20, angles = it.angles.map((a, i) => [a, it.printed?.[i] ?? it.positions[i][0]]);
      title(-r - (angles.some(([a]) => Math.abs(Math.cos(a * Math.PI / 180)) < 0.5 && Math.sin(a * Math.PI / 180) > 0) ? 26 : 16));
      tag = [x, cy + r + (it.tagDown ?? 16)];
      draw = { symbol: 'rot', r, ptr: it.angles[it.rest], angles };
      symbol(-r, -r, 2 * r, 2 * r);
      for (const [a, t] of angles) { const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180), mid = Math.abs(c) < 0.35, w = sizeOf(t, 8.5), lx = x + (r + (mid ? 16 : 10)) * c, ly = cy - (r + 16) * s + 3.5; box.push([mid ? lx - w / 2 : c > 0 ? lx : lx - w, ly - 8, w, 9]); }
    } else if (kind === 'knob' || kind === 'enc') {
      const r = it.r ?? (kind === 'enc' ? 11 : 14);
      title(-r - (kind === 'enc' ? 14 : 9));
      tag = [x, cy + r + (kind === 'enc' ? 19 : 15)];
      draw = { symbol: kind, r, ...(it.red ? { red: true } : {}) };
      symbol(-r - 3, -r - 3, 2 * r + 6, 2 * r + 6);
    } else if (kind === 'wheel') {
      const { r } = it;
      title(-r - 9);
      tag = [x, cy + r + 16];
      draw = { symbol: 'wheel', r };
      symbol(-r, -r, 2 * r, 2 * r);
    } else if (kind === 'push' || kind === 'pull' || kind === 'lamp') {
      const g = !!it.guard;
      title(kind === 'lamp' ? -20 : -18);
      tag = [x, cy + (kind === 'pull' ? 29 : 26)];
      draw = { symbol: kind, ...(kind === 'lamp' ? { color: it.color, ...(it.test ? { push: true } : {}) } : {}), ...(it.red || g ? { red: true } : {}) };
      symbol(-14, -12, 28, 27);
    } else if (kind === 'crank' || kind === 'plate') {
      const r = it.r ?? 22, h = it.h ?? 22, w = it.w ?? 46;
      title(kind === 'crank' ? -r - 9 : -h / 2 - 7);
      tag = [x, cy + (kind === 'crank' ? r + 16 : h / 2 + 16)];
      draw = kind === 'crank' ? { symbol: 'crank', r } : { symbol: 'plate', w, h };
      symbol(-(kind === 'crank' ? r : w / 2), -(kind === 'crank' ? r : h / 2), kind === 'crank' ? 2 * r : w, kind === 'crank' ? 2 * r : h);
    } else { // levers and axes: they fill their cells
      const rh = p.rh ?? RH, half = span * rh / 2, top = cy - half + 12 + 10 * n + 8, bot = cy + half - 30, ps = it.positions ?? it.printed, m = ps?.length ?? 0, grip = !!it.grip;
      const at = i => top + 8 + (m > 1 ? i * (bot - top - 16) / (m - 1) : 0), y = round(ps ? at(it.rest ?? m - 1) : top + (bot - top) * 0.4);
      printed.forEach((t, i) => put(0, top - y - 10 - 10 * (n - 1 - i), t, 9, y));
      const side = it.side ?? 1;
      ps?.forEach(([t], i) => put(side * (17 + sizeOf(t, 8) / 2), at(i) - y + 3, t, 8, y));
      tag = [x, bot + 17];
      draw = { symbol: 'lever', y, knob: it.knob ?? BLACK, top: round(top), bot: round(bot), ...(grip ? { grip: true } : {}) };
      box.push([x - 12, top, 24, bot - top]);
      if (grip) box.push([x - 16, y - 14, 50, 26]);
    }
    if (tag) box.push([tag[0] - 27, tag[1] - 9, 54, 18]);
    boxes.push({ id: it.id ?? it.signal ?? it.label, zone: p.zone, panel: p, box });
    return { symbol: draw.symbol, x: round(x), y: round(draw.y ?? cy), ...(tag ? { tag: tag.map(round) } : {}), ...Object.fromEntries(Object.entries(draw).filter(([k]) => k !== 'symbol' && k !== 'y')), ...(labels.length ? { labels } : {}) };
  }

  // ---------------------------------------------------------------- sheets and panels
  for (const z of d.zones) {
    let deepest = 0;
    for (const p of z.panels) {
      const cw = p.cw ?? CW, rh = p.rh ?? RH, [x, y] = p.at, head = p.style === 'instrument' ? 14 : HEAD, w = p.grid[0] * cw + 2 * PAD, h = head + p.grid[1] * rh + 4, gauges = [];
      p.zone = z.id; p.rect = [x, y, w, h];
      deepest = Math.max(deepest, y + h);
      for (const it of p.items) {
        const cols = it.cols ?? 1, span = it.span ?? 1, cx = x + PAD + (it.at[0] + cols / 2) * cw, cy = y + head + (it.at[1] + span / 2) * rh + (it.kind === 'lever' || (it.kind === 'axis' && !it.draw) || it.draw === 'lever' ? 0 : ['tog', 'joy', 'mech', 'dead'].includes(it.kind) && (it.draw ?? 'tog') === 'tog' ? 5 : 4) + (it.dy ?? 0);
        if (it.kind === 'gauge') { gauges.push({ x: round(cx), y: round(cy), r: it.r, label: it.label }); boxes.push({ id: it.label, zone: z.id, panel: p, box: [[cx - it.r, cy - it.r, 2 * it.r, 2 * it.r]] }); continue; }
        make(it, p, p.slot ?? z.slot, cx, cy, span);
      }
      panels.push({ id: p.id, name: p.name, ...(p.style === 'instrument' ? {} : { title: (p.title ?? p.name).toUpperCase() }), zone: z.id, style: p.style ?? 'panel', rect: p.rect.map(round), ...(gauges.length ? { gauges } : {}) });
      if (x + w > 1190) fail(`${p.id} is wider than its sheet`);
      for (const o of z.panels) if (o !== p && o.rect && x < o.rect[0] + o.rect[2] && o.rect[0] < x + w && y < o.rect[1] + o.rect[3] && o.rect[1] < y + h) fail(`${p.id} lies on ${o.id}`);
    }
    const notes = z.notes?.map(n => ({ x: n.x, y: n.y, w: n.w, lines: n.lines })), low = Math.max(deepest, ...(z.notes ?? []).map(n => n.y + 26 + 22 * n.lines.length));
    zones.push({ id: z.id, name: z.name, title: z.title, w: 1200, h: round(low + 52), ...(z.forward === 'right' ? { forward: { text: 'FORWARD  →', x: 1170, anchor: 'end' } } : z.forward === 'left' ? { forward: { text: '←  FORWARD', x: 330, anchor: 'start' } } : {}), slots: [...new Set(controls.filter(c => panels.find(p => p.id === c.panel).zone === z.id).flatMap(c => (c.contacts ?? []).map(k => k.slot)))], ...(notes ? { notes } : {}), ...(z.extras ? { extras: z.extras } : {}) });
  }

  // ---------------------------------------------------------------- checks
  const lights = (d.lights ?? []).map(([signal, slot, label], i) => { if (use(signal, label)?.read?.max !== 65535) fail(`${label}: ${signal} has no brightness`); return { key: `light#${i}`, type: 'lamp', text: 'PWM', slot, label, signal }; });
  const over = ([a, b, w, h], [c, e, f, g]) => Math.min(a + w, c + f) - Math.max(a, c) > 2 && Math.min(b + h, e + g) - Math.max(b, e) > 2;
  boxes.forEach((a, i) => {
    const [x, y, w, h] = a.panel.rect;
    if (a.box.some(b => b[0] < x + 1 || b[0] + b[2] > x + w - 1 || b[1] < y + 1 || b[1] + b[3] > y + h - 1)) fail(`${a.id} sticks out of ${a.panel.id}`);
    for (const b of boxes.slice(i + 1)) if (a.zone === b.zone && a.box.some(p => b.box.some(q => over(p, q)))) fail(`${a.id} and ${b.id} are drawn over each other`);
  });
  const left = [...inputs].filter(([id, i]) => i?.length && signals[id]?.write && !seen.has(id) && !(d.skip ?? {})[id]).map(([id]) => id);
  if (left.length) fail(`Not in the description: ${left.join(', ')}`);
  const used = new Set([...controls.flatMap(c => (c.contacts ?? []).map(k => k.slot)), ...lights.map(l => l.slot)]);
  for (const s of d.slots) if (!used.has(s.id)) fail(`Nothing on ${s.name}`);
  for (const n of d.zones.flatMap(z => z.notes ?? []).flatMap(n => n.lines)) if (n.contact && !controls.some(c => c.contacts?.some(k => k.key === n.contact)) && !lights.some(l => l.key === n.contact)) fail(`Note: no contact ${n.contact}`);
  return {
    errors,
    pack: {
      $schema: '../../schemas/aircraft-pack.schema.json', format: 'simpit-aircraft-pack', version: 1, id: d.id, order: d.order, name: d.name, shortName: d.shortName, title: `${d.shortName} panel I/O map`,
      sim: { id: 'dcs', name: 'DCS', link: 'DCS-BIOS', inputNames: { button: 'JOY_BTN{n}', axes: { X: 'JOY_X', Y: 'JOY_Y', Z: 'JOY_Z', Rx: 'JOY_RX', Ry: 'JOY_RY', Rz: 'JOY_RZ', Slider: 'JOY_SLIDER1', Dial: 'JOY_SLIDER2' } } },
      source: { kind: 'dcs-bios-json', module: d.module, imported: today },
      texts: d.texts, slots: d.slots, lights, zones, panels, controls, signals,
    },
  };
}

/** The radio box all three have: OFF by no latched button, four channels, dimmer, lock and mode switch */
export const vhfBox = (id, at, o = {}) => panel(id, 'VHF radio control', at, [5, 2], [
  { kind: 'mech', draw: 'push', red: true, id: 'vhfoff', label: 'VHF OFF button', name: 'OFF', at: [0, 0], none: { signal: 'RCTRL_OFF', contacts: ['vhfa#0', 'vhfb#0', 'vhfc#0', 'vhfd#0'] }, note: 'Needs no contact: when no channel button is latched, the firmware presses OFF.' },
  ...['A', 'B', 'C', 'D'].map((c, i) => push(`RCTRL_${c}`, `VHF channel ${c}`, [i + 1, 0], { id: `vhf${c.toLowerCase()}`, name: c, note: 'Latching button. Its lamp can be switched by the button itself, so it needs no pin.', ...(o.bind?.[c] ? { bind: { 1: o.bind[c] } } : {}) })),
  three('RCTRL_T_MODE', 'VHF mode switch', [0, 1], ['T', 0], ['R', 1], ['REM', 2], { id: 'vhfmode', name: 'MODE', bind: { 0: 'VHF Radio › Radio Mode - T pos.', 1: 'VHF Radio › Radio Mode - R pos.', 2: 'VHF Radio › Radio Mode - REM pos.' } }),
  tog('RCTRL_TLOCK', 'VHF mode lock lever', [1, 1], ['T LOCK', 1], ['FREE', 0], { id: 'vhflock', name: 'LOCK', bind: { axis: undefined } }),
  tog('RCTRL_DIM', 'VHF lamp dimmer', [2, 1], ['DIM', 1], ['BRIGHT', 0], { id: 'vhfdim', name: 'LAMPS' }),
  lamp(o.tx ?? 'RADIO_TX_LIGHT', 'VHF transmit lamp', [3, 1], '#ffffff', { id: 'vhftx', name: 'TRANSMIT' }),
  mech('VHF frequencies', [0, 0], 'The four frequencies are set in the DCS mission editor, as they were set on the ground in the real aircraft.', { id: 'vhffreq', draw: 'none', signals: ['VHF_RADIO'] }),
  ...(o.more ?? []),
], o.panel);
