// Runs the original single-page map and the app side by side: same setups, same clicks, same page.
// Meant to differ: the license line above the footer, the plug-pin sentence above the pin tables (now each board's own note), one rules bullet per board and only for boards in use,
// "Clear all boards" (was a separate blank page), Undo, and the file name and version of a saved setup. Also the pin order of
// the 5 V plugs J21-J27 on the 28-switch board: its schematic says signal, 5 V, GND (docs/facts.md).
// "Move a panel to another board" above the board slots is new, and so are third and further boards (class "extra").
// Without the steps (no `guide` in the library) a switch may be spread over two boards, as in the original; the app itself keeps it on one.
// Board menus have headings now, and the boards added later are left out here: the original page doesn't know them.
import { JSDOM } from 'jsdom';
import { expect } from 'vitest';
import { toCSV } from '../../src/core/describe';
import { type Project, boardIds, loadProject } from '../../src/core/project';
import { type App, startApp } from '../../src/ui/app';
import { boardPacks, originals, text } from '../packs';

export const cat = originals();
const oldName = new Map(boardPacks.filter(b => b.aliases).map(b => [b.id, b.aliases![0]!]));
export const old = new JSDOM(text('tests/fixtures/p51map/index.html'), { runScripts: 'dangerously', url: 'http://localhost/' });
export const root = document.body.appendChild(document.createElement('div'));
export const app: App = startApp(root, cat, null);
const oldApp = () => (old.window as any).P51app;

// ------------------------------------------------------------------ comparing
const SKIP = new Set(['data-v', 'data-i', 'data-nth', 'selected', 'data-box']);
const PLUG = /5 V, signal, GND|signal, 5 V, GND|Pin 1 signal, 2 \+5 V, 3 GND/g;
const num = (s: string) => s.replace(/-?\d*\.?\d+/g, x => String(+(+x).toFixed(3)));
/** One line per element and text, without template markers, attribute order or number formatting. */
function lines(e: Element, out: string[] = [], depth = 0): string[] {
  const pad = ' '.repeat(depth);
  const attrs = [...e.attributes].filter(a => !SKIP.has(a.name) && !(a.name === 'class' && !a.value)).map(a => {
    const v = a.name === 'value' ? oldName.get(a.value) ?? a.value : a.name === 'class' ? a.value.split(/\s+/).sort().join(' ') : num(a.value);
    return `${a.name}=${v}`;
  }).sort();
  const value = e.tagName === 'SELECT' ? ` [${oldName.get((e as HTMLSelectElement).value) ?? (e as HTMLSelectElement).value}]` : '';
  out.push(`${pad}<${e.tagName.toLowerCase()} ${attrs.join(' ')}>${value}`);
  let t = '';
  const flush = () => { const x = t.replace(/\s+/g, ' ').replace(PLUG, '(5 V plug)').trim(); if (x) out.push(`${pad} "${x}"`); t = ''; };
  for (const c of e.childNodes) {
    if (c.nodeType === 3) t += c.nodeValue;
    else if (c.nodeType === 1 && (c as Element).classList.contains('extra')) continue;
    else if (c.nodeType === 1) { flush(); if ((c as Element).tagName === 'OPTGROUP' && e.matches('.kind, .kind2')) for (const o of (c as Element).children) lines(o, out, depth + 1); else lines(c as Element, out, depth + 1); }
  }
  flush();
  return out;
}
/** Equal, but for 0.1 px: Python and JavaScript round exact halves differently. */
function alike(a = '', b = ''): boolean {
  if (a === b) return true;
  const N = /-?\d*\.?\d+/g, x = a.match(N) ?? [], y = b.match(N) ?? [];
  return a.replace(N, '#') === b.replace(N, '#') && x.every((v, i) => Math.abs(+v - +y[i]!) < 0.1001);
}
export function same(sel: string, note: string): void {
  const a = old.window.document.querySelector(sel), b = root.querySelector(sel);
  expect(!!a && !!b, `${sel} exists (${note})`).toBe(true);
  const x = lines(a!), y = lines(b!), i = x.findIndex((l, k) => !alike(l, y[k]));
  if (i >= 0 || x.length !== y.length) {
    const k = i < 0 ? x.length : i;
    expect(y.slice(Math.max(0, k - 3), k + 3), `${sel}, line ${k} (${note})`).toEqual(x.slice(Math.max(0, k - 3), k + 3));
  }
}
const SECTIONS = ['#svg-left', '#svg-front', '#svg-right', '#cards', '#bslots', '#tgrid', '#nwbody', '#ovcount', '#n-ctl', '#n-in', '#n-boards'];
export async function samePage(note: string): Promise<void> {
  await new Promise(r => setTimeout(r)); // the old page labels its table cells a moment later
  for (const s of SECTIONS) same(s, note);
  expect(toCSV(app.view()), note).toBe(oldApp().csv());
}
export function setBoth(p: Project): void {
  const b = Object.fromEntries(cat.aircraft.slots.map(s => [s.id, boardIds(p, s.id).map(id => oldName.get(id)!)]));
  oldApp().set({ b, ov: { ...p.overrides } });
  app.set(loadProject({ format: 'p51map-setup', version: 1, boards: b, overrides: p.overrides }, cat).project);
}
const both = (f: (d: ParentNode, w: any) => void) => { f(old.window.document, old.window); f(root, window); };
export const click = (sel: string) => both((d, w) => d.querySelector(sel)!.dispatchEvent(new w.MouseEvent('click', { bubbles: true })));
export const choose = (sel: string, value: string) => both((d, w) => {
  const s = d.querySelector(sel) as HTMLSelectElement;
  s.value = d === root ? value : oldName.get(value) ?? value;
  if (s.value === '' && value) throw new Error(`${sel} has no option ${value}`);
  s.dispatchEvent(new w.Event('change', { bubbles: true }));
});
export const inspect = (id: string, note: string) => { click(`[data-id="${id}"]`); same('#ib', `${id}, ${note}`); };
