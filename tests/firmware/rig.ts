// A test bench for one board: the real compiled firmware on a simulated ATmega32U4 or ATmega328P, with fake MCP23017
// expanders, pots and switches around it, and a stand-in for the PC (RS-485 master, serial port or USB joystick).
// Register and vector numbers: avr/iom32u4.h and iom328p.h of core 1.8.8. Pins: variants/leonardo and standard/pins_arduino.h.
import { AVRADC, AVRIOPort, AVRTWI, AVRTimer, AVRUSART, CPU, PinState, adcConfig, timer0Config, timer1Config, timer2Config, twiConfig, usart0Config } from 'avr8js';
import type { Need, Pin } from '../../src/core/model';
import { type BoardJob, type ProjectJob, type Wired, chipAddress } from '../../src/core/jobs';
import type { Role } from '../../src/link/map';
import { runTo } from './fast-avr';

const MHZ = 16;
const PORTS = { B: 0x23, C: 0x26, D: 0x29, E: 0x2c, F: 0x2f } as const;
type Port = keyof typeof PORTS;
type Pwm = [number, number, number];
interface Chip { ram: number; ports: Port[]; pins: Record<string, [Port, number]>; adc: Record<string, number>; pwm: Record<string, Pwm> }
const run = (port: Port, from: number, names: string[]) => Object.fromEntries(names.map((n, i): [string, [Port, number]] => [n, [port, from + i]]));
const U4: Chip = {
  ram: 2560, ports: ['B', 'C', 'D', 'E', 'F'],
  pins: {
    D0: ['D', 2], D1: ['D', 3], D2: ['D', 1], D3: ['D', 0], D4: ['D', 4], D5: ['C', 6], D6: ['D', 7], D7: ['E', 6], D8: ['B', 4], D9: ['B', 5], D10: ['B', 6], D11: ['B', 7], D12: ['D', 6], D13: ['C', 7],
    D14: ['B', 3], D15: ['B', 1], D16: ['B', 2], A0: ['F', 7], A1: ['F', 6], A2: ['F', 5], A3: ['F', 4], A4: ['F', 1], A5: ['F', 0],
  },
  adc: { A0: 7, A1: 6, A2: 5, A3: 4, A4: 1, A5: 0, D4: 8, D6: 10, D8: 11, D9: 12, D10: 13, D12: 9 },
  // compare register, then the control register and bit that hand the pin to the timer: OCR3A, OCR4D, OCR1A, OCR1B
  pwm: { D5: [0x98, 0x90, 0x80], D6: [0xd2, 0xc2, 0x08], D9: [0x88, 0x80, 0x80], D10: [0x8a, 0x80, 0x20] },
};
const M328: Chip = {
  ram: 2048, ports: ['B', 'C', 'D'],
  pins: { ...run('D', 0, ['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7']), ...run('B', 0, ['D8', 'D9', 'D10', 'D11', 'D12', 'D13']), ...run('C', 0, ['A0', 'A1', 'A2', 'A3', 'A4', 'A5']) },
  adc: Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`A${i}`, i])),
  // OCR2B, OCR0B, OCR0A, OCR1A, OCR1B, OCR2A
  pwm: { D3: [0xb4, 0xb0, 0x20], D5: [0x48, 0x44, 0x20], D6: [0x47, 0x44, 0x80], D9: [0x88, 0x80, 0x80], D10: [0x8a, 0x80, 0x20], D11: [0xb3, 0xb0, 0x80] },
};
const PLLCSR = 0x49, UENUM = 0xe9, UEINTX = 0xe8, UEDATX = 0xf1, UEBCLX = 0xf2, ADMUX = 0x7c, ADCSRB = 0x7b;
const FROM_PC = 2, TO_PC = 3, JOYSTICK = 4; // USB endpoints: serial port, then the first plug-in

