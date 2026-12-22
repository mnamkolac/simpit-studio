// Boards that restart or vanish while the others go on.
import { expect, it } from 'vitest';
import { three } from './three';

it.each(['FRONT', 'STBD', 'PORT'])('%s may restart at any time', async name => {
  const { b, crossing, lampOn, off, inputsOf } = await three('run-link-restart'), lamp = lampOn(name)?.key, contact = inputsOf(name)[3]!;
  const lights = crossing().filter(o => b.of(o.key).job.name === name);
  if (lamp) b.pc.setOut(lamp, 255);
  for (const o of lights) b.of(o.follows!.key).pot(o.follows!.key, 0.8);
  b.run(500);
  b.of(contact).set(contact, true);
  b.run(100);
  expect(b.pc.contacts.get(contact)).toBe(true);
  b.power(name); // all its switches are open again
  b.run(1500);
  expect(b.pc.contacts.get(contact)).toBe(false);
  if (lamp) expect(b.of(lamp).output(lamp)).toBeGreaterThan(0);
  for (const o of lights) expect(off(o.key, 0.8), o.key).toBeLessThan(3);
  expect([...b.pc.status.values()].map(s => s.state)).toEqual(['ok', 'ok', 'ok']);
});
it('says which board is missing, and the others go on', async () => {
  const { b, inputsOf } = await three('run-link-restart'), states = () => [...b.pc.status.values()].map(s => `${s.name} ${s.state}`), contact = inputsOf('STBD')[0]!;
  b.off('FRONT');
  b.run(600);
  expect(states()).toEqual(['PORT ok', 'FRONT lost', 'STBD ok']);
  b.of(contact).set(contact, true);
  b.run(80);
  expect(b.pc.contacts.get(contact)).toBe(true);
  b.power('FRONT');
  b.run(800);
  expect(states()).toEqual(['PORT ok', 'FRONT ok', 'STBD ok']);
});
