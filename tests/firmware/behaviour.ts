// What every board must do, whatever is wired to it. The expectations come from the aircraft pack, not from the sketch.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Position, Task } from '../../src/core/jobs';
import type { ProjectJob } from '../../src/core/jobs';
import type { Built } from '../../src/targets/types';
import { random } from '../packs';
import { compile } from './arduino';
import { stickOf } from './joystick';
import { type Message, Rig } from './rig';

const SETTLE = 220; // debounce, then up to two dozen messages, one per turn on the bus
const isPosition = (t: Task): t is Task & { logic: Position } => t.logic.mode === 'position';

export function behaves(set: string, name: string, from: { boards: Built[]; project: ProjectJob }) {
  const built = from.boards.find(b => b.job.name === name)!, { job } = built;
  const tasks = (mode: Task['logic']['mode']) => job.tasks.filter(t => t.logic.mode === mode);
  const positions = job.tasks.filter(isPosition), direct = positions.filter(t => t.logic.send !== 'step-until');
  // One contact with several things to say, and buttons that say nothing when released
  const silent = (t: (typeof direct)[number]) => t.logic.noContact === 'hold' && t.logic.contacts.length === 1;
  const many = direct.filter(t => t.wired.length === 1 && (silent(t) || direct.some(o => o !== t && o.wired.some(w => w.need.key === t.wired[0]!.need.key)))), loud = direct.filter(t => !silent(t));
  const gated = direct.filter(t => t.logic.noContact !== 'hold' && t.logic.noContact.onlyFrom), quick = direct.filter(t => !gated.includes(t) && !many.includes(t));
  const steppers = positions.filter(t => t.logic.send === 'step-until'), none = tasks('press-when-none');
  const values = (list: Message[]) => Object.fromEntries(list.map(m => [m.name, m.arg]));
  let rig: Rig;
  const read = (list: Message[], signal: string) => list.filter(m => m.name === signal).map(m => m.arg);

  describe(`${name} (${job.link}, ${job.boards.map(b => b.board.id).join(' + ')})`, () => {
    beforeAll(async () => {
      expect(built.problems.filter(p => p.level === 'error')).toEqual([]);
      const c = await compile(set, built.files, built.files[0]!.path, job.main.board.pack.mcu!.fqbn!, job.link === 'usb' && job.main.board.pack.mcu!.chip === 'ATmega32U4');
      expect(c.ok, c.output).toBe(true);
      rig = new Rig(c.hex, job, from.project, c.usb, stickOf(built.files[0]!.text));
      for (const t of tasks('analog')) rig.pot(t.wired[0]!.need.key, 0.25);
    });

    it('tells the sim every position once a mission runs', () => {
      rig.run(400);
      rig.startSim();
      rig.run(1500);
      rig.news();
      rig.run(2200); // 3 s after the first export data
      const got = rig.news(), want = new Set([...loud, ...none, ...tasks('analog')].map(t => t.logic.signal));
      for (const t of loud) expect(read(got, t.logic.signal), t.label).toEqual([String(t.rest)]);
      // in the pack's order, so a guard opens before the switch under it moves
      expect(got.map(m => m.name).filter(n => loud.some(t => t.logic.signal === n))).toEqual(loud.map(t => t.logic.signal));
      for (const t of none) expect(read(got, t.logic.signal), t.label).toEqual(['1']);
      for (const t of tasks('analog')) expect(Math.abs(Number(read(got, t.logic.signal).at(-1)) - 16384), t.label).toBeLessThan(700);
      const other = got.filter(m => !want.has(m.name) && !tasks('follow').some(t => t.logic.signal === m.name) && !steppers.some(t => t.logic.signal === m.name));
      expect(other).toEqual([]);
    });

    if (quick.length) it('sends the value of each contact, and the rest value when it opens', () => {
      const r = random(7), shut = new Map<Task, number>(quick.map(t => [t, -1])), seen = new Set<string>();
      const all = quick.flatMap(t => t.wired.map(w => w.need.key));
      rig.news();
      for (let round = 0; round < 12 || all.some(k => !seen.has(k)); round++) {
        const want: Record<string, string> = {};
        for (const t of quick) {
          const i = r.int(t.wired.length + 1) - 1, was = shut.get(t)!, value = (n: number) => (n < 0 ? t.rest! : t.wired[n]!.value!);
          if (was >= 0) rig.set(t.wired[was]!.need.key, false);
          if (i >= 0) { rig.set(t.wired[i]!.need.key, true); seen.add(t.wired[i]!.need.key); }
          shut.set(t, i);
          if (i !== was) want[t.logic.signal] = String(value(i));
        }
        rig.run(SETTLE);
        const got = rig.news().filter(m => quick.some(t => t.logic.signal === m.name));
        expect(values(got), `round ${round}`).toEqual(want);
        expect(got.length).toBe(Object.keys(want).length); // each once
      }
      for (const [t, i] of shut) if (i >= 0) rig.set(t.wired[i]!.need.key, false);
      rig.run(SETTLE);
      // a contact that bounces for 30 ms is no move
      rig.news();
      for (let n = 0; n < 5; n++) { for (const k of all) rig.set(k, n % 2 === 0); rig.run(6); }
      for (const k of all) rig.set(k, false);
      rig.run(SETTLE);
      expect(rig.news().filter(m => quick.some(t => t.logic.signal === m.name))).toEqual([]);
    });

    for (const key of new Set(many.map(t => t.wired[0]!.need.key))) it(`${key}: one short press says everything, every time`, () => {
      const mine = many.filter(t => t.wired[0]!.need.key === key);
      rig.news();
      for (let press = 0; press < 3; press++) {
        rig.set(key, true); rig.run(90); rig.set(key, false); // shorter than all of it takes to send
        rig.run(1200);
        const got = rig.news();
        for (const t of mine) expect(read(got, t.logic.signal), `${t.logic.signal}, press ${press + 1}`).toEqual([String(t.wired[0]!.value), ...(silent(t) ? [] : [String(t.rest)])]);
        expect(got.length).toBe(mine.length * (silent(mine[0]!) ? 1 : 2));
      }
    });

    for (const t of gated) it(`${t.label}: a gap between detents is not the rest position`, () => {
      const { onlyFrom, afterMs = 50 } = t.logic.noContact as Exclude<Position['noContact'], 'hold'>, signal = t.logic.signal;
      rig.news();
      for (const w of t.wired) { // through all detents, with a 300 ms gap before each
        rig.run(300);
        rig.set(w.need.key, true);
        rig.run(SETTLE);
        rig.set(w.need.key, false);
      }
      expect(read(rig.news(), signal)).toEqual(t.wired.map(w => String(w.value)));
      for (const w of [...t.wired].reverse()) {
        rig.set(w.need.key, true);
        rig.run(SETTLE);
        rig.set(w.need.key, false);
        rig.news();
        rig.run(afterMs + SETTLE);
        expect(read(rig.news(), signal), w.need.text).toEqual(onlyFrom!.includes(w.need.key) ? [String(t.rest)] : []);
      }
      // and back to rest, the way the lever goes
      rig.set(onlyFrom![0]!, true); rig.run(SETTLE); rig.set(onlyFrom![0]!, false); rig.run(afterMs + SETTLE);
    });

    for (const t of none) it(`${t.logic.signal} is pressed only while no channel is in`, () => {
      const [a, b] = t.wired.map(w => w.need.key) as [string, string], signal = t.logic.signal;
      rig.run(600); rig.news();
      rig.set(a, true); rig.run(SETTLE);
      expect(read(rig.news(), signal)).toEqual(['0']);
      rig.set(a, false); rig.run(120); rig.set(b, true); rig.run(600); // the pin bar opens both for a moment
      expect(read(rig.news(), signal)).toEqual([]);
      rig.set(b, false); rig.run(600);
      expect(read(rig.news(), signal)).toEqual(['1']);
    });

    if (tasks('analog').length) it('follows its pots, reaches both ends and stays quiet at rest', () => {
      const pots = tasks('analog');
      for (const [share, want] of [[1, 65535], [0, 0], [0.5, 32768]] as const) {
        for (const t of pots) rig.pot(t.wired[0]!.need.key, share);
        rig.run(700);
        const got = rig.news();
        for (const t of pots) expect(Math.abs(Number(read(got, t.logic.signal).at(-1)) - want), `${t.label} at ${share}`).toBeLessThan(want % 65535 ? 700 : 1);
      }
      // The smoothed value creeps up to the true one, so noise may set off one last correction of under 0.5 % at any
      // moment. A second one would be chatter. Measured over 5 s of rest: one at most, 0.6 s after the move at the latest.
      rig.run(1500);
      const late = rig.news();
      for (const t of pots) expect(read(late, t.logic.signal).length, `${t.label} at rest`).toBeLessThanOrEqual(1);
    });

    if (tasks('encoder').length) it('sends one step per detent, both ways', () => {
      for (const t of tasks('encoder')) {
        const l = t.logic as Extract<Task['logic'], { mode: 'encoder' }>, key = t.wired[0]!.need.key;
        rig.news();
        rig.turn(key, 3); rig.run(60);
        expect(read(rig.news(), l.signal), t.label).toEqual([l.inc, l.inc, l.inc]);
        rig.turn(key, -2); rig.run(60);
        expect(read(rig.news(), l.signal), t.label).toEqual([l.dec, l.dec]);
      }
    });

    const trims = tasks('follow').map(t => t.logic as Extract<Task['logic'], { mode: 'follow' }>);
    if (trims.length) it('steps each trim until its gauge matches the pointer, whichever way the gauge moves', () => {
      const gauge = new Map(trims.map(l => [l.signal, 32768]));
      const show = () => { for (const l of trims) rig.dcs(l.readback, gauge.get(l.signal)!); };
      show();
      rig.run(100);
      trims.forEach((l, i) => rig.pot(l.contact, [0.9, 0.2, 0.7][i % 3]!));
      rig.onMessage = (name, arg) => {
        const i = trims.findIndex(l => l.signal === name);
        if (i < 0) return;
        const way = i % 2 ? -1 : 1; // every other gauge runs against its steps
        gauge.set(name, Math.max(0, Math.min(65535, gauge.get(name)! + way * Number(arg))));
        show();
      };
      const off = (l: (typeof trims)[number], i: number) => Math.abs(gauge.get(l.signal)! - [0.9, 0.2, 0.7][i % 3]! * 65535);
      rig.until(() => trims.every((l, i) => off(l, i) < 600), 6000);
      rig.run(600);
      trims.forEach((l, i) => expect(off(l, i), l.signal).toBeLessThan(900));
      rig.news();
      rig.run(600);
      expect(rig.news().filter(m => gauge.has(m.name))).toEqual([]); // it stops there
      rig.onMessage = null;
    });

    for (const t of steppers) it(`${t.label}: steps until the sim shows the position`, () => {
      const { signal, alternate } = t.logic, names = [signal, ...(alternate ? [alternate] : [])], max = Math.max(t.rest!, ...t.wired.map(w => w.value!));
      let at = 0;
      const show = () => rig.dcs(signal, at);
      show(); rig.run(100);
      // As DCS seems to split it: the first name moves between the lower positions, the second between the upper ones
      const reach: Record<string, [number, number]> = alternate ? { [signal]: [0, 1], [alternate]: [1, max] } : { [signal]: [0, max] };
      rig.onMessage = (name, arg) => {
        if (!names.includes(name)) return;
        const [lo, hi] = reach[name]!;
        if (at >= lo && at <= hi) at = Math.max(lo, Math.min(hi, at + (arg === 'INC' ? 1 : -1)));
        show();
      };
      for (const w of [...t.wired, null, ...[...t.wired].reverse(), null]) {
        if (w) rig.set(w.need.key, true);
        rig.until(() => at === (w ? w.value : t.rest), 5000);
        rig.run(600); // and it must stay there
        expect(at, w?.need.text ?? 'rest').toBe(w ? w.value : t.rest);
        if (w) rig.set(w.need.key, false);
      }
      rig.onMessage = null;
    });

    const outputs = tasks('output');
    if (outputs.length) it('shows what the sim says on its lamps and meters', () => {
      for (const on of [true, false]) {
        for (const t of outputs) rig.dcs(t.logic.signal, on ? t.signal!.read!.max! : 0);
        rig.run(150);
        for (const t of outputs) { const v = rig.output(t.wired[0]!.need.key); on ? expect(v, t.label).toBeGreaterThan(0) : expect(v, t.label).toBe(0); }
      }
      const dimmed = outputs.filter(t => t.wired[0]!.need.type !== 'led' && t.signal!.read!.max === 65535);
      for (const t of dimmed) rig.dcs(t.logic.signal, 0x6000);
      rig.run(150);
      for (const t of dimmed) expect(rig.output(t.wired[0]!.need.key), t.label).toBe(0x60);
    });

    if (job.main.board.pack.chips?.length) it('keeps its state while an expander is gone, and sets it up again', () => {
      const w = quick.flatMap(t => t.wired.map(x => ({ t, x }))).find(({ x }) => x.board === job.main && x.pins[0]!.at.on === 'chip' && (x.pins[0]!.at as { chip: string }).chip === job.main.board.pack.chips![0]!.id)!;
      rig.run(SETTLE);
      rig.set(w.x.need.key, true); rig.run(SETTLE); rig.news();
      rig.unplug(0, true); rig.run(400);
      expect(rig.news().filter(m => quick.some(t => t.logic.signal === m.name))).toEqual([]);
      rig.unplug(0, false); rig.run(SETTLE);
      expect(rig.news().filter(m => quick.some(t => t.logic.signal === m.name))).toEqual([]);
      rig.set(w.x.need.key, false); rig.run(SETTLE);
      expect(read(rig.news(), w.t.logic.signal)).toEqual([String(w.t.rest)]);
    });

    it('sends everything again when the next mission starts, and behaves on the bus', () => {
      rig.stopSim(); rig.run(5400); rig.news();
      rig.startSim(); rig.traffic = 200; // a busy cockpit
      rig.run(3500);
      const got = values(rig.news());
      for (const t of loud) expect(got[t.logic.signal], t.label).toBe(String(t.rest));
      expect(rig.faults).toEqual([]);
    });
  });
}