class Expander {
  reg = new Uint8Array(0x16).fill(0xff, 0, 2);
  closed = 0; // one bit per contact, closed to ground
  present = true;
  private at = 0;
  constructor(readonly closedReads: 0 | 1, private noise: () => number) {}
  first(v: number) { this.at = v; }
  write(v: number) { this.reg[this.at === 0x12 ? 0x14 : this.at === 0x13 ? 0x15 : this.at] = v; this.at = (this.at + 1) % 0x16; }
  read(): number {
    const a = this.at, p = a & 1;
    this.at = (a + 1) % 0x16;
    if (a !== 0x12 && a !== 0x13) return this.reg[a]!;
    const inputs = this.reg[p]!, shut = (this.closed >> (8 * p)) & 0xff;
    // An open input without a pull-up floats: it reads anything. (A board where closed reads 1 must have its own pull-downs.)
    const open = this.closedReads === 0 ? this.reg[0x0c + p]! | (this.noise() & 0xff) : 0;
    const level = this.closedReads === 0 ? open & ~shut : shut;
    return (level & inputs) | (this.reg[0x14 + p]! & ~inputs);
  }
}

export interface Message { ms: number; name: string; arg: string }
/** What Windows sees: pressed button numbers, and axes from 0 to 65535 */
export interface Report { ms: number; buttons: number[]; axes: Record<string, number> }
export interface Stick { buttons: number; axes: string[] }

export class Rig {
  readonly cpu: CPU;
  readonly messages: Message[] = [];
  /** Things the firmware must never do, such as talking on the bus without being asked */
  readonly faults: string[] = [];
  readonly reports: Report[] = [];
  private readonly chip: Chip;
  private ports = {} as Record<Port, AVRIOPort>;
  private chips = new Map<number, Expander>();
  private levels: number[] = Array(14).fill(0.5);
  private toBoard: number[] = [];
  private line = '';
  private seed = 1;
  private answered = false;
  /** What the sim exports: address -> 16-bit value */
  private values = new Map<number, number>();
  private frame = 0;
  private simOn = false;
  /** Bytes of unrelated export data per frame, as in a busy cockpit */
  traffic = 40;
  /** ADC noise, in counts */
  jitter = 1;

  constructor(hex: string, readonly job: BoardJob, readonly project: ProjectJob, usb?: { configuration: number; lineState: number }, private stick?: Stick, private role?: Role) {
    const small = job.main.board.pack.mcu!.chip === 'ATmega328P', chip = (this.chip = small ? M328 : U4);
    const prog = new Uint8Array(0x8000);
    for (const row of hex.split('\n').filter(l => l.startsWith(':') && l.slice(7, 9) === '00')) {
      const n = parseInt(row.slice(1, 3), 16), at = parseInt(row.slice(3, 7), 16);
      for (let i = 0; i < n; i++) prog[at + i] = parseInt(row.slice(9 + 2 * i, 11 + 2 * i), 16);
    }
    const cpu = (this.cpu = new CPU(new Uint16Array(prog.buffer), chip.ram));
    for (const p of chip.ports) this.ports[p] = new AVRIOPort(cpu, { PIN: PORTS[p], DDR: PORTS[p] + 1, PORT: PORTS[p] + 2, externalInterrupts: [] });
    for (const [p, b] of Object.values(chip.pins)) this.ports[p].setPin(b, true); // open contacts, pulled up
    if (small) for (const t of [timer0Config, timer1Config, timer2Config]) new AVRTimer(cpu, t);
    else {
      new AVRTimer(cpu, { ...timer0Config, compAInterrupt: 42, compBInterrupt: 44, ovfInterrupt: 46, compPortA: 0, compPortB: 0, externalClockPort: 0 });
      cpu.readHooks[PLLCSR] = () => cpu.data[PLLCSR]! | 1; // the USB clock is always locked
    }
    this.addADC();
    this.addExpanders();
    if (role && role !== 'usb') this.addWire();
    if (role === 'sub') { /* only the bus */ } else if (!role && job.link === 'rs485') this.addBus(); else if (small) this.addSerial(); else this.addUSB(usb!);
    this.every(33_333, () => this.simOn && this.sendFrame());
  }

