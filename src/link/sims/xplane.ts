// X-Plane 12 through its built-in web server (12.1.4 or newer): names are looked up once per aircraft, then everything goes
// over one WebSocket. Names in profiles: dref:sim/… or dref:sim/…[3], and cmd:sim/…
import type { Io, Sim, SimEvents, SimState, Socket } from '../sim';

const HOST = '127.0.0.1:8086', TITLE = 'sim/aircraft/view/acf_ui_name';
interface Ref { id: number; index?: number; whole: boolean }

export class XPlane implements Sim {
  readonly id = 'xplane';
  readonly name = 'X-Plane';
  state: SimState = 'off';
  aircraft: string | null = null;
  readonly unknown = new Set<string>();
  private socket: Socket | null = null;
  private busy = false;
  private tryAt = 0;
  private startAt = Infinity;
  private now = 0;
  private request = 0;
  private drefs = new Map<string, { id: number; value_type: string }>();
  private commands = new Map<string, number>();
  private names: string[] = [];
  private watched = new Map<number, { name: string; index?: number }[]>();
  private last = new Map<string, number>();
  private asked = new Map<number, string>();
  private told = '';
  constructor(private io: Io, private on: SimEvents, private host = HOST) {}

  async open(): Promise<void> { this.state = 'waiting'; this.tryAt = 0; this.on.changed(); }
  close(): void { this.state = 'off'; this.socket?.close(); this.socket = null; this.aircraft = null; }
  private once(text: string): void { if (this.told !== text) { this.told = text; this.on.say(text); } }

