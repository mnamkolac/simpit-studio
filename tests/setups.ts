// A setup nobody planned: any boards, as many as somebody likes, panels moved around, pins set by hand.
import type { AircraftPack } from '../src/generated/aircraft-pack';
import { movePanel, wiredPanels, withProject } from '../src/core/layout';
import { withAircraft } from '../src/core/model';
import { addBoards, suggestOne } from '../src/core/suggest';
import { target as bindings } from '../src/targets/bindings-sheet';
import { target as dcsBios } from '../src/targets/dcs-bios';
import { target as joystick } from '../src/targets/hid-joystick';
import { target as parts } from '../src/targets/parts-list';
import { target as link } from '../src/targets/simpit-link';
import { target as wiring } from '../src/targets/wiring-sheet';
import { catalog, random, randomProject } from './packs';

export const targets = [dcsBios, link, joystick, wiring, bindings, parts];

export function setup(pack: AircraftPack, seed: number) {
  const packs = withAircraft(catalog(), pack), r = random(seed * 7919);
  let p = randomProject(seed, packs, true);
  for (let i = r.int(3); i; i--) {
    const cat = withProject(packs, p), panel = r.pick(wiredPanels(cat)).id;
    p = movePanel(packs, p, panel, r.pick(['', ...cat.aircraft.slots.map(s => s.id)]));
  }
  const slots = () => withProject(packs, p).aircraft.slots;
  if (r.int(2)) p = suggestOne(packs, p, r.pick(slots()).id);
  if (r.int(2)) p = addBoards(packs, p, r.pick(slots()).id);
  return { packs, p };
}
