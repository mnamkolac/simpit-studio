// The whole PC program without its window: finds the boards, listens to the sims, picks the profile, translates.
import type { Profile } from '../core/profile';
import { Boards } from './boards';
import { Engine } from './engine';
import type { LinkMap, LinkSelector } from './map';
import { LINK_BAUD } from './protocol';
import type { Io, Sim, SimEvents, Stream } from './sim';
import { DcsBios } from './sims/dcs';
import { Msfs } from './sims/msfs';
import { XPlane } from './sims/xplane';
import { type Said, Translator, sameProfile } from './translate';

/** `usb`: vendor id of a USB port, four hex digits */
export interface PortInfo { name: string; about: string; usb?: string }
export interface PcIo extends Io {
  ports(): Promise<PortInfo[]>;
  serial(name: string, baud: number, on: { data(d: Uint8Array): void; close(): void }): Promise<Stream>;
}
/** Arduino, SparkFun, WCH (CH340), FTDI, Silicon Labs. Other serial devices are left alone: opening a port can reset what hangs on it. */
export const BOARD_MAKERS = ['2341', '2a03', '1b4f', '1a86', '0403', '10c4'];
export interface SimMaker { id: string; make(io: Io, on: SimEvents): Sim }
export const SIMS: SimMaker[] = [{ id: 'dcs', make: (io, on) => new DcsBios(io, on) }, { id: 'xplane', make: (io, on) => new XPlane(io, on) }, { id: 'msfs', make: (io, on) => new Msfs(io, on) }];

const fits = (pattern: string, name: string): boolean => (pattern.endsWith('*') ? name.toLowerCase().startsWith(pattern.slice(0, -1).toLowerCase()) : name.toLowerCase() === pattern.toLowerCase());
/** The profile for an aircraft: one that names it, else one for any aircraft of this sim */
export function profileFor(profiles: Profile[], sim: string, aircraft: string | null): Profile | null {
  const mine = profiles.filter(p => p.sim === sim);
  return (aircraft && mine.find(p => p.match?.some(m => fits(m, aircraft)))) || mine.find(p => !p.match?.length) || null;
}
export interface Line { ms: number; text: string; from?: string }

export class Service {
  readonly boards: Boards;
  readonly engine: Engine;
  readonly sims: Sim[];
  profiles: Profile[];
  /** Time of the start */
  began = 0;
  /** The sim that is served now */
  active: Sim | null = null;
  translator: Translator | null = null;
  /** Chosen by hand, null = by the aircraft's name */
  choice: string | null = null;
  readonly log: Line[] = [];
  /** Ports that gave no answer, or that the builder excluded */
  readonly quiet = new Set<string>();
  readonly excluded = new Set<string>();
  private open = new Map<string, { stream: Stream | null; since: number }>();
  private now = 0;
  private lookAt = 0;
  private looking = false;
  private running = false;

  constructor(private io: PcIo, readonly map: LinkMap, profiles: Profile[], private on: { changed(): void } = { changed: () => {} }, sims: SimMaker[] = SIMS) {
    this.profiles = this.mine(profiles);
    this.boards = new Boards(map, (port, bytes) => this.open.get(port)?.stream?.send(bytes), {
      contact: () => this.on.changed(), dial: (k, v) => { this.engine.dial(k, v); this.on.changed(); }, turn: (k, n) => this.engine.turn(k, n), boards: () => this.on.changed(),
    });
    const to = (f: (t: Translator) => void) => { if (this.translator && this.active?.state === 'flying') f(this.translator); };
    this.engine = new Engine(map, this.boards.contacts, this.boards.dials, {
      position: (s: LinkSelector, v) => to(t => t.position(s, v)), dial: (d, v) => to(t => t.dial(d, v)), turn: (t, n) => to(x => x.turn(t, n)), none: (n, p) => to(t => t.none(n, p)),
    });
    this.sims = sims.map(s => s.make(io, this.events(s.id)));
  }
  private mine(profiles: Profile[]): Profile[] {
    const { cockpit, from, sim } = this.map, mine = profiles.filter(p => p.cockpit === cockpit || p.cockpit === from);
    return mine.some(p => p.same && p.sim === sim) || sim === 'simpit' ? mine : [...mine, sameProfile(this.map)];
  }
  /** Changed profiles: the one in use starts afresh, if it is among them */
  retune(profiles: Profile[]): void {
    const now = JSON.stringify(this.profile);
    this.profiles = this.mine(profiles);
    if (this.translator && JSON.stringify(this.profiles.find(p => p.id === this.profile!.id)) !== now) this.choose(this.choice);
  }
  private sim(id: string): Sim { return this.sims.find(s => s.id === id)!; }
  private events(id: string): SimEvents {
    return {
      changed: () => { this.pick(); this.on.changed(); },
      start: () => { this.pick(); if (this.active === this.sim(id)) { this.say(`${this.active.aircraft}: sending every switch.`, this.active.name); this.translator?.start(); } },
      value: (name, v) => { if (this.active?.id === id) this.translator?.value(name, v); },
      say: text => this.say(text, this.sim(id).name),
    };
  }
  say(text: string, from?: string): void { this.log.push({ ms: this.now, text, ...(from ? { from } : {}) }); if (this.log.length > 400) this.log.splice(0, 100); this.on.changed(); }

