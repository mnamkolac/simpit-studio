// Board designer: a short description of a board -> a complete board pack, so placement, drawings, firmware and sheets
// treat an own board like any other. Pure, and free of any controller by name: pins and buses come from the base pack.
import type { BoardDesign } from '../generated/board-design';
import type { BoardPack } from '../generated/board-pack';

export type { BoardDesign };
export type Expander = BoardDesign['expanders'][number];
export type PinJob = NonNullable<BoardDesign['pins']>[string];
export type Link = BoardDesign['link'];
type Pin = BoardPack['pins'][number];
type Rows = Extract<BoardPack['diagram'], { kind: 'blocks' }>['blocks'][number]['rows'];

export const MAX_EXPANDERS = 8;
export const PER_PLUG = 7; // one port of the chip: bits 0-6, and pin 1 of the plug is the common
/** MCP23017 pins (28-pin DIP and SOIC): port B is 1-8, port A 21-28 */
export const chipPin = (bit: string): number => Number(bit[3]) + (bit[2] === 'B' ? 1 : 21);
/** Address pins A0, A1, A2: true = to 5 V */
export const strapping = (address: string): boolean[] => [1, 2, 4].map(b => !!(Number(address) & b));
const CAPS: Record<Exclude<PinJob, 'off'>, Pin['caps']> = { sw: ['sw', 'swp'], an: ['an'], enc: ['enc'], led: ['led'], lamp: ['pwm', 'lamp'] };

const OUTPUTS: string[] = ['led', 'pwm', 'lamp'];

/** Pins the buses of this design take away, with what is on them */
export function busPins(d: BoardDesign, base: BoardPack): Map<string, string> {
  const { i2c, rs485 } = base.design!, out = new Map<string, string>();
  if (d.expanders.length) { out.set(i2c[0]!, 'SDA to the expanders'); out.set(i2c[1]!, 'SCL to the expanders'); }
  if (d.link === 'rs485' && rs485) { out.set(rs485[0]!, 'TX to the transceiver (DI)'); out.set(rs485[1]!, 'RX from the transceiver (RO)'); out.set(rs485[2]!, 'transceiver DE + /RE'); }
  return out;
}
/** Jobs a controller pin can be given */
export const jobsOf = (p: Pin, base: BoardPack, link: Link): PinJob[] => (['sw', 'an', 'enc', 'led', 'lamp'] as const).filter(j =>
  !(link === 'joystick' && OUTPUTS.includes(j)) && (j === 'enc' ? !!base.pairs?.some(x => x.includes(p.id)) : CAPS[j].every(c => p.caps.includes(c))));

const port = (iodir: 'in' | 'out') => (iodir === 'in' ? '0x7F' : '0x00');

