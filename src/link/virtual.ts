// A cockpit without hardware: boards that exist only on screen but speak the same bytes as real ones, and a sim that takes
// everything and answers nothing. With them the whole chain can be tried, and a real sim can be flown by mouse.
import type { LinkBoard, LinkMap, LinkSelector } from './map';
import { Decoder, encode } from './protocol';
import type { PcIo, PortInfo } from './service';
import type { Sim, SimEvents, SimState, Stream } from './sim';

export class VirtualBoard {
  readonly closed = new Set<string>();
  readonly dials = new Map<string, number>();
  readonly outs: number[];
  private decoder = new Decoder();
  constructor(readonly is: LinkBoard, private say: (d: Uint8Array) => void) { this.outs = is.outs.map(() => 0); for (const d of is.dials) this.dials.set(d, 32768); }
  private tell(type: string, data: number[]): void { for (let i = 0; i === 0 || i < data.length; i += 45) this.say(encode(this.is.address | 0x80, type, data.slice(i, i + 45))); }
  /** Contacts in words of 16: number, closed, known */
  private words(list = [...new Set(this.is.inputs.map((_, i) => i >> 4))]): number[] {
    return list.flatMap(w => {
      let on = 0, known = 0;
      for (let b = 0; b < 16; b++) { const k = this.is.inputs[w * 16 + b]; if (k !== undefined) { known |= 1 << b; if (this.closed.has(k)) on |= 1 << b; } }
      return [w, on & 255, on >> 8, known & 255, known >> 8];
    });
  }
  hears(d: Uint8Array): void {
    for (const f of this.decoder.push(d)) {
      if (f.address && f.address !== this.is.address) continue;
      if (f.type === 'O') for (let i = 0; i < f.data.length; i += 2) this.outs[f.data[i]!] = f.data[i + 1]!;
      if (f.type !== '?') continue;
      const b = this.is, n = b.number;
      this.tell('H', [1, 0, b.inputs.length, b.dials.length, b.turns.length, b.outs.length, n & 255, n >> 8 & 255, n >> 16 & 255, n >>> 24, ...new TextEncoder().encode(b.name)]);
      if (b.inputs.length) this.tell('I', this.words());
      if (b.dials.length) this.tell('D', b.dials.flatMap((k, i) => [i, this.dials.get(k)! & 255, this.dials.get(k)! >> 8]));
    }
  }
  set(key: string, shut: boolean): void { if (this.closed.has(key) === shut) return; if (shut) this.closed.add(key); else this.closed.delete(key); this.tell('I', this.words([this.is.inputs.indexOf(key) >> 4])); }
  dial(key: string, v: number): void { this.dials.set(key, v); this.tell('D', [this.is.dials.indexOf(key), v & 255, v >> 8]); }
  turn(key: string, n: number): void { this.tell('E', [this.is.turns.indexOf(key), n & 255]); }
}

const nothing: Pick<PcIo, 'udp' | 'stream' | 'socket' | 'json' | 'text'> = {
  udp: () => Promise.reject(new Error('not possible here')), stream: () => Promise.reject(new Error('not possible here')), socket: () => Promise.reject(new Error('not possible here')), json: async () => null, text: async () => null,
};
/** The PC with the boards on screen in place of real ones. The sims are the real ones, if there is a way to them. */
export class OnScreen implements PcIo {
  readonly boards: VirtualBoard[];
  private lines = new Map<string, (d: Uint8Array) => void>();
  private later: ReturnType<typeof setTimeout>[] = [];
  readonly udp: PcIo['udp'];
  readonly stream: PcIo['stream'];
  readonly socket: PcIo['socket'];
  readonly json: PcIo['json'];
  readonly text: PcIo['text'];
  constructor(map: LinkMap, real?: PcIo) {
    const io = real ?? nothing;
    this.udp = (o, on) => io.udp(o, on); this.stream = (a, on) => io.stream(a, on); this.socket = (u, on) => io.socket(u, on); this.json = u => io.json(u); this.text = n => io.text(n);
    this.boards = map.boards.map(b => new VirtualBoard(b, d => this.lines.get(`on screen: ${b.name}`)?.(d)));
  }
  async ports(): Promise<PortInfo[]> { return this.boards.map(b => ({ name: `on screen: ${b.is.name}`, about: '', usb: '2341' })); }
  async serial(name: string, _baud: number, on: { data(d: Uint8Array): void }): Promise<Stream> {
    this.lines.set(name, on.data);
    const b = this.boards.find(x => `on screen: ${x.is.name}` === name)!;
    return { send: d => b.hears(d), close: () => { this.lines.delete(name); } };
  }
  private with(key: string, list: 'inputs' | 'dials' | 'turns'): VirtualBoard | undefined { return this.boards.find(b => b.is[list].includes(key)); }
  /** Moves a switch: the contacts it leaves open first, as in a real one. A lever passes the detent next to its rest position. */
  move(s: LinkSelector, key: string | null): void {
    const now = s.contacts.find(c => this.with(c.key, 'inputs')?.closed.has(c.key))?.key;
    if (key === null && now && s.onlyFrom && !s.onlyFrom.includes(now)) { this.move(s, s.onlyFrom[0]!); this.later.push(setTimeout(() => this.move(s, null), 150)); return; }
    for (const c of s.contacts) if (c.key !== key) this.with(c.key, 'inputs')?.set(c.key, false);
    if (key) this.with(key, 'inputs')?.set(key, true);
  }
  dial(key: string, v: number): void { this.with(key, 'dials')?.dial(key, v); }
  turn(key: string, n: number): void { this.with(key, 'turns')?.turn(key, n); }
  close(): void { this.later.forEach(clearTimeout); this.later = []; }
}

/** Takes everything. For trying a profile without its sim. */
export class NoSim implements Sim {
  state: SimState = 'off';
  readonly unknown = new Set<string>();
  readonly pretends = true;
  private begun = false;
  constructor(readonly id: string, readonly name: string, readonly aircraft: string | null, private on: SimEvents) {}
  async open(): Promise<void> { this.state = 'flying'; this.on.changed(); }
  close(): void { this.state = 'off'; }
  tick(): void { if (!this.begun && this.state === 'flying') { this.begun = true; this.on.start(); } }
  watch(): void {}
  max(): undefined { return undefined; }
  set(): boolean { return true; }
  step(): boolean { return true; }
  press(): boolean { return true; }
}
