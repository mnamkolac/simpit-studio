// MSFS 2020 and 2024 through SimConnect, spoken directly over its named pipe, so no DLL has to be shipped.
// Names in profiles: event:NAME or "event:NAME 1" (key events), and var:NAME,unit (simulation variables).
import type { Io, Sim, SimEvents, SimState, Stream } from '../sim';

export const PIPE = '\\\\.\\pipe\\Microsoft Flight Simulator\\SimConnect';
const PROTOCOL = 4; // FSX SP2: events and variables are all we need, and every version since speaks it
const SEND = { open: 0x01, mapEvent: 0x04, event: 0x05, define: 0x0c, request: 0x0e, set: 0x10, system: 0x17 };
const KIND = { exception: 1, open: 2, quit: 3, event: 4, data: 8 };
const USER = 0, FLOAT64 = 4, STRING256 = 9, EVERY_FRAME = 2, EVERY_SECOND = 4, IF_CHANGED = 1, HIGHEST = 1, GROUP_IS_PRIORITY = 0x10, UNUSED = 0xffffffff;
const TITLE = 1, STARTED = 1; // ids of our own

/** Builds one message */
export class Packet {
  private bytes: number[] = Array(16).fill(0);
  constructor(private what: number) {}
  u32(v: number): this { this.bytes.push(v & 255, v >> 8 & 255, v >> 16 & 255, v >>> 24); return this; }
  f32(v: number): this { this.bytes.push(...new Uint8Array(new Float32Array([v]).buffer)); return this; }
  f64(v: number): this { this.bytes.push(...new Uint8Array(new Float64Array([v]).buffer)); return this; }
  raw(...v: number[]): this { this.bytes.push(...v); return this; }
  name(s: string): this { for (let i = 0; i < 256; i++) this.bytes.push(i < 255 ? s.charCodeAt(i) || 0 : 0); return this; }
  done(number: number): Uint8Array {
    const out = Uint8Array.from(this.bytes), v = new DataView(out.buffer);
    v.setUint32(0, out.length, true); v.setUint32(4, PROTOCOL, true); v.setUint32(8, (0xf0000000 | this.what) >>> 0, true); v.setUint32(12, number, true);
    return out;
  }
}
const varOf = (name: string): [string, string] => { const [v, unit = 'number'] = name.replace(/^var:/, '').split(','); return [v!.trim(), unit.trim()]; };

export class Msfs implements Sim {
  readonly id = 'msfs';
  readonly name = 'MSFS';
  state: SimState = 'off';
  aircraft: string | null = null;
  readonly unknown = new Set<string>();
  private stream: Stream | null = null;
  private ready = false;
  private busy = false;
  private tryAt = 0;
  private startAt = Infinity;
  private now = 0;
  private sent = 0;
  private about = new Map<number, string>();
  private got = new Uint8Array(0);
  private names: string[] = [];
  private vars = new Map<string, number>();
  private events = new Map<string, number>();
  private asked = new Set<string>();
  private last = new Map<string, number>();
  constructor(private io: Io, private on: SimEvents, private address = PIPE) {}

