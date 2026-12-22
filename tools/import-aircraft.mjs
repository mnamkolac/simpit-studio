// Makes an aircraft pack from a DCS-BIOS control list, the same way the page does it:
//   node tools/import-aircraft.mjs "<path>\SpitfireLFMkIX.json" "Spitfire LF Mk IX" [order]
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { importControls } from '../src/importer/dcs-bios.ts';

/** One line per signal, panel, slot and control, so that a new import gives a readable diff. */
export function packText(pack) {
  const line = (v, pad) => (Array.isArray(v) ? `[\n${v.map(x => `${pad}  ${JSON.stringify(x)}`).join(',\n')}\n${pad}]` : `{\n${Object.entries(v).map(([k, x]) => `${pad}  ${JSON.stringify(k)}: ${JSON.stringify(x)}`).join(',\n')}\n${pad}}`);
  return `{\n${Object.entries(pack).map(([k, v]) => `  ${JSON.stringify(k)}: ${v && typeof v === 'object' ? line(v, '  ') : JSON.stringify(v)}`).join(',\n')}\n}\n`;
}

if (process.argv[1]?.endsWith('import-aircraft.mjs')) {
  const [file, name, order] = process.argv.slice(2), module = basename(file, '.json');
  const got = importControls(JSON.parse(readFileSync(file, 'utf8')), module, new Date().toISOString().slice(0, 10), name);
  if (!got) throw new Error(`${file} is not a DCS-BIOS control list`);
  const { $schema, format, version, ...rest } = got.pack, out = new URL(`../packs/aircraft/${got.pack.id}.json`, import.meta.url);
  writeFileSync(out, packText({ $schema: '../../schemas/aircraft-pack.schema.json', format, version, ...(order ? { order: +order } : {}), ...rest }));
  console.log(out.pathname, `${got.pack.controls.length} controls, ${got.pack.slots.length} boards.`, got.notes.join(' '));
}
