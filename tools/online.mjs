// Fills build/online/, a clone of the public GitHub repository, with the source and the finished page.
// Working notes stay here, and nothing goes out that contains the name of the Windows user.
//   once:  git clone https://github.com/mnamkolac/simpit-studio build/online
//   then:  npm run build; npm run online      and commit and push in build/online
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { userInfo } from 'node:os';
import { basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url), out = new URL('build/online/', root), PRIVATE = ['CLAUDE.md', 'docs/M1-proposal.md'];
if (!existsSync(new URL('.git', out))) throw new Error('build/online is not a clone of the public repository yet: see the top of this file.');
const files = execFileSync('git', ['ls-files', '-z'], { cwd: fileURLToPath(root), encoding: 'utf8' }).split('\0').filter(f => f && !PRIVATE.includes(f));

// A fresh start, so that deleted files disappear there too
for (const f of await readdir(out)) if (f !== '.git') await rm(new URL(f, out), { recursive: true });
const put = async (name, data) => { const to = new URL(name, out); await mkdir(dirname(fileURLToPath(to)), { recursive: true }); await writeFile(to, data); };
for (const f of files) { const to = new URL(f, out); await mkdir(dirname(fileURLToPath(to)), { recursive: true }); await copyFile(new URL(f, root), to); }

// The key lists come from the files of DCS: only the names our packs and descriptions use go out, which is all that npm run aircraft and the tests need.
for (const f of files.filter(x => /^tools\/aircraft\/keys-.*\.json$/.test(x))) {
  const { switches, names } = JSON.parse(await readFile(new URL(f, root), 'utf8')), used = new Set();
  for (const p of files.filter(x => /^packs\/aircraft\/.*\.json$/.test(x))) { const pack = JSON.parse(await readFile(new URL(p, root), 'utf8')); if (f.endsWith(`-${pack.source?.module}.json`)) JSON.stringify(pack, (_, v) => { if (typeof v === 'string') used.add(v); return v; }); }
  const words = (await Promise.all(files.filter(x => /^tools\/aircraft\/.*\.mjs$/.test(x)).map(x => readFile(new URL(x, root), 'utf8')))).join('\n');
  for (const n of names) if (words.includes(n)) used.add(n);
  const some = Object.entries(switches).map(([s, by]) => [s, Object.fromEntries(Object.entries(by).filter(([, n]) => used.has(n)))]).filter(([, by]) => Object.keys(by).length);
  await put(f, JSON.stringify({ switches: Object.fromEntries(some), names: names.filter(n => used.has(n)) }, null, 1) + '\n');
}
// GitHub Pages shows the folder docs/
await put('docs/index.html', await readFile(new URL('dist/index.html', root)));
await put('docs/.nojekyll', '');
// The list of versions speaks of tags that only exist here
const readme = (await readFile(new URL('README.md', root), 'utf8')).replace(/\r\n/g, '\n'), shorter = readme.replace(/## Versions to pick from\n[\s\S]*?(?=\n## )/, '').replace(/\n{3,}/g, '\n\n');
if (shorter === readme) throw new Error('The list of versions was not found in the README.');
await put('README.md', shorter);

const text = async p => (await readFile(new URL(p, root), 'utf8')).replace(/\r\n/g, '\n').trim(), line = '='.repeat(78);
const parts = [
  ['lit-html, Google LLC, BSD-3-Clause, https://github.com/lit/lit', 'node_modules/lit-html/LICENSE'],
  ['fflate, Arjun Barrett, MIT, https://github.com/101arrowz/fflate', 'node_modules/fflate/LICENSE'],
  ['Barlow and Barlow Condensed (fonts), SIL Open Font License 1.1, https://github.com/jpt/barlow', 'node_modules/@fontsource/barlow/LICENSE'],
];
await put('THIRD-PARTY-LICENSES.txt', `Parts of SimPit I/O Studio made by others.

${line}\nControl lists\n${line}

The identifiers, numbers and descriptions of the P-51D, Spitfire, P-47D, F4U-1D and Bf 109 K-4 controls in
packs/ and tests/fixtures/ come from DCS-BIOS, https://github.com/DCS-Skunkworks/dcs-bios,
GNU General Public License version 3 (see LICENSE), changed into another format in December 2026.

${(await Promise.all(parts.map(async ([name, file]) => `${line}\n${name}\n${line}\n\n${await text(file)}`))).join('\n\n')}

${line}\nUsed by the generated sketches, not included here\n${line}

DCS-BIOS Arduino library (MIT), https://github.com/DCS-Skunkworks/dcs-bios-arduino-library
ArduinoJoystickLibrary (LGPL 3), https://github.com/MHeironimus/ArduinoJoystickLibrary
`);

const names = [userInfo().username, basename(userInfo().homedir)].map(n => n.toLowerCase()), bad = [];
for (const f of await readdir(out, { recursive: true })) {
  if (/^\.git([\\/]|$)/.test(f)) continue;
  const t = (await readFile(new URL(f.replaceAll('\\', '/'), out), 'latin1').catch(() => '')).replace(/base64,[A-Za-z0-9+/=]+/g, ''); // letters in a font mean nothing
  if (names.some(n => t.toLowerCase().includes(n)) || /[\w.+-]+@(gmail|outlook|seznam|icloud|privaterelay)\./i.test(t)) bad.push(f);
}
if (bad.length) { await Promise.all(bad.map(f => rm(new URL(f.replaceAll('\\', '/'), out)))); throw new Error(`Private details in ${bad.join(', ')}. Taken out again; clean them first.`); }
if (!existsSync(new URL('LICENSE', out))) throw new Error('LICENSE is missing.');
console.log(`build/online: ${files.length} files of the source, the page and the licenses`);
