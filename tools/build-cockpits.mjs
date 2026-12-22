// Writes packs/aircraft/<cockpit>.json and packs/profiles/<cockpit>-<aircraft>.json from tools/cockpits/*.mjs.
// npm run cockpits -- "<folder with the DCS-BIOS lists>"   (default: where DCS-BIOS installs them)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { buildPack, buildProfile } from './cockpit.mjs';
import * as jet from './cockpits/jet.mjs';
import * as warbird from './cockpits/warbird.mjs';
import { packText } from './import-aircraft.mjs';

const lists = process.argv[2] ?? join(homedir(), 'Saved Games', 'DCS', 'Scripts', 'DCS-BIOS', 'doc', 'json');
if (!existsSync(lists)) { console.error(`No DCS-BIOS lists in ${lists}`); process.exit(1); }
const json = name => JSON.parse(readFileSync(join(lists, `${name}.json`), 'utf8'));
const aliases = existsSync(join(lists, 'AircraftAliases.json')) ? json('AircraftAliases') : {};

let bad = 0;
mkdirSync('packs/profiles', { recursive: true });
for (const { cockpit, aircraft } of [warbird, jet]) {
  const pack = buildPack(cockpit), planned = { ...cockpit, aircraft };
  writeFileSync(`packs/aircraft/${pack.id}.json`, packText(pack));
  console.log(`${pack.name}: ${pack.controls.length} controls`);
  for (const [letter, plane] of Object.entries(aircraft)) {
    const names = Object.entries(aliases).filter(([, uses]) => uses.includes(plane.list)).map(([name]) => name);
    const { profile, errors } = buildProfile(planned, letter, plane, json(plane.list), [...new Set([...names, ...(plane.match ?? [plane.list])])]);
    writeFileSync(`packs/profiles/${profile.id}.json`, packText(profile));
    const used = new Set(profile.map.map(w => w.from));
    console.log(`  ${plane.name}: ${used.size} signals, ${profile.out.length} lamps, ${profile.left.length} lines left over; known to DCS as ${profile.match.join(', ')}`);
    for (const e of errors) { bad++; console.log(`    ! ${e}`); }
  }
}
process.exit(bad ? 1 : 0);
