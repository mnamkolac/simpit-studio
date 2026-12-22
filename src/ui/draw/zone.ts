// A drawing sheet: a fixed part (panels, controls) and parts that follow the boards (tags, notes, legend).
import type { Control, Notes, Panel, Zone } from '../../generated/aircraft-pack';
import { type Job, boardLine, clip, needsOf, resultOf, spareLine, tagOf } from '../../core/describe';
import type { Aircraft } from '../../core/model';
import { boardsIn, isPlaced } from '../../core/place';
import { asPreset } from '../../core/project';
import { COLOR, esc, f1, secondEdge, text } from './svg';
import { controlSVG } from './symbols';

const FILL = { panel: COLOR.panel, floor: '#3f4a2f', dummy: '#1e1f1d' }, STROKE = { panel: COLOR.edge, floor: '#6b7752', dummy: '#555750' };

function panelSVG(p: Panel): string {
  if (!p.rect) return '';
  const [x, y, w, h] = p.rect, style = p.style ?? 'panel';
  if (style === 'instrument') {
    let s = `<path d="M${x},${y + h} V${y + 40} Q${x},${y} ${x + 40},${y} H${x + w - 40} Q${x + w},${y} ${x + w},${y + 40} V${y + h} Z" fill="#191a18" stroke="${COLOR.edge}" stroke-width="2"/>`;
    if (p.plaque) s += `<rect x="${x + 300}" y="${y + 30}" width="260" height="70" rx="4" fill="#26271f" stroke="#55574e"/>`
      + text(x + 430, y + 58, p.plaque.title, 13, COLOR.placard, 'middle', 700) + text(x + 430, y + 76, p.plaque.text, 10.5, COLOR.dim);
    for (const g of p.gauges ?? []) s += `<circle cx="${g.x}" cy="${g.y}" r="${g.r}" fill="#0c0c0b" stroke="#3e403b" stroke-width="4"/>`
      + `<circle cx="${g.x}" cy="${g.y}" r="${g.r - 6}" fill="none" stroke="#2a2b27" stroke-width="1"/>` + text(g.x, g.y + 4, g.label, 9.5, '#8f8d84');
    return s;
  }
  let s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="7" fill="${FILL[style]}" stroke="${STROKE[style]}" stroke-width="2"${style === 'panel' ? '' : ' stroke-dasharray="6 4"'}/>`;
  if (style === 'panel') for (const [sx, sy] of [[x + 9, y + 9], [x + w - 9, y + 9], [x + 9, y + h - 9], [x + w - 9, y + h - 9]])
    s += `<circle cx="${sx}" cy="${sy}" r="3" fill="#30322d" stroke="#5a5c55" stroke-width=".8"/>`;
  return s + (p.title ? text(x + w / 2, y + 24, p.title, 12, style === 'dummy' ? COLOR.dim : COLOR.placard, 'middle', 700) : '');
}

/** The fixed part. Empty groups (tagslot, infobox, legend) are filled by the functions below. */
export function zoneSVG(ac: Aircraft, z: Zone): string {
  const { w, h } = z, s: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" class="zone" id="svg-${esc(z.id)}">`,
    '<defs><marker id="arr" viewBox="0 0 6 6" refX="3" refY="3" markerWidth="4" markerHeight="4" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="#e9c46a"/></marker></defs>',
    `<rect width="${w}" height="${h}" fill="${COLOR.ground}"/>`];
  for (let k = 0; k < w; k += 40) s.push(`<line x1="${k}" y1="0" x2="${k}" y2="${h}" stroke="${COLOR.grid}" stroke-width="1"/>`);
  s.push(text(24, 34, z.title ?? z.name, 17, COLOR.title, 'start', 700));
  if (z.forward) s.push(text(z.forward.x, 34, z.forward.text, 15, COLOR.title, z.forward.anchor, 700));
  s.push(...ac.pack.panels.filter(p => p.zone === z.id).map(panelSVG));
  for (const e of z.extras ?? []) {
    if ('frame' in e) s.push(`<rect x="${e.frame[0]}" y="${e.frame[1]}" width="${e.frame[2]}" height="${e.frame[3]}" rx="5" fill="none" stroke="#4a4c46" stroke-width="1.6"/>`);
    else s.push(text(e.x, e.y, e.text, e.size, e.dim ? COLOR.dim : COLOR.placard, 'middle', 700));
  }
  (z.notes ?? []).forEach((_, i) => s.push(`<g class="infobox" data-zone="${esc(z.id)}" data-i="${i}"></g>`));
  s.push(...ac.controls.filter(c => ac.panel.get(c.panel)?.zone === z.id).map(controlSVG));
  s.push(`<g class="legend" data-zone="${esc(z.id)}"></g>`);
  if (ac.pack.texts?.drawingNote) s.push(text(24, h - 15, ac.pack.texts.drawingNote, 11.5, '#d9d6c8', 'start'));
  return s.join('\n') + '</svg>';
}

