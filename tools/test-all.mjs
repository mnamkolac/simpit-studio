// Runs every test file in its own process, several at once, those first that took longest the last time. `npm run test:all [part of a name]`
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';

const want = process.argv[2] ?? '', files = readdirSync('tests', { recursive: true }).map(f => `tests/${f.replace(/\\/g, '/')}`).filter(f => f.endsWith('.test.ts') && f.includes(want));
const TIMES = 'build/test-times.json', times = existsSync(TIMES) ? JSON.parse(readFileSync(TIMES, 'utf8')) : {};
const weight = f => times[f] ?? (f.includes('/firmware/') ? 1000 : f.includes('/parity/') ? 100 : 0) + readFileSync(f).length / 1e4;
const todo = [...files].sort((a, b) => weight(b) - weight(a)), at = Math.max(2, Math.floor(availableParallelism() * 0.75)), started = Date.now(), bad = [];
let passed = 0;
const run = file => new Promise(done => {
  const p = spawn(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', file, '--no-file-parallelism'], { env: { ...process.env, NO_COLOR: '1' } });
  let out = '';
  const from = Date.now();
  p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; });
  p.on('close', code => { times[file] = Date.now() - from; passed += Number(/Tests .*?(\d+) passed/.exec(out)?.[1] ?? 0); if (code) bad.push(`##### ${file}\n${out.trim().split('\n').slice(0, 60).join('\n')}`); done(); });
});
await Promise.all(Array.from({ length: at }, async () => { while (todo.length) await run(todo.shift()); }));
mkdirSync('build', { recursive: true });
writeFileSync(TIMES, JSON.stringify(times, null, 1));
if (want === '' || process.argv.includes('--times')) console.log(files.sort((a, b) => times[b] - times[a]).slice(0, 8).map(f => `${(times[f] / 1000).toFixed(1).padStart(6)} s  ${f}`).join('\n'));
console.log(`${bad.join('\n\n')}${bad.length ? '\n\n' : ''}${passed} tests passed in ${files.length} files, ${bad.length} file${bad.length === 1 ? '' : 's'} failed, ${Math.round((Date.now() - started) / 1000)} s, ${at} at once`);
process.exit(bad.length ? 1 : 0);
