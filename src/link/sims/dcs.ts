// DCS through DCS-BIOS: values come as a memory image over UDP multicast, commands go back as lines of text.
// Where a value sits in that memory is in DCS-BIOS's own lists, read from the folder of the installed copy.
import type { Io, Sim, SimEvents, SimState, Udp } from '../sim';

export const EXPORT = { port: 5010, group: '239.255.50.10' }, IMPORT = { host: '127.0.0.1', port: 7778 };
interface Place { address: number; mask: number; shift: number; max: number }

export class DcsBios implements Sim {
  readonly id = 'dcs';
  readonly name = 'DCS';
  state: SimState = 'off';
  aircraft: string | null = null;
  readonly unknown = new Set<string>();
  private udp: Udp | null = null;
  private memory = new Uint8Array(0x10000);
  private seen = new Uint8Array(0x8000);
  private places = new Map<string, Place>();
  private names: string[] = [];
  private last = new Map<string, number>();
  private now = 0;
  private heard = -1e9;
  private startAt = Infinity;
  private aliases: Record<string, string[]> | null = null;
  constructor(private io: Io, private on: SimEvents) {}

  async open(): Promise<void> {
    this.udp = await this.io.udp(EXPORT, d => this.take(d));
    this.state = 'waiting';
    this.on.changed();
  }
  close(): void { this.udp?.close(); this.udp = null; this.state = 'off'; this.aircraft = null; }

  // ---------------------------------------------------------------- the export stream: 55 55 55 55, then address, length, data
  private sync = 0;
  private part: number[] = [];
  private at = 0;
  private left = 0;
  private take(d: Uint8Array): void {
    this.heard = this.now;
    if (this.state === 'waiting' && this.startAt === Infinity) this.startAt = this.now + 3000; // the cockpit needs a moment
    for (const c of d) {
      this.sync = c === 0x55 ? this.sync + 1 : 0;
      if (this.sync === 4) { this.sync = 0; this.part = []; this.left = 0; continue; }
      this.part.push(c);
      if (!this.left) {
        if (this.part.length < 4) continue;
        this.at = this.part[0]! | this.part[1]! << 8;
        this.left = this.part[2]! | this.part[3]! << 8;
        this.part = [];
      } else if (this.part.length === 2) {
        this.memory.set(this.part, this.at);
        this.seen[this.at >> 1] = 1;
        if (this.at === 0xfffe) this.frame();
        this.at = (this.at + 2) & 0xffff;
        this.left = Math.max(0, this.left - 2);
        this.part = [];
      }
    }
  }
  private frame(): void {
    if (!this.seen[0] || !this.seen[11]) return;
    const raw = this.memory.subarray(0, 24), end = raw.indexOf(0), name = String.fromCharCode(...raw.subarray(0, end < 0 ? 24 : end)), now = !name || name === 'NONE' ? null : name;
    if (now !== this.aircraft) { this.aircraft = now; this.startAt = Math.max(this.startAt === Infinity ? 0 : this.startAt, this.now + 3000); this.places.clear(); void this.load(now); this.on.changed(); return; }
    for (const n of this.names) {
      const p = this.places.get(n);
      if (!p || !this.seen[p.address >> 1]) continue;
      const v = ((this.memory[p.address]! | this.memory[p.address + 1]! << 8) & p.mask) >> p.shift;
      if (this.last.get(n) === v) continue;
      this.last.set(n, v);
      this.on.value(n, v);
    }
  }
  private async load(aircraft: string | null): Promise<void> {
    if (!aircraft) return;
    this.aliases ??= JSON.parse((await this.io.text('dcs-bios/AircraftAliases.json')) ?? '{}');
    const lists = this.aliases![aircraft] ?? [aircraft], places = new Map<string, Place>();
    for (const l of lists) {
      const text = await this.io.text(`dcs-bios/${l}.json`);
      if (!text) { this.on.say(`DCS-BIOS has no list "${l}" for ${aircraft}.`); continue; }
      for (const group of Object.values(JSON.parse(text) as Record<string, Record<string, { outputs?: { type: string; address: number; mask: number; shift_by: number; max_value: number }[] }>>))
        for (const [id, c] of Object.entries(group)) { const o = c.outputs?.find(x => x.type === 'integer'); places.set(id, o ? { address: o.address, mask: o.mask, shift: o.shift_by, max: o.max_value } : { address: 0, mask: 0, shift: 0, max: 0 }); }
    }
    if (this.aircraft !== aircraft) return; // changed again meanwhile
    this.places = places;
    this.last.clear();
    this.check();
    this.on.changed();
  }
  private check(): void { this.unknown.clear(); if (this.places.size) for (const n of this.names) if (!this.places.get(n)?.mask) this.unknown.add(n); }
  watch(names: string[]): void { this.names = names; this.last.clear(); this.check(); }
  max(name: string): number | undefined { return this.places.get(name)?.max || undefined; }

  tick(now: number): void {
    this.now = now;
    if (this.state === 'flying' && now - this.heard > 5000) { this.state = 'waiting'; this.startAt = Infinity; this.last.clear(); this.on.changed(); }
    if (now >= this.startAt && this.aircraft && this.places.size) { this.startAt = Infinity; this.state = 'flying'; this.last.clear(); this.on.changed(); this.on.start(); }
  }
  private line(text: string): boolean {
    if (!this.udp) return false;
    this.udp.send(new TextEncoder().encode(text + '\n'), IMPORT.host, IMPORT.port);
    return true;
  }
  /** A control this aircraft doesn't have: nothing to wait for */
  private missing(name: string): boolean { if (!this.places.size || this.places.has(name)) return false; if (!this.unknown.has(name)) { this.unknown.add(name); this.on.say(`${this.aircraft} has no control called ${name}.`); } return true; }
  set(name: string, value: number): boolean { return this.missing(name) || this.line(`${name} ${Math.round(value)}`); }
  step(name: string, by: number, plain = false): boolean { return this.missing(name) || this.line(`${name} ${plain ? (by > 0 ? 'INC' : 'DEC') : (by > 0 ? '+' : '') + Math.round(by)}`); }
  /** "ID ACTION", such as "UFC_COMM1_PULL TOGGLE" */
  press(name: string, down = true): boolean { return !down || this.missing(name.split(' ')[0]!) || this.line(name); }
}
