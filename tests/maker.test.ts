// The cockpit maker: whatever somebody clicks together stays a whole aircraft pack that boards can be sized for.
import { describe, expect, it } from 'vitest';
import { buildJobs } from '../src/core/jobs';
import { withProject } from '../src/core/layout';
import { buildCatalog } from '../src/core/model';
import { place } from '../src/core/place';
import { coverage, profilesFor } from '../src/core/profile';
import { emptyProject } from '../src/core/project';
import { sizeAll } from '../src/core/size';
import type { AircraftPack } from '../src/generated/aircraft-pack';
import { validAircraftPack } from '../src/generated/validators';
import { type Item, itemOf, makeControl } from '../src/maker/controls';
import { PARTS, addItem, addModule, addPanel, changeItem, changeModule, changePanel, copyCockpit, copyItem, drillSheet, freePlace, missingModules, moveItem, newCockpit, panelAt, placeOf, removeItem, removeModule, removePanel, slotOf, zoneOf } from '../src/maker/edit';
import { controlSVG } from '../src/ui/draw/symbols';
import { boardPacks, designs, files, json, random } from './packs';

const cockpits: AircraftPack[] = ['warbird', 'jet'].map(id => json(`packs/aircraft/${id}.json`));

/** Beyond the schema: everything that refers to something finds it */
function sound(p: AircraftPack, note = ''): void {
  expect(validAircraftPack(p), `${note} ${JSON.stringify(validAircraftPack.errors)}`).toBe(true);
  const slots = p.slots.map(s => s.id), contacts = [...p.controls.flatMap(c => c.contacts ?? []), ...(p.lights ?? [])];
  expect(new Set(contacts.map(c => c.key)).size, note).toBe(contacts.length);
  expect(new Set(p.controls.map(c => c.id)).size, note).toBe(p.controls.length);
  for (const c of contacts) { expect(slots, note).toContain(c.slot); expect(p.signals[c.signal!], note).toBeDefined(); }
  for (const c of p.controls) { expect(p.panels.map(q => q.id), note).toContain(c.panel); expect(controlSVG(c), note).not.toMatch(/NaN|undefined/); }
  for (const q of p.panels) expect(p.zones!.map(z => z.id), note).toContain(q.zone);
  expect(Object.keys(p.signals).sort(), note).toEqual(p.controls.flatMap(c => c.signals!).sort()); // no signal left behind
  for (const z of p.zones!) for (const s of z.slots!) expect(slots, note).toContain(s);
}

describe('description and control', () => {
  it.each(cockpits.map(p => [p.id, p] as const))('%s: every control survives being read back', (_, p) => {
    for (const c of p.controls) {
      const signals = {}, again = makeControl(itemOf(c, p), p.panels.find(q => q.id === c.panel)!, slotOf(c), c.draw!.x, c.draw!.y, signals);
      expect(again, c.id).toEqual(c);
      expect(signals, c.id).toEqual(Object.fromEntries(c.signals!.map(s => [s, p.signals[s]])));
    }
  });
});