  // ---------------------------------------------------------------- time
  get ms() { return this.cpu.cycles / (MHZ * 1000); }
  run(ms: number): void {
    const { cpu } = this, end = cpu.cycles + ms * 1000 * MHZ;
    runTo(cpu, end);
  }
  /** Several boards on one clock: when this one was switched on */
  start = 0;
  private get clock() { return this.cpu.cycles + this.start * MHZ * 1000; }
  /** Runs up to a time on that clock */
  runUntil(ms: number): void { runTo(this.cpu, (ms - this.start) * MHZ * 1000); }
  /** Runs until something is true, at most so long. */
  until(done: () => boolean, ms: number): void { for (let t = 0; t < ms && !done(); t += 20) this.run(20); }
  private after(us: number, f: () => void) { this.cpu.addClockEvent(f, Math.round(us * MHZ)); }
  private every(us: number, f: () => void) { const again = () => { f(); this.after(us, again); }; this.after(us, again); }
  private random = () => { this.seed = (Math.imul(this.seed, 1103515245) + 12345) & 0x7fffffff; return this.seed >> 8; };

  // ---------------------------------------------------------------- parts around the chip
  private addADC() {
    const adc = new AVRADC(this.cpu, this.chip === M328 ? adcConfig : { ...adcConfig, adcInterrupt: 58 });
    adc.onADCRead = () => {
      const mux = (this.cpu.data[ADMUX]! & 0x1f) | (this.cpu.data[ADCSRB]! & 0x20), ch = mux < 8 ? mux : this.chip === M328 ? -1 : mux >= 0x20 && mux < 0x26 ? mux - 0x20 + 8 : -1;
      if (ch < 0) this.faults.push(`analog reading of odd channel ${mux}`);
      const noise = this.jitter ? (this.random() % (2 * this.jitter + 1)) - this.jitter : 0;
      this.after(104, () => adc.completeADCRead(Math.max(0, Math.min(1023, Math.round((this.levels[ch] ?? 0) * 1023) + noise))));
    };
  }
  private addExpanders() {
    for (const b of this.job.boards) for (const c of b.board.pack.chips ?? [])
      this.chips.set(Number(chipAddress(this.project.cat, this.project.project, b, c.id)), new Expander(c.closedReads!, this.random));
    const twi = new AVRTWI(this.cpu, this.chip === M328 ? twiConfig : { ...twiConfig, twiInterrupt: 72 }, MHZ * 1e6);
    let chip: Expander | undefined, first = false;
    const byte = 90, on = () => chip?.present; // 9 bits at 100 kHz
    twi.eventHandler = {
      start: () => this.after(10, () => twi.completeStart()),
      stop: () => { chip = undefined; twi.completeStop(); },
      connectToSlave: (address, write) => { chip = this.chips.get(address); first = write; this.after(byte, () => twi.completeConnect(!!on())); },
      writeByte: v => { if (first) chip?.first(v); else chip?.write(v); first = false; this.after(byte, () => twi.completeWrite(!!on())); },
      readByte: () => { const v = on() ? chip!.read() : 0xff; this.after(byte, () => twi.completeRead(v)); },
    };
  }
  private usart() {
    const config = this.chip === M328 ? usart0Config : { rxCompleteInterrupt: 50, dataRegisterEmptyInterrupt: 52, txCompleteInterrupt: 54, UCSRA: 0xc8, UCSRB: 0xc9, UCSRC: 0xca, UBRRL: 0xcc, UBRRH: 0xcd, UDR: 0xce };
    return { usart: new AVRUSART(this.cpu, config, MHZ * 1e6), ...config };
  }
  /** A board with a USB-to-serial chip: 250000 baud both ways, no flow control, so a byte nobody fetched is lost */
  private addSerial() {
    const { usart, UCSRA } = this.usart();
    usart.onByteTransmit = v => this.heard([v]);
    this.after(100_000, () => this.every(40, () => {
      if (!this.toBoard.length) return;
      if (this.cpu.data[UCSRA]! & 0x80) this.faults.push(`lost a byte at ${this.ms.toFixed(1)} ms`);
      usart.writeByte(this.toBoard.shift()!, true);
    }));
  }
  /** The chip buffers two received bytes; the simulator only one, so the second waits here. */
  private receiver({ usart, UDR, UCSRA }: ReturnType<Rig['usart']>): (v: number) => void {
    const fifo: number[] = [], waiting = () => this.cpu.data[UCSRA]! & 0x80, readUDR = this.cpu.readHooks[UDR]!;
    this.cpu.readHooks[UDR] = a => { const v = readUDR(a); if (fifo.length) this.after(0, () => usart.writeByte(fifo.shift()!, true)); return v; };
    return v => {
      if (!waiting() && !fifo.length) usart.writeByte(v, true);
      else if (fifo.length < 2) fifo.push(v); // one in the buffer, one in the shift register
      else this.faults.push(`lost a byte at ${this.ms.toFixed(1)} ms`);
    };
  }
  private driver(): () => boolean { const [port, bit] = this.chip.pins[this.job.main.board.pack.links!.rs485!.txEnable]!; return () => this.ports[port].pinState(bit) === PinState.High; }
  /** The bus of the universal firmware: what one board says reaches all others 40 us later. */
  readonly peers: Rig[] = [];
  /** May change a byte on its way, as noise does */
  spoil: ((v: number) => number) | null = null;
  drives = () => false;
  private hears: (v: number) => void = () => {};
  private addWire() {
    const u = this.usart(), take = this.receiver(u);
    this.drives = this.driver();
    this.hears = v => { if (!this.drives()) take(v); };
    u.usart.onByteTransmit = v => {
      if (!this.drives()) return void this.faults.push(`speaks with its driver off at ${this.ms.toFixed(1)} ms`);
      const loud = this.peers.find(p => p.drives());
      if (loud) this.faults.push(`talks at the same time as ${loud.job.name} at ${this.ms.toFixed(2)} ms`);
      const at = this.clock + 40 * MHZ, heard = this.spoil ? this.spoil(v) : v;
      for (const p of this.peers) p.cpu.addClockEvent(() => p.hears(heard), Math.max(1, Math.round(at - p.clock)));
    };
  }
  /** Universal firmware: bytes for the PC, and from it */
  onPC: ((bytes: number[]) => void) | null = null;
  fromPC(bytes: ArrayLike<number>) { this.toBoard.push(...Array.from(bytes)); }
  /** The PC side of the library's RS-485 protocol: export data to everyone, then one board asked at a time. */
  private addBus() {
    const u = this.usart(), { usart } = u, driving = this.driver(), take = this.receiver(u);
    const BYTE = 40, OTHER = this.job.address === 99 ? 98 : 99;
    let answer: number[] | null = null, asked = 0, turn = 0;
    const send = (bytes: number[], then: () => void) => {
      if (!bytes.length) return then();
      this.after(BYTE, () => {
        take(bytes[0]!);
        send(bytes.slice(1), then);
      });
    };
    const next = () => {
      if (this.toBoard.length) {
        const data = this.toBoard.splice(0, 60);
        return send([0, 0, data.length, ...data, 0], () => this.after(20, next));
      }
      if (turn++ % 4 === 3) return send([OTHER, 0, 0, 3, 0, 65, 32, 10, 0x72], () => this.after(20, next)); // another board, which answers
      send([this.job.address, 0, 0], () => { const mine: number[] = (answer = []); asked = this.ms; this.after(1000, () => { if (answer === mine) check(); }); });
    };
    // The real master gives up after 1 ms and sends the zero itself. The board needs one quiet spell to find the beat.
    const check = () => { if (answer && !answer.length) { if (this.answered) this.faults.push(`no answer at ${asked.toFixed(1)} ms`); answer = null; send([0], () => this.after(20, next)); } };
    usart.onByteTransmit = v => {
      if (!driving()) return; // the driver is off: a delay byte, nobody hears it
      if (!answer) return void this.faults.push(`talked without being asked at ${this.ms.toFixed(1)} ms`);
      const a = answer;
      a.push(v);
      if (a.length !== (a[0] ? a[0] + 3 : 1)) return;
      this.after(BYTE + 15, () => {
        answer = null;
        this.answered = true;
        if (driving()) this.faults.push('keeps the bus after its answer');
        this.heard(a.slice(2, -1));
        this.after(20, next);
      });
    };
    this.after(20_000, next);
  }
  /** The serial port over USB, at the level of the chip's endpoint buffers. The addresses come from the compiled program. */
  private addUSB({ configuration, lineState }: { configuration: number; lineState: number }) {
    const { cpu } = this, ep = () => cpu.data[UENUM]! & 7;
    cpu.readHooks[UEINTX] = () => (ep() === TO_PC || ep() === JOYSTICK ? 0x31 : 0x6b);
    cpu.readHooks[UEBCLX] = () => (ep() === FROM_PC ? Math.min(64, this.toBoard.length) : 0);
    cpu.readHooks[UEDATX] = () => (ep() === FROM_PC ? this.toBoard.shift() ?? 0 : 0);
    let report: number[] = [];
    cpu.writeHooks[UEDATX] = v => { if (ep() === TO_PC) this.heard([v]); else if (ep() === JOYSTICK) report.push(v); };
    cpu.writeHooks[UEINTX] = () => { if (ep() === JOYSTICK && report.length) { this.reported(report); report = []; } };
    this.after(50_000, () => { cpu.data[configuration] = 1; cpu.data[lineState] = 1; }); // plugged in and opened
  }
  /** Report id, one bit per button, then two bytes per axis */
  private reported(bytes: number[]) {
    const { buttons, axes } = this.stick ?? { buttons: 0, axes: [] }, n = Math.ceil(buttons / 8);
    if (bytes.length !== 1 + n + 2 * axes.length) return void this.faults.push(`a report of ${bytes.length} bytes`);
    this.reports.push({
      ms: this.ms, buttons: Array.from({ length: buttons }, (_, i) => i + 1).filter(b => bytes[1 + ((b - 1) >> 3)]! >> ((b - 1) & 7) & 1),
      axes: Object.fromEntries(axes.map((a, i) => [a, bytes[1 + n + 2 * i]! | bytes[2 + n + 2 * i]! << 8])),
    });
  }
  private heard(bytes: number[]) {
    if (this.role) return void this.onPC?.(bytes);
    for (const ch of String.fromCharCode(...bytes)) {
      if (ch !== '\n') { this.line += ch; continue; }
      const [name, arg, ...more] = this.line.split(' ');
      if (!name || !arg || more.length) this.faults.push(`bad message "${this.line}"`);
      else { this.messages.push({ ms: this.ms, name, arg }); this.onMessage?.(name, arg); }
      this.line = '';
    }
  }

