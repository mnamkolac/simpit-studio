// @vitest-environment jsdom
// The printed sheets, read back from their HTML: nothing missing, nothing on the wrong pin.
import { describe, expect, it } from 'vitest';
import { buildJobs } from '../src/core/jobs';
import { isPlaced, place } from '../src/core/place';
import { type Project, addDesign, emptyProject, presetProject, setCalibration, setFirstBoard, setOverride } from '../src/core/project';
import { withOwn } from '../src/core/model';
import { target as bindings } from '../src/targets/bindings-sheet';
import { build } from '../src/targets/types';
import { target as wiring } from '../src/targets/wiring-sheet';
import { catalog, designs, randomProject } from './packs';

const cat = catalog();
const make = (target: typeof wiring, p: Project, c = cat) => { const project = buildJobs(c, p, place(c, p)); return { project, ...build(target, project) }; };
const read = (html: string) => new DOMParser().parseFromString(html, 'text/html');
const cells = (d: ParentNode) => [...d.querySelectorAll('tbody tr')].map(r => [...r.children].map(c => c.textContent!));

describe('wiring sheet', () => {
  it('shows every wired contact of 25 random setups once per pin, and no other', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const { project, shared } = make(wiring, randomProject(seed)), doc = read(shared[0]?.text ?? '');
      const got = cells(doc).filter(c => c.length === 5 && c[1] && c[2] && !/^U\d/.test(c[0]!)).map(c => `${c[0]} ${c[2]}`).sort();
      const want = cat.aircraft.needs.flatMap(n => { const r = project.placed.result.get(n.key); return isPlaced(r) ? r.choice.pins.map(p => `${p} ${n.label}`) : []; }).sort();
      expect(got, `seed ${seed}`).toEqual(want);
    }
  });
  it('one page per board, with bus address, chip addresses and what the wire needs', () => {
    const { boards, shared } = make(wiring, presetProject(cat)), port = read(boards[0]!.files[0]!.text), all = read(shared[0]!.text);
    expect(all.querySelectorAll('section').length).toBe(5);
    expect(port.body.textContent).toMatch(/RS-485, bus address 1/);
    expect(cells(port)).toContainEqual(['U3', '0x21', '5 V', 'GND', 'GND']);
    expect(cells(port).find(c => /^Landing gear handle/.test(c[2] ?? ''))!.at(-1)).toBe('other side to +24 V, pin 1');
    expect(cells(port).find(c => /defroster/.test(c[2] ?? ''))!.at(-1)).toMatch(/wiper|signal/i);
  });
  it('adds parts and chip connections for a planned board, and escapes its name', () => {
    const { project, id } = addDesign(emptyProject(cat), { ...designs.find(d => d.id === 'nano-28')!, name: '<b>"Left" & co</b>' }), own = withOwn(cat, project.designs as typeof designs);
    const text = make(wiring, setFirstBoard(own, project, 'P', id), own).shared[0]!.text, doc = read(text);
    expect(text).not.toContain('<b>"Left"');
    expect(doc.body.textContent).toContain('<b>"Left" & co</b>');
    expect(cells(doc)).toContainEqual(['U1', '12', 'SCL', 'A5']);
    expect(cells(doc)).toContainEqual(['2', 'MCP23017', 'I/O expander; U1 0x20, U2 0x21']);
  });
});

describe('binding sheet', () => {
  const sheet = (board: string, slot: string, change: (p: Project) => Project = p => p) => read(make(bindings, change(setFirstBoard(cat, emptyProject(cat), slot, board))).shared[0]!.text);
  it('BU0836X: input numbers, encoder pairs that start odd, and rest positions it cannot see', () => {
    const doc = sheet('bu0836x', 'I'), rows = cells(doc);
    const pairs = rows.filter(r => / \+ /.test(r[0]!)).map(r => r[0]!.split(' + ').map(Number));
    expect(pairs.length).toBeGreaterThan(0);
    for (const [a, b] of pairs) { expect(a! % 2).toBe(1); expect(b).toBe(a! + 1); }
    expect(doc.body.textContent).toMatch(/1, 2 or 4 pulses per detent/);
    expect(rows.find(r => /Altimeter.*step up/.test(r[2]!))![3]).toBe('Front Dash › Altimeter pressure set Increase');
    expect(sheet('bu0836x', 'F').body.textContent).toMatch(/Rest positions this board can't report[\s\S]*Ignition: Front Switch Box › Ignition switch OFF/);
  });
  it('own joystick firmware: the rest position has a button, and no encoder table is needed', () => {
    const doc = sheet('button-box-56', 'F'), rows = cells(doc);
    expect(rows.find(r => /^Ignition: rest position/.test(r[2]!))).toMatchObject({ 1: 'no contact closed', 3: 'Front Switch Box › Ignition switch OFF' });
    expect(doc.body.textContent).not.toMatch(/Encoder settings|can't report/);
  });
  it('says the numbers the firmware uses', () => {
    const p = setFirstBoard(cat, emptyProject(cat), 'F', 'button-box-56'), { project } = make(bindings, p), job = project.jobs[0]!, rows = cells(sheet('button-box-56', 'F'));
    for (const h of job.asHid) for (const n of h.buttons) expect(rows.filter(r => r[0] === `JOY_BTN${n}`).length, h.need.key).toBe(1);
    for (const r of job.rests) expect(rows.filter(x => x[0] === `JOY_BTN${r.button}`).length).toBe(1);
  });
  it('marks switches the sim only flips, and turns a reversed encoder round on a bought board', () => {
    const rows = cells(sheet('bu0836x', 'S')), battery = rows.find(r => /^Battery/.test(r[2]!))!;
    expect(battery[4]).toBe('flips at every press *');
    const up = (p?: (x: Project) => Project) => cells(sheet('bu0836x', 'I', p)).find(r => /Altimeter.*step up/.test(r[2]!))![0];
    expect(up(p => setCalibration(p, 'altknob#0', { reverse: true }))).not.toBe(up());
  });
  it('only for boards with something to bind', () => {
    expect(make(bindings, presetProject(cat)).boards.map(b => b.job.name)).toEqual(['QUAD']);
    expect(make(bindings, setOverride(setFirstBoard(cat, emptyProject(cat), 'P', 'nano'), 'ldglt#0', 'none')).shared).toEqual([]);
  });
});
