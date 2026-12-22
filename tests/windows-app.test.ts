// @vitest-environment jsdom
// The page's side of the Windows app, against a stand-in for src-tauri.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type Core, type Workshop, pcOver } from '../src/pc/tauri';
import { target as dcsBios } from '../src/targets/dcs-bios';
import { target as wiring } from '../src/targets/wiring-sheet';
import { type App, startApp } from '../src/ui/app';
import { sketchesOf } from '../src/ui/workshop';
import { catalog } from './packs';

const later = () => new Promise(r => setTimeout(r, 0));
describe('pipes', () => {
  const calls: { command: string; args: any; headers?: Record<string, string> }[] = [], handlers: ((m: unknown) => void)[] = [];
  let hold: (() => void) | null = null, slow = false;
  const core: Core = {
    Channel: class { constructor(on: (m: unknown) => void) { handlers.push(on); } },
    async invoke(command: string, args?: any, o?: any) { calls.push({ command, args, headers: o?.headers }); if (command === 'send' && slow) await new Promise<void>(r => { hold = r; }); return (command.endsWith('_open') ? 7 : null) as any; },
  };
  beforeEach(() => { calls.length = 0; handlers.length = 0; slow = false; });
  it('bytes of a stream stay in order, and those that wait go together', async () => {
    const got: number[][] = [], close = vi.fn(), s = await pcOver(core).io.serial('COM5', 250000, { data: d => got.push([...d]), close });
    slow = true; s.send(Uint8Array.of(1)); s.send(Uint8Array.of(2)); s.send(Uint8Array.of(3, 4));
    slow = false; hold!(); await later();
    const sent = calls.filter(c => c.command === 'send');
    expect(sent.map(c => [...c.args])).toEqual([[1], [2, 3, 4]]);
    expect(sent[0]!.headers).toEqual({ pipe: '7' });
    handlers[0]!(Uint8Array.of(9, 8).buffer); handlers[0]!(null); handlers[0]!(null);
    expect(got).toEqual([[9, 8]]);
    expect(close).toHaveBeenCalledTimes(1);
  });
  it('UDP messages are never joined, and carry their address', async () => {
    const u = await pcOver(core).io.udp({ port: 5010, group: '239.255.50.10' }, () => {});
    u.send(Uint8Array.of(1), '127.0.0.1', 7778); u.send(Uint8Array.of(2), '127.0.0.1', 7778); await later();
    expect(calls.filter(c => c.command === 'send').map(c => [[...c.args], c.headers!.to])).toEqual([[[1], '127.0.0.1:7778'], [[2], '127.0.0.1:7778']]);
  });
  it('after closing, nothing more is heard', async () => {
    const texts: string[] = [], close = vi.fn(), s = await pcOver(core).io.socket('ws://127.0.0.1:8086/api/v2', { text: t => texts.push(t), close });
    handlers[0]!('{"a":1}'); s.close(); handlers[0]!('late'); handlers[0]!(null);
    expect(texts).toEqual(['{"a":1}']); expect(close).not.toHaveBeenCalled();
    expect(calls.at(-1)).toMatchObject({ command: 'close', args: { id: 7 } });
  });
});

describe('compile and upload', () => {
  let root: HTMLElement, app: App, shop: Workshop, there: boolean;
  const $ = <E extends HTMLElement>(sel: string) => { const e = root.querySelector<E>(sel); expect(e, sel).toBeTruthy(); return e!; };
  beforeEach(async () => {
    root?.remove(); root = document.body.appendChild(document.createElement('div')); there = true;
    shop = { ports: async () => [{ name: 'COM1', about: '' }, { name: 'COM5', about: 'Arduino Leonardo', usb: '2341:8036' }], ready: async () => there, setup: vi.fn(async on => { on('Downloading'); there = true; }), sketch: vi.fn(async () => 'ok') };
    app = startApp(root, catalog(), null, [dcsBios, wiring], { packs: [], importers: [], workshop: shop }); await later(); await later();
  });
  it('offers every ready sketch with its board, the bus master too', () => {
    const list = sketchesOf(app.view().outputs);
    expect(list.map(x => x.name.split(' · ')[0])).toEqual(expect.arrayContaining(['FRONT', 'QUAD']));
    for (const x of list) { expect(x.files.some(f => f.path.endsWith('.ino')), x.name).toBe(true); expect(new Set(x.files.map(f => f.path.split('/')[0])).size, x.name).toBe(1); expect(x.fqbn).toMatch(/^arduino:avr:/); }
    expect(list.find(x => x.fqbn === 'arduino:avr:mega')).toBeTruthy();
  });
  it('sends to the only board that is plugged in', async () => {
    expect($<HTMLSelectElement>('[data-shop=port]').value).toBe('COM5');
    $('[data-shop=upload]').click(); await later(); await later();
    expect(vi.mocked(shop.sketch).mock.calls[0]!.slice(1, 3)).toEqual(['arduino:avr:leonardo', 'COM5']);
    expect($('#shophost').textContent).toContain('is on the board at COM5');
  });
  it('shows what the compiler said when it fails', async () => {
    vi.mocked(shop.sketch).mockRejectedValueOnce('error: expected ;');
    $('[data-shop=compile]').click(); await later(); await later();
    expect($('#shophost pre.log').textContent).toBe('error: expected ;');
  });
});
it('gets the compiler only when asked', async () => {
  const root = document.body.appendChild(document.createElement('div')); let there = false;
  const setup = vi.fn(async () => { there = true; });
  startApp(root, catalog(), null, [dcsBios], { packs: [], importers: [], workshop: { ports: async () => [], ready: async () => there, setup, sketch: async () => '' } }); await later(); await later();
  expect(setup).not.toHaveBeenCalled();
  root.querySelector<HTMLElement>('[data-shop=setup]')!.click(); await later(); await later(); await later();
  expect(setup).toHaveBeenCalledTimes(1);
  expect(root.querySelector('[data-shop=compile]')).toBeTruthy();
});
