// Stand-ins for everything around the PC program: the program's own boards on screen, and three sims that answer the way the real ones do.
// The real firmware is tested on the simulated chips (tests/firmware/link-*.test.ts); here the bytes are the same.
import type { AircraftPack } from '../../src/generated/aircraft-pack';
import type { LinkMap } from '../../src/link/map';
import type { PcIo } from '../../src/link/service';
import { VirtualBoard } from '../../src/link/virtual';
import { json } from '../packs';

type Bytes = (d: Uint8Array) => void;
/** DCS-BIOS: exports what `values` holds, understands the commands of a list of controls */
export class PaperDcs {
  lines: string[] = [];
  values = new Map<string, number>();
  on = false;
  /** Switches that take only steps and don't set a value directly */
  stubborn = new Set<string>();
  /** Trims: which gauge a control moves, and how far per unit */
  moves = new Map<string, { gauge: string; by: number }>();
  private signals: AircraftPack['signals'];
  private frame = 0;
  constructor(public aircraft: string, public pack: string) { this.signals = (json(`packs/aircraft/${pack}.json`) as AircraftPack).signals; }
  private native(id: string) { const s = this.signals[id]; return s?.read ? { ...(s.read.native as { address: number; mask: number; shift: number }), max: s.read.max } : null; }
  files(name: string): string | null {
    if (name === 'dcs-bios/AircraftAliases.json') return JSON.stringify({ [this.aircraft]: ['CommonData', this.pack] });
    if (name === 'dcs-bios/CommonData.json') return '{}';
    if (name !== `dcs-bios/${this.pack}.json`) return null;
    return JSON.stringify({ All: Object.fromEntries(Object.entries(this.signals).map(([id]) => { const n = this.native(id); return [id, { outputs: n ? [{ type: 'integer', address: n.address, mask: n.mask, shift_by: n.shift, max_value: n.max }] : [] }]; })) });
  }
  exports(): Uint8Array {
    const words = new Map<number, number>(), name = Buffer.alloc(24);
    name.write(this.aircraft);
    for (let i = 0; i < 24; i += 2) words.set(i, name.readUInt16LE(i));
    for (const [id, v] of this.values) { const n = this.native(id)!; words.set(n.address, ((words.get(n.address) ?? 0) & ~n.mask) | ((v << n.shift) & n.mask)); }
    const w = (v: number) => [v & 255, v >> 8 & 255], out = [0x55, 0x55, 0x55, 0x55];
    for (const [a, v] of [...words].sort((x, y) => x[0] - y[0])) out.push(...w(a), 2, 0, ...w(v));
    this.frame = (this.frame + 1) & 0x3f;
    return Uint8Array.from([...out, ...w(0xfffe), 2, 0, this.frame, 0]);
  }
  hears(d: Uint8Array) {
    for (const line of Buffer.from(d).toString().split('\n').filter(Boolean)) {
      this.lines.push(line);
      const [id, arg] = line.split(' ') as [string, string], max = this.signals[id]?.read?.max ?? 65535, old = this.values.get(id) ?? 0, move = this.moves.get(id);
      if (move) { const g = this.values.get(move.gauge) ?? 32768; this.values.set(move.gauge, Math.max(0, Math.min(65535, Math.round(g + Number(arg) * move.by)))); }
      else if (arg === 'INC' || arg === 'DEC') this.values.set(id, Math.max(0, Math.min(max, old + (arg === 'INC' ? 1 : -1))));
      else if (this.native(id) && !this.stubborn.has(id) && !/^[+-]/.test(arg)) this.values.set(id, Number(arg));
    }
  }
  clear() { this.lines = []; }
}

