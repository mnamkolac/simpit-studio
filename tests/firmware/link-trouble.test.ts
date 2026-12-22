// The universal firmware when things go wrong: no PC, a PC that goes to sleep, noise on the bus, a dead expander.
import { expect, it } from 'vitest';
import { three } from './three';

it('shares lights between boards without any PC', async () => {
  const { b, crossing, off } = await three('run-link-trouble', false);
  expect(crossing().length).toBeGreaterThan(0);
  for (const o of crossing()) b.of(o.follows!.key).pot(o.follows!.key, 0.7);
  b.run(700);
  for (const o of crossing()) expect(off(o.key, 0.7), o.key).toBeLessThan(3);
  expect(b.traffic).toBe(0); // nobody listens, so nothing is said
  expect(b.faults).toEqual([]);
});
it('switches the sim\'s lamps off when the PC goes silent, keeps shared lights, and lights them again when it is back', async () => {
  const { b, crossing, lampOn, off } = await three('run-link-trouble');
  const lamps = b.map.boards.flatMap(x => lampOn(x.name)?.key ?? []), shared = crossing()[0]!, lit = () => lamps.filter(k => b.of(k).output(k) > 0);
  expect(lamps.length).toBeGreaterThan(1);
  for (const k of lamps) b.pc.setOut(k, 255);
  b.of(shared.follows!.key).pot(shared.follows!.key, 0.6);
  b.run(600);
  expect(lit()).toEqual(lamps);
  b.cables = false;
  b.run(4000);
  expect(lit()).toEqual(lamps);
  b.run(2000);
  expect(lit()).toEqual([]);
  expect(off(shared.key, 0.6)).toBeLessThan(3);
  b.cables = true;
  b.run(1200);
  expect(lit()).toEqual(lamps);
  expect(b.faults).toEqual([]);
});
it('gets everything through a noisy bus, each step of an encoder once', async () => {
  const { b } = await three('run-link-trouble');
  let seed = 7, hits = 0;
  const random = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
  for (const r of b.rigs.values()) r.spoil = v => (random() < 0.02 ? (hits++, v ^ 1 << Math.floor(random() * 8)) : v);
  const subs = b.map.boards.filter(x => x.role === 'sub'), inputs = subs.flatMap(x => x.inputs), turn = subs.flatMap(x => x.turns)[0]!, before = b.turned.get(turn) ?? 0;
  for (let round = 0; round < 12; round++) {
    inputs.forEach((k, i) => b.of(k).set(k, (i * 7 + round * 5) % 3 === 0));
    b.of(turn).turn(turn, 5, ms => b.run(ms));
    b.run(150);
    expect(inputs.filter(k => b.pc.contacts.get(k)), `round ${round}`).toEqual(inputs.filter((_, i) => (i * 7 + round * 5) % 3 === 0));
  }
  expect(hits).toBeGreaterThan(100);
  expect((b.turned.get(turn) ?? 0) - before).toBe(60);
  expect(b.faults).toEqual([]);
});
it('doesn\'t take contacts of a silent expander for open ones', async () => {
  const { b, inputsOf } = await three('run-link-trouble'), inputs = inputsOf('FRONT'), known = () => inputs.filter(k => b.pc.contacts.has(k));
  b.power('FRONT').unplug(0, true);
  b.program();
  b.run(700);
  expect(known().length).toBeGreaterThan(0);
  expect(known().length).toBeLessThan(inputs.length);
  b.rigs.get('FRONT')!.unplug(0, false);
  b.run(300);
  expect(known()).toEqual(inputs);
});
