// What every cockpit with the universal firmware must do, however its boards are linked.
import { beforeAll, describe, expect, it } from 'vitest';
import type { buildAll } from './reference';
import { Bench } from './bench';

export function reports(name: string, set: () => ReturnType<typeof buildAll>) {
  let b: Bench;
  const all = () => ({ inputs: b.map.boards.flatMap(x => x.inputs), dials: b.map.boards.flatMap(x => x.dials), turns: b.map.boards.flatMap(x => x.turns), outs: b.map.outs });
  /** Rounds of on and off, so that no two of n things do the same in all of them */
  const rounds = (n: number) => Array.from({ length: Math.ceil(Math.log2(n + 1)) }, (_, r) => (i: number) => !!((i + 1) >> r & 1));

  describe(`universal firmware: ${name}`, () => {
    beforeAll(async () => { b = await Bench.of(`run-link-${name.replace(/\W+/g, '-')}`, set()); b.run(700); });

    it('every board says hello and belongs to the map', () => {
      expect([...b.pc.status.values()].map(s => `${s.name} ${s.state}`)).toEqual(b.map.boards.map(x => `${x.name} ok`));
      for (const s of b.pc.status.values()) expect(s.hello!.name).toBe(s.name);
      expect(b.pc.strangers.size).toBe(0);
    });
    it('knows the state of every contact and dial from the start', () => {
      const { inputs, dials } = all();
      expect([...b.pc.contacts].filter(([, c]) => c)).toEqual([]);
      expect([...b.pc.contacts.keys()].sort()).toEqual([...inputs].sort());
      expect([...b.pc.dials.keys()].sort()).toEqual([...dials].sort());
    });
    it('reports every contact under its own name', () => {
      const { inputs } = all();
      for (const on of [...rounds(inputs.length), () => false]) {
        inputs.forEach((k, i) => b.of(k).set(k, on(i)));
        b.run(80);
        expect(inputs.filter(k => b.pc.contacts.get(k))).toEqual(inputs.filter((_, i) => on(i)));
      }
    });
    it('takes no notice of a contact that bounces', () => {
      const { inputs } = all(), n = b.events.length;
      for (let i = 0; i < 6; i++) { for (const k of inputs) b.of(k).set(k, i % 2 === 0); b.run(4); }
      b.run(80);
      expect(b.events.slice(n).filter(e => / /.test(e))).toEqual([]);
    });
    it('reports every dial, reaches both ends and is quiet while nothing moves', () => {
      const { dials } = all();
      if (!dials.length) return;
      for (const share of [(i: number) => (i + 1) / (dials.length + 1), () => 0, () => 1, () => 0.5]) {
        dials.forEach((k, i) => b.of(k).pot(k, share(i)));
        b.run(400);
        dials.forEach((k, i) => { const s = share(i), v = b.pc.dials.get(k)!; if (s === 0 || s === 1) expect(v, k).toBe(s * 65535); else expect(Math.abs(v - s * 65535), k).toBeLessThan(700); });
      }
      b.run(400); // the last crumbs of smoothing
      const n = b.events.length;
      b.run(600);
      expect(b.events.length).toBe(n);
    });
    it('counts every detent of every encoder, turned faster than a hand can', () => {
      for (const k of all().turns) for (const n of [7, -4]) {
        const before = b.turned.get(k) ?? 0;
        b.of(k).turn(k, n, ms => b.run(ms));
        b.run(120);
        expect((b.turned.get(k) ?? 0) - before, k).toBe(n);
      }
    });
    it('sets every lamp, and only that one', () => {
      const outs = all().outs.filter(o => !o.follows).map(o => o.key);
      const get = (k: string) => b.of(k).output(k);
      for (const on of [...rounds(outs.length), () => false]) {
        outs.forEach((k, i) => b.pc.setOut(k, on(i) ? 200 : 0));
        b.run(150);
        outs.forEach((k, i) => (on(i) ? expect(get(k), k).toBeGreaterThan(0) : expect(get(k), k).toBe(0)));
      }
    });
    it('lights follow their dial, also on another board', () => {
      for (const o of all().outs) {
        if (o.follows?.when !== 'dial') continue;
        for (const share of [0.25, 1, 0]) {
          b.of(o.follows.key).pot(o.follows.key, share);
          b.run(450);
          expect(Math.abs(b.of(o.key).output(o.key) - share * 255), `${o.key} at ${share}`).toBeLessThan(3);
        }
      }
    });
    it('no byte lost, nobody talks out of turn', () => expect(b.faults).toEqual([]));
  });
}