  async open(): Promise<void> { this.state = 'waiting'; this.tryAt = 0; this.on.changed(); }
  close(): void { this.state = 'off'; this.stream?.close(); this.stream = null; this.ready = false; this.aircraft = null; }
  private lost(): void {
    this.stream = null; this.ready = false; this.got = new Uint8Array(0);
    for (const m of [this.vars, this.events, this.asked, this.last, this.about]) m.clear();
    if (this.state === 'off') return;
    this.state = 'waiting'; this.aircraft = null; this.startAt = Infinity;
    this.on.changed();
  }
  private send(p: Packet, about: string): boolean {
    if (!this.stream) return false;
    this.about.set(this.sent, about);
    if (this.about.size > 1000) this.about.delete(this.about.keys().next().value!);
    this.stream.send(p.done(this.sent++));
    return true;
  }
  private async connect(): Promise<void> {
    this.sent = 0;
    this.stream = await this.io.stream(this.address, { data: d => this.take(d), close: () => this.lost() });
    this.send(new Packet(SEND.open).name('SimPit Link').u32(0).raw(0, 0x58, 0x53, 0x46).u32(10).u32(0).u32(61259).u32(0), 'open');
  }
  private take(d: Uint8Array): void {
    const all = new Uint8Array(this.got.length + d.length);
    all.set(this.got); all.set(d, this.got.length);
    let at = 0;
    for (;;) {
      if (all.length - at < 12) break;
      const v = new DataView(all.buffer, at), size = v.getUint32(0, true);
      if (size < 12) { at = all.length; break; } // nonsense: start afresh
      if (all.length - at < size) break;
      this.message(v.getUint32(8, true), new DataView(all.buffer, at + 12, size - 12));
      at += size;
    }
    this.got = all.slice(at);
  }
  private message(kind: number, v: DataView): void {
    const u = (at: number) => v.getUint32(at, true);
    if (kind === KIND.open) {
      this.ready = true;
      this.send(new Packet(SEND.define).u32(TITLE).name('TITLE').name('').u32(STRING256).f32(0).u32(UNUSED), 'TITLE');
      this.send(new Packet(SEND.request).u32(TITLE).u32(TITLE).u32(USER).u32(EVERY_SECOND).u32(IF_CHANGED).u32(0).u32(0).u32(0), 'TITLE');
      this.send(new Packet(SEND.system).u32(STARTED).name('SimStart'), 'SimStart');
      this.subscribe();
    } else if (kind === KIND.quit) { const s = this.stream; this.lost(); s?.close(); }
    else if (kind === KIND.exception) {
      const name = this.about.get(u(4));
      if (name && /^(event|var):/.test(name)) { if (!this.unknown.has(name)) { this.unknown.add(name); this.on.say(`MSFS doesn't accept ${name.replace(/^\w+:/, '')} (error ${u(0)}).`); } }
      else this.on.say(`MSFS: error ${u(0)}${name ? ` for ${name}` : ''}.`);
    } else if (kind === KIND.event && u(4) === STARTED) { if (this.aircraft) this.startAt = this.now + 2000; }
    else if (kind === KIND.data) {
      if (u(0) === TITLE) {
        let s = '';
        for (let i = 28; i < v.byteLength && v.getUint8(i); i++) s += String.fromCharCode(v.getUint8(i));
        if (s && s !== this.aircraft) { this.aircraft = s; this.startAt = this.now + 2000; this.on.changed(); }
        return;
      }
      const name = [...this.vars].find(([, id]) => id === u(0))?.[0];
      if (!name || v.byteLength < 36) return;
      const value = v.getFloat64(28, true);
      if (this.last.get(name) === value) return;
      this.last.set(name, value);
      this.on.value(name, value);
    }
  }
  /** Tells the sim about a variable once and gives it a number */
  private define(name: string): number {
    let id = this.vars.get(name);
    if (id !== undefined) return id;
    id = this.vars.size + 2;
    this.vars.set(name, id);
    const [v, unit] = varOf(name);
    this.send(new Packet(SEND.define).u32(id).name(v).name(unit).u32(FLOAT64).f32(0).u32(UNUSED), name);
    return id;
  }
  private subscribe(): void {
    if (!this.ready) return;
    for (const name of this.names) if (name.startsWith('var:') && !this.asked.has(name)) { this.asked.add(name); const id = this.define(name); this.send(new Packet(SEND.request).u32(id).u32(id).u32(USER).u32(EVERY_FRAME).u32(IF_CHANGED).u32(0).u32(0).u32(0), name); }
    // values that were asked for before come only when they change: hand out what is known
    for (const name of this.names) { const v = this.last.get(name); if (v !== undefined) this.on.value(name, v); }
  }
  watch(names: string[]): void { this.names = names; this.subscribe(); }
  max(): number { return 1; }
  tick(now: number): void {
    this.now = now;
    if (this.state === 'off') return;
    if (!this.stream && !this.busy && now >= this.tryAt) { this.busy = true; this.tryAt = now + 5000; this.connect().catch(() => { this.stream = null; }).finally(() => { this.busy = false; }); }
    if (now >= this.startAt && this.ready) { this.startAt = Infinity; this.state = 'flying'; this.on.changed(); this.on.start(); }
  }
  private event(full: string, value: number): boolean {
    if (!this.ready) return false;
    const name = full.replace(/^event:/, '');
    let id = this.events.get(name);
    if (id === undefined) { id = this.events.size + 100; this.events.set(name, id); this.send(new Packet(SEND.mapEvent).u32(id).name(name), full); }
    return this.send(new Packet(SEND.event).u32(USER).u32(id).u32(value).u32(HIGHEST).u32(GROUP_IS_PRIORITY), full);
  }
  set(name: string, value: number): boolean {
    if (!this.ready) return false;
    if (name.startsWith('event:')) return this.event(name, Math.round(value));
    this.last.set(name, value);
    return this.send(new Packet(SEND.set).u32(this.define(name)).u32(USER).u32(0).u32(1).u32(8).f64(value), name);
  }
  step(name: string, by: number): boolean { const v = this.last.get(name); return v !== undefined && this.set(name, v + by); }
  /** An event has no "released": it happens once when the switch closes */
  press(name: string, down = true): boolean { if (!down) return this.ready; const [event, value = '0'] = name.split(' '); return this.event(event!, Number(value)); }
}
