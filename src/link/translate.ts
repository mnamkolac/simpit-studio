// Applies a profile: positions, dials and encoders of the cockpit become what this aircraft in this sim wants, and the sim's
// values become lamps. Knows no sim by name.
import type { LampWay, Profile, Way } from '../core/profile';
import type { Engine, Moves } from './engine';
import type { LinkDial, LinkMap, LinkNone, LinkSelector, LinkTurn } from './map';
import type { Sim } from './sim';

/** For a cockpit built for one aircraft, in the sim its signals come from */
export const sameProfile = (map: LinkMap): Profile => ({ format: 'simpit-profile', version: 1, id: `${map.cockpit}-same`, cockpit: map.cockpit, name: map.name, sim: map.sim, simName: '', same: true, map: [], out: [] });

export interface Said { at: number; signal: string; label: string; text: string }
/** Steps the sim until its own value matches */
interface Seek { l: { signal: string; label: string }; names: string[]; want: number; at: number; tries: number; tap?: string }
/** Steps a trim until its gauge matches the pointer; finds out by itself which way a step moves it */
interface Follow { name: string; gauge: string; want: number; at: number; went: number; from: number; way: number; wrong: number; still: number }
const scaled = ([a, b]: number[], part: number): number => { const v = a! + (b! - a!) * part; return Math.abs(b! - a!) > 1000 ? Math.round(v) : Math.round(v * 1e5) / 1e5; };
const isDead = (sim: Sim, name: string) => sim.unknown.has(name);

export class Translator implements Moves {
  /** Sends that wait for their turn, by what they are about: a later one replaces an earlier one in place */
  private out = new Map<string, () => boolean>();
  private seeks = new Map<string, Seek>();
  private follows = new Map<string, Follow>();
  private held = new Map<string, string>();
  private back: { at: number; run: () => void }[] = [];
  private values = new Map<string, number>();
  private lamps: { from: string; key: string; way: LampWay | null; max: number }[] = [];
  private now = 0;
  engine: Engine | null = null;

  constructor(map: LinkMap, readonly profile: Profile, private sim: Sim, private lamp: (key: string, value: number) => void, private said: (s: Said) => void = () => {}) {
    const need = new Set<string>();
    for (const o of map.outs) {
      if (o.follows) continue;
      for (const l of profile.out) if (l.to === o.signal) this.lamps.push({ from: l.from, key: o.key, way: l, max: o.max });
      if (profile.same && !profile.out.some(l => l.to === o.signal)) this.lamps.push({ from: o.signal, key: o.key, way: null, max: o.max });
    }
    for (const l of this.lamps) need.add(l.from);
    for (const s of map.selectors) { if (this.direct(s.signal) && s.seek) { need.add(s.signal); if (s.alternate) need.add(s.alternate); } for (const w of this.ways(s.signal)) if (w.seek && w.to) need.add(w.to); }
    for (const d of map.dials) if (d.readback && this.direct(d.signal)) need.add(d.readback);
    for (const t of map.turns) for (const w of this.ways(t.signal)) if (w.step && w.to) need.add(w.to);
    sim.watch([...need]);
  }
  private ways(signal: string): Way[] { return this.profile.map.filter(w => w.from === signal); }
  private direct(signal: string): boolean { return !!this.profile.same && !this.profile.map.some(w => w.from === signal); }
  private send(about: string, l: { signal: string; label: string }, text: string, run: () => boolean): void {
    this.out.set(about, () => { const ok = run(); if (ok) this.said({ at: this.now, signal: l.signal, label: l.label, text }); return ok; });
  }