/** X-Plane's web server: numbers instead of names, updates only for what changed, errors for what it doesn't know */
export class PaperXPlane {
  on = false;
  refused = false;
  title = 'Cessna Skyhawk';
  values = new Map<string, number | number[]>();
  commands: string[] = [];
  /** "name down", "name up", "name tap" */
  pressed: string[] = [];
  private say: ((t: string) => void) | null = null;
  private hangUp: (() => void) | null = null;
  private subscribed = new Map<number, string>();
  private shown = new Map<number, string>();
  private names() { return ['sim/aircraft/view/acf_ui_name', ...this.values.keys()]; }
  json(url: string): { status: number; body: unknown } | null {
    if (!this.on) return null;
    if (this.refused) return { status: 403, body: null };
    if (url.endsWith('/api/capabilities')) return { status: 200, body: { api: { versions: ['v1', 'v2', 'v3'] }, 'x-plane': { version: '12.4.4' } } };
    if (/\/datarefs$/.test(url)) return { status: 200, body: { data: this.names().map((name, i) => { const v = this.values.get(name); return { id: 1000 + i, name, value_type: i === 0 ? 'data' : Array.isArray(v) ? 'float_array' : /_int$/.test(name) ? 'int' : 'float' }; }) } };
    if (/\/commands\?/.test(url)) return { status: 200, body: { data: this.commands.map((name, i) => ({ id: 5000 + i, name })) } };
    return { status: 404, body: null };
  }
  connect(on: { text(t: string): void; close(): void }) { this.say = on.text; this.hangUp = on.close; this.subscribed.clear(); this.shown.clear(); return { send: (t: string) => this.hears(JSON.parse(t)), close: () => { this.say = null; } }; }
  quit() { this.on = false; this.say = null; this.hangUp?.(); }
  private hears(m: { req_id: number; type: string; params: any }) {
    let error = '';
    const nameOf = (id: number) => this.names()[id - 1000];
    if (m.type === 'dataref_unsubscribe_values') { this.subscribed.clear(); this.shown.clear(); }
    else if (m.type === 'dataref_subscribe_values') for (const d of m.params.datarefs) { const n = nameOf(d.id); if (n) this.subscribed.set(d.id, n); else error = `Dataref ${d.id} doesn't exist`; }
    else if (m.type === 'dataref_set_values') for (const d of m.params.datarefs) { const n = nameOf(d.id)!, old = this.values.get(n); if (d.index !== undefined) { const a = [...(old as number[])]; a[d.index] = d.value; this.values.set(n, a); } else if (Array.isArray(old)) error = 'Provided data is not enough'; else this.values.set(n, d.value); }
    else if (m.type === 'command_set_is_active') for (const c of m.params.commands) { const n = this.commands[c.id - 5000]; if (n) this.pressed.push(`${n} ${c.duration === 0 ? 'tap' : c.is_active ? 'down' : 'up'}`); else error = 'no such command'; }
    else error = 'invalid_type';
    this.say?.(JSON.stringify({ req_id: m.req_id, type: 'result', success: !error, ...(error ? { error_message: error } : {}) }));
  }
  /** Ten times a second */
  update() {
    const data: Record<string, unknown> = {};
    for (const [id, name] of this.subscribed) { const v = name.endsWith('acf_ui_name') ? Buffer.from(this.title + '\0\0').toString('base64') : this.values.get(name)!; if (this.shown.get(id) !== JSON.stringify(v)) { this.shown.set(id, JSON.stringify(v)); data[id] = v; } }
    if (Object.keys(data).length) this.say?.(JSON.stringify({ type: 'dataref_update_values', data }));
  }
}

