// The board designer: whatever somebody clicks together must be a sound board, and the expander advice must hold.
import { whyNot } from '../src/core/describe';
import { describe, expect, it } from 'vitest';
import { type BoardDesign, busPins, chipNets, designBoard, designProblems, fitBase, jobsOf, partsOf, resize } from '../src/core/design';
import { customise, fewestExpanders, fitOf, startFrom } from '../src/core/fit';
import { AXES, axesOf, buttonsOf, restButton } from '../src/core/hid';
import { buildJobs } from '../src/core/jobs';
import { withOwn, withAircraft } from '../src/core/model';
import { place } from '../src/core/place';
import { addDesign, boardIds, emptyProject, loadProject, presetProject, removeDesign, resetSlot, saveProject, setFirstBoard, setOverride, updateDesign } from '../src/core/project';
import { validBoardDesign, validBoardPack, validProject } from '../src/generated/validators';
import { setField } from '../src/ui/designer';
import { boardPacks, catalog, designs, random, json } from './packs';
import { soundBoard } from './sound-board';

const cat = catalog(), base = (d: BoardDesign) => boardPacks.find(b => b.id === d.base)!;
const design = (id: string) => designs.find(d => d.id === id)!;
/** Clicks through the form at random */
function randomDesign(seed: number): BoardDesign {
  const r = random(seed);
  let d: BoardDesign = { ...r.pick(designs), id: 'own-1' };
  for (let i = 0; i < 14; i++) {
    const b = base(d), at = r.int(Math.max(1, d.expanders.length));
    const step = r.pick(['base', 'link', 'volts', 'closedReads', 'expanders', 'a', 'b', 'pin', 'pin', 'pin'] as const);
    if ((step === 'a' || step === 'b') && !d.expanders.length) continue;
    const pin = r.pick(b.pins.filter(p => !busPins(d, b).has(p.id)));
    d = setField(cat, d, step === 'pin' ? `pin.${pin.id}` : step === 'a' || step === 'b' ? `${step}.${at}` : step, {
      base: r.pick(cat.bases).id, link: r.pick(Object.keys(b.design!.links)), volts: r.pick(['5 V', '24 V']), closedReads: r.pick(['0', '1']), expanders: String(r.int(10)),
      a: r.pick(['in', 'out']), b: r.pick(['in', 'out']), pin: r.pick(['', 'off', ...jobsOf(pin, b, d.link)]),
    }[step]);
  }
  return d;
}

describe('ready-made designs', () => {
  it.each(designs.map(d => [d.id, d] as const))('%s is valid and makes a sound board', (_, d) => {
    expect(validBoardDesign(d), JSON.stringify(validBoardDesign.errors)).toBe(true);
    const pack = designBoard(d, base(d));
    expect(validBoardPack(pack), JSON.stringify(validBoardPack.errors)).toBe(true);
    soundBoard(pack);
    expect(designProblems(d, base(d))).toEqual([]);
  });
  it('the two panel boards have as many inputs, LEDs and light channels as the boards they stand in for', () => {
    for (const [d, twin] of [['panel-28', 'simpanel28'], ['panel-56', 'simpanel56']] as const) {
      const count = (id: string, group: string) => cat.board.get(id)!.pins.filter(p => p.group === group).length, caps = (id: string, c: string) => cat.board.get(id)!.pins.filter(p => (p.caps as string[]).includes(c)).length;
      expect(count(d, 'plug')).toBe(count(twin, 'plug'));
      expect(count(d, 'led')).toBe(count(twin, 'ind'));
      expect(caps(d, 'lamp')).toBeGreaterThanOrEqual(caps(twin, 'lamp'));
    }
  });
});

