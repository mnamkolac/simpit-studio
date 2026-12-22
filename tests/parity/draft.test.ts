// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { presetProject } from '../../src/core/project';
import { cat, inspect, old, root, samePage, setBoth } from './side-by-side';

describe('same page as the original', () => {
  it('fixed texts', () => {
    const t = (d: ParentNode, sel: string) => d.querySelector(sel)!.textContent!.replace(/\s+/g, ' ').trim();
    for (const sel of ['h1', '.top p', 'nav.links .wrap', '#boards p', '#unwired p', '#unwired thead', 'footer', '#resetall']) expect(t(root, sel), sel).toBe(t(old.window.document, sel).replace('add a second one to the slot', 'add as many more to the slot as you like'));
    const rules = (d: ParentNode) => [...d.querySelectorAll('.rules li')].map(l => l.textContent!.replace(/\s+/g, ' ').trim());
    const now = rules(root), was = rules(old.window.document);
    expect(was.filter(r => !now.includes(r)).map(r => r.split(':')[0])).toEqual(['SimPanel28', 'Leo Bodnar BU0836X']); // split into one bullet per board
  });
  it('draft 2, with every control opened', async () => {
    setBoth(presetProject(cat));
    await samePage('draft 2');
    for (const c of cat.aircraft.controls) inspect(c.id, 'draft 2');
  });
});
