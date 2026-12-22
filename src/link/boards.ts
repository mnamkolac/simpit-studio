// All boards of a cockpit as one: takes the bytes of every port, keeps the state of every contact, dial and lamp by its name.
// Pure: bytes and the time come from outside, so the tests run it against simulated boards.
import type { LinkBoard, LinkMap, LinkOut } from './map';
import { Decoder, EVERYONE, type Frame, type Hello, PROTOCOL, encode, helloOf } from './protocol';

export interface Events {
  contact?(key: string, closed: boolean): void;
  dial?(key: string, value: number): void;
  turn?(key: string, detents: number): void;
  /** Something about the boards themselves changed */
  boards?(): void;
}
export type BoardState = 'waiting' | 'ok' | 'lost' | 'old';
export interface BoardStatus { address: number; name: string; port: string | null; state: BoardState; hello: Hello | null }
interface Port { decoder: Decoder; hello: boolean; asked: number; pinged: number; since: number }

export class Boards {
  readonly contacts = new Map<string, boolean>();
  readonly dials = new Map<string, number>();
  readonly status = new Map<number, BoardStatus>();
  /** Boards that answered but aren't in the map */
  readonly strangers = new Map<number, Hello>();
  private ports = new Map<string, Port>();
  private at = new Map<number, LinkBoard>();
  private outOf = new Map<string, { board: LinkBoard; index: number; out: LinkOut }>();
  private followers = new Map<string, LinkOut[]>();
  private values = new Map<string, number>();
  private due = new Map<number, Set<number>>();

  constructor(readonly map: LinkMap, private send: (port: string, bytes: Uint8Array) => void, private on: Events) {
    const outs = new Map(map.outs.map(o => [o.key, o]));
    for (const b of map.boards) {
      this.at.set(b.address, b);
      this.status.set(b.address, { address: b.address, name: b.name, port: null, state: 'waiting', hello: null });
      b.outs.forEach((key, index) => { const out = outs.get(key); if (out) this.outOf.set(key, { board: b, index, out }); });
    }
    for (const o of map.outs) if (o.follows?.by === 'pc') this.followers.set(o.follows.key, [...(this.followers.get(o.follows.key) ?? []), o]);
  }

  // ---------------------------------------------------------------- ports
  open(port: string, now: number): void { this.ports.set(port, { decoder: new Decoder(), hello: false, asked: now - 1e6, pinged: now, since: now }); this.tick(now); }
  close(port: string): void {
    this.ports.delete(port);
    for (const s of this.status.values()) if (s.port === port) { s.state = 'lost'; s.port = null; }
    this.on.boards?.();
  }
  /** True once a board on this port has spoken our language */
  known(port: string): boolean { return !!this.ports.get(port)?.hello; }
  /** Call it often, ten times a second or more: asks quiet ports, tells the boards that the program is alive, sends lamps. */
  tick(now: number): void {
    for (const [name, p] of this.ports) {
      if (!p.hello && now - p.asked >= 1000) { p.asked = now; this.send(name, encode(EVERYONE, '?')); }
      else if (p.hello && now - p.pinged >= 1000) { p.pinged = now; this.send(name, encode(EVERYONE, 'P')); }
    }
    this.flush();
  }
  /** Everything again, for a new mission */
  askAll(): void { for (const [name, p] of this.ports) if (p.hello) this.send(name, encode(EVERYONE, '?')); }

  receive(port: string, bytes: ArrayLike<number>): void {
    const p = this.ports.get(port);
    if (p) for (const f of p.decoder.push(bytes)) if (f.answer) this.take(port, p, f);
    this.flush();
  }
  private take(port: string, p: Port, f: Frame): void {
    const d = f.data, b = this.at.get(f.address), s = this.status.get(f.address);
    if (f.type === 'N') { for (let i = 0; i + 1 < d.length; i += 2) if (!d[i + 1]) this.lose(d[i]!); return; }
    if (f.type === 'H') {
      const hello = helloOf(d);
      p.hello = true;
      if (!b || !s) { this.strangers.set(f.address, hello); return this.on.boards?.(); }
      // The numbers in its tables mean something else than ours, unless map and firmware were made together.
      Object.assign(s, { port, hello, state: hello.protocol === PROTOCOL && hello.number === b.number ? 'ok' : 'old' });
      if (s.state === 'ok') this.due.set(b.address, new Set(b.outs.keys())); // it may have just started: its lamps are off
      return this.on.boards?.();
    }
    if (!b || s?.state !== 'ok') return;
    if (f.type === 'I') for (let i = 0; i + 4 < d.length; i += 5) for (let bit = 0; bit < 16; bit++) {
      const key = b.inputs[d[i]! * 16 + bit], at = bit < 8 ? 0 : 1, mask = 1 << (bit & 7);
      if (key === undefined || !(d[i + 3 + at]! & mask)) continue;
      const closed = !!(d[i + 1 + at]! & mask);
      if (this.contacts.get(key) === closed) continue;
      this.contacts.set(key, closed);
      this.follow(key, closed ? 65535 : 0);
      this.on.contact?.(key, closed);
    }
    else if (f.type === 'D') for (let i = 0; i + 2 < d.length; i += 3) {
      const key = b.dials[d[i]!], v = d[i + 1]! | d[i + 2]! << 8;
      if (key === undefined || this.dials.get(key) === v) continue;
      this.dials.set(key, v);
      this.follow(key, v);
      this.on.dial?.(key, v);
    }
    else if (f.type === 'E') for (let i = 0; i + 1 < d.length; i += 2) { const key = b.turns[d[i]!]; if (key !== undefined) this.on.turn?.(key, (d[i + 1]! << 24) >> 24); }
  }
  private lose(address: number): void { const s = this.status.get(address); if (s && s.state !== 'lost') { s.state = 'lost'; s.port = null; this.on.boards?.(); } }

  // ---------------------------------------------------------------- lamps
  /** 0 … 255. Outputs that follow an input of the cockpit take no value from a sim. */
  setOut(key: string, value: number): void { if (!this.outOf.get(key)?.out.follows) this.put(key, value); }
  /** Brightness of a lamp now, 0 … 255 */
  lamp(key: string): number { return this.values.get(key) ?? 0; }
  allDark(): void { for (const [key, { out }] of this.outOf) if (!out.follows) this.put(key, 0); this.flush(); }
  private put(key: string, value: number): void {
    const o = this.outOf.get(key), v = Math.max(0, Math.min(255, Math.round(value)));
    if (!o || (this.values.get(key) ?? 0) === v) return;
    this.values.set(key, v);
    const due = this.due.get(o.board.address) ?? new Set();
    this.due.set(o.board.address, due.add(o.index));
  }
  private follow(key: string, v: number): void { for (const o of this.followers.get(key) ?? []) this.put(o.key, (o.follows!.when === 'opened' ? 65535 - v : v) >> 8); }
  flush(): void {
    for (const [address, due] of this.due) {
      const s = this.status.get(address)!, b = this.at.get(address)!;
      if (s.state !== 'ok' || !s.port || !due.size) continue;
      const list = [...due].filter(i => this.outOf.get(b.outs[i]!)?.out.follows?.by !== 'board').flatMap(i => [i, this.values.get(b.outs[i]!) ?? 0]);
      due.clear();
      for (let i = 0; i < list.length; i += 48) this.send(s.port, encode(address, 'O', list.slice(i, i + 48)));
    }
  }
}
