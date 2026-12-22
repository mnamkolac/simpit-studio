// Setups nobody planned (see setups.ts). Whatever comes out, every generator has to cope with it. SETUPS=200 tries more of them.
import { describe, expect, it } from 'vitest';
import type { AircraftPack } from '../src/generated/aircraft-pack';
import { toCSV } from '../src/core/describe';
import { buildJobs } from '../src/core/jobs';
import { withProject } from '../src/core/layout';
import { isPlaced, keysOn, place } from '../src/core/place';
import { type Project, loadProject, saveProject } from '../src/core/project';
import { build } from '../src/targets/types';
import { files, json } from './packs';
import { setup, targets } from './setups';

const plain: AircraftPack = { ...json('tests/fixtures/spitfire-list.json'), id: 'plain' };
const packs: AircraftPack[] = [...files('packs/aircraft').map(json), plain], count = Number(process.env.SETUPS ?? 12);
/** Without the date, and without places that have no board */
const plainly = ({ saved: _, ...p }: Project & { saved?: string }) => ({ ...p, boards: Object.fromEntries(Object.entries(p.boards).filter(([, b]) => b.length)) });

describe.each(packs.map(p => [p.id, p] as const))('%s', (_, pack) => {
  it('any setup gives firmware and sheets without a hitch', () => {
    for (let seed = 1; seed <= count; seed++) {
      const made = setup(pack, seed), cat = withProject(made.packs, made.p), placed = place(cat, made.p), at = `seed ${seed}`;
      // every contact has an answer, and only pins set by hand can clash
      for (const n of cat.aircraft.needs) expect(placed.result.has(n.key), `${at} ${n.key}`).toBe(true);
      for (const b of placed.boards) for (const p of b.board.pins) { const k = keysOn(b, p.id); if (k.length > 1) expect(k.some(x => made.p.overrides[x]), `${at} ${b.id} ${p.id}: ${k}`).toBe(true); }
      expect(new Set(placed.boards.map(b => b.id)).size, at).toBe(placed.boards.length);
      const jobs = buildJobs(cat, made.p, placed);
      expect(jobs.jobs.flatMap(j => j.boards).length, `${at}: each board belongs to one job`).toBe(placed.boards.length);
      expect(new Set(jobs.jobs.map(j => j.name)).size, at).toBe(jobs.jobs.length);
      for (const t of targets) {
        const { boards, shared } = build(t, jobs), out = [...boards.flatMap(b => b.files), ...shared], paths = out.map(f => f.path), where = `${at} ${t.id}`;
        expect(new Set(paths).size, `${where}: ${paths}`).toBe(paths.length);
        for (const f of out) expect(f.text, `${where} ${f.path}`).not.toMatch(/\b(undefined|NaN)\b|\[object/);
        for (const b of boards) {
          for (const x of b.problems) expect(x.text, where).not.toMatch(/undefined|NaN|\[object/);
          if (!b.problems.some(x => x.level === 'error')) expect(b.files.length, `${where} ${b.job.name}`).toBeGreaterThan(0);
        }
        if (t.sheet) expect(boards.every(b => b.files.length) && (!boards.length || shared.length > 0), `${where}: a sheet is always there`).toBe(true);
      }
      expect(toCSV({ cat, project: made.p, placed }), at).not.toMatch(/undefined|NaN/);
      // what is saved comes back as it was
      const back = loadProject(JSON.parse(saveProject(made.p, '2026-12-22')), made.packs), pins = (p: Project) => [...place(withProject(made.packs, p), p).result.values()].filter(isPlaced).length;
      expect(back.warnings, at).toEqual([]);
      expect(plainly(back.project), at).toEqual(plainly(made.p));
      expect(pins(back.project), at).toBe(pins(made.p));
    }
  });
});
