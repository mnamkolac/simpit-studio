// schemas/*.schema.json -> src/generated: TypeScript types, and validators as plain code
// (compiled here, so the app needs neither Ajv nor eval at run time).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import Ajv2020 from 'ajv/dist/2020.js';
import standalone from 'ajv/dist/standalone/index.js';
import { compile } from 'json-schema-to-typescript';

const root = new URL('../', import.meta.url);
const out = new URL('src/generated/', root);
const SCHEMAS = { 'aircraft-pack': 'AircraftPack', 'board-design': 'BoardDesign', 'board-pack': 'BoardPack', 'own-board': 'OwnBoard', profile: 'Profile', project: 'Project', 'project-v1': 'ProjectV1' };

await mkdir(out, { recursive: true });
const load = async file => JSON.parse(await readFile(new URL(`schemas/${file}.schema.json`, root), 'utf8'));
// The project holds whole designs and boards: their schemas are copied in where the project refers to them.
const parts = Object.fromEntries(await Promise.all(['board-design', 'own-board', 'profile'].map(async f => { const { $id, $schema: _, ...rest } = await load(f); return [$id, flat(rest, rest.$defs)]; })));
/** Without $defs of its own, so it can stand inside another schema */
function flat(x, defs) { return x && typeof x === 'object' ? (typeof x.$ref === 'string' && x.$ref.startsWith('#/$defs/') ? { ...flat(defs[x.$ref.slice(8)], defs), ...(x.description ? { description: x.description } : {}) } : Array.isArray(x) ? x.map(y => flat(y, defs)) : Object.fromEntries(Object.entries(x).filter(([k]) => k !== '$defs').map(([k, v]) => [k, flat(v, defs)]))) : x; }
const inline = x => (x && typeof x === 'object' ? (parts[x.$ref] ? parts[x.$ref] : Array.isArray(x) ? x.map(inline) : Object.fromEntries(Object.entries(x).map(([k, v]) => [k, inline(v)]))) : x);
const ajv = new Ajv2020({ allErrors: true, allowUnionTypes: true, code: { source: true, esm: true } });
const names = {};
for (const [file, name] of Object.entries(SCHEMAS)) {
  const schema = inline(await load(file));
  ajv.addSchema(schema);
  names[`valid${name}`] = schema.$id;
  const ts = await compile({ ...schema, title: name, $id: undefined }, name, { bannerComment: `// Generated from schemas/${file}.schema.json. Do not edit.`, additionalProperties: true });
  await writeFile(new URL(`${file}.d.ts`, out), ts);
}
// Ajv asks for its text length helper with require(), which a browser doesn't have. It counts characters, not UTF-16 units.
const code = standalone.default(ajv, names).replaceAll('require("ajv/dist/runtime/ucs2length").default', '(t => [...t].length)');
if (/\brequire\(/.test(code)) throw new Error('The validators need another helper of Ajv: put it in here.');
await writeFile(new URL('validators.js', out), '// Generated from schemas/. Do not edit.\n' + code);
await writeFile(new URL('validators.d.ts', out), `// Generated. Do not edit.
export interface Issue { instancePath: string; message?: string }
export interface Validator { (data: unknown): boolean; errors?: Issue[] | null }
${Object.keys(names).map(n => `export const ${n}: Validator;`).join('\n')}
`);
console.log(`generated ${Object.keys(SCHEMAS).length} types and validators`);
