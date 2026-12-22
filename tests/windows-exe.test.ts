// The finished Windows app from outside: starts it, presses its buttons, and listens where DCS, X-Plane and MSFS would.
// Opens a window, so it runs only when asked:  $env:SIMPIT_EXE='src-tauri\target\release\simpit-studio.exe'; npx vitest run tests/windows-exe.test.ts
// Not while a sim is running: it takes the sims' own ports.
import { type ChildProcess, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import { type Server, createServer as createPipe } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Profile } from '../src/generated/profile';
import { PIPE } from '../src/link/sims/msfs';
import { PaperDcs, PaperMsfs, PaperXPlane } from './link/paper';
import { json } from './packs';

const EXE = process.env.SIMPIT_EXE, DEBUG = 9333, wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const names = (p: Profile) => ({ sets: p.map.map(w => w.to).filter(x => x !== undefined), acts: p.map.flatMap(w => w.acts ?? []).filter(x => x !== null), reads: p.out.map(l => l.from) });
const short = (n: string) => n.replace(/^\w+:/, '');

describe.skipIf(!EXE)('the Windows app', () => {
  const dcs = new PaperDcs('P-51D-30-NA', 'p-51d'), xplane = new PaperXPlane(), msfs = new PaperMsfs(), closers: (() => void)[] = [];
  let lost = 0; // answers that never came: a page that is still loading drops what it was asked
  let app: ChildProcess, call: (js: string) => Promise<any>;
  const until = async (js: string, ms = 15_000) => { const end = Date.now() + ms; let got; while (!(got = await Promise.race([call(js), wait(3000).then(() => void lost++)])) && Date.now() < end) await wait(100); return got; };
  const start = () => call(`(() => { const f = document.querySelector('#flyhost'), c = f.querySelector('[data-live=screen]'); if (!c.checked) c.click(); f.querySelector('[data-live=start]').click(); })()`);
  const stop = () => call(`document.querySelector('#flyhost [data-live=stop]').click()`);

  beforeAll(async () => {
    // DCS: exports by multicast, commands to port 7778
    const ear = createSocket('udp4').on('message', d => dcs.hears(d)), mouth = createSocket('udp4');
    await new Promise<void>((ok, no) => ear.once('error', no).bind(7778, '127.0.0.1', ok));
    const beat = setInterval(() => { if (dcs.on) mouth.send(dcs.exports(), 5010, '239.255.50.10'); }, 40);
    // X-Plane: web server on 8086
    const web = createServer((q, a) => { const got = xplane.json(`http://127.0.0.1:8086${q.url}`); if (!got) return void q.socket.destroy(); a.writeHead(got.status, { 'content-type': 'application/json' }).end(JSON.stringify(got.body)); });
    web.on('upgrade', (q, s) => {
      s.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(`${q.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')}\r\n\r\n`);
      const text = (t: string) => { const b = Buffer.from(t), h = b.length < 126 ? Buffer.from([0x81, b.length]) : b.length < 65536 ? Buffer.from([0x81, 126, b.length >> 8, b.length & 255]) : Buffer.concat([Buffer.from([0x81, 127, 0, 0, 0, 0]), Buffer.from(Uint32Array.of(b.length).buffer).reverse()]); s.write(Buffer.concat([h, b])); };
      const to = xplane.connect({ text, close: () => s.destroy() });
      let left = Buffer.alloc(0);
      s.on('error', () => {}).on('data', d => {
        left = Buffer.concat([left, d]);
        for (;;) {
          if (left.length < 6) return;
          let n = left[1]! & 127, at = 2;
          if (n === 126) { n = left.readUInt16BE(2); at = 4; } else if (n === 127) { n = left.readUInt32BE(6); at = 10; }
          if (left.length < at + 4 + n) return;
          const mask = left.subarray(at, at + 4), body = Buffer.from(left.subarray(at + 4, at + 4 + n)).map((x, i) => x ^ mask[i % 4]!), kind = left[0]! & 15;
          left = left.subarray(at + 4 + n);
          if (kind === 1) to.send(Buffer.from(body).toString()); else if (kind === 8) return void s.end();
        }
      });
    });
    // MSFS: the pipe of SimConnect
    const pipe: Server = createPipe(s => { if (!msfs.on) return void s.destroy(); const to = msfs.connect({ data: d => void s.write(d), close: () => s.destroy() }); s.on('error', () => {}).on('data', d => to.send(new Uint8Array(d))); });
    for (const [server, at] of [[web, { port: 8086, host: '127.0.0.1' }], [pipe, { path: PIPE }]] as const) await new Promise<void>((ok, no) => (server as Server).once('error', no).listen(at, ok));
    const tick = setInterval(() => { xplane.update(); msfs.update(); }, 100);
    closers.push(() => { clearInterval(beat); clearInterval(tick); ear.close(); mouth.close(); web.closeAllConnections(); web.close(); pipe.close(); });

    app = spawn(resolve(EXE!), [], { env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${DEBUG}`, WEBVIEW2_USER_DATA_FOLDER: mkdtempSync(join(tmpdir(), 'simpit-')), SIMPIT_ARDUINO: resolve('.arduino') }, stdio: 'ignore' });
    closers.push(() => app.kill());
    let page: { webSocketDebuggerUrl: string } | undefined;
    for (let i = 0; i < 150 && !page; i++) { await wait(100); page = (await fetch(`http://127.0.0.1:${DEBUG}/json`).then(r => r.json(), () => []) as { type: string; webSocketDebuggerUrl: string }[]).find(p => p.type === 'page'); }
    const line = new WebSocket(page!.webSocketDebuggerUrl), open = new Map<number, (m: any) => void>();
    await new Promise(r => { line.onopen = r; });
    line.onmessage = m => { const d = JSON.parse(String(m.data)); open.get(d.id)?.(d); open.delete(d.id); };
    let n = 0;
    call = expression => new Promise((ok, no) => { const id = ++n; open.set(id, m => (m.result?.exceptionDetails ? no(new Error(JSON.stringify(m.result.exceptionDetails).slice(0, 600))) : ok(m.result?.result?.value))); line.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); });
    closers.push(() => line.close());
    expect(await until(`document.querySelectorAll('#step-start .pick').length`)).toBe(3); // the start page; the tests below use the full page
    expect(await until(`(location.hash = '#/all', !!document.querySelector('#flyhost [data-live=start]'))`)).toBe(true);
  }, 60_000);
  afterAll(() => { for (const c of closers.reverse()) c(); if (lost) console.log('questions without an answer:', lost); });

  it('sends the switches of the P-51D to DCS, and hears it', async () => {
    dcs.on = true;
    await start();
    expect(await until(`/P-51D/.test(document.querySelector('.lside, #flyhost').textContent)`)).toBe(true);
    for (let i = 0; i < 100 && dcs.lines.length < 20; i++) await wait(100);
    expect(dcs.lines.length).toBeGreaterThanOrEqual(20);
    await stop(); dcs.on = false;
  }, 40_000);
  it('sends them to X-Plane', async () => {
    const p = names(json('packs/profiles/p-51d-xplane.json'));
    for (const n of [...p.sets, ...p.reads].filter(x => x.startsWith('dref:'))) { const [, name, at] = /^dref:([^[]+)(\[\d+\])?$/.exec(n)!; if (!xplane.values.has(name!)) xplane.values.set(name!, at ? new Array(16).fill(-1) : -1); }
    xplane.commands = p.acts.filter(x => x.startsWith('cmd:')).map(short); xplane.on = true;
    const changed = () => [...xplane.values.values()].filter(v => (Array.isArray(v) ? v.some(x => x !== -1) : v !== -1)).length;
    await start();
    for (let i = 0; i < 200 && changed() < 10; i++) await wait(100);
    expect(changed()).toBeGreaterThanOrEqual(10);
    await stop(); xplane.on = false;
  }, 40_000);
  it('sends them to MSFS', async () => {
    const p = names(json('packs/profiles/p-51d-msfs.json'));
    for (const n of [...p.sets, ...p.reads].filter(x => x.startsWith('var:'))) msfs.values.set(short(n).split(',')[0]!, 0);
    for (const n of [...p.sets, ...p.acts].filter(x => x.startsWith('event:'))) msfs.known.add(short(n).split(' ')[0]!);
    msfs.on = true; msfs.title = 'P-51D Mustang';
    await start();
    for (let i = 0; i < 100 && msfs.events.length < 6; i++) { if (i === 30) msfs.flight(); await wait(100); }
    const said = await call(`document.querySelector('.lside')?.innerText ?? document.querySelector('#flyhost').innerText`);
    expect(msfs.events.length, `${msfs.seen.join(' ')} | ${said}`.slice(0, 1500)).toBeGreaterThan(5);
    expect(msfs.faults).toEqual([]);
    await stop(); msfs.on = false;
  }, 40_000);
  it('lists the ports, and compiles a sketch', async () => {
    expect(Array.isArray(await call(`__TAURI__.core.invoke('ports')`))).toBe(true);
    expect(await until(`!!document.querySelector('[data-shop=compile]:not([disabled])')`, 20_000)).toBe(true);
    await call(`document.querySelector('[data-shop=compile]').click()`);
    expect(await until(`(t => /compiles\\.|did not work/.test(t) && t)(document.querySelector('#shophost').textContent)`, 90_000)).toMatch(/compiles\./);
  }, 120_000);
  it('reaches nothing outside this PC', async () => {
    const no = (command: string, args: string) => call(`__TAURI__.core.invoke('${command}', ${args}).then(() => 'went through', String)`);
    expect(await no('json', `{ url: 'http://example.com/' }`)).toMatch(/not (an address|on this PC)/);
    expect(await no('stream_open', `{ address: '192.168.1.1:80', on: new __TAURI__.core.Channel() }`)).toMatch(/not on this PC/);
    expect(await call(`__TAURI__.core.invoke('list', { name: 'dcs-bios/../../x.json' })`)).toBeNull();
  });
});
