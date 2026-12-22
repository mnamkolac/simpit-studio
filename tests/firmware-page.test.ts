// @vitest-environment jsdom
// The Firmware, Designer and Sheets sections of the page: numbers, links, the zip, own boards, the printed page.
import { strFromU8, unzipSync } from 'fflate';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { target as bindings } from '../src/targets/bindings-sheet';
import { target } from '../src/targets/dcs-bios';
import { target as joystick } from '../src/targets/hid-joystick';
import { target as wiring } from '../src/targets/wiring-sheet';
import { type App, startApp } from '../src/ui/app';
import { catalog } from './packs';

let root: HTMLElement, app: App;
beforeEach(() => { root = document.body.appendChild(document.createElement('div')); app = startApp(root, catalog(), null, [target, joystick, wiring, bindings]); });
afterEach(() => { root.remove(); vi.restoreAllMocks(); });
const $ = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
const enter = (sel: string, value: string) => { const e = $<HTMLInputElement>(sel); e.value = value; e.dispatchEvent(new Event('change', { bubbles: true })); };
const state = (slot: string) => $(`#fw-${slot} .state`).textContent;

it('shows which boards are ready, and which switches wait for a number', () => {
  expect(['p', 'q', 'f', 's', 'i'].map(state)).toEqual(['Ready', 'Ready', 'Ready', 'Ready', 'Ready']);
  expect($('[data-zip]').textContent).toBe('Download firmware (5 boards)');
  expect(['p', 'q', 'f', 's', 'i'].filter(x => /not in the sketch yet/.test($(`#fw-${x}`).textContent!))).toEqual(['p', 's', 'i']);
});
it('takes a switch in once its number is typed in, and forgets it when cleared', () => {
  const waits = () => /not in the sketch yet/.test($('#fw-p').textContent!);
  enter('[data-cal="gear#0"][data-f="value"]', '1');
  expect(waits()).toBe(false);
  expect(app.view().project.calibration).toEqual({ 'gear#0': { value: 1 } });
  enter('[data-cal="gear#0"][data-f="value"]', '7'); // the switch only knows 0 and 1
  expect(app.view().project.calibration).toEqual({ 'gear#0': { value: 1 } });
  enter('[data-cal="gear#0"][data-f="value"]', '');
  expect(waits()).toBe(true);
});
it('keeps link, address and calibration in the setup', () => {
  enter('[data-link="F:0"]', 'usb');
  enter('[data-address="P:0"]', '12');
  enter('[data-cal="cockpitlt#0"][data-f="max"]', '1000');
  const p = app.view().project;
  expect(p.boards.F).toEqual([{ board: 'simpanel28', link: 'usb' }]);
  expect(p.boards.P).toEqual([{ board: 'simpanel28', rs485: 12 }]);
  expect(p.calibration).toEqual({ 'cockpitlt#0': { max: 1000 } });
  expect(root.querySelector('[data-address="F:0"]')).toBeNull();
  enter('[data-link="F:0"]', 'rs485');
  expect(app.view().project.boards.F).toEqual([{ board: 'simpanel28' }]);
});
it('downloads one zip with a folder per sketch', async () => {
  let blob: Blob | null = null, name = '';
  Object.assign(URL, { createObjectURL: (b: Blob) => { blob = b; return 'blob:x'; }, revokeObjectURL: () => {} });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { name = this.download; });
  $('[data-zip]').click();
  expect(name).toBe('p-51d-dcs-bios.zip');
  const bytes = await new Promise<Uint8Array>(done => { const r = new FileReader(); r.onload = () => done(new Uint8Array(r.result as ArrayBuffer)); r.readAsArrayBuffer(blob!); });
  const zip = unzipSync(bytes);
  const folder = (n: string, ...more: string[]) => [`${n}/${n}.ino`, `${n}/simpit.h`, `${n}/simpit_io.h`, ...more];
  expect(Object.keys(zip).sort()).toEqual([...folder('FRONT'), ...folder('INSTR'), ...folder('PORT'), ...folder('QUAD', 'QUAD/simpit_joystick.h'), 'README.txt', 'RS485_MASTER/RS485_MASTER.ino', ...folder('STBD')].sort());
  expect(strFromU8(zip['README.txt']!)).toMatch(/Left out until its number is known: Landing gear handle \(PORT\), Oxygen diluter lever \(STBD\), K-14 fixed reticle mask lever \(INSTR\)/);
  expect(root.textContent).toContain('Saved p-51d-dcs-bios.zip to your downloads. 18 files.');
});

