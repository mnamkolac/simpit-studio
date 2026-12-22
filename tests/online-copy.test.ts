// @vitest-environment jsdom
// Shown inside a site that blocks downloads and printing, the page must say so instead of claiming it saved something.
import { afterEach, expect, it, vi } from 'vitest';
import { target as dcsBios } from '../src/targets/dcs-bios';
import { target as wiring } from '../src/targets/wiring-sheet';
import { startApp } from '../src/ui/app';
import { catalog } from './packs';

afterEach(() => { vi.unstubAllGlobals(); });
it('says that files and printing need the app itself', () => {
  vi.stubGlobal('claude', { use: async () => null });
  const root = document.body.appendChild(document.createElement('div'));
  startApp(root, catalog(), null, [dcsBios, wiring], { packs: [], importers: [] });
  root.querySelector<HTMLElement>('button[data-zip]')!.click();
  expect(root.querySelector('#firmware')!.textContent).toContain("can't save files");
  expect(root.querySelector('#firmware')!.textContent).not.toContain('Saved');
  root.querySelector<HTMLElement>('#printsheet')!.click();
  expect(root.querySelector('#sheets')!.textContent).toContain("can't print");
});