export function designBoard(d: BoardDesign, base: BoardPack): BoardPack {
  const bus = busPins(d, base), v24 = d.volts === '24 V', low = d.closedReads === 0;
  const pins: Pin[] = [], leds: Pin[] = [], plugs: { title: string; sub: string; rows: Rows }[] = [];
  const common = low ? 'GND common' : `+${d.volts} common`, commonText = v24 ? '+24 V common' : common;
  let sw = 0;
  const talks = d.link !== 'joystick'; // a game controller hears nothing from the sim, so it has no outputs
  const led = (chip: string, bit: string) => { if (!talks) return; const n = leds.length + 1; leds.push({ id: `L${n}`, group: 'led', text: `LED ${n} · ${chip} ${bit}`, short: `OUT${n}`, caps: ['led'], wire: '5 V on/off, series resistor on the board', at: { on: 'chip', chip, bit } }); };
  d.expanders.forEach((x, i) => {
    const chip = `U${i + 1}`;
    for (const [side, mode] of [['A', x.a], ['B', x.b]] as const) {
      if (mode === 'out') { for (let b = 0; b < 8; b++) led(chip, `GP${side}${b}`); continue; }
      const plug = `J${plugs.length + 1}`, rows: Rows = [{ fixed: '1', text: commonText }], from = sw + 1;
      for (let b = 0; b < PER_PLUG; b++) {
        const id = `${plug}.${b + 2}`, bit = `GP${side}${b}`;
        sw++;
        pins.push({ id, group: 'plug', text: `SW${sw} · ${chip} ${bit}`, short: `SW${sw}`, caps: v24 ? ['sw'] : ['sw', 'swp'], at: { on: 'chip', chip, bit } });
        rows.push({ pin: id });
      }
      plugs.push({ title: `Plug ${plug} · switches ${from}–${sw}`, sub: `8-way, pin 1 ${commonText}`, rows });
      led(chip, `GP${side}7`);
    }
  });

  const jobs = d.pins ?? {}, free = base.pins.filter(p => !bus.has(p.id) && jobs[p.id] !== 'off');
  const mcu: Pin[] = free.map(p => { const j = jobs[p.id]; return j && j !== 'off' ? { ...p, caps: CAPS[j] } : p; })
    .map(p => (talks ? p : { ...p, caps: p.caps.filter(c => !OUTPUTS.includes(c)) as Pin['caps'] })).filter(p => p.caps.length);
  // An encoder needs both pins free for it. Pins set to encoder pair up with each other only.
  const pairs = (base.pairs ?? []).filter(x => x.every(p => mcu.some(m => m.id === p)) && (x.every(p => jobs[p] === 'enc') || x.every(p => !jobs[p])));
  const row = (p: string) => (bus.has(p) ? { fixed: p, text: bus.get(p)! } : mcu.some(m => m.id === p) ? { pin: p } : { fixed: p, text: 'not used' });
  const drawn: Rows = base.diagram.kind === 'two-sided' ? [...base.diagram.left, ...base.diagram.right].flatMap(r => ('pin' in r ? [r.pin] : [])).sort((a, b) => order(base, a) - order(base, b)).map(row)
    : base.pins.map(p => row(p.id));
  for (const [p, text] of bus) if (!base.pins.some(x => x.id === p)) drawn.unshift({ fixed: p, text });
  const blocks = [...plugs, ...(leds.length ? [{ title: 'LED outputs', sub: 'on/off, one GND for all', rows: [...leds.map(l => ({ pin: l.id })), { fixed: 'GND', text: '' }] }] : []),
    ...split(drawn, 18).map((rows, i) => ({ title: `${base.short} pins${i ? ` (${i + 1})` : ''}`, sub: '5 V', rows }))];

  const native = !!base.links?.usbHid, free485 = native || !!base.design!.usbFree; // USB stays free on the bus
  const links = d.link === 'joystick' ? { usbHid: true } : d.link === 'usb' ? { usbSerial: true, ...(native ? { usbHid: true } : {}) }
    : { ...(free485 ? { usbSerial: true } : {}), rs485: { txEnable: base.design!.rs485![2]! } };
  const n = d.expanders.length, mask = (x: Expander): [string, string] => [port(x.a), port(x.b)];
  const input = v24 ? 'Plug pin 1 is the +24 V common. Each input needs an optocoupler: 24 V must never reach the expander.' : low ? 'Plug pin 1 is GND; a closed switch pulls its input down. 5 V only.' : 'Plug pin 1 is +5 V; each input needs its own pull-down resistor (10 kΩ) on the board.';
  return {
    format: 'simpit-board-pack', version: 1, id: d.id, order: d.order ?? 0, label: d.name, short: d.name, role: 'main',
    desc: `${d.name}, built around a ${base.short}`, volts: d.volts, link: { rs485: 'RS-485', usb: base.link ?? 'USB', joystick: 'USB: game controller only' }[d.link],
    note: [`Own design: ${base.short} with ${n || 'no'} expander${n === 1 ? '' : 's'}.`, n ? input : '', base.groups[0]!.hints?.swp ? `${base.short} pins are 5 V.` : ''].filter(Boolean).join(' '),
    ...(d.about ? { about: `**${d.name}:** ${d.about}` } : {}),
    targets: base.design!.links[d.link] as BoardPack['targets'], ...(base.mcu ? { mcu: base.mcu } : {}), links,
    ...(n ? { chips: d.expanders.map((x, i) => ({ id: `U${i + 1}`, type: 'mcp23017' as const, address: x.address, iodir: mask(x), pullups: low ? mask(x) : ['0x00', '0x00'] as [string, string], closedReads: d.closedReads })) } : {}),
    ...(d.link === 'rs485' && free485 ? { usbNote: 'Disconnect the board from the RS-485 bus and its 5 V before the USB cable goes in.', mainNote: 'Main board: USB feeds it, so leave the 5 V wire of the bus off this board.' } : d.link === 'rs485' ? { usbNote: 'Take the RS-485 transceiver off RX (pin 0) while uploading: it shares that pin with USB.' } : {}),
    runs: ['^J\\d+\\.\\d+$', ...(base.runs ?? [])],
    groups: [...(plugs.length ? [{ id: 'plug', name: 'Switch inputs', collapse: true, ...(v24 ? { switchText: '24 V switch' } : {}) }] : []), ...(leds.length ? [{ id: 'led', name: 'LED outputs', collapse: true }] : []),
      ...base.groups.filter(g => mcu.some(p => p.group === g.id))],
    pins: [...pins, ...leds, ...mcu] as BoardPack['pins'], pairs, diagram: { kind: 'blocks', blocks },
  };
}
const order = (base: BoardPack, id: string) => base.pins.findIndex(p => p.id === id);
const split = <T>(list: T[], n: number): T[][] => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