  // ---------------------------------------------------------------- the sim
  onMessage: ((name: string, arg: string) => void) | null = null;
  startSim() { this.simOn = true; }
  stopSim() { this.simOn = false; }
  /** Sets a value the sim exports, by its signal in the aircraft pack. */
  dcs(signal: string, value: number) {
    const n = this.project.cat.aircraft.pack.signals[signal]!.read!.native as unknown as { address: number; mask: number; shift: number };
    this.values.set(n.address, ((this.values.get(n.address) ?? 0) & ~n.mask) | ((value << n.shift) & n.mask));
  }
  private sendFrame() {
    if (this.toBoard.length > 2000) return void this.faults.push('the board falls behind the export data');
    // DCS-BIOS sends a frame in address order, and the library counts on that.
    const word = (v: number) => [v & 0xff, v >> 8], out = [0x55, 0x55, 0x55, 0x55];
    if (this.traffic) out.push(...word(0x1000), ...word(this.traffic & ~1), ...Array.from({ length: this.traffic & ~1 }, () => this.random() & 0x3f)); // never 0x55
    for (const [a, v] of [...this.values].sort((x, y) => x[0] - y[0])) out.push(...word(a), ...word(2), ...word(v));
    this.frame = (this.frame + 1) & 0xff;
    out.push(...word(0xfffe), ...word(2), this.frame === 0x55 ? 0x56 : this.frame, 0);
    this.toBoard.push(...out);
  }