  private async connect(): Promise<void> {
    const about = await this.io.json(`http://${this.host}/api/capabilities`);
    if (!about) return; // not running
    if (about.status === 403) return this.once('X-Plane refuses connections: in Settings > Network, "Disable Incoming Traffic" must be off.');
    const versions = (about.body as { api?: { versions?: string[] } } | null)?.api?.versions ?? [];
    if (!versions.includes('v2')) return this.once('This needs X-Plane 12.1.4 or newer.');
    if (!(await this.lists())) return; // no flight loaded yet
    this.socket = await this.io.socket(`ws://${this.host}/api/v2`, { text: t => this.take(t), close: () => this.lost() });
    this.told = '';
    this.subscribe();
  }
  private async lists(): Promise<boolean> {
    const get = async <T>(what: string) => ((await this.io.json(`http://${this.host}/api/v2/${what}`))?.body as { data?: T[] } | undefined)?.data ?? [];
    const [d, c] = await Promise.all([get<{ id: number; name: string; value_type: string }>('datarefs'), get<{ id: number; name: string }>('commands?fields=id,name')]);
    if (!d.length || !c.length) return false;
    this.drefs = new Map(d.map(x => [x.name, x]));
    this.commands = new Map(c.map(x => [x.name, x.id]));
    return true;
  }
  private lost(): void {
    this.socket = null;
    if (this.state === 'off') return;
    this.state = 'waiting'; this.aircraft = null; this.startAt = Infinity; this.last.clear();
    this.on.changed();
  }
  private ref(name: string): Ref | null {
    const m = /^dref:([^[]+)(?:\[(\d+)\])?$/.exec(name), d = m && this.drefs.get(m[1]!);
    return d ? { id: d.id, whole: /^int/.test(d.value_type), ...(m![2] ? { index: +m![2] } : {}) } : null;
  }
  private ask(type: string, params: object, about: string): boolean {
    if (!this.socket) return false;
    this.request++;
    this.asked.set(this.request, about);
    if (this.asked.size > 500) this.asked.delete(this.asked.keys().next().value!);
    this.socket.send(JSON.stringify({ req_id: this.request, type, params }));
    return true;
  }
  private subscribe(): void {
    if (!this.socket) return;
    this.ask('dataref_unsubscribe_values', { datarefs: 'all' }, 'unsubscribe');
    this.watched.clear();
    this.unknown.clear();
    const list: { id: number; index?: number }[] = [], title = this.drefs.get(TITLE);
    if (title) list.push({ id: title.id });
    for (const name of this.names) {
      if (!name.startsWith('dref:')) continue;
      const r = this.ref(name);
      if (!r) { this.unknown.add(name); this.on.say(`X-Plane has no value called ${name.slice(5)} in this aircraft.`); continue; }
      const same = this.watched.get(r.id) ?? [];
      this.watched.set(r.id, [...same, { name, ...(r.index === undefined ? {} : { index: r.index }) }]);
      // of an array the whole is asked for: with single indices the answer comes in an order of its own
      if (!same.length) list.push({ id: r.id });
    }
    if (list.length) this.ask('dataref_subscribe_values', { datarefs: list }, 'the values for the lamps');
  }
  watch(names: string[]): void { this.names = names; this.last.clear(); this.subscribe(); }
  max(): number { return 1; }

  private take(text: string): void {
    const m = JSON.parse(text) as { type: string; success?: boolean; req_id?: number; error_message?: string; data?: Record<string, number | number[] | string> };
    if (m.type === 'result') { if (m.success === false) this.on.say(`X-Plane: ${this.asked.get(m.req_id!) ?? ''}: ${m.error_message ?? 'refused'}`); this.asked.delete(m.req_id!); return; }
    if (m.type !== 'dataref_update_values' || !m.data) return;
    const title = this.drefs.get(TITLE)?.id;
    for (const [key, v] of Object.entries(m.data)) {
      const id = Number(key);
      if (id === title) { this.titled(typeof v === 'string' ? new TextDecoder().decode(Uint8Array.from(atob(v), c => c.charCodeAt(0))).replace(/\0[\s\S]*$/, '').trim() : ''); continue; }
      for (const w of this.watched.get(id) ?? []) {
        const one = Array.isArray(v) ? v[w.index ?? 0] : v;
        if (typeof one !== 'number' || this.last.get(w.name) === one) continue;
        this.last.set(w.name, one);
        this.on.value(w.name, one);
      }
    }
  }
  private titled(name: string): void {
    if (!name || name === this.aircraft) return;
    const other = this.aircraft !== null;
    this.aircraft = name;
    this.startAt = this.now + 2000;
    // an aircraft brings values and commands of its own
    if (other) void this.lists().then(ok => { if (ok) this.subscribe(); });
    this.on.changed();
  }
  tick(now: number): void {
    this.now = now;
    if (this.state === 'off') return;
    if (!this.socket && !this.busy && now >= this.tryAt) { this.busy = true; this.tryAt = now + 3000; this.connect().catch(() => { this.socket = null; }).finally(() => { this.busy = false; }); }
    if (now >= this.startAt && this.socket) { this.startAt = Infinity; this.state = 'flying'; this.on.changed(); this.on.start(); }
  }
  private missing(name: string): boolean { if (!this.unknown.has(name)) { this.unknown.add(name); this.on.say(`X-Plane doesn't know ${name.replace(/^\w+:/, '')} in this aircraft.`); } return true; }
  set(name: string, value: number): boolean {
    if (!this.socket) return false;
    const r = this.ref(name);
    if (!r) return this.missing(name);
    this.last.set(name, value);
    return this.ask('dataref_set_values', { datarefs: [{ id: r.id, value: r.whole ? Math.round(value) : value, ...(r.index === undefined ? {} : { index: r.index }) }] }, name);
  }
  step(name: string, by: number): boolean { const v = this.last.get(name); return v === undefined ? !!this.ref(name) === false && this.missing(name) : this.set(name, v + by); }
  press(name: string, down?: boolean): boolean {
    if (!this.socket) return false;
    const id = this.commands.get(name.replace(/^cmd:/, ''));
    if (id === undefined) return this.missing(name);
    return this.ask('command_set_is_active', { commands: [{ id, is_active: down !== false, ...(down === undefined ? { duration: 0 } : {}) }] }, name);
  }
}
