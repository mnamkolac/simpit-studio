// Puts arduino-cli, the AVR core and the libraries into .arduino/, all at pinned versions.
// Nothing outside this folder is touched: your own Arduino install stays as it is.
//   node tools/setup-arduino.mjs
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const PIN = JSON.parse(await readFile(new URL('../firmware/versions.json', import.meta.url), 'utf8'));
const dir = fileURLToPath(new URL('../.arduino/', import.meta.url));
const cli = dir + (process.platform === 'win32' ? 'arduino-cli.exe' : 'arduino-cli');
const run = (exe, args, opt = {}) => execFileSync(exe, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], ...opt });

await mkdir(dir, { recursive: true });
await writeFile(dir + 'arduino-cli.yaml', `directories:\n  data: ${JSON.stringify(dir + 'data')}\n  downloads: ${JSON.stringify(dir + 'downloads')}\n  user: ${JSON.stringify(dir + 'user')}\nlibrary:\n  enable_unsafe_install: false\n`);

if (!existsSync(cli) || !run(cli, ['version']).includes(PIN.arduinoCli.version)) {
  if (process.platform !== 'win32') throw new Error(`Put arduino-cli ${PIN.arduinoCli.version} into ${dir} yourself: only Windows is automated.`);
  const url = `https://downloads.arduino.cc/arduino-cli/arduino-cli_${PIN.arduinoCli.version}_Windows_64bit.zip`;
  console.log('downloading', url);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const zip = Buffer.from(await res.arrayBuffer()), sum = createHash('sha256').update(zip).digest('hex');
  if (sum !== PIN.arduinoCli.sha256) throw new Error(`Checksum is ${sum}, expected ${PIN.arduinoCli.sha256}. Not installed.`);
  await writeFile(dir + 'cli.zip', zip);
  run(process.env.SystemRoot + '\\System32\\tar.exe', ['-xf', dir + 'cli.zip', '-C', dir]);
  await rm(dir + 'cli.zip');
}
const ard = (...args) => run(cli, ['--config-file', dir + 'arduino-cli.yaml', ...args]);
console.log(ard('version').trim());
const cores = JSON.parse(ard('core', 'list', '--json')).platforms ?? [];
if (!cores.some(c => c.id === 'arduino:avr' && c.installed_version === PIN.core)) { ard('core', 'update-index'); ard('core', 'install', `arduino:avr@${PIN.core}`); }
const libs = JSON.parse(ard('lib', 'list', '--json')).installed_libraries ?? [];
for (const [name, version] of Object.entries(PIN.libraries))
  if (!libs.some(l => l.library.name === name && l.library.version === version)) { ard('lib', 'update-index'); ard('lib', 'install', `${name}@${version}`, '--no-deps'); }
// Libraries that are not in the Arduino index. The checksum covers the files the compiler reads, not the zip around them.
async function checksum(lib) {
  const sum = createHash('sha256');
  for (const f of ['library.properties', ...(await readdir(lib + '/src', { recursive: true })).map(x => 'src/' + x.replaceAll('\\', '/')).filter(x => /\.\w+$/.test(x)).sort()]) sum.update(f + '\0').update((await readFile(lib + '/' + f, 'utf8')).replace(/\r\n/g, '\n'));
  return sum.digest('hex');
}
for (const [name, { repo, tag, sha256 }] of Object.entries(PIN.fromGitHub)) {
  const lib = `${dir}user/libraries/${name}`;
  if (existsSync(lib) && await checksum(lib) === sha256) continue;
  if (process.platform !== 'win32') throw new Error(`Put ${repo} ${tag} into ${lib} yourself: only Windows is automated.`);
  const url = `https://github.com/${repo}/archive/refs/tags/${tag}.zip`, tmp = `${dir}downloads/${name}`;
  console.log('downloading', url);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  await rm(tmp, { recursive: true, force: true });
  await mkdir(tmp, { recursive: true });
  await writeFile(tmp + '.zip', Buffer.from(await res.arrayBuffer()));
  run(process.env.SystemRoot + '\\System32\\tar.exe', ['-xf', tmp + '.zip', '-C', tmp, '--strip-components', '1']);
  const sum = await checksum(tmp);
  if (sum !== sha256) throw new Error(`${name}: checksum is ${sum}, expected ${sha256}. Not installed.`);
  await rm(lib, { recursive: true, force: true });
  await mkdir(dir + 'user/libraries', { recursive: true });
  await rename(tmp, lib);
}
console.log(ard('core', 'list').trim() + '\n' + ard('lib', 'list').trim());
