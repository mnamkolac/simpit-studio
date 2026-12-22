// Boards the app doesn't know, described by the builder.
import { describe, expect, it } from 'vitest';
import { buttonsOf } from '../src/core/hid';
import { buildJobs } from '../src/core/jobs';
import { withProject } from '../src/core/layout';
import { type OwnBoard, newOwnBoard, ownBoardPack, ownBoardProblems, pinNames } from '../src/core/own-board';
import { place } from '../src/core/place';
import { addOwnBoard, boardIds, emptyProject, loadProject, removeDesign, setFirstBoard, updateOwnBoard } from '../src/core/project';
import { validBoardPack, validOwnBoard, validProject } from '../src/generated/validators';
import { build } from '../src/targets/types';
import { target as bindings } from '../src/targets/bindings-sheet';
import { target as wiring } from '../src/targets/wiring-sheet';
import { setOwnField } from '../src/ui/own-board';
import { catalog, random } from './packs';
import { soundBoard } from './sound-board';

const packs = catalog();
const joystick = newOwnBoard('joystick'), other: OwnBoard = { ...newOwnBoard('other'), inputs: 'D2-D13, D22-D49', encoders: '3', analog: 'A0-A5', leds: '8', pwm: 'D44-D46' };

describe('pin names', () => {
  it.each([['4', ['IN1', 'IN2', 'IN3', 'IN4']], ['D2-D4', ['D2', 'D3', 'D4']], ['D2-4, A0', ['D2', 'D3', 'D4', 'A0']], ['2 – 4 7', ['2', '3', '4', '7']], ['', []], ['0', []], ['J1.1;J1.2', ['J1.1', 'J1.2']]])('%s', (t, names) => expect(pinNames(t as string, 'inputs')).toEqual({ names, problem: '' }));
  it.each(['999', 'D9-D2', 'D1-A5', 'D1, D1', 'a/b', 'D1-D9999'])('%s is refused in words', t => { const r = pinNames(t, 'inputs'); expect(r.names).toEqual([]); expect(r.problem).toMatch(/\w+ .*\.$/); });
});

describe('described boards', () => {
  it('make sound board packs, whatever is typed', () => {
    const r = random(5), numbers = ['0', '1', '7', '32', '130', '256', '', 'D2-D13', 'A0-A5', 'A0-A15', 'x1, x2', 'nonsense!', '9-3'];
    for (let i = 0; i < 400; i++) {
      let b: OwnBoard = newOwnBoard(r.pick(['joystick', 'other']));
      for (const f of ['inputs', 'encoders', 'analog', 'leds', 'pwm']) b = setOwnField(b, f, r.pick(numbers));
      b = setOwnField(setOwnField(b, 'volts', r.pick(['3.3 V', '5 V', '12 V', '24 V'])), 'encoderPairs', r.pick(['', '1']));
      expect(validOwnBoard(b)).toBe(true);
      const pack = ownBoardPack(b);
      if (!pack) { expect(ownBoardProblems(b).join()).toContain('at least one'); continue; }
      expect(validBoardPack(pack), JSON.stringify([b, validBoardPack.errors])).toBe(true);
      soundBoard(pack, JSON.stringify(b));
    }
  });
  it('a joystick board carries switches, gives them its button numbers and gets a binding sheet, no firmware', () => {
    const { project: p, id } = addOwnBoard(emptyProject(packs, null), { ...joystick, encoders: '2' }), cat = withProject(packs, p), project = setFirstBoard(cat, p, 'P', id), placed = place(cat, project), jobs = buildJobs(cat, project, placed);
    expect([...buttonsOf(cat.board.get(id)!).values()].flat()).toEqual(Array.from({ length: 36 }, (_, i) => i + 1));
    expect(cat.aircraft.needsOf.get('P')!.filter(n => n.type === 'sw' && placed.result.get(n.key)!.status !== 'placed')).toEqual([]);
    expect(build(bindings, jobs).boards).toHaveLength(1);
    expect(cat.board.get(id)!.pack.targets).toEqual(['bindings-sheet']);
  });
  it('any other board gets its wiring sheet, and one pin can do several jobs', () => {
    const { project: p, id } = addOwnBoard(emptyProject(packs, null), other), cat = withProject(packs, p), project = setFirstBoard(cat, p, 'S', id), placed = place(cat, project), jobs = buildJobs(cat, project, placed);
    expect(cat.board.get(id)!.pin.get('D44')!.caps).toEqual(expect.arrayContaining(['sw', 'pwm', 'lamp']));
    expect(cat.aircraft.needsOf.get('S')!.filter(n => placed.result.get(n.key)!.status !== 'placed').map(n => n.key)).toEqual([]);
    expect(build(wiring, jobs).boards[0]!.files[0]!.text).toContain('D2');
  });
  it('24 V boards refuse encoder push contacts', () => expect(ownBoardPack({ ...other, volts: '24 V' })!.pins.some(p => p.caps.includes('swp'))).toBe(false));
});

describe('in the project', () => {
  it('are saved, loaded, changed and deleted', () => {
    const { project: p, id } = addOwnBoard(emptyProject(packs, null), joystick), cat = withProject(packs, p), project = setFirstBoard(cat, p, 'P', id);
    expect(validProject(project)).toBe(true);
    expect(loadProject(JSON.parse(JSON.stringify(project)), packs)).toEqual({ project, warnings: [] });
    const more = updateOwnBoard(cat, project, { ...joystick, id, inputs: '64' });
    expect(withProject(packs, more).board.get(id)!.pins.filter(x => x.caps.includes('sw'))).toHaveLength(64);
    const none = updateOwnBoard(cat, project, { ...joystick, id, inputs: '', analog: '' });
    expect(boardIds(none, 'P')).toEqual([]);
    expect(none.ownBoards).toHaveLength(1);
    const gone = removeDesign(cat, project, id);
    expect(gone.ownBoards).toBeUndefined();
    expect(boardIds(gone, 'P')).toEqual([]);
    expect(addOwnBoard(project, joystick).project.ownBoards!.map(b => b.name)).toEqual(['My joystick board', 'My joystick board (2)']);
  });
});
