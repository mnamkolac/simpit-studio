// A whole cockpit with the universal firmware: every board simulated, the RS-485 bus between them, and on the other end of the
// USB cables the very code the PC program uses (src/link).
import type { BoardJob } from '../../src/core/jobs';
import { Boards } from '../../src/link/boards';
import { type LinkMap, type Role, ioOf, rolesOf } from '../../src/link/map';
import type { buildAll } from './reference';
import { compile } from './arduino';
import { stickOf } from './joystick';
import { Rig } from './rig';

const SLICE = 0.035; // ms: less than a byte on the bus, so no board gets ahead of a byte that is on its way
export class Bench {
  readonly rigs = new Map<string, Rig>();
  readonly turned = new Map<string, number>();
  /** Every report of a contact or dial, in order */
  readonly events: string[] = [];
  readonly map: LinkMap;
  readonly roles: Map<BoardJob, Role>;
  pc!: Boards;
  ms = 0;
  /** Bytes from the boards to the PC so far */
  traffic = 0;
  private hex = new Map<string, { hex: string; usb?: { configuration: number; lineState: number } }>();
  private constructor(readonly set: ReturnType<typeof buildAll>) {
    this.map = JSON.parse(set.shared.find(f => f.path === 'simpit-link.json')!.text);
    this.roles = rolesOf(set.project);
  }
  static async of(name: string, set: ReturnType<typeof buildAll>, cables = true): Promise<Bench> {
    const b = new Bench(set);
    b.cables = cables;
    await Promise.all(set.boards.map(async ({ job, files, problems }) => {
      if (!files.length) throw new Error(`${job.name}: ${problems.map(p => p.text).join(' ')}`);
      const mcu = job.main.board.pack.mcu!, c = await compile(name, files, files[0]!.path, mcu.fqbn!, mcu.chip === 'ATmega32U4' && b.roles.get(job) !== 'sub');
      if (!c.ok) throw new Error(c.output);
      b.hex.set(job.name, { hex: c.hex, ...(c.usb ? { usb: c.usb } : {}) });
    }));
    for (const { job } of set.boards) b.power(job.name);
    b.program();
    return b;
  }
  private job(name: string) { return this.set.boards.find(b => b.job.name === name)!.job; }
  /** Switches a board on, or off and on again. Switches and pots go back to open and the middle. */
  power(name: string): Rig {
    const job = this.job(name), c = this.hex.get(name)!, ino = this.set.boards.find(b => b.job === job)!.files[0]!.text, rig = new Rig(c.hex, job, this.set.project, c.usb, stickOf(ino), this.roles.get(job)!);
    rig.start = this.ms;
    this.off(name);
    for (const r of this.rigs.values()) if (this.roles.get(r.job) !== 'usb' && this.roles.get(job) !== 'usb') { r.peers.push(rig); rig.peers.push(r); }
    this.rigs.set(name, rig);
    rig.onPC = bytes => { this.traffic += bytes.length; if (this.cables) this.pc.receive(name, bytes); };
    return rig;
  }
  /** Out of the bus and off */
  off(name: string): void {
    const old = this.rigs.get(name);
    if (!old) return;
    for (const r of this.rigs.values()) { const i = r.peers.indexOf(old); if (i >= 0) r.peers.splice(i, 1); }
    old.peers.length = 0;
    this.rigs.delete(name);
  }
  /** Starts the PC program anew */
  program(): Boards {
    this.pc = new Boards(this.map, (port, bytes) => { if (this.cables) this.rigs.get(port)?.fromPC(bytes); }, {
      contact: (key, closed) => this.events.push(`${key} ${closed}`), dial: key => this.events.push(key), turn: (key, n) => this.turned.set(key, (this.turned.get(key) ?? 0) + n),
    });
    for (const { job } of this.set.boards) if (this.roles.get(job) !== 'sub') this.pc.open(job.name, this.ms);
    return this.pc;
  }
  /** false: the PC neither hears nor says anything */
  cables = true;
  run(ms: number): void {
    const rigs = [...this.rigs.values()], wired = rigs.some(r => r.peers.length), step = wired ? SLICE : 1;
    for (const end = this.ms + ms; this.ms < end - 1e-9; ) {
      const before = Math.floor(this.ms / 50);
      this.ms = Math.min(end, this.ms + step);
      for (const r of rigs) r.runUntil(this.ms);
      if (this.cables && Math.floor(this.ms / 50) !== before) this.pc.tick(this.ms);
    }
  }
  of(key: string): Rig { return [...this.rigs.values()].find(r => { const io = ioOf(r.job); return [io.inputs, io.dials, io.turns, io.outs].some(l => l.some(w => w.need.key === key)); })!; }
  get faults(): string[] { return [...this.rigs.values()].flatMap(r => r.faults.map(f => `${r.job.name}: ${f}`)); }
}