// ------------------------------------------------------------------ designer
const press = (sel: string) => $(sel).dispatchEvent(new MouseEvent('click', { bubbles: true }));
const own = () => app.view().project.designs ?? [];
it('makes an own version of the board in a slot, changes it, and takes it back', () => {
  press('[data-act="customise"][data-slot="P"]');
  expect(own()).toMatchObject([{ id: 'own-1', name: 'My SimPanel28', expanders: [{}, {}] }]);
  expect(app.view().project.boards.P).toEqual([{ board: 'own-1' }]);
  press('#own-1 [data-act="more"]');
  enter('[data-d="own-1"][data-df="b.2"]', 'out');
  enter('[data-d="own-1"][data-df="pin.D5"]', 'sw');
  enter('[data-d="own-1"][data-df="name"]', 'Left console');
  expect(own()).toMatchObject([{ name: 'Left console', pins: { D5: 'sw' }, expanders: [{ address: '0x20' }, { address: '0x21' }, { address: '0x22', a: 'in', b: 'out' }] }]);
  expect($('#boards-p select.kind').querySelector('optgroup[label="My boards"] option')!.textContent).toBe('Left console');
  expect($('#boards-p figure svg').getAttribute('aria-label')).toMatch(/P · Left console/);
  expect(state('p')).toBe('Ready');
  press('#own-1 [data-act="delete"]');
  expect([own(), app.view().project.boards.P]).toEqual([[], []]);
  press('#designer [data-act="undo"]');
  expect(app.view().project.boards.P).toEqual([{ board: 'own-1' }]);
});
it('starts from a ready-made design, finds the fewest expanders and puts the board into a slot', () => {
  $<HTMLSelectElement>('#dfrom').value = 'design:mega-56';
  press('[data-act="new"]');
  press('[data-act="fewest"][data-slot="S"]');
  expect(own()[0]!.expanders).toEqual([]); // a Mega has pins enough
  expect($('#designer').textContent).toMatch(/STBD needs no expanders/);
  press('[data-act="use"][data-slot="S"]');
  expect(app.view().project.boards.S).toEqual([{ board: 'own-1' }]);
  enter('[data-d="own-1"][data-df="base"]', 'nano');
  expect(app.view().cat.board.get('own-1')!.pack.mcu!.chip).toBe('ATmega328P');
});

// ------------------------------------------------------------------ sheets
it('shows the sheet of one board or of all', () => {
  const paper = () => $<HTMLIFrameElement>('iframe.paper').srcdoc;
  expect(paper()).toContain('<title>Wiring sheets</title>');
  enter('#sheet', 'wiring-sheet:F');
  expect(paper()).toContain('<title>Wiring sheet FRONT</title>');
  enter('#sheet', 'bindings-sheet:');
  expect(paper()).toContain('<title>Binding sheet QUAD</title>'); // the only board with joystick inputs
  press('#clearall');
  expect(root.querySelector('iframe.paper')).toBeNull();
});
it('a bought joystick board needs no firmware, and says so', () => {
  enter('#cards select.kind[data-slot="F"]', 'bu0836x');
  expect(root.querySelector('#fw-f')).toBeNull();
  expect($('#firmware').textContent).toMatch(/FRONT: BU0836X\. No firmware needed/);
});
