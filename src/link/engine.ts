// From contacts to switch positions: what the direct sketches do on the board (firmware/simpit_io.h), done here on the PC.
// Pure: contacts and the time come from outside.
import type { LinkDial, LinkMap, LinkNone, LinkSelector, LinkTurn } from './map';

export interface Moves {
  position(s: LinkSelector, value: number): void;
  dial(d: LinkDial, value: number): void;
  turn(t: LinkTurn, detents: number): void;
  /** Pressed while none of its contacts is closed */
  none(n: LinkNone, pressed: boolean): void;
}
const NONE = -1;
/** `held`: number of the closed contact, NONE, or undefined while nothing is known */
interface State { seen?: number; since: number; held?: number }

export class Engine {
  private selectors: (State & { is: LinkSelector })[];
  private nones: (State & { is: LinkNone })[];
  private dials: Map<string, LinkDial>;
  private turns: Map<string, LinkTurn>;
  constructor(map: LinkMap, private contacts: ReadonlyMap<string, boolean>, private values: ReadonlyMap<string, number>, private on: Moves) {
    this.selectors = map.selectors.map(is => ({ is, since: 0 }));
    this.nones = map.nones.map(is => ({ is, since: 0 }));
    this.dials = new Map(map.dials.map(d => [d.key, d]));
    this.turns = new Map(map.turns.map(t => [t.key, t]));
  }
  /** Closed contact of a switch; undefined while a board with one of its contacts is silent */
  private closed(keys: string[]): number | undefined {
    if (keys.some(k => !this.contacts.has(k))) return undefined;
    return keys.findIndex(k => this.contacts.get(k)); // -1 is NONE
  }
  private settle(st: State, keys: string[], rest: { afterMs: number; from?: string[]; hold?: boolean }, now: number): boolean {
    const closed = this.closed(keys);
    if (closed === undefined) return false;
    if (closed !== st.seen) { st.seen = closed; st.since = now; }
    if (closed === st.held) return false;
    let wait = 50;
    if (closed === NONE) { // the rest position, or a gap between two detents
      if ((rest.hold && keys.length > 1) || (st.held !== undefined && st.held >= 0 && rest.from && !rest.from.includes(keys[st.held]!))) return false;
      wait = rest.afterMs;
    }
    if (now - st.since < wait) return false;
    st.held = closed;
    return true;
  }
  /** What a switch says now. A selector with `hold` keeps its last position, a button with it says its value at every press. null: its number isn't known, or nothing was heard of it yet. */
  valueOf(s: LinkSelector): number | null { const st = this.selectors.find(x => x.is === s); return st?.held === undefined ? null : st.held === NONE ? s.rest : s.contacts[st.held]!.value; }
  tick(now: number): void {
    for (const st of this.selectors) {
      const s = st.is, before = this.valueOf(s);
      if (!this.settle(st, s.contacts.map(c => c.key), { afterMs: s.afterMs, ...(s.onlyFrom ? { from: s.onlyFrom } : {}), ...(s.hold ? { hold: true } : {}) }, now)) continue;
      const value = this.valueOf(s);
      if (value !== null && value !== before) this.on.position(s, value);
    }
    for (const st of this.nones) {
      const before = st.held;
      if (this.settle(st, st.is.contacts, { afterMs: st.is.afterMs }, now) && (st.held === NONE) !== (before === NONE)) this.on.none(st.is, st.held === NONE);
    }
  }
  dial(key: string, value: number): void { const d = this.dials.get(key); if (d) this.on.dial(d, value); }
  turn(key: string, detents: number): void { const t = this.turns.get(key); if (t) this.on.turn(t, detents); }
  /** Says everything again, for a new mission */
  all(): void {
    for (const st of this.selectors) { const v = this.valueOf(st.is); if (v !== null) this.on.position(st.is, v); }
    for (const st of this.nones) if (st.held !== undefined) this.on.none(st.is, st.held === NONE);
    for (const [key, d] of this.dials) { const v = this.values.get(key); if (v !== undefined) this.on.dial(d, v); }
  }
}
