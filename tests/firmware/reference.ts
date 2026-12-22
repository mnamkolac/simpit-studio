// The owner's reference setup, made complete for the tests.
// PLACEHOLDERS, not facts: what is still unknown gets a stand-in here so that every switch is in the sketch and can be run.
// They live in the tests only; the app keeps asking for the real numbers.
import { buildJobs } from '../../src/core/jobs';
import { type Catalog, buildCatalog, withAircraft } from '../../src/core/model';
import { withProject } from '../../src/core/layout';
import { place } from '../../src/core/place';
import { type Project, addBoard, emptyProject, presetProject, setBoardOption, setCalibration, setFirstBoard } from '../../src/core/project';
import { sizeAll } from '../../src/core/size';
import { suggestAll } from '../../src/core/suggest';
import { target as dcsBios } from '../../src/targets/dcs-bios';
import { target as hidJoystick } from '../../src/targets/hid-joystick';
import { target as simpitLink } from '../../src/targets/simpit-link';
import { build } from '../../src/targets/types';
import { boardPacks, catalog, designs, json } from '../packs';

const PLACEHOLDER_VALUES: Record<string, number> = { 'gear#0': 1, 'mask#0': 1, 'diluter#0': 1 };
export const complete = (p: Project): Project => Object.entries(PLACEHOLDER_VALUES).reduce((q, [k, value]) => setCalibration(q, k, { value }), p);

export function buildAll(cat: Catalog, p: Project, target = dcsBios) {
  const project = buildJobs(cat, p, place(cat, p));
  return { project, ...build(target, project) };
}
/** One board in one slot, with whichever firmware it takes */
export function single(board: string, slot: string, change: (p: Project) => Project = p => p) {
  const cat = catalog(), p = change(complete(setFirstBoard(cat, emptyProject(cat), slot, board)));
  return buildAll(cat, p, cat.board.get(board)!.hidOnly ? hidJoystick : dcsBios);
}

/** An aircraft straight from the importer: one board on the bus, one on USB */
export function imported() {
  const cat = withAircraft(catalog(), json('tests/fixtures/spitfire-list.json'));
  let p = emptyProject(cat);
  cat.aircraft.slots.forEach((s, i) => { p = setFirstBoard(cat, p, s.id, i % 2 ? 'usb-panel-28' : 'panel-56'); });
  return buildAll(cat, p);
}
export const reference = () => { const cat = catalog(); return buildAll(cat, complete(presetProject(cat))); };
/** Exactly what the app shows for the reference setup today, with nothing filled in */
export const asShipped = () => { const cat = catalog(); return buildAll(cat, presetProject(cat)); };
/** Other builds: a ribbon board, boards on USB, and flight controls without a game controller */
export function variants() {
  const cat = catalog();
  let p = complete(presetProject(cat));
  p = setBoardOption(addBoard(cat, p, 'P', 'simpanel28-ribbon'), 'P', 1, { chipAddresses: { U2: '0x22', U3: '0x23' } });
  // spread a selector over the main board and the ribbon board, which share one controller
  p = { ...p, overrides: { 'flaps#4': 'P2:A2', 'salvoL#0': 'P2:D8' }, boards: { ...p.boards, Q: [{ board: 'simpanel28' }] } };
  p = setBoardOption(p, 'Q', 0, { link: 'usb' });
  return buildAll(cat, p);
}

/** The universal firmware on boards of your choice: slot -> board and how it is linked */
export function universal(boards: Record<string, { board: string; link?: 'usb' | 'main' }>, change: (p: Project) => Project = p => p) {
  const cat = catalog();
  let p = complete(emptyProject(cat));
  for (const [slot, { board, link }] of Object.entries(boards)) { p = setFirstBoard(cat, p, slot, board); if (link) p = setBoardOption(p, slot, 0, { link }); }
  p = change(p);
  return buildAll(withProject(cat, p), p, simpitLink);
}

/** One of the drawn aircraft: on the boards the app suggests to newcomers, or on made-to-fit boards on one bus */
export function warbird(id: string, how: 'shop' | 'bus' = 'bus', target = dcsBios) {
  const cat = buildCatalog(json(`packs/aircraft/${id}.json`), boardPacks, designs), empty = emptyProject(cat, null);
  const p = how === 'shop' ? suggestAll(cat, empty) : sizeAll(cat, empty, () => ({ volts: '5 V', bus: true, spare: 4 })).project;
  return buildAll(withProject(cat, p), p, target);
}
