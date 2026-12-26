// Writes packs/aircraft/<id>.json and its profiles for DCS, X-Plane and MSFS from tools/aircraft/*.mjs.
// npm run aircraft -- "<folder with the DCS-BIOS lists>"   (default: where DCS-BIOS installs them)
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { buildAircraft } from './aircraft.mjs';
import { aircraft as bf109 } from './aircraft/bf109.mjs';
import { aircraft as f4u } from './aircraft/f4u.mjs';
import { aircraft as p47 } from './aircraft/p47.mjs';
import { simProfiles } from './aircraft/sims.mjs';
import { aircraft as spitfire } from './aircraft/spitfire.mjs';
import { packText } from './import-aircraft.mjs';

const lists = process.argv[2] ?? join(homedir(), 'Saved Games', 'DCS', 'Scripts', 'DCS-BIOS', 'doc', 'json');
if (!existsSync(lists)) { console.error(`No DCS-BIOS lists in ${lists}`); process.exit(1); }
const json = name => JSON.parse(readFileSync(join(lists, `${name}.json`), 'utf8'));
const aliases = existsSync(join(lists, 'AircraftAliases.json')) ? json('AircraftAliases') : {}, today = new Date().toISOString().slice(0, 10);

let bad = 0;
for (const d of [spitfire, p47, f4u, bf109]) {
  const { pack, errors } = buildAircraft(d, json(d.module), JSON.parse(readFileSync(new URL(`./aircraft/keys-${d.module}.json`, import.meta.url), 'utf8')), today);
  const match = Object.entries(aliases).filter(([, uses]) => uses.includes(d.module)).map(([name]) => name);
  if (errors.length) { bad++; console.log(`${d.name}: not written`); for (const e of errors) console.log(`  ! ${e}`); continue; }
  writeFileSync(`packs/aircraft/${pack.id}.json`, packText(pack));
  writeFileSync(`packs/profiles/${pack.id}-dcs.json`, packText({
    $schema: '../../schemas/profile.schema.json', format: 'simpit-profile', version: 1, id: `${pack.id}-dcs`, order: d.order * 100, cockpit: pack.id, name: pack.name, sim: 'dcs', simName: 'DCS', match: match.length ? match : [d.module], same: true,
    about: "The cockpit's own aircraft: every switch goes to DCS under its own name.", map: [], out: [],
  }));
  for (const p of simProfiles(pack, d.order * 100)) writeFileSync(`packs/profiles/${p.id}.json`, packText(p));
  const count = s => pack.controls.flatMap(c => c.contacts ?? []).filter(k => k.slot === s).length;
  console.log(`${pack.name}: ${pack.controls.length} controls, ${pack.slots.map(s => `${s.name} ${count(s.id)}`).join(', ')}; known to DCS as ${match.join(', ') || d.module}`);
}
process.exit(bad ? 1 : 0);
