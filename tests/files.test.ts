// @vitest-environment jsdom
// Save, load and copy, through the page's own buttons.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyProject, presetProject } from '../src/core/project';
import { type App, startApp } from '../src/ui/app';
import { catalog, json, randomProject, text } from './packs';

const cat = catalog();
let root: HTMLElement, app: App, saved: { name: string; blob: Blob }[], copied: string[];
beforeEach(() => {
  root = document.body.appendChild(document.createElement('div'));
  app = startApp(root, cat, null);
  saved = []; copied = [];
  let last: Blob;
  URL.createObjectURL = b => { last = b as Blob; return 'blob:x'; };
  URL.revokeObjectURL = () => {};
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { saved.push({ name: this.download, blob: last }); });
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t: string) => void copied.push(t) } });
});
afterEach(() => { root.remove(); vi.restoreAllMocks(); });

const message = () => root.querySelector('#cfgmsg')!.textContent;
const settle = () => new Promise(r => setTimeout(r, 20));
async function load(name: string, content: string): Promise<void> {
  const input = root.querySelector<HTMLInputElement>('#cfgfile')!;
  Object.defineProperty(input, 'files', { configurable: true, value: [{ name, text: async () => content }] });
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await settle();
}
const readBlob = (b: Blob) => new Promise<string>(r => { const f = new FileReader(); f.onload = () => r(f.result as string); f.readAsText(b); });

it('a saved setup loads back the same', async () => {
  const p = randomProject(11);
  app.set(p);
  root.querySelector<HTMLElement>('#savecfg')!.click();
  await settle();
  expect(saved.map(s => s.name)).toEqual(['p-51d-setup.json']);
  expect(message()).toBe('Saved p-51d-setup.json to your downloads.');
  app.set(emptyProject(cat));
  await load('mine.json', await readBlob(saved[0]!.blob));
  expect(message()).toBe('Loaded mine.json.');
  expect(app.view().project).toEqual({ ...p, saved: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) });
});
it('loads a p51-setup.json from the old page, and Undo takes it back', async () => {
  await load('p51-setup.json', text('schemas/examples/p51-setup.v1.sample.json'));
  expect(app.view().project.overrides).toEqual(json('schemas/examples/p51-setup.v1.sample.json').overrides);
  root.querySelector<HTMLElement>('#undo')!.click();
  expect(app.view().project).toEqual(presetProject(cat));
});
it.each([
  ['{oops', 'x.json is not a setup file.'],
  ['{"a":1}', 'x.json is not a setup file.'],
  [JSON.stringify({ ...presetProject(cat), version: 9 }), 'x.json was made by a newer version of this app.'],
  [JSON.stringify({ ...presetProject(cat), aircraft: 'other' }), 'x.json is for another aircraft (other).'],
])('refuses %s and keeps the current setup', async (content, want) => {
  const p = randomProject(12);
  app.set(p);
  await load('x.json', content);
  expect(message()).toBe(want);
  expect(app.view().project).toEqual(p);
});
it('copies the pin map as CSV', async () => {
  root.querySelector<HTMLElement>('#csv')!.click();
  await settle();
  expect(copied).toEqual([text('tests/fixtures/p51map/pinmap.csv').replace(/\r\n/g, '\n').trimEnd()]);
  expect(root.querySelector('#csvok')!.textContent).toBe('Copied 126 rows.');
});