// ------------------------------------------------------------------ changing a design
/** Adds expanders at the next free address, or takes the last ones away. */
export function resize(d: BoardDesign, n: number): BoardDesign {
  const list: Expander[] = d.expanders.slice(0, n);
  for (let a = 0x20; list.length < Math.min(n, MAX_EXPANDERS); a++) { const address = `0x${a.toString(16)}`; if (!list.some(x => x.address === address)) list.push({ address, a: 'in', b: 'in' }); }
  return { ...d, expanders: list as BoardDesign['expanders'] };
}
/** After another controller or link: drops what the new one can't do. */
export function fitBase(d: BoardDesign, base: BoardPack): BoardDesign {
  const links = Object.keys(base.design!.links) as Link[], link = links.includes(d.link) ? d.link : links.includes('usb') ? 'usb' : links[0]!;
  const next = { ...d, base: base.id, link }, bus = busPins(next, base);
  const pins = Object.fromEntries(Object.entries(d.pins ?? {}).filter(([p, j]) => { const pin = base.pins.find(x => x.id === p); return pin && !bus.has(p) && (j === 'off' || jobsOf(pin, base, link).includes(j)); }));
  return { ...next, pins };
}
export const newDesign = (base: BoardPack): BoardDesign =>
  fitBase({ format: 'simpit-board-design', version: 1, id: 'new', name: `My ${base.short} board`, base: base.id, link: 'usb', volts: '5 V', closedReads: 0, expanders: [] }, base);

/** Mistakes the app can see in a design before anything is ordered */
export function designProblems(d: BoardDesign, base: BoardPack): string[] {
  const out: string[] = [], seen = new Set<string>(), lone = (id: string) => d.pins?.[id] === 'enc' && !base.pairs?.some(p => p.includes(id) && p.every(x => d.pins?.[x] === 'enc'));
  for (const [i, x] of d.expanders.entries()) { if (seen.has(x.address)) out.push(`U${i + 1} has the same address as another expander (${x.address}).`); seen.add(x.address); }
  const alone = base.pins.filter(p => lone(p.id)).map(p => p.id);
  if (alone.length) out.push(`An encoder needs two neighbouring pins: ${alone.join(', ')} ${alone.length === 1 ? 'is' : 'are'} alone.`);
  if (d.link === 'joystick' && d.expanders.some(x => x.a === 'out' || x.b === 'out')) out.push('A joystick gets nothing back from the sim, so its LED outputs stay dark. Set those ports to inputs.');
  if (d.volts === '24 V' && d.expanders.length && d.closedReads === 1) out.push('24 V inputs through the usual optocouplers read 0 when closed, not 1.');
  return out;
}