/** The SimConnect server of MSFS, as far as we use it. It checks the size of every message. */
export class PaperMsfs {
  on = false;
  title = 'Cessna Skyhawk G1000';
  values = new Map<string, number>();
  known = new Set<string>();
  /** "NAME value" */
  events: string[] = [];
  units = new Map<string, string>();
  /** Event → variable it turns around */
  toggles: Record<string, string> = {};
  faults: string[] = [];
  /** Messages that came, by function */
  seen: number[] = [];
  private say: Bytes | null = null;
  private hangUp: (() => void) | null = null;
  private got = Buffer.alloc(0);
  private defs = new Map<number, string>();
  private mapped = new Map<number, string>();
  private requests = new Map<number, { def: number; shown: string }>();
  connect(on: { data: Bytes; close(): void }) { this.say = on.data; this.hangUp = on.close; this.got = Buffer.alloc(0); this.defs.clear(); this.mapped.clear(); this.requests.clear(); return { send: (d: Uint8Array) => this.hears(d), close: () => { this.say = null; } }; }
  quit() { this.answer(3, Buffer.alloc(0)); this.on = false; this.say = null; this.hangUp?.(); }
  private answer(kind: number, body: Buffer) {
    const head = Buffer.alloc(12), whole = Buffer.concat([head, body]);
    whole.writeUInt32LE(whole.length, 0); whole.writeUInt32LE(6, 4); whole.writeUInt32LE(kind, 8);
    for (let i = 0; i < whole.length; i += 100) this.say?.(Uint8Array.from(whole.subarray(i, i + 100))); // in pieces, as pipes do
  }
  private u32(...v: number[]) { const b = Buffer.alloc(4 * v.length); v.forEach((x, i) => b.writeUInt32LE(x, 4 * i)); return b; }
  private hears(d: Uint8Array) {
    this.got = Buffer.concat([this.got, d]);
    while (this.got.length >= 16 && this.got.length >= this.got.readUInt32LE(0)) {
      const m = this.got.subarray(0, this.got.readUInt32LE(0)), what = m.readUInt32LE(8) & 0xfff, id = m.readUInt32LE(12), a = m.subarray(16), n = (i: number) => a.readUInt32LE(4 * i), name = (at: number) => a.subarray(at, at + 256).toString('latin1').replace(/\0[\s\S]*$/, '');
      this.got = this.got.subarray(m.length);
      const size = { 0x01: 280, 0x04: 260, 0x05: 20, 0x0c: 528, 0x0e: 32, 0x10: 28, 0x17: 260 }[what];
      if (a.length !== size) this.faults.push(`message ${what} has ${a.length} bytes instead of ${size}`);
      this.seen.push(what);
      if (what === 0x01) { if (a.subarray(261, 264).toString() !== 'XSF') this.faults.push('no XSF'); this.answer(2, Buffer.concat([Buffer.alloc(256), this.u32(12, 2, 0, 0, 12, 2, 0, 0, 0, 0)])); }
      else if (what === 0x04) { if (this.known.has(name(4))) this.mapped.set(n(0), name(4)); else this.answer(1, this.u32(7, id, 0)); }
      else if (what === 0x05) { const e = this.mapped.get(n(1)); if (e) { this.events.push(`${e} ${a.readInt32LE(8)}`); const t = this.toggles[e]; if (t) this.values.set(t, this.values.get(t) ? 0 : 1); } if (n(3) !== 1 || n(4) !== 0x10) this.faults.push('wrong group'); }
      else if (what === 0x0c) { if (name(4) !== 'TITLE' && !this.values.has(name(4))) this.answer(1, this.u32(7, id, 0)); this.defs.set(n(0), name(4)); this.units.set(name(4), name(260)); }
      else if (what === 0x0e) this.requests.set(n(0), { def: n(1), shown: '' });
      else if (what === 0x10) this.values.set(this.defs.get(n(0))!, a.readDoubleLE(20));
    }
  }
  flight() { this.answer(4, this.u32(0, 1, 0)); }
  update() {
    for (const [id, r] of this.requests) {
      const name = this.defs.get(r.def)!, body = name === 'TITLE' ? Buffer.concat([Buffer.from(this.title), Buffer.alloc(256 - this.title.length)]) : Buffer.alloc(8);
      if (name !== 'TITLE') { if (!this.values.has(name)) continue; body.writeDoubleLE(this.values.get(name)!); }
      if (r.shown === body.toString('hex')) continue;
      r.shown = body.toString('hex');
      this.answer(8, Buffer.concat([this.u32(id, 1, r.def, 1, 1, 1, 1), body]));
    }
  }
}

/** The PC with the cockpit's boards plugged in, one port each, and the sims */
export class PaperPc implements PcIo {
  boards = new Map<string, VirtualBoard>();
  /** Ports that are no boards of ours */
  others: { name: string; usb?: string }[] = [];
  opened: string[] = [];
  dcs: PaperDcs | null = null;
  xplane = new PaperXPlane();
  msfs = new PaperMsfs();
  private toDcs: Bytes | null = null;
  private lines = new Map<string, { data: Bytes; close(): void }>();
  constructor(map: LinkMap) { map.boards.forEach((b, i) => { const port = `COM${i + 3}`; this.boards.set(port, new VirtualBoard(b, d => this.lines.get(port)?.data(d))); }); }
  of(key: string): VirtualBoard { return [...this.boards.values()].find(b => [b.is.inputs, b.is.dials, b.is.turns, b.is.outs].some(l => l.includes(key)))!; }
  out(key: string): number { const b = this.of(key); return b.outs[b.is.outs.indexOf(key)]!; }
  async ports() { return [...[...this.boards.keys()].map(name => ({ name, about: '', usb: '2341' })), ...this.others.map(o => ({ about: '', ...o }))]; }
  async serial(name: string, _baud: number, on: { data: Bytes; close(): void }) { this.opened.push(name); this.lines.set(name, on); return { send: (d: Uint8Array) => this.boards.get(name)?.hears(d), close: () => { this.lines.delete(name); } }; }
  unplug(port: string) { this.boards.delete(port); this.lines.get(port)?.close(); }
  async udp(_o: object, on: Bytes) { this.toDcs = on; return { send: (d: Uint8Array) => this.dcs?.hears(d), close: () => { this.toDcs = null; } }; }
  async text(name: string) { return this.dcs?.files(name) ?? null; }
  async json(url: string) { return this.xplane.json(url); }
  async socket(_url: string, on: { text(t: string): void; close(): void }) { return this.xplane.connect(on); }
  async stream(_a: string, on: { data: Bytes; close(): void }) { if (!this.msfs.on) throw new Error('no pipe'); return this.msfs.connect(on); }
  /** One moment for all sims */
  beat(ms: number) { if (this.dcs?.on && ms % 40 === 0) this.toDcs?.(this.dcs.exports()); if (ms % 100 === 0) { this.xplane.update(); this.msfs.update(); } }
}