  // ---------------------------------------------------------------- the builder's hands
  private wired(key: string): Wired {
    const w = [...this.job.tasks.flatMap(t => t.wired), ...this.job.asHid].find(x => x.need.key === key);
    if (!w) throw new Error(`${key} is not on ${this.job.name}`);
    return w;
  }
  private setPin(p: Pin, w: Wired, shut: boolean) {
    const { at } = p;
    if (at.on === 'chip') {
      const chip = this.expander(w, at.chip), bit = Number(at.bit[3]) + (at.bit[2] === 'B' ? 8 : 0);
      chip.closed = shut ? chip.closed | (1 << bit) : chip.closed & ~(1 << bit);
    } else if (at.on === 'mcu') { const [port, bit] = this.chip.pins[at.pin]!; this.ports[port].setPin(bit, !shut); }
  }
  private expander(w: Wired, id: string) { return this.chips.get(Number(chipAddress(this.project.cat, this.project.project, w.board, id)))!; }
  set(key: string, shut: boolean) { const w = this.wired(key); this.setPin(w.pins[0]!, w, shut); }
  /** 0…1, as a share of 5 V */
  pot(key: string, share: number) { const at = this.wired(key).pins[0]!.at as { pin: string }; this.levels[this.chip.adc[at.pin]!] = share; }
  /** Turns an encoder by whole detents of 4 signal changes, 1 ms apart: faster than a hand can */
  turn(key: string, detents: number, wait = (ms: number) => this.run(ms)) {
    const w = this.wired(key), at = w.pins[0]!.at;
    const [a, b] = (at.on === 'mcu-pair' ? [at.a, at.b] : w.pins.map(p => (p.at as { pin: string }).pin)).map(p => this.chip.pins[p!]!) as [[Port, number], [Port, number]];
    const steps = [[1, 0], [0, 0], [0, 1], [1, 1]] as const; // B falls first: "more" for the library's table
    for (let i = 0; i < Math.abs(detents) * 4; i++) {
      const [x, y] = steps[i % 4]!, [pa, pb] = detents > 0 ? [x, y] : [y, x];
      this.ports[a[0]].setPin(a[1], !!pa);
      this.ports[b[0]].setPin(b[1], !!pb);
      wait(1);
    }
  }
  /** The expander stops answering, or answers again after losing its settings */
  unplug(chip: number, gone: boolean) { const c = [...this.chips.values()][chip]!; c.present = !gone; if (!gone) c.reg.fill(0).fill(0xff, 0, 2); }
  /** What an output carries: 0/1 on an expander or pin, 0…255 on a dimmed one */
  output(key: string): number {
    const w = this.wired(key), { at } = w.pins[0]!;
    if (at.on === 'chip') { const bit = at.bit[2] === 'B' ? 1 : 0, c = this.expander(w, at.chip); return c.reg[bit]! & 0x80 ? -1 : c.reg[0x14 + bit]! >> 7; }
    const pin = (at as { pin: string }).pin, [port, bit] = this.chip.pins[pin]!, pwm = this.chip.pwm[pin], state = this.ports[port].pinState(bit);
    return pwm && this.cpu.data[pwm[1]]! & pwm[2] ? this.cpu.data[pwm[0]]! : state === PinState.High ? 255 : state === PinState.Low ? 0 : -1;
  }
  /** Messages since the last call */
  taken = 0;
  news(name?: string): Message[] { const list = this.messages.slice(this.taken); this.taken = this.messages.length; return name ? list.filter(m => m.name === name) : list; }
  needs(): Need[] { return this.job.tasks.flatMap(t => t.wired.map(w => w.need)); }
}
