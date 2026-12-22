// Tries an aircraft pack on the running sim: sends every position of every switch, reads back whether it moved, and puts it back.
// Numbers nobody could prove are asked about: only the builder sees where the switch stands in the cockpit.
import type { AircraftPack, Contact, Control } from '../generated/aircraft-pack';
import type { Sim } from './sim';

export interface Hands {
  wait(ms: number): Promise<void>;
  say(text: string): void;
  /** null: skipped */
  ask(text: string): Promise<boolean | null>;
}
export interface Care {
  /** Never moved, with the reason */
  skip: Record<string, string>;
  /** Not moved, but its number is read: where it stands with the aircraft on the ground */
  stands: Record<string, string>;
}
export type Verdict = 'ok' | 'look' | 'bad' | 'skipped' | 'answer';
export interface Finding { signal: string; control: string; label: string; panel: string; verdict: Verdict; text: string }
type Logic = NonNullable<Control['logic']>[number];

/** What came from the sim: the last value of each name, and all since it was last asked */
export class Heard {
  readonly values = new Map<string, number>();
  private since = new Map<string, Set<number>>();
  value(name: string, v: number): void { this.values.set(name, v); this.since.get(name)?.add(v); }
  ask(name: string): Set<number> { const s = new Set<number>(); this.since.set(name, s); return s; }
}

const LOOK_MS = 50, PATIENCE = 1500, FAR = 65535;
const numbersOf = (contacts: Contact[], keys: string[]): (number | null)[] => keys.map(k => contacts.find(c => c.key === k)?.value ?? null);