// ------------------------------------------------------------------ connections and parts
export interface Net { chip: string; pin: number; name: string; to: string }
/** Every pin of every expander and where it goes, for the schematic. `i2c`: controller pins for SDA and SCL */
export function chipNets(pack: BoardPack, i2c: string[]): Net[] {
  return (pack.chips ?? []).flatMap(c => {
    const net = (pin: number, name: string, to: string): Net => ({ chip: c.id, pin, name, to }), at = (bit: string) => pack.pins.find(p => p.at.on === 'chip' && p.at.chip === c.id && p.at.bit === bit);
    const bits = ['A', 'B'].flatMap(s => Array.from({ length: 8 }, (_, i) => `GP${s}${i}`));
    return [...bits.map(b => net(chipPin(b), b, at(b) ? `${at(b)!.id} (${at(b)!.short})` : 'not used')),
      net(9, 'VDD', '5 V'), net(10, 'VSS', 'GND'), net(12, 'SCL', i2c[1]!), net(13, 'SDA', i2c[0]!), ...strapping(c.address ?? '0x20').map((x, i) => net(15 + i, `A${i}`, x ? '5 V' : 'GND')),
      net(18, '/RESET', '5 V'), net(19, 'INTB', 'not used'), net(20, 'INTA', 'not used')].sort((a, b) => a.pin - b.pin);
  });
}
export interface Part { part: string; count: number; note: string }
/** What goes on the board, as a start for the schematic. */
export function partsOf(d: BoardDesign, base: BoardPack): Part[] {
  const n = d.expanders.length, inputs = d.expanders.reduce((s, x) => s + (x.a === 'in' ? 7 : 0) + (x.b === 'in' ? 7 : 0), 0), plugs = inputs / PER_PLUG, leds = 16 * n - inputs, v24 = d.volts === '24 V';
  const list: Part[] = [{ part: base.label.replace(/ · .*/, ''), count: 1, note: 'controller' }];
  if (n) list.push(
    { part: 'MCP23017', count: n, note: `I/O expander; ${d.expanders.map((x, i) => `U${i + 1} ${x.address}`).join(', ')}` },
    { part: '100 nF capacitor', count: n, note: 'one at each expander, 5 V to GND' },
    { part: 'Resistor 4.7 kΩ', count: 2, note: 'pull-ups on SDA and SCL, one pair for the whole bus' });
  if (plugs) list.push({ part: '8-way plug', count: plugs, note: 'pin 1 common, pins 2–8 switches' });
  if (inputs && v24) list.push({ part: 'Optocoupler channel + series resistor', count: inputs, note: 'one per 24 V input; the resistor sets the wetting current' });
  if (inputs && !v24 && d.closedReads === 0) list.push({ part: 'Resistor 1 kΩ (optional)', count: inputs, note: 'pull-up for more wetting current, about 5 mA; the chip\'s own is about 0.05 mA' });
  if (inputs && !v24 && d.closedReads === 1) list.push({ part: 'Resistor 10 kΩ', count: inputs, note: 'pull-down, one per input' });
  if (leds) list.push({ part: 'Resistor 330 Ω', count: leds, note: 'one per LED output' });
  if (d.link === 'rs485') list.push({ part: 'RS-485 transceiver, 5 V', count: 1, note: 'such as MAX485; 120 Ω across A and B on the first and last board only' });
  const lamps = Object.values(d.pins ?? {}).filter(j => j === 'lamp').length;
  if (lamps) list.push({ part: 'Logic-level MOSFET', count: lamps, note: 'one per light channel' });
  return list;
}