describe('own boards', () => {
  it('300 random ones are all sound', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const d = randomDesign(seed), b = base(d), pack = designBoard(d, b), note = `seed ${seed}`;
      expect(validBoardDesign(d), note).toBe(true);
      expect(validBoardPack(pack), `${note} ${JSON.stringify(validBoardPack.errors)}`).toBe(true);
      soundBoard(pack, note);
      const bus = busPins(d, b), at = pack.pins.flatMap(p => (p.at.on === 'mcu' ? [p.at.pin] : []));
      expect(at.filter(p => bus.has(p)), note).toEqual([]); // nothing on the pins of a bus
      for (const p of pack.pins) if (p.at.on === 'chip') { const c = pack.chips!.find(x => x.id === (p.at as { chip: string }).chip)!, bit = p.at.bit, input = !!(Number(c.iodir![bit[2] === 'A' ? 0 : 1]) >> Number(bit[3]) & 1); expect(input, `${note} ${p.id}`).toBe(p.caps.includes('sw')); if (bit[3] === '7') expect(input, note).toBe(false); }
      if (d.link === 'joystick') expect(pack.pins.some(p => p.caps.some(c => ['led', 'pwm', 'lamp'].includes(c))), note).toBe(false);
      expect(chipNets(pack, b.design!.i2c).length, note).toBe(26 * d.expanders.length); // 28 pins, two have no function
      expect(partsOf(d, b).every(p => p.count > 0), note).toBe(true);
    }
  });
  it('sets the address pins right: A0, A1, A2 for 0x25', () => {
    const d = setField(cat, resize(design('nano-28'), 1), 'address.0', '0x25'), nets = chipNets(designBoard(d, base(d)), ['A4', 'A5']);
    expect(nets.filter(n => /^A\d$/.test(n.name)).map(n => [n.pin, n.to])).toEqual([[15, '5 V'], [16, 'GND'], [17, '5 V']]);
    expect(nets.filter(n => /^S[CD]/.test(n.name)).map(n => [n.pin, n.name, n.to])).toEqual([[12, 'SCL', 'A5'], [13, 'SDA', 'A4']]);
  });
  it('gives a new expander the first free address, and says when two share one', () => {
    const d = setField(cat, design('nano-28'), 'address.1', '0x22');
    expect(resize(d, 4).expanders.map(x => x.address)).toEqual(['0x20', '0x22', '0x21', '0x23']);
    expect(designProblems(setField(cat, d, 'address.1', '0x20'), base(d)).join()).toMatch(/same address/);
  });
  it('drops what another controller cannot do', () => {
    const d = fitBase({ ...design('joystick'), pins: { D5: 'sw', D14: 'enc', D15: 'enc' } }, boardPacks.find(b => b.id === 'nano')!);
    expect(d).toMatchObject({ link: 'usb', pins: { D5: 'sw' } });
  });
  it('is saved with the setup and comes back; one for an unknown controller is left out', () => {
    const { project, id } = addDesign(presetProject(cat), design('mega-56')), own = withOwn(cat, project.designs as BoardDesign[]), p = setFirstBoard(own, project, 'P', id);
    expect(validProject(p), JSON.stringify(validProject.errors)).toBe(true);
    expect(loadProject(JSON.parse(saveProject(p, '2026-12-22')), cat)).toMatchObject({ warnings: [], project: { boards: { P: [{ board: 'own-1' }] }, designs: [{ id: 'own-1', base: 'mega-2560' }] } });
    const odd = loadProject({ ...p, designs: [{ ...p.designs![0]!, base: 'esp-99' }] }, cat);
    expect(odd.warnings.length).toBe(2); // the board, and the slot that used it
    expect(odd.project.designs).toBeUndefined();
    expect(boardIds(odd.project, 'P')).toEqual(boardIds(presetProject(cat), 'P'));
    const gone = removeDesign(own, p, id);
    expect([boardIds(gone, 'P'), gone.designs]).toEqual([[], undefined]);
    expect(boardIds(resetSlot(own, p, 'P'), 'P')).toEqual(['simpanel28']);
  });
  it('a setup without own boards is saved as before', () => expect(presetProject(cat)).not.toHaveProperty('designs'));
  it('a copy gets its own id and name', () => {
    let p = addDesign(emptyProject(cat), design('nano-28')).project;
    p = addDesign(p, p.designs![0] as BoardDesign).project;
    expect(p.designs!.map(d => [d.id, d.name])).toEqual([['own-1', 'Nano panel, 28 inputs, RS-485'], ['own-2', 'Nano panel, 28 inputs, RS-485 (2)']]);
    p = updateDesign(p, { ...(p.designs![1] as BoardDesign), name: 'Mine' });
    expect(p.designs!.map(d => d.name)).toEqual(['Nano panel, 28 inputs, RS-485', 'Mine']);
  });
});

