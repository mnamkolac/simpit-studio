// What the translator needs from a sim, and what a sim link needs from the PC. The links themselves: src/link/sims.

/** The PC's side: sockets and files. In the Windows app Rust does it, in the tests Node does. */
export interface Io {
  udp(o: { port: number; group?: string }, on: (data: Uint8Array) => void): Promise<Udp>;
  /** A named pipe (\\.\pipe\…) or host:port */
  stream(address: string, on: { data(d: Uint8Array): void; close(): void }): Promise<Stream>;
  socket(url: string, on: { text(t: string): void; close(): void }): Promise<Socket>;
  /** null: nobody answers, or not with 200 */
  json(url: string): Promise<{ status: number; body: unknown } | null>;
  /** A file of a sim's own list, such as "dcs-bios/P-51D.json"; null if it isn't there */
  text(name: string): Promise<string | null>;
}
export interface Udp { send(data: Uint8Array, host: string, port: number): void; close(): void }
export interface Stream { send(data: Uint8Array): void; close(): void }
export interface Socket { send(text: string): void; close(): void }

export type SimState = 'off' | 'waiting' | 'flying';
export interface SimEvents {
  /** State or aircraft changed */
  changed(): void;
  /** A flight has begun, or the sim is back after a pause: it needs to hear every switch */
  start(): void;
  value(name: string, value: number): void;
  /** For the log on the page */
  say(text: string): void;
}
export interface Sim {
  /** Nothing comes back from it: whatever takes steps is taken as done */
  readonly pretends?: boolean;
  readonly id: string;
  readonly name: string;
  state: SimState;
  /** What the sim calls the aircraft, null until it says so */
  aircraft: string | null;
  open(): Promise<void>;
  close(): void;
  /** Often, ten times a second or more */
  tick(now: number): void;
  /** Names the values the profile needs. Unknown names come back in `unknown`. */
  watch(names: string[]): void;
  readonly unknown: ReadonlySet<string>;
  /** Largest value, where the sim says so */
  max(name: string): number | undefined;
  /** false: not now, ask again later */
  set(name: string, value: number): boolean;
  /** Relative; 0 with a sign for plain INC and DEC */
  step(name: string, by: number, plain?: boolean): boolean;
  /** One short press, or press and hold until released */
  press(name: string, down?: boolean): boolean;
}