describe('changing a cockpit', () => {
  it('a new one has three modules with a panel each', () => {
    const p = newCockpit('mine', 'My cockpit');
    sound(p);
    expect([p.zones!.length, p.panels.length, p.controls.length]).toEqual([3, 3, 0]);
  });
  it('every part can be added, and lands clear of the others', () => {
    let p = newCockpit('mine', 'My cockpit');
    for (const part of [...PARTS, ...PARTS]) { const q = p.panels[0]!; p = addItem(p, part.item, q.id).pack; }
    p = changePanel(p, p.panels[0]!.id, { rect: [20, 52, 1160, 500] });
    sound(p);
    expect(p.controls).toHaveLength(2 * PARTS.length);
    const spot = freePlace(p, p.panels[0]!);
    expect(p.controls.every(c => Math.hypot(c.draw!.x - spot.x, c.draw!.y - spot.y) > 60)).toBe(true);
  });
  it('a switch moved onto another panel belongs to it, and to its board', () => {
    let p = cockpits[1]!;
    const c = p.controls.find(x => slotOf(x) === 'L')!, throttle = p.panels.find(q => p.controls.some(x => x.panel === q.id && slotOf(x) === 'T'))!, [x, y, w, h] = throttle.rect as [number, number, number, number];
    p = moveItem(p, c.id, x + w / 2, y + h / 2);
    const now = p.controls.find(o => o.id === c.id)!;
    expect([now.panel, slotOf(now)]).toEqual([throttle.id, 'T']);
    expect(p.signals[now.signals![0]!]!.group).toBe(throttle.name);
    sound(p);
  });
  it('a panel takes its controls along', () => {
    const p = cockpits[0]!, q = p.panels.at(-1)!, mine = p.controls.filter(c => c.panel === q.id), [x, y, w, h] = q.rect as [number, number, number, number], z = p.zones!.find(o => o.id === q.zone)!;
    const taller = changeModule(p, q.zone!, { h: z.h + 200 }), next = changePanel(taller, q.id, { rect: [x, y + 100, w, h] });
    for (const c of mine) expect(placeOf(next.controls.find(o => o.id === c.id)!)).toEqual({ ...placeOf(c), y: c.draw!.y + 100 });
    sound(next);
  });
  it('positions, rest, guard and lights change contacts and channels', () => {
    let { pack: p, id } = addItem(newCockpit('mine', 'Mine'), PARTS[3]!.item, 'panel');
    p = changeItem(p, id, { positions: ['A', 'B', 'C', 'D', 'E'], rest: 2, guard: true });
    let c = p.controls[0]!;
    expect(c.contacts!.map(k => [k.text, k.value])).toEqual([['A', 0], ['B', 1], ['D', 3], ['E', 4], ['guard open (reed)', 1]]);
    p = changeItem(p, id, { hold: true });
    c = p.controls[0]!;
    expect(c.contacts).toHaveLength(6);
    expect(changeItem(p, id, { positions: ['only one'] }).controls[0]).toEqual(c); // too few: stays as it was
    const dial = addItem(p, PARTS.find(x => x.id === 'dial')!.item, 'panel');
    p = changeItem(dial.pack, dial.id, { lights: true });
    expect(p.lights!.map(l => l.slot)).toEqual(['L']);
    sound(p);
    expect(removeItem(p, dial.id).lights).toEqual([]);
  });
  it('labels may be anything, ids stay unique and never change with the label', () => {
    let p = newCockpit('mine', 'Mine');
    const ids = ['PUMP', 'PUMP', 'PUMP 2', '28 V', '✈', 'Šípka|DVĚ', '<b>&"'].map(label => { const r = addItem(p, { ...PARTS[0]!.item, label }, 'panel'); p = r.pack; return r.id; });
    expect(new Set(ids).size).toBe(ids.length);
    p = changeItem(p, ids[0]!, { label: 'OTHER' });
    expect(p.controls[0]!.id).toBe(ids[0]);
    sound(p);
    expect(drillSheet(p, 'left')).not.toContain('<b>');
  });
  it('modules come and go, the last one stays', () => {
    let p = removeModule(removeModule(cockpits[0]!, 'left'), 'front');
    sound(p);
    expect(removeModule(p, 'right')).toBe(p);
    expect(missingModules(p).map(m => m.zone)).toEqual(['left', 'front']);
    p = addModule(p, 'left');
    expect(p.zones!.map(z => z.id)).toEqual(['left', 'right']);
    sound(p);
  });
  it('200 random steps keep it sound, and boards can be sized for the result', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const r = random(seed);
      let p = seed % 3 ? copyCockpit(cockpits[seed % 2]!, 'own-1', 'Mine') : newCockpit('own-1', 'Mine');
      for (let i = 0; i < 200; i++) {
        const step = r.int(10), c = p.controls.length ? r.pick(p.controls) : null, q = p.panels.length ? r.pick(p.panels) : null, z = r.pick(p.zones!);
        if (step < 3 && q) p = addItem(p, r.pick(PARTS).item, q.id, r.int(2) ? { x: r.int(1200), y: r.int(700) } : undefined).pack;
        else if (step < 5 && c) p = moveItem(p, c.id, r.int(1300) - 50, r.int(900) - 50);
        else if (step === 5 && c) p = changeItem(p, c.id, r.pick<Partial<Item>>([{ label: 'X|Y' }, { positions: ['1', '2', '3', '4', '5', '6', '7'] }, { rest: 9 }, { hold: true }, { detents: true }, { guard: true }, { pull: true }, { lights: true }, { note: 'mine' }]), r.pick([undefined, 'T']));
        else if (step === 6 && c) p = r.int(2) ? copyItem(p, c.id).pack : removeItem(p, c.id);
        else if (step === 7 && q) p = changePanel(p, q.id, { rect: [r.int(900) - 50, r.int(700) - 50, r.int(900), r.int(400)], name: r.pick(['A', 'B', '']) });
        else if (step === 8) p = r.int(3) ? addPanel(p, z.id).pack : q ? removePanel(p, q.id) : p;
        else p = r.int(4) ? changeModule(p, z.id, { w: r.int(1600), h: r.int(1000), name: r.pick(['', 'Pit']) }) : missingModules(p).length ? addModule(p, missingModules(p)[0]!.zone) : p.controls.length > 40 ? removeModule(p, z.id) : p;
        if (i % 20 === 0) sound(p, `seed ${seed}, step ${i}`);
      }
      sound(p, `seed ${seed}`);
      const packs = buildCatalog(p, boardPacks, designs), { project } = sizeAll(packs, emptyProject(packs, null), () => ({ volts: '5 V', bus: true, spare: 6 })), cat = withProject(packs, project);
      expect(buildJobs(cat, project, place(cat, project)).jobs.length, `seed ${seed}`).toBeGreaterThan(0);
    }
  });
});

describe('own copies', () => {
  it('keep the profiles of the cockpit they came from', () => {
    const all = files('packs/profiles').map(json), copy = copyCockpit(cockpits[1]!, 'own-1', 'My jet'), again = copyCockpit(copy, 'own-2', 'My second jet');
    sound(copy);
    const profiles = profilesFor(all, again.id, again.source!.from);
    expect(profiles).toHaveLength(8);
    const cat = buildCatalog(removeItem(copy, copy.controls[0]!.id), boardPacks);
    expect(coverage(cat.aircraft, profiles[0]!).used.length).toBeGreaterThan(50);
  });
  it('the drilling sheet is in millimetres', () => {
    const p = cockpits[1]!, svg = drillSheet(p, 'front'), z = p.zones!.find(o => o.id === 'front')!, n = p.controls.filter(c => zoneOf(p, c.panel) === 'front').length;
    expect(svg).toContain(`width="${z.w / 2}mm"`);
    expect(svg.match(/h8M/g)).toHaveLength(n);
    expect(panelAt(p, 'front', 5, 5)).toBeUndefined();
  });
});
