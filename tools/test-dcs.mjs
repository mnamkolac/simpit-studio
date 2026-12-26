// Tries every switch of an aircraft in the running DCS, over DCS-BIOS, and reads back whether it moved. Needs no boards.
// npm run test:dcs            sit in the aircraft on the ground, engine off, then start it
// The result is also written to build/dcs-test/<aircraft>.txt
import { createSocket } from 'node:dgram';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir, networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { runnerImport } from 'vite';
import { care } from './aircraft/dcs-care.mjs';

const load = async file => (await runnerImport(file, { configFile: false, logLevel: 'error' })).module;
const [{ DcsBios }, { check, report, Heard }] = [await load('./src/link/sims/dcs.ts'), await load('./src/link/check.ts')];
const json = f => JSON.parse(readFileSync(f, 'utf8')), all = dir => readdirSync(dir).filter(f => f.endsWith('.json')).map(f => json(join(dir, f)));
const lists = ['DCS', 'DCS.openbeta'].map(d => join(homedir(), 'Saved Games', d, 'Scripts', 'DCS-BIOS', 'doc', 'json')).find(existsSync);
if (!lists) { console.error('DCS-BIOS is not installed here: no Saved Games\\DCS\\Scripts\\DCS-BIOS.'); process.exit(1); }
const packs = all('packs/aircraft').filter(p => care[p.id]), own = all('packs/profiles').filter(p => p.same && care[p.cockpit]);

const io = {
  udp: ({ port, group }, on) => new Promise((ok, no) => {
    const s = createSocket({ type: 'udp4', reuseAddr: true }).on('message', d => on(d)).once('error', no);
    s.bind(port, () => {
      for (const a of ['127.0.0.1', ...Object.values(networkInterfaces()).flat().filter(i => i.family === 'IPv4' && !i.internal).map(i => i.address)]) try { if (group) s.addMembership(group, a); } catch { /* this one can't */ }
      ok({ send: (d, host, to) => s.send(d, to, host), close: () => s.close() });
    });
  }),
  text: async name => { const f = join(lists, name.replace('dcs-bios/', '')); return existsSync(f) ? readFileSync(f, 'utf8') : null; },
};
const wait = ms => new Promise(r => setTimeout(r, ms)), keys = createInterface({ input: process.stdin, output: process.stdout }), quick = process.argv.includes('--yes');
const heard = new Heard(), SPEED = 'IAS_US_INT';
const sim = new DcsBios(io, { changed() {}, start() {}, value: (n, v) => heard.value(n, v), say: t => console.log(t) });
await sim.open();
const timer = setInterval(() => sim.tick(performance.now()), 20);
const end = async code => { clearInterval(timer); sim.close(); keys.close(); process.exit(code); };

console.log('Waiting for DCS. Start a mission and sit in the aircraft: P-51D, Spitfire, P-47D, F4U-1D or Bf 109 K-4.\nStand on the ground, engine off. Ctrl+C stops the test.');
let pack = null, told = '';
while (!pack) {
  await wait(200);
  if (sim.state !== 'flying') continue;
  const profile = own.find(p => p.match?.includes(sim.aircraft));
  pack = packs.find(p => p.id === profile?.cockpit) ?? null;
  if (!pack && told !== sim.aircraft) { told = sim.aircraft; console.log(`You are in a ${told}. This test knows ${own.map(p => p.name).join(', ')}.`); }
}
const signals = [...new Set(pack.controls.flatMap(c => (c.logic ?? []).flatMap(l => (l.mode === 'follow' ? [l.signal, l.readback] : [l.signal]))))];
sim.watch([...signals, SPEED]);
for (let t = 0; t < 40 && signals.some(s => !heard.values.has(s) && !sim.unknown.has(s)); t++) await wait(100); // the export goes round once in a second or two
console.log(`\nConnected: ${sim.aircraft}. The switches in the cockpit will move by themselves for a few minutes and are put back afterwards.\nJettison, triggers, starter and landing gear are left alone.`);
if (!quick) await keys.question('Press Enter to start. ');
if ((heard.values.get(SPEED) ?? 0) > 30) { console.log('You are moving. Stop the aircraft on the ground first, then start this test again.'); await end(1); }

const began = Date.now();
const found = await check(pack, sim, heard, {
  wait, say: t => console.log(t),
  ask: async text => { if (quick) return null; const a = (await keys.question(`  ${text}  y = yes, n = no, Enter = skip: `)).trim().toLowerCase(); return a.startsWith('y') ? true : a.startsWith('n') ? false : null; },
}, care[pack.id]);
const text = report(pack, sim.aircraft, found);
mkdirSync('build/dcs-test', { recursive: true });
writeFileSync(`build/dcs-test/${pack.id}.txt`, text);
writeFileSync(`build/dcs-test/${pack.id}.json`, JSON.stringify(found, null, 1));
console.log(`\n${text}\nTook ${Math.round((Date.now() - began) / 1000)} s. Kept in build/dcs-test/${pack.id}.txt`);
await end(0);
