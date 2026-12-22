// What every board with joystick inputs must do, read from the USB reports the way Windows gets them.
import { beforeAll, describe, expect, it } from 'vitest';
import type { ProjectJob } from '../../src/core/jobs';
import type { Built } from '../../src/targets/types';
import { compile } from './arduino';
import { Rig, type Stick } from './rig';

/** The shape of the report, from the sketch */
export function stickOf(ino: string): Stick {
  const m = /Joystick_ stick\(\w+, \w+, (\d+), 0, (.*)\);/.exec(ino);
  return m ? { buttons: +m[1]!, axes: ['X', 'Y', 'Z', 'Rx', 'Ry', 'Rz'].filter((_, i) => m[2]!.split(', ')[i] === 'true') } : { buttons: 0, axes: [] };
}

export function isJoystick(set: string, name: string, from: { boards: Built[]; project: ProjectJob }) {
  const built = from.boards.find(b => b.job.name === name)!, { job } = built, { asHid, rests } = job;
  const encoders = asHid.filter(h => h.need.type === 'enc'), axes = asHid.filter(h => h.axis), contacts = asHid.filter(h => !h.axis && h.need.type !== 'enc');
  const restOf = (key: string) => rests.find(r => r.wired.some(w => w.need.key === key)), resting = rests.map(r => r.button);
  let rig: Rig;
  const now = () => rig.reports.at(-1)!, pressed = () => [...now().buttons].sort((a, b) => a - b), sorted = (list: number[]) => [...list].sort((a, b) => a - b);

  describe(`${name} as a joystick (${job.boards.map(b => b.board.id).join(' + ')})`, () => {
    beforeAll(async () => {
      expect(built.problems.filter(p => p.level === 'error')).toEqual([]);
      const c = await compile(set, built.files, built.files[0]!.path, job.main.board.pack.mcu!.fqbn!, true);
      expect(c.ok, c.output).toBe(true);
      rig = new Rig(c.hex, job, from.project, c.usb, stickOf(built.files[0]!.text));
      for (const h of axes) rig.pot(h.need.key, 0.25);
      rig.run(2300); // the slowest lever waits 1.5 s before it counts as at rest
    });
    it('starts with nothing pressed but the rest positions, and every axis where its pot is', () => {
      expect(pressed()).toEqual(sorted(resting));
      for (const h of axes) expect(Math.abs(now().axes[h.axis!]! - 16384), h.need.label).toBeLessThan(700);
    });
    if (contacts.length) it('presses the button of each contact while it is closed, and only that', () => {
      for (const h of contacts) {
        const key = h.need.key, rest = restOf(key), rule = rest?.logic.noContact as { onlyFrom?: string[]; afterMs?: number } | undefined, from = !rule?.onlyFrom || rule.onlyFrom.includes(key);
        rig.set(key, true); rig.run(120);
        expect(pressed(), key).toEqual(sorted([...resting.filter(b => b !== rest?.button), h.buttons[0]!]));
        rig.set(key, false); rig.run((rule?.afterMs ?? 0) + 150);
        expect(pressed(), `${key} open again`).toEqual(sorted(from ? resting : [...resting.filter(b => b !== rest!.button), h.buttons[0]!]));
        if (!from) { const back = rule!.onlyFrom![0]!; rig.set(back, true); rig.run(120); rig.set(back, false); rig.run((rule!.afterMs ?? 0) + 150); expect(pressed()).toEqual(sorted(resting)); }
      }
    });
    if (contacts.length) it('takes no notice of a contact that bounces', () => {
      const n = rig.reports.length;
      for (let i = 0; i < 6; i++) { for (const h of contacts) rig.set(h.need.key, i % 2 === 0); rig.run(5); }
      rig.run(150);
      expect(rig.reports.slice(n)).toEqual([]);
    });
    if (axes.length) it('moves each axis over the full range and is quiet when nothing moves', () => {
      for (const [share, want] of [[1, 65535], [0, 0], [0.5, 32768]] as const) {
        for (const h of axes) rig.pot(h.need.key, share);
        rig.run(500);
        for (const h of axes) expect(Math.abs(now().axes[h.axis!]! - want), `${h.need.label} at ${share}`).toBeLessThan(want % 65535 ? 700 : 3);
      }
      const n = rig.reports.length;
      rig.run(600);
      expect(rig.reports.length).toBe(n);
    });
    if (encoders.length) it('one press per detent, both ways, none lost when turned fast', () => {
      const presses = (button: number, since: number) => rig.reports.slice(since - 1).filter((r, i, l) => i && r.buttons.includes(button) && !l[i - 1]!.buttons.includes(button)).length;
      for (const h of encoders) for (const [detents, button, other] of [[5, h.buttons[1]!, h.buttons[0]!], [-3, h.buttons[0]!, h.buttons[1]!]] as const) {
        const since = rig.reports.length;
        rig.turn(h.need.key, detents); rig.run(600);
        expect([presses(button, since), presses(other, since)], h.need.label).toEqual([Math.abs(detents), 0]);
        expect(pressed(), h.need.label).toEqual(sorted(resting));
        const at = rig.reports.slice(since).map(r => r.ms);
        for (let i = 1; i < at.length; i++) expect(at[i]! - at[i - 1]!, 'long enough for the sim to see').toBeGreaterThan(30);
      }
    });
    if (job.main.board.pack.chips?.length) it('keeps its buttons while an expander is gone', () => {
      const n = rig.reports.length;
      rig.unplug(0, true); rig.run(300); rig.unplug(0, false); rig.run(300);
      expect(rig.reports.slice(n)).toEqual([]);
    });
    it('sends only sound reports', () => expect(rig.faults).toEqual([]));
  });
}
