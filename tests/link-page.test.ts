// @vitest-environment jsdom
// Choosing the universal firmware on the page.
import { afterEach, beforeEach, expect, it } from 'vitest';
import { target as dcsBios } from '../src/targets/dcs-bios';
import { target as joystick } from '../src/targets/hid-joystick';
import { target as link } from '../src/targets/simpit-link';
import { target as wiring } from '../src/targets/wiring-sheet';
import { type App, startApp } from '../src/ui/app';
import { withAircraft } from '../src/core/model';
import { catalog, json } from './packs';

let root: HTMLElement, app: App;
beforeEach(() => { root = document.body.appendChild(document.createElement('div')); app = startApp(root, catalog(), null, [dcsBios, link, joystick, wiring]); });
afterEach(() => root.remove());
const $ = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
const enter = (sel: string, value: string) => { const e = $<HTMLInputElement>(sel); e.value = value; e.dispatchEvent(new Event('change', { bubbles: true })); };
const card = (slot: string) => $(`#fw-${slot}`).textContent!.replace(/\s+/g, ' ');

it('offers both kinds and shows one at a time', () => {
  expect([...$<HTMLSelectElement>('#firmwareway').options].map(o => o.textContent)).toEqual(['DCS-BIOS', 'Universal firmware']);
  expect($('[data-zip]').textContent).toBe('Download firmware (5 boards)');
  expect(root.querySelector('[data-link="F:0"] option[value="main"]')).toBeNull();
  enter('#firmwareway', 'simpit-link');
  expect(app.view().project.firmware).toBe('simpit-link');
  expect($<HTMLSelectElement>('#firmwareway').value).toBe('simpit-link');
  expect(card('p')).toMatch(/Main board: USB cable to the PC, RS-485 bus to FRONT, STBD, INSTR\./);
  expect(card('f')).toMatch(/On the RS-485 bus, through PORT\./);
  expect(card('q')).toMatch(/USB cable to the PC\./);
});
it('moves the main board, and the old one steps back', () => {
  enter('#firmwareway', 'simpit-link');
  enter('[data-link="F:0"]', 'main');
  expect(app.view().project.boards.F).toEqual([{ board: 'simpanel28', link: 'main' }]);
  expect(card('f')).toMatch(/Main board: USB cable to the PC, RS-485 bus to PORT, STBD, INSTR\./);
  expect(card('p')).toMatch(/through FRONT/);
  enter('#firmwareway', 'dcs-bios'); // there the bus has a master of its own
  expect(card('f')).toMatch(/A main board that speaks for the others needs the universal firmware/);
});
it('is the only kind for a cockpit without a sim of its own', () => {
  root.remove();
  root = document.body.appendChild(document.createElement('div'));
  app = startApp(root, withAircraft(catalog(), json('packs/aircraft/warbird.json')), null, [dcsBios, link, joystick, wiring]);
  expect(root.querySelector('#firmwareway')).toBeNull();
  expect(app.view().outputs.some(o => o.target.id === 'simpit-link')).toBe(true);
});
