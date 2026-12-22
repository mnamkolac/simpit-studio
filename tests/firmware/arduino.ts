// Compiles sketches with the pinned arduino-cli in .arduino/ (npm run setup:arduino).
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { appendFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { GeneratedFile } from '../../src/targets/types';
import { ROOT, files } from '../packs';

const CLI = `${ROOT}.arduino/arduino-cli${process.platform === 'win32' ? '.exe' : ''}`;
export interface Compiled { name: string; ok: boolean; output: string; warnings: string[]; flash: number; ram: number; hex: string; usb?: { configuration: number; lineState: number } }

const run = (args: string[]) => new Promise<{ code: number; out: string }>(done =>
  execFile(CLI, ['--config-file', `${ROOT}.arduino/arduino-cli.yaml`, ...args], { maxBuffer: 1 << 26 }, (e, out, err) => done({ code: e ? 1 : 0, out: out || err })));

/** Where the core keeps "plugged in" and "port opened", for the simulated USB port */
async function usbVariables(elf: string): Promise<{ configuration: number; lineState: number }> {
  const nm = files('.arduino/data/packages/arduino/tools/avr-gcc').find(f => /\/bin\/avr-nm(\.exe)?$/.test(f))!;
  const out = await new Promise<string>((done, fail) => execFile(ROOT + nm, [elf], (e, o) => (e ? fail(e) : done(o))));
  const at = (name: string) => { const l = out.split(/\r?\n/).find(x => x.includes(name)); if (!l) throw new Error(`no ${name} in ${elf}`); return parseInt(l.slice(4, 8), 16); };
  return { configuration: at('_usbConfiguration'), lineState: at('_usbLineInfo') + 7 };
}

// The same sources with the same tools always give the same firmware, so that is compiled once and kept in build/kept.
// Everything that goes in is part of the name: sources, chip, compiler settings, and the versions tools/setup-arduino pins.
const TOOLS = ['.arduino/arduino-cli.yaml', ...files('tools').filter(f => /arduino/.test(f)), 'tests/firmware/arduino.ts'];
let tools = '';
function nameOf(parts: string[]): string {
  tools ||= TOOLS.map(f => readFileSync(ROOT + f, 'utf8')).join('\0');
  return createHash('sha256').update([tools, ...parts].join('\0')).digest('hex').slice(0, 32);
}
export async function compile(set: string, sources: GeneratedFile[], ino: string, fqbn: string, usb = false): Promise<Compiled> {
  const own = sources.filter(x => x.path.startsWith(dirname(ino) + '/')), kept = `${ROOT}build/kept/${nameOf([ino, fqbn, String(usb), ...own.flatMap(f => [f.path, f.text])])}.json`;
  if (existsSync(kept)) return JSON.parse(await readFile(kept, 'utf8'));
  const c = await compileNow(set, sources, ino, fqbn, usb);
  if (c.ok) { await mkdir(`${ROOT}build/kept`, { recursive: true }); const part = `${kept}.${process.pid}.${set}`; await writeFile(part, JSON.stringify(c)); await rename(part, kept).catch(() => rm(part, { force: true })); }
  return c;
}
async function compileNow(set: string, sources: GeneratedFile[], ino: string, fqbn: string, usb: boolean): Promise<Compiled> {
  if (!existsSync(CLI)) throw new Error('arduino-cli is missing: run "npm run setup:arduino" once (about 60 MB, stays in .arduino/)');
  const name = dirname(ino), dir = `${ROOT}build/${set}/${name}`, out = `${ROOT}build/${set}-out/${name}`;
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  for (const f of sources.filter(x => x.path.startsWith(name + '/'))) await writeFile(`${ROOT}build/${set}/${f.path}`, f.text);
  const build = async () => { const r = await run(['compile', '--fqbn', fqbn, '--warnings', 'all', '--build-path', out, '--json', dir]); return { code: r.code, j: JSON.parse(r.out) }; };
  let { code, j } = await build();
  // Now and then a parallel build dies without a word from the compiler. A mistake in our code always has one, so only that case gets a second try.
  if (code && !/error:/.test(j.compiler_err ?? '')) { await appendFile(`${ROOT}build/retries.log`, `${new Date().toISOString()} ${set}/${name}: ${j.error} ${(j.compiler_out ?? '').slice(-300)}\n`); ({ code, j } = await build()); }
  const sizes: any[] = j.builder_result?.executable_sections_size ?? [];
  const size = (s: string) => sizes.find(x => x.name === s)?.size ?? 0, text = `${j.compiler_err ?? ''}${j.error ?? ''}${j.compiler_err ? '' : (j.compiler_out ?? '').slice(-1500)}`;
  // the library itself has warnings; only those in our own files count
  const ours = text.split(/\r?\n/).filter((l: string) => /(simpit\w*\.h|\.ino)[:(].*warning/.test(l));
  return { name, ok: code === 0 && !!j.success, output: text, warnings: ours, flash: size('text'), ram: size('data'), hex: code ? '' : await readFile(`${out}/${name}.ino.hex`, 'utf8'), ...(usb && !code ? { usb: await usbVariables(`${out}/${name}.ino.elf`) } : {}) };
}