export async function check(pack: AircraftPack, sim: Sim, heard: Heard, hands: Hands, care: Care): Promise<Finding[]> {
  const found: Finding[] = [], done = new Set<string>(), panels = new Map(pack.panels.map(p => [p.id, p.name]));
  const have = (n: string) => heard.values.get(n);
  /** Sends and waits until the sim shows it. A spring may take it back at once, so having seen it is enough. */
  async function until(name: string, send: () => void, there: (v: number) => boolean): Promise<boolean> {
    for (let tries = 0; tries < 2; tries++) {
      const seen = heard.ask(name);
      send();
      for (let t = 0; t < PATIENCE; t += LOOK_MS) {
        await hands.wait(LOOK_MS);
        if (there(have(name)!) || [...seen].some(there)) return true;
      }
    }
    return false;
  }
  const put = (name: string, v: number, near = 0) => until(name, () => sim.set(name, v), x => Math.abs(x - v) <= near);
  async function stepTo(name: string, v: number): Promise<boolean> {
    for (let n = 0; n < 12 && have(name) !== v; n++) { const was = have(name)!; if (!await until(name, () => sim.step(name, was < v ? 1 : -1, true), x => x !== was)) return false; }
    return have(name) === v;
  }

  /** null: fine */
  async function positions(l: Extract<Logic, { mode: 'position' }>, contacts: Contact[], first: number): Promise<{ verdict: Verdict; text: string } | null> {
    const max = pack.signals[l.signal]?.write?.setMax ?? pack.signals[l.signal]?.read?.max ?? 1, known = numbersOf(contacts, l.contacts), rest = l.noContact === 'hold' ? undefined : l.noContact.value;
    const all = [...new Set([...known, ...(rest === undefined ? [] : [rest])].flatMap(v => (v === null ? [0, max] : [v])))], go = l.send === 'step-until' ? (v: number) => stepTo(l.signal, v) : (v: number) => put(l.signal, v);
    const missed: number[] = [];
    for (const v of [...all.filter(x => x !== first), ...all.filter(x => x === first)]) if (!await go(v)) missed.push(v);
    if (!missed.length) return null;
    const name = (v: number) => { const c = contacts.find(x => l.contacts.includes(x.key) && x.value === v)?.text ?? pack.signals[l.signal]?.read?.positions?.[v]; return c ? `${v} (${c})` : `${v}`; };
    // A button that latches comes out only when another one is pressed
    if (missed.length === 1 && missed[0] === rest && all.length > 1) return { verdict: 'look', text: `goes in, but doesn't come back to ${name(missed[0]!)} by itself` };
    return { verdict: 'bad', text: `doesn't go to ${missed.map(name).join(', ')}; it stands at ${have(l.signal)}` };
  }
  async function one(l: Logic, contacts: Contact[], first: number): Promise<{ verdict: Verdict; text: string } | null> {
    const n = l.signal;
    if (l.mode === 'position') return positions(l, contacts, first);
    if (l.mode === 'press-when-none') return await put(n, 1) ? (await put(n, 0), null) : { verdict: 'bad', text: 'can\'t be pressed' };
    if (l.mode === 'analog') {
      const missed: number[] = [];
      for (const v of [FAR / 4, FAR * 3 / 4].map(Math.round)) if (!await put(n, v, FAR * 0.03)) missed.push(v);
      return missed.length ? { verdict: 'bad', text: `doesn't follow: asked for ${missed.map(v => `${Math.round(v / FAR * 100)} %`).join(' and ')}, it stands at ${Math.round(have(n)! / FAR * 100)} %` } : null;
    }
    if (l.mode === 'encoder') {
      const turn = (arg: string) => { const by = Number(arg); if (Number.isFinite(by)) sim.step(n, by); else sim.step(n, arg === 'INC' ? 1 : -1, true); }, was = have(n)!;
      const up = await until(n, () => turn(l.inc), v => v !== was), then = have(n)!, down = await until(n, () => turn(l.dec), v => v !== then);
      return up || down ? null : { verdict: 'look', text: 'the sim shows no movement: turn it once and look at the cockpit' };
    }
    if (l.mode === 'follow') {
      const was = have(l.readback);
      if (was === undefined) return { verdict: 'bad', text: `its gauge ${l.readback} says nothing` };
      let steps = 0, moved = false;
      while (!moved && steps < 6) { steps++; moved = await until(l.readback, () => sim.step(n, 3200), v => Math.abs(v - was) > 64); }
      for (let i = 0; i < steps; i++) { sim.step(n, -3200); await hands.wait(150); }
      return moved ? null : { verdict: 'bad', text: `steps don't move its gauge ${l.readback}` };
    }
    return null;
  }

  // A button that resets twenty breakers speaks for twenty switches: each is tried with its own control
  const owner = new Map<string, Control>();
  for (const c of pack.controls) for (const l of c.logic ?? []) { const o = owner.get(l.signal); if (!o || c.logic!.length < o.logic!.length) owner.set(l.signal, c); }
  for (const c of pack.controls) {
    const contacts = c.contacts ?? [], back: [string, number][] = [];
    const add = (signal: string, verdict: Verdict, text: string) => { found.push({ signal, control: c.id, label: c.label, panel: panels.get(c.panel) ?? '', verdict, text }); if (verdict === 'bad' || verdict === 'look') hands.say(`  ${verdict === 'bad' ? '✗' : '?'} ${c.label} (${signal}): ${text}`); };
    for (const l of c.logic ?? []) {
      if (l.mode === 'output' || done.has(l.signal) || owner.get(l.signal) !== c) continue;
      done.add(l.signal);
      const first = have(l.signal), stands = care.stands[l.signal], names = pack.signals[l.signal]?.read?.positions;
      if (sim.unknown.has(l.signal)) { add(l.signal, 'bad', 'the sim has no control with this name'); continue; }
      if (first === undefined) { add(l.signal, 'bad', 'the sim says nothing about it'); continue; }
      if (stands !== undefined) {
        const want = names?.indexOf(stands) ?? -1;
        if (want < 0) add(l.signal, 'answer', `${stands} is ${first}, so the other position is ${first ? 0 : 1}`);
        else add(l.signal, want === first ? 'ok' : 'bad', want === first ? `${stands} is ${first}, as in the pack (only read, not moved)` : `${stands} is ${first} in the sim, but ${want} in the pack`);
        continue;
      }
      if (care.skip[l.signal]) { add(l.signal, 'skipped', care.skip[l.signal]!); continue; }
      const r = await one(l, contacts, first);
      add(l.signal, r?.verdict ?? 'ok', r?.text ?? 'moves');
      // A guard stays open for the switch below it
      if (l.mode === 'position' && (c.logic ?? []).some(o => o !== l && o.mode === 'position')) { const open = numbersOf(contacts, l.contacts)[0]; if (typeof open === 'number' && first !== open) await put(l.signal, open); back.unshift([l.signal, first]); }
      else if (l.mode !== 'encoder' && l.mode !== 'follow' && have(l.signal) !== first) await put(l.signal, first, l.mode === 'analog' ? FAR * 0.03 : 0);
    }
    for (const [n, v] of back) if (have(n) !== v) await put(n, v);
  }

  // ---------------------------------------------------------------- numbers only eyes can prove
  const asked = new Set<string>(), bad = new Set(found.filter(f => f.verdict === 'bad').map(f => f.signal));
  const open = pack.controls.flatMap(c => (c.logic ?? []).flatMap(l => (l.mode === 'position' ? l.contacts.map(k => ({ c, l, k: c.contacts!.find(x => x.key === k)! })) : [])))
    .filter(({ l, k }) => (k.value === null || k.value === undefined || k.valueSource === 'assumed') && !care.skip[l.signal] && care.stands[l.signal] === undefined && !bad.has(l.signal) && !asked.has(l.signal) && !!asked.add(l.signal));
  if (open.length) hands.say(`\nNow ${open.length} question${open.length > 1 ? 's' : ''}: look at the switch in the cockpit, then answer.`);
  for (const { c, l, k } of open) {
    const first = have(l.signal)!, v = k.value ?? 1, text = k.text.replace(/ \(.*\)$/, ''), before: [string, number][] = [];
    for (const g of c.logic ?? []) { if (g === l) break; if (g.mode === 'position' && typeof numbersOf(c.contacts!, g.contacts)[0] === 'number') { before.unshift([g.signal, have(g.signal)!]); await put(g.signal, numbersOf(c.contacts!, g.contacts)[0]!); } }
    await put(l.signal, v);
    const yes = await hands.ask(`${panels.get(c.panel)}, "${c.label}": does it stand on "${text}" now?`);
    if (yes !== null) found.push({ signal: l.signal, control: c.id, label: c.label, panel: panels.get(c.panel) ?? '', verdict: 'answer', text: yes ? `"${text}" is ${v}` : `"${text}" is not ${v}${(pack.signals[l.signal]?.write?.setMax ?? 1) === 1 ? `, so it is ${v ? 0 : 1}` : ''}` });
    await put(l.signal, first);
    for (const [n, x] of before) await put(n, x);
  }
  return found;
}

export function report(pack: AircraftPack, aircraft: string, found: Finding[]): string {
  const of = (v: Verdict) => found.filter(f => f.verdict === v), list = (title: string, l: Finding[]) => (l.length ? `\n${title}\n${l.map(f => `  ${f.panel} · ${f.label} (${f.signal}): ${f.text}`).join('\n')}\n` : '');
  return `${pack.name}, flown as ${aircraft}\n${of('ok').length} of ${found.filter(f => f.verdict !== 'answer' && f.verdict !== 'skipped').length} switches and dials that were tried work.\n`
    + list('DOESN\'T WORK', of('bad')) + list('WORTH A LOOK', of('look')) + list('NUMBERS FOUND OUT', of('answer')) + list('LEFT ALONE ON PURPOSE: try these by hand', of('skipped'));
}