  // ---------------------------------------------------------------- the cockpit moved
  position(s: LinkSelector, value: number): void {
    if (this.direct(s.signal)) {
      if (s.seek) this.seeks.set(s.signal, { l: s, names: s.alternate ? [s.signal, s.alternate] : [s.signal], want: value, at: 0, tries: 0 });
      else this.send(s.signal, s, `${s.signal} ${value}`, () => this.sim.set(s.signal, value));
    }
    this.ways(s.signal).forEach((w, i) => {
      const about = `${s.signal}/${i}`, v = w.values ? w.values[value] : w.scale && scaled(w.scale, value / s.max);
      if (w.to && v !== null && v !== undefined) {
        const { to } = w;
        if (w.seek) this.seeks.set(about, { l: s, names: [to], want: v, at: 0, tries: 0, ...(w.acts?.[value] ? { tap: w.acts[value]! } : {}) });
        else this.send(about, s, `${to} ${v}`, () => this.sim.set(to, v));
      }
      if (w.acts && !w.seek) this.act(about, s, w.acts, value);
    });
  }
  /** With a position that has no command, a command is held down as long as the switch stays on it; if every position has one, they are taps. */
  private act(about: string, l: LinkSelector, acts: (string | null)[], value: number): void {
    const name = acts[value] ?? null, old = this.held.get(about);
    if (old && old !== name) { this.held.delete(about); this.send(about, l, `${old} released`, () => this.sim.press(old, false)); }
    if (!name || old === name) return;
    if (acts.some(a => !a)) { this.held.set(about, name); this.send(about, l, `${name} pressed`, () => this.sim.press(name, true)); }
    else this.send(about, l, name, () => this.sim.press(name));
  }
  dial(d: LinkDial, value: number): void {
    if (this.direct(d.signal)) {
      if (d.readback && this.sim.pretends) this.send(d.signal, d, `${d.signal} until ${d.readback} shows ${value}`, () => true);
      else if (d.readback) { const f = this.follows.get(d.signal); if (f) { f.want = value; f.still = Math.min(f.still, 39); } else this.follows.set(d.signal, { name: d.signal, gauge: d.readback, want: value, at: 0, went: 0, from: 0, way: 1, wrong: 0, still: 0 }); }
      else this.send(d.signal, d, `${d.signal} ${value}`, () => this.sim.set(d.signal, value));
    }
    this.ways(d.signal).forEach((w, i) => {
      if (!w.to || !w.scale) return;
      const { to } = w, whole = scaled(w.scale, value / 65535);
      this.send(`${d.signal}/${i}`, d, `${to} ${whole}`, () => this.sim.set(to, whole));
    });
  }
  /** Detents that couldn't be sent yet add up */
  private steps = new Map<string, number>();
  private count(about: string, l: LinkTurn, detents: number, one: (up: boolean) => { text: string; run: () => boolean }): void {
    this.steps.set(about, Math.max(-50, Math.min(50, (this.steps.get(about) ?? 0) + detents)));
    this.send(about, l, one(detents > 0).text, () => {
      const left = this.steps.get(about)!;
      if (!left) return true;
      if (!one(left > 0).run()) return false;
      this.steps.set(about, left - Math.sign(left));
      return Math.abs(left) === 1;
    });
  }
  turn(t: LinkTurn, detents: number): void {
    if (this.direct(t.signal)) this.count(t.signal, t, detents, up => { const arg = up ? t.inc : t.dec, by = Number(arg); return { text: `${t.signal} ${arg}`, run: () => (Number.isFinite(by) ? this.sim.step(t.signal, by) : this.sim.step(t.signal, up ? 1 : -1, true)) }; });
    this.ways(t.signal).forEach((w, i) => {
      const about = `${t.signal}/${i}`, { to } = w;
      if (w.acts) this.count(about, t, detents, up => { const name = w.acts![up ? 1 : 0]; return { text: name ?? '', run: () => !name || this.sim.press(name) }; });
      else if (to && w.nudge) this.count(about, t, detents, up => { const [down, high, rest] = w.nudge as [number, number, number], v = up ? high : down; return { text: `${to} ${v}`, run: () => { if (this.back.length > 20 || !this.sim.set(to, v)) return false; this.back.push({ at: this.now + 80, run: () => this.out.set(`${about} rest`, () => this.sim.set(to, rest)) }); return true; } }; });
      else if (to && w.step !== undefined) this.count(about, t, detents, up => { const by = (up ? 1 : -1) * (w.step || 1); return { text: `${to} ${w.step ? (by > 0 ? '+' : '') + by : up ? 'INC' : 'DEC'}`, run: () => this.sim.step(to, by, !w.step) }; });
    });
  }
  none(n: LinkNone, pressed: boolean): void {
    const l = { signal: n.signal, label: n.label };
    if (this.direct(n.signal)) this.send(n.signal, l, `${n.signal} ${pressed ? 1 : 0}`, () => this.sim.set(n.signal, pressed ? 1 : 0));
    this.ways(n.signal).forEach((w, i) => { const v = w.values?.[pressed ? 1 : 0]; if (w.to && v !== null && v !== undefined) this.send(`${n.signal}/${i}`, l, `${w.to} ${v}`, () => this.sim.set(w.to!, v)); });
  }