// ------------------------------------------------------------------ tags
function chip(x: number, y: number, w: number, id: string, rect: string, label: string): string {
  return `<g class="chip" data-id="${esc(id)}"><rect x="${f1(x - w / 2)}" y="${f1(y - 9)}" width="${f1(w)}" height="18" rx="4" ${rect}/>${label}</g>`;
}
function emptyChip(x: number, y: number, t: string, id: string, bad: boolean): string {
  const color = bad ? COLOR.bad : COLOR.dim;
  return chip(x, y, t.length * 5.6 + 12, id, `fill="none" stroke="${color}" stroke-width="1.2" stroke-dasharray="3 2"`, text(x, y + 4, t, 11, color));
}
export type TagMode = 'pin' | 'sw';
/** The chip beside a control. */
export function tagSVG(j: Job, c: Control, x: number, y: number, mode: TagMode): string {
  const tag = tagOf(j, c), results = needsOf(j, c).map(n => resultOf(j, n));
  if (tag) {
    const slot = j.cat.aircraft.slot.get(tag.board.slot)!;
    const edge = results.some(r => r.conflicts) ? ` stroke="${COLOR.bad}" stroke-width="2.5"`
      : results.some(r => r.status === 'full' || r.status === 'unsupported') ? ` stroke="${COLOR.bad}" stroke-width="2" stroke-dasharray="4 2"`
      : tag.second ? `${secondEdge(true)} stroke-width="1.2"` : '';
    return chip(x, y, Math.max(tag.pin.length, tag.short.length) * 6 + 12, c.id, `fill="${slot.color}"${edge}`,
      text(x, y + 4.3, mode === 'sw' ? tag.short : tag.pin, 12, slot.ink, 'middle', 700, `class="tg" data-pin="${esc(tag.pin)}" data-sw="${esc(tag.short)}"`));
  }
  const NO_PIN = { mechanical: 'mechanical', 'not-simulated': `not in ${j.cat.aircraft.pack.sim.name}`, 'no-pin': 'no pin', implied: 'no contact' };
  if (c.status !== 'wired') return emptyChip(x, y, NO_PIN[c.status], c.id, false);
  const st = results.map(r => r.status);
  if (st.every(r => r === 'off')) return emptyChip(x, y, 'not wired', c.id, false);
  if (st.includes('no-board')) return emptyChip(x, y, 'no board yet', c.id, false);
  return emptyChip(x, y, st.includes('full') ? 'no free pin' : 'not on this board', c.id, true);
}

/** What the switch says right now, while the cockpit is tried on screen */
export const stateSVG = (id: string, x: number, y: number, t: string, moved: boolean): string =>
  chip(x, y, t.length * 6.2 + 14, id, moved ? 'fill="#ffd84a"' : `fill="#11150c" stroke="${COLOR.edge}"`, text(x, y + 4.3, t, 12, moved ? '#1c2216' : COLOR.placard, 'middle', 700));

// ------------------------------------------------------------------ notes box and legend
export function notesSVG(j: Job, box: Notes): string {
  const { x, y, w, lines } = box, slotOf = (id: string) => j.cat.aircraft.slot.get(id)!;
  const fit = (t: string, margin: number) => clip(t, Math.floor((w - margin) / 6.2));
  let s = `<rect x="${x}" y="${y}" width="${w}" height="${26 + 22 * lines.length}" rx="7" fill="#2f3826" fill-opacity=".85" stroke="${COLOR.olive}" stroke-width="1.4" stroke-dasharray="5 3"/>`
    + text(x + 14, y + 20, 'NOTES', 11, '#d9dcc6', 'start', 700);
  lines.forEach((line, i) => {
    const yy = y + 42 + 22 * i;
    let tx = x + 14, t = line.text, square: string | null = null;
    if (line.contact) {
      const n = j.cat.aircraft.need.get(line.contact)!, r = resultOf(j, n);
      if (isPlaced(r)) {
        const label = `${r.board.id}·${r.choice.id}`, cw = label.length * 6 + 12, slot = slotOf(r.board.slot);
        s += `<rect x="${tx}" y="${yy - 13}" width="${cw}" height="18" rx="4" fill="${slot.color}"${secondEdge(r.board.nth > 0)}/>` + text(tx + cw / 2, yy, label, 12, slot.ink, 'middle', 700);
        tx += cw + 8;
      } else { square = n.slot; t = fit(t + (r.status === 'no-board' ? ' · no board yet' : ' · no pin'), 50); }
    } else if (line.board) { square = line.board; if (!asPreset(j.cat, j.project, line.board)) t = fit(boardLine(j, line.board), 50); }
    else if (line.spare && !asPreset(j.cat, j.project, line.spare)) t = fit(spareLine(j, line.spare), 28);
    if (square) { s += `<rect x="${tx}" y="${yy - 12}" width="14" height="14" rx="3" fill="${slotOf(square).color}"/>`; tx += 22; }
    s += text(tx, yy, t, 12.5, '#ecebe0', 'start');
  });
  return s;
}

export function legendSVG(j: Job, z: Zone): string {
  const here = j.project.slotOf ? j.cat.aircraft.needs.filter(n => n.control && j.cat.aircraft.panel.get(n.control.panel)?.zone === z.id).map(n => n.slot) : [];
  const items = [...new Set([...(z.slots ?? []), ...here])].flatMap(id => {
    const slot = j.cat.aircraft.slot.get(id)!, bs = boardsIn(j.placed, id);
    return bs.length ? bs.map(b => ({ slot, second: b.nth > 0, t: `${slot.name}${b.nth ? ` ${b.nth + 1}` : ''} · ${b.board.pack.short} ${b.board.pack.volts}` }))
      : [{ slot, second: false, t: `${slot.name} · no board` }];
  });
  let right = z.w - 20, s = '';
  for (const { slot, second, t } of items.reverse()) {
    const w = t.length * 6.2 + 34;
    right -= w;
    s += `<rect x="${right}" y="${z.h - 30}" width="${w - 8}" height="20" rx="4" fill="${slot.color}"${secondEdge(second)}/>` + text(right + (w - 8) / 2, z.h - 15.5, t, 12, slot.ink, 'middle', 700);
  }
  return s;
}