describe('does it fit?', () => {
  it('the fewest expanders are enough, and one less is not', () => {
    for (const s of cat.aircraft.slots) for (const id of ['panel-28', 'usb-panel-28', 'nano-28', 'mega-56', 'button-box-56']) {
      const d = design(id), { count, missing } = fewestExpanders(cat, d, s.id), left = (n: number) => fitOf(cat, resize(d, n), s.id).missing.length;
      expect(left(count), `${id} ${s.name}`).toBe(left(8));
      expect(missing.length).toBe(left(8));
      if (count) expect(left(count - 1), `${id} ${s.name}`).toBeGreaterThan(left(8));
    }
  });
  it('says the same as the page once the board is in the slot', () => {
    const { project, id } = addDesign(emptyProject(cat), design('nano-28')), own = withOwn(cat, project.designs as BoardDesign[]), placed = place(own, setFirstBoard(own, project, 'S', id));
    const missing = cat.aircraft.needsOf.get('S')!.filter(n => placed.result.get(n.key)!.status !== 'placed').map(n => n.key);
    expect(fitOf(cat, design('nano-28'), 'S').missing.map(n => n.key)).toEqual(missing);
  });
  it('an own version starts from the board in the slot; a bought board has none', () => {
    const r = customise(cat, presetProject(cat), 'P', cat.board.get('simpanel28')!)!;
    expect(r.project.designs![0]).toMatchObject({ id: 'own-1', name: 'My SimPanel28', base: 'pro-micro', link: 'rs485', volts: '24 V' });
    expect(boardIds(r.project, 'P')).toEqual(['own-1']);
    expect(startFrom(cat, cat.board.get('uno')!)).toMatchObject({ base: 'uno', expanders: [] });
    expect(startFrom(cat, cat.board.get('bu0836x')!)).toBeNull();
  });
});

describe('button and axis numbers', () => {
  const jobs = (board: string, slot: string, ov: Record<string, string> = {}) => { let p = setFirstBoard(cat, emptyProject(cat), slot, board); for (const k in ov) p = setOverride(p, k, ov[k]!); return buildJobs(cat, p, place(cat, p)).jobs[0]!; };
  it('belong to the pin: every pin has its own, whatever is wired', () => {
    for (const b of cat.boards.filter(x => x.hid)) {
      const all = [...buttonsOf(b).values()].flat();
      expect(new Set(all).size, b.id).toBe(all.length);
      expect([...all].sort((x, y) => x - y), b.id).toEqual(all.map((_, i) => i + 1)); // no gaps
    }
    const before = jobs('button-box-56', 'P'), after = jobs('button-box-56', 'P', { 'ldglt#0': 'none' });
    for (const h of after.asHid) { const old = before.asHid.find(x => x.need.key === h.need.key)!; if (old.pins[0]!.id === h.pins[0]!.id) expect([h.buttons, h.axis]).toEqual([old.buttons, old.axis]); }
  });
  it('two pots never share an axis, and a seventh gets none', () => {
    for (const s of cat.aircraft.slots) for (const id of ['joystick', 'button-box-56', 'pro-micro', 'leonardo', 'bu0836x']) {
      const p = setFirstBoard(cat, emptyProject(cat), s.id, id), b = place(cat, p).boards[0]!, used = [...axesOf(b).values()];
      expect(new Set(used).size, `${id} ${s.name}`).toBe(used.length);
      if (id !== 'bu0836x') expect(used.every(a => (AXES as readonly string[]).includes(a))).toBe(true);
    }
  });
  it('a selector on a joystick board also tells its rest position, on a button nothing else uses', () => {
    for (const s of cat.aircraft.slots) {
      const j = jobs('button-box-56', s.id), taken = [...j.asHid.flatMap(h => h.buttons), ...j.rests.map(r => r.button)];
      expect(new Set(taken).size, s.name).toBe(taken.length);
      expect(Math.max(...taken), s.name).toBeLessThanOrEqual(128);
    }
    expect(jobs('button-box-56', 'F').rests.map(r => r.label)).toContain('Ignition');
    expect(jobs('bu0836x', 'F').rests).toEqual([]);
    expect(restButton(cat.board.get('button-box-56')!, 100)).toBeNull();
  });
});

it('a joystick board takes no more pots than it has axes, and says so', () => {
  const cat = withAircraft(catalog(), json('packs/aircraft/jet.json')), boards = cat.boards.filter(b => b.hidOnly && b.pins.some(p => p.caps.includes('an')));
  expect(boards.map(b => b.axes).every(n => n === 6 || n === 8)).toBe(true);
  let refused = 0;
  for (const b of boards) for (const s of cat.aircraft.slots) {
    const project = setFirstBoard(cat, emptyProject(cat, null), s.id, b.id), placed = place(cat, project), pots = cat.aircraft.needsOf.get(s.id)!.filter(n => n.type === 'an' || n.type === 'ax');
    expect(pots.filter(n => placed.result.get(n.key)!.status === 'placed').length).toBeLessThanOrEqual(b.axes);
    for (const n of pots) if (placed.result.get(n.key)!.status === 'full') { refused++; expect(whyNot({ cat, project, placed }, n)).toMatch(/all \d axes|no free analog input/); }
  }
  expect(refused).toBeGreaterThan(0);
});
