// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { emptyProject, presetProject } from '../../src/core/project';
import { startApp } from '../../src/ui/app';
import { randomProject } from '../packs';
import { app, cat, choose, click, old, root, same, samePage, setBoth } from './side-by-side';

describe('same behaviour as the original', () => {
  it('a session: change boards, move pins, make a conflict, reset', async () => {
    setBoth(presetProject(cat));
    const step = async (note: string) => { await samePage(note); same('#ib', note); };
    click('.ctl[data-id="coolant"]'); await step('open coolant');
    choose('select.ovs[data-k="coolant#0"]', 'P:D8'); await step('move a pin');
    choose('select.ovs[data-k="coolant#1"]', 'P:D8'); await step('conflict');
    expect(root.querySelector('#ib .bad')!.textContent).toContain('Conflict: P·D8');
    click('button[data-rk="coolant#1"]'); await step('back to auto');
    choose('select.ovs[data-k="coolant#2"]', 'none'); await step('not wired');
    choose('.card select.kind[data-slot="P"]', 'pro-micro'); await step('other board drops the overrides that no longer fit');
    choose('.ctrls select.kind2[data-slot="P"]', 'simpanel28'); await step('second board');
    choose('.ctrls select.kind[data-slot="P"]', 'simpanel56'); await step('first board again');
    choose('.ctrls select.kind2[data-slot="P"]', 'simpanel56-ribbon'); await step('ribbon board');
    choose('.ctrls select.kind[data-slot="P"]', 'bu0836x'); await step('ribbon board has to go');
    choose('.card select.kind[data-slot="F"]', ''); await step('no board');
    click('button[data-reset="P"]'); await step('reset one slot');
    click('#m-sw'); await step('switch numbers');
    click('#m-pin'); await step('plug pins');
    click('#resetall'); await step('reset all');
    expect(app.view().project).toEqual(presetProject(cat));
  });
  it('a click on a table, diagram or list row opens the control; × and Escape close it', () => {
    setBoth(presetProject(cat));
    for (const sel of ['#tgrid tr[data-id]', '#bslots .pinrow', '#bslots li[data-id]', '#svg-left .chip']) {
      click(sel);
      expect(root.querySelector('#insp')!.className).toBe('on');
      same('#ib', sel);
      expect([...root.querySelectorAll('.sel, .hl')].length).toBe([...old.window.document.querySelectorAll('.sel, .hl')].length);
    }
    click('#x');
    expect(root.querySelector('#insp')!.className).toBe('');
    app.show('coolant');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(root.querySelector('#insp')!.className).toBe('');
  });
});

describe('new in the app', () => {
  it('Undo brings back what a reset or clear removed', () => {
    const p = randomProject(5, cat);
    app.set(p);
    root.querySelector<HTMLElement>('#clearall')!.click();
    expect(app.view().project).toEqual(emptyProject(cat));
    root.querySelector<HTMLElement>('#undo')!.click();
    expect(app.view().project).toEqual(p);
    expect(root.querySelector('#undo')).toBeNull();
  });
  it('keeps the setup in the browser, and takes over the old page\'s', () => {
    const data = new Map([['p51map-cfg-v1', JSON.stringify({ b: { P: ['Pro Micro'], Q: [], F: [], S: [], I: [] }, ov: {} })], ['p51map-mode', 'sw']]);
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    const a = startApp(document.createElement('div'), cat, store);
    expect(a.view().project.boards.P).toEqual([{ board: 'pro-micro' }]);
    expect(a.view().mode).toBe('sw');
    a.set(presetProject(cat));
    expect(startApp(document.createElement('div'), cat, store).view().project).toEqual(presetProject(cat));
  });
  it('starts from the preset when the stored setup is unreadable, and keeps a copy of it', () => {
    const data = new Map([['simpit-project:p-51d', '{oops']]);
    const a = startApp(document.createElement('div'), cat, { getItem: k => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) });
    expect(a.view().project).toEqual(presetProject(cat));
    expect(data.get('simpit-project:p-51d:unreadable')).toBe('{oops');
  });
});
