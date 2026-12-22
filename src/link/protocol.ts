// The frames boards and PC exchange (docs/link-protocol.md). The other side is firmware/simpit_link.h.
export const PROTOCOL = 1, EVERYONE = 0, MAX_DATA = 48, LINK_BAUD = 250000;
const SYNC = 0xa5, ANSWER = 0x80, AROUND = 6;

export interface Frame { address: number; answer: boolean; control: number; type: string; data: number[] }

/** CRC-8 Dallas/Maxim, as avr-libc's _crc_ibutton_update */
export function crc(bytes: ArrayLike<number>, from = 0, to = bytes.length): number {
  let c = 0;
  for (let i = from; i < to; i++) { c ^= bytes[i]!; for (let b = 0; b < 8; b++) c = c & 1 ? (c >> 1) ^ 0x8c : c >> 1; }
  return c;
}
export function encode(address: number, type: string, data: number[] = [], control = 0xff): Uint8Array {
  if (data.length > MAX_DATA) throw new Error(`${data.length} bytes don't fit into a frame`);
  const out = Uint8Array.from([SYNC, data.length, address, control, type ? type.charCodeAt(0) : 0, ...data, 0]);
  out[out.length - 1] = crc(out, 1, out.length - 1);
  return out;
}
/** Finds the frames in a stream of bytes. What isn't a sound frame is skipped. */
export class Decoder {
  private got: number[] = [];
  /** Bytes that belonged to no frame, such as text from another sketch */
  skipped = 0;
  push(bytes: ArrayLike<number>): Frame[] {
    const out: Frame[] = [];
    for (let i = 0; i < bytes.length; i++) this.got.push(bytes[i]!);
    for (;;) {
      const at = this.got.indexOf(SYNC);
      if (at) { const n = at < 0 ? this.got.length : at; this.skipped += n; this.got.splice(0, n); }
      const g = this.got, size = AROUND + (g[1] ?? 0);
      if (g.length > 1 && g[1]! > MAX_DATA) { this.skipped++; g.shift(); continue; }
      if (g.length < AROUND || g.length < size) return out;
      if (crc(g, 1, size - 1) !== g[size - 1]) { this.skipped++; g.shift(); continue; } // look for the next start inside it
      out.push({ address: g[2]! & ~ANSWER, answer: !!(g[2]! & ANSWER), control: g[3]!, type: g[4] ? String.fromCharCode(g[4]!) : '', data: g.slice(5, size - 1) });
      g.splice(0, size);
    }
  }
}
export interface Hello { protocol: number; role: number; inputs: number; dials: number; turns: number; outs: number; number: number; name: string }
export const helloOf = (d: number[]): Hello => ({
  protocol: d[0]!, role: d[1]!, inputs: d[2]!, dials: d[3]!, turns: d[4]!, outs: d[5]!, number: (d[6]! | d[7]! << 8 | d[8]! << 16 | d[9]! << 24) >>> 0, name: String.fromCharCode(...d.slice(10)),
});