  // ---------------------------------------------------------------- which sim, which profile
  choose(id: string | null): void { this.choice = id; this.translator?.stop(); this.translator = null; this.pick(); if (this.active?.state === 'flying') (this.translator as Translator | null)?.start(); }
  get profile(): Profile | null { return this.translator?.profile ?? null; }
  private pick(): void {
    const sim = this.sims.find(s => s.state === 'flying') ?? null;
    if (sim !== this.active) { this.translator?.stop(); this.translator = null; this.active = sim; if (!sim) this.boards.allDark(); }
    if (!sim) return;
    const wanted = this.choice ? this.profiles.find(p => p.id === this.choice && p.sim === sim.id) ?? null : profileFor(this.profiles, sim.id, sim.aircraft);
    if (wanted?.id === this.translator?.profile.id) return;
    this.translator?.stop();
    this.boards.allDark();
    this.translator = wanted && new Translator(this.map, wanted, sim, (key, v) => { if (!this.lampsUntil) { this.boards.setOut(key, v); this.on.changed(); } }, s => this.said(s));
    if (this.translator) this.translator.engine = this.engine; else this.say(`No profile for ${sim.aircraft ?? 'this aircraft'} yet: nothing is sent.`, sim.name);
  }
  /** What went to the sim last, newest at the end */
  readonly sent: Said[] = [];
  private said(s: Said): void { this.sent.push(s); if (this.sent.length > 200) this.sent.splice(0, 50); this.on.changed(); }
  private lampsUntil = 0;
  /** Every lamp for three seconds, to check the wiring */
  lampTest(): void { this.lampsUntil = this.now + 3000; for (const o of this.map.outs) this.boards.setOut(o.key, 255); this.on.changed(); }

  // ---------------------------------------------------------------- running
  async start(): Promise<void> {
    this.running = true;
    for (const s of this.sims) await s.open().catch((e: unknown) => this.say(`${s.name}: ${e instanceof Error ? e.message : String(e)}`));
  }
  stop(): void {
    this.running = false;
    this.translator?.stop();
    this.boards.allDark();
    for (const s of this.sims) s.close();
    for (const [name, p] of this.open) { p.stream?.close(); this.boards.close(name); }
    this.open.clear();
    this.active = this.translator = null;
  }
  /** Fifty times a second or so */
  tick(now: number): void {
    this.now = now;
    this.began ||= now;
    if (!this.running) return;
    if (this.lampsUntil && now >= this.lampsUntil) { this.lampsUntil = 0; this.boards.allDark(); this.translator?.lampsAgain(); this.on.changed(); }
    if (now >= this.lookAt && !this.looking) { this.lookAt = now + 2000; this.looking = true; this.look().catch(() => {}).finally(() => { this.looking = false; }); }
    for (const [name, p] of this.open) if (p.stream && !this.boards.known(name) && now - p.since > 8000) { this.quiet.add(name); this.drop(name); this.say(`${name} gives no answer: no universal firmware there. Unplug it and plug it in again to retry.`); }
    this.boards.tick(now);
    this.engine.tick(now);
    for (const s of this.sims) s.tick(now);
    this.translator?.tick(now);
    this.boards.flush();
  }
  private drop(name: string): void { const p = this.open.get(name); this.open.delete(name); this.boards.close(name); p?.stream?.close(); }
  private async look(): Promise<void> {
    const ports = (await this.io.ports()).filter(p => p.usb && BOARD_MAKERS.includes(p.usb.toLowerCase())), there = new Set(ports.map(p => p.name));
    for (const q of [...this.quiet]) if (!there.has(q)) this.quiet.delete(q);
    for (const name of [...this.open.keys()]) if (!there.has(name)) this.drop(name);
    for (const { name } of ports) {
      if (this.open.has(name) || this.quiet.has(name) || this.excluded.has(name)) continue;
      const p: { stream: Stream | null; since: number } = { stream: null, since: this.now };
      this.open.set(name, p);
      try {
        p.stream = await this.io.serial(name, LINK_BAUD, { data: d => this.boards.receive(name, d), close: () => { if (this.open.get(name) === p) this.drop(name); } });
        if (this.open.get(name) !== p) { p.stream.close(); continue; }
        this.boards.open(name, this.now);
      } catch { this.open.delete(name); this.quiet.add(name); this.say(`${name} is in use by another program.`); }
    }
  }
}