  // ---------------------------------------------------------------- the sim moved
  value(name: string, v: number): void {
    this.values.set(name, v);
    for (const l of this.lamps) if (l.from === name) this.lamp(l.key, this.brightness(l, v));
  }
  lampsAgain(): void { for (const [name, v] of this.values) this.value(name, v); }
  private brightness({ from, way, max }: Translator['lamps'][number], v: number): number {
    if (way?.on) return v >= way.on[0]! && v <= way.on[1]! ? 255 : 0;
    const [dark, full] = way?.scale ?? [0, this.sim.max(from) ?? max];
    return Math.max(0, Math.min(1, (v - dark!) / ((full! - dark!) || 1))) * 255;
  }

  // ---------------------------------------------------------------- time
  /** `room`: how many messages the sim may get now. What doesn't fit keeps its place, so a guard goes before its switch. */
  tick(now: number, room = 8): void {
    this.now = now;
    this.back = this.back.filter(b => { if (b.at > now) return true; b.run(); return false; });
    if (this.sim.state !== 'flying') return;
    for (const [about, run] of [...this.out]) {
      if (room-- <= 0) break;
      if (!run()) break;
      if (this.out.get(about) === run) this.out.delete(about);
    }
    for (const s of this.seeks.values()) this.seek(s, now);
    for (const f of this.follows.values()) this.follow(f, now);
  }
  private seek(s: Seek, now: number): void {
    if (this.sim.pretends) { if (s.tries !== -1) this.said({ at: now, signal: s.l.signal, label: s.l.label, text: `${s.tap ?? s.names[0]} until it is ${s.want}` }); s.tries = -1; return; }
    const have = this.values.get(s.names[0]!);
    if (have === undefined) return;
    if (have === s.want) { s.tries = 0; return; }
    // not there yet: a step every 250 ms, and after 20 in vain only every 5 s
    if (now - s.at < (s.tries < 20 ? 250 : 5000)) return;
    const name = s.names[Math.floor(s.tries / 3) % s.names.length]!;
    if (isDead(this.sim, name) || !(s.tap ? this.sim.press(s.tap) : this.sim.step(name, have < s.want ? 1 : -1, true))) return;
    s.at = now;
    if (s.tries < 20) this.said({ at: now, signal: s.l.signal, label: s.l.label, text: s.tap ?? `${name} ${have < s.want ? 'INC' : 'DEC'}` });
    if (++s.tries === 26) s.tries = 20;
  }
  private follow(f: Follow, now: number): void {
    const gauge = this.values.get(f.gauge);
    if (gauge === undefined || now - f.at < (f.still < 40 ? 150 : 2000)) return;
    if (f.went) { // what did the last step do?
      const moved = gauge - f.from;
      if (Math.abs(moved) < 64) f.still = Math.min(40, f.still + 1);
      else { f.still = 0; if (moved > 0 === f.went > 0) f.wrong = 0; else if (++f.wrong === 2) { f.way = -f.way; f.wrong = 0; } }
      f.went = 0;
    }
    const off = f.want - gauge;
    if (Math.abs(off) < 512) { f.still = 0; return; }
    const up = Math.sign(off);
    if (!this.sim.step(f.name, Math.round(Math.min(Math.abs(off) / 2, 6400)) * up * f.way)) return;
    Object.assign(f, { at: now, from: gauge, went: up });
  }
  /** The sim starts: everything again */
  start(): void { this.values.clear(); this.held.clear(); this.steps.clear(); this.out.clear(); for (const s of this.seeks.values()) s.tries = 0; this.engine?.all(); }
  /** Lets go of everything it holds, before another profile takes over */
  stop(): void { for (const name of this.held.values()) this.sim.press(name, false); this.held.clear(); }
  get waiting(): number { return this.out.size; }
}
