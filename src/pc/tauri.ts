// The Windows app's side of the page: turns the commands of src-tauri into the pipes the PC link asks for.
// In a plain browser there is no such window, and windowsPc() says null.
import type { PcIo, PortInfo } from '../link/service';

type Handler = (message: unknown) => void;
export interface Core {
  invoke<T>(command: string, args?: Record<string, unknown> | Uint8Array, options?: { headers: Record<string, string> }): Promise<T>;
  Channel: new (on: Handler) => object;
}
/** Compiles sketches and sends them to a board */
export interface Workshop {
  ports(): Promise<PortInfo[]>;
  ready(): Promise<boolean>;
  setup(on: (line: string) => void): Promise<void>;
  /** With a port the sketch is sent to the board as well. Fails with the text of the compiler. */
  sketch(files: { path: string; text: string }[], fqbn: string, port: string | null, on: (line: string) => void): Promise<string>;
}

/** One message after the other, in the order they were given. Bytes of a stream that have to wait go together. */
function sender(core: Core, pipe: number, join: boolean) {
  const wait: { data: Uint8Array; to?: string }[] = [];
  let busy = false;
  const run = async () => {
    if (busy) return;
    busy = true;
    while (wait.length) {
      const list = join ? wait.splice(0) : wait.splice(0, 1), data = new Uint8Array(list.reduce((n, x) => n + x.data.length, 0)), to = list[0]!.to;
      let at = 0;
      for (const x of list) { data.set(x.data, at); at += x.data.length; }
      try { await core.invoke('send', data, { headers: { pipe: String(pipe), ...(to ? { to } : {}) } }); } catch { /* the pipe is gone: its close message tells the rest */ }
    }
    busy = false;
  };
  return (data: Uint8Array, to?: string) => { wait.push(to ? { data, to } : { data }); void run(); };
}

export function pcOver(core: Core): { io: PcIo; workshop: Workshop } {
  void core.invoke('close_all').catch(() => {});
  async function open<M>(command: string, args: Record<string, unknown>, join: boolean, take: (m: M) => void, close: () => void) {
    let over = false;
    const on = new core.Channel(m => { if (over) return; if (m === null) { over = true; close(); } else take(m as M); });
    const pipe = await core.invoke<number>(command, { ...args, on });
    return { send: sender(core, pipe, join), close: () => { over = true; void core.invoke('close', { id: pipe }).catch(() => {}); } };
  }
  const bytes = (on: (d: Uint8Array) => void) => (m: ArrayBuffer) => on(new Uint8Array(m));
  const ports = () => core.invoke<{ name: string; about: string; usb: string | null }[]>('ports').then(l => l.map(({ usb, ...p }): PortInfo => (usb ? { ...p, usb } : p)));
  const io: PcIo = {
    ports,
    serial: (name, baud, on) => open('serial_open', { name, baud }, true, bytes(on.data), on.close),
    stream: (address, on) => open('stream_open', { address }, true, bytes(on.data), on.close),
    async udp({ port, group }, on) { const p = await open('udp_open', { port, group: group ?? null }, false, bytes(on), () => {}); return { send: (data, host, to) => p.send(data, `${host}:${to}`), close: p.close }; },
    async socket(url, on) { const p = await open<string>('socket_open', { url }, false, on.text, on.close), utf8 = new TextEncoder(); return { send: t => p.send(utf8.encode(t)), close: p.close }; },
    json: url => core.invoke('json', { url }),
    text: name => core.invoke('list', { name }),
  };
  const lines = (on: (line: string) => void) => new core.Channel(m => on(String(m)));
  return { io, workshop: { ports, ready: () => core.invoke('tools_ready'), setup: on => core.invoke('tools_setup', { on: lines(on) }), sketch: (files, fqbn, port, on) => core.invoke('sketch', { files: files.map(({ path, text }) => ({ path, text })), fqbn, port, on: lines(on) }) } };
}
export const windowsPc = () => { const core = (globalThis as { __TAURI__?: { core: Core } }).__TAURI__?.core; return core ? pcOver(core) : null; };
