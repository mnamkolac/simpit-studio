// Compile and upload, in the Windows app: one bar at the top of the Firmware section. It draws itself, because lines keep coming.
import { html, nothing, render } from 'lit-html';
import type { PortInfo } from '../link/service';
import { BOARD_MAKERS } from '../link/service';
import type { Workshop } from '../pc/tauri';
import type { GeneratedFile } from '../targets/types';
import type { Output } from './firmware';
import { option } from './page';

export interface Sketch { id: string; name: string; fqbn: string; files: GeneratedFile[] }
/** Every sketch that is ready: one per board, and shared ones that say which board they are for */
export function sketchesOf(outputs: Output[]): Sketch[] {
  return outputs.filter(o => !o.target.sheet).flatMap(o => [
    ...o.boards.flatMap(b => { const fqbn = b.job.main.board.pack.mcu?.fqbn; return fqbn && b.files.some(f => f.path.endsWith('.ino')) ? [{ id: `${o.target.id}:${b.job.id}`, name: `${b.job.name} · ${o.target.name}`, fqbn, files: b.files }] : []; }),
    ...o.shared.filter(f => f.fqbn).map(f => { const dir = f.path.split('/')[0]!; return { id: `${o.target.id}/${dir}`, name: `${dir} · ${o.target.name}`, fqbn: f.fqbn!, files: o.shared.filter(x => x.path.startsWith(`${dir}/`)) }; }),
  ]);
}
interface Deps { shop: Workshop; outputs(): Output[]; /** The Fly section holds the ports while it runs */ free(): void }
export interface Bench { mount(host: Element | null): void; refresh(): void }

export function createWorkshop({ shop, outputs, free }: Deps): Bench {
  let host: HTMLElement | null = null, ready: boolean | null = null, busy = '', what = '', port = '', ports: PortInfo[] = [], lines: string[] = [], result: { ok: boolean; text: string } | null = null;
  const boards = () => ports.filter(p => BOARD_MAKERS.includes(p.usb?.slice(0, 4).toLowerCase() ?? ''));
  async function look(): Promise<void> {
    try { ports = await shop.ports(); } catch { ports = []; }
    if (!boards().some(p => p.name === port)) port = boards().length === 1 ? boards()[0]!.name : '';
    draw();
  }
  async function work(name: string, job: () => Promise<string>): Promise<void> {
    busy = name; lines = []; result = null; draw();
    try { result = { ok: true, text: await job() }; } catch (e) { result = { ok: false, text: e instanceof Error ? e.message : String(e) }; }
    busy = '';
    await look();
  }
  const say = (line: string) => { if (line.trim()) { lines = [...lines.slice(-7), line]; draw(); } };
  const now = () => { const list = sketchesOf(outputs()); return list.find(x => x.id === what) ?? list[0]; };
  async function act(name: string): Promise<void> {
    if (busy) return;
    if (name === 'setup') return work('Getting the compiler. This takes a few minutes.', async () => { await shop.setup(say); ready = await shop.ready(); return ready ? 'The compiler is ready.' : 'Something is still missing: try again.'; });
    if (name === 'look') return look();
    const s = now(), to = name === 'upload' ? port : null;
    if (!s || to === '') return;
    if (to) free();
    await work(to ? `Compiling ${s.name} and sending it to ${to}` : `Compiling ${s.name}`, async () => { await shop.sketch(s.files, s.fqbn, to, say); return to ? `${s.name} is on the board at ${to}.` : `${s.name} compiles.`; });
  }
  function draw(): void {
    if (!host) return;
    const list = sketchesOf(outputs()), here = boards();
    render(ready === false ? html`<p class="note"><b>Compile and upload</b> The Arduino compiler isn't here yet. It goes into a folder of its own, about 200 MB, from arduino.cc and github.com; an Arduino IDE on this PC is not touched. <button class="copy" data-shop="setup" ?disabled=${!!busy}>Get the compiler</button></p>${progress()}`
      : html`<p class="cfgbar"><label>Sketch <select data-shop="what" data-v=${now()?.id ?? ''}>${list.map(x => option(x.id, x.name))}</select></label>
        <button class="lnk" data-shop="compile" ?disabled=${!!busy || !ready || !list.length}>Compile</button>
        <label>Board at <select data-shop="port" data-v=${port}><option value="">${here.length ? 'choose' : 'no board plugged in'}</option>${here.map(p => option(p.name, [p.name, p.about].filter(Boolean).join(' · ')))}</select></label>
        <button class="lnk" data-shop="look" ?disabled=${!!busy}>Look again</button>
        <button class="copy" data-shop="upload" ?disabled=${!!busy || !ready || !port || !list.length}>Compile and upload</button></p>${progress()}`, host);
    for (const e of host.querySelectorAll<HTMLSelectElement>('select[data-v]')) e.value = e.dataset.v!;
  }
  const progress = () => html`<div aria-live="polite">${busy ? html`<p class="muted">${busy} …</p>` : result ? html`<p class=${result.ok ? 'okk muted' : 'bad'}>${result.ok ? result.text : 'It did not work:'}</p>${result.ok ? nothing : html`<pre class="log">${result.text}</pre>`}` : nothing}</div>${lines.length && (busy || result?.ok) ? html`<pre class="log">${lines.join('\n')}</pre>` : nothing}`;
  return {
    mount(at) {
      if (at === host || !(at instanceof HTMLElement)) return;
      host = at;
      host.addEventListener('click', e => { const b = (e.target as Element).closest<HTMLElement>('button[data-shop]'); if (b) void act(b.dataset.shop!); });
      host.addEventListener('change', e => { const t = e.target as HTMLSelectElement; if (t.dataset.shop === 'what') what = t.value; if (t.dataset.shop === 'port') port = t.value; e.stopPropagation(); draw(); });
      void shop.ready().catch(() => false).then(r => { ready = r; return look(); });
      draw();
    },
    refresh: draw,
  };
}
