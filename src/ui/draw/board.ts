// Board pinout diagrams: every pin and what it carries.
import type { Row } from '../../generated/board-pack';
import { type Job, clip, pairPart, resultOf, valueOf } from '../../core/describe';
import { type Placed, type PlacedBoard, keysOn } from '../../core/place';
import { COLOR, esc, text } from './svg';

type State = 'fixed' | 'free' | 'used' | 'conflict';
interface Line { state: State; name: string; text: string; control: string | null }
const ROW = 19;
const CAN: Record<string, string> = { sw: 'switch', an: 'analog', enc: 'encoder', led: 'LED', pwm: 'PWM', lamp: 'lamp' };
const TEXT = { fixed: COLOR.dim, free: '#8f9579', used: '#f1eee2', conflict: '#ffb4a8' };

function lineFor(j: Job, b: PlacedBoard, r: Row): Line {
  if ('fixed' in r) return { state: 'fixed', name: r.fixed, text: r.text, control: null };
  const keys = keysOn(b, r.pin), pin = b.board.pin.get(r.pin)!;
  if (!keys.length) {
    const group = b.board.pack.groups.find(g => g.id === pin.group);
    const can = [...new Set(pin.caps.map(c => (c === 'sw' && group?.switchText) || CAN[c]).filter(Boolean))];
    return { state: 'free', name: r.pin, text: 'free · ' + can.join(', '), control: null };
  }
  const needs = keys.map(k => j.cat.aircraft.need.get(k)!);
  return {
    state: keys.length > 1 ? 'conflict' : 'used', name: r.pin, control: needs[0]!.control?.id ?? null,
    text: needs.map(n => `${n.label} · ${valueOf(j, n, b)}${pairPart(resultOf(j, n) as Placed, r.pin)}`).join(' / '),
  };
}

function dot(x: number, y: number, st: State, color: string): string {
  if (st === 'free') return `<rect x="${x + .5}" y="${y - 9.5}" width="11" height="11" rx="2" fill="none" stroke="#a3aa8a" stroke-width="1.2" stroke-dasharray="2 1.6"/>`;
  return `<rect x="${x}" y="${y - 10}" width="12" height="12" rx="2" fill="${st === 'used' ? color : st === 'conflict' ? COLOR.bad : '#4a4c46'}" stroke="#0b0d08" stroke-width="1"/>`;
}
const wrap = (l: Line, inner: string, hit = '') => {
  const title = `<title>${esc(l.name + ': ' + l.text)}</title>`;
  return l.control ? `<g class="pinrow" data-id="${esc(l.control)}">${title}${hit}${inner}</g>` : `<g>${title}${inner}</g>`;
};

function rowSVG(l: Line, x: number, y: number, w: number, color: string): string {
  if (l.state === 'fixed') return `<g>${dot(x + 10, y, 'fixed', color)}${text(x + 30, y, l.name, 11.5, '#b9bba6', 'start', 700)}${text(x + 76, y, l.text, 11.5, COLOR.dim, 'start', 500)}</g>`;
  return wrap(l, dot(x + 10, y, l.state, color) + text(x + 30, y, l.name, 12, COLOR.placard, 'start', 700)
    + text(x + 76, y, clip(l.text, Math.floor((w - 86) / 5.6)), 12, TEXT[l.state], 'start', l.state === 'free' ? 500 : 600),
    `<rect x="${x + 4}" y="${y - 14}" width="${w - 8}" height="${ROW}" rx="3" fill="transparent"/>`);
}

function frame(b: PlacedBoard, W: number, H: number, color: string): string {
  const name = `${b.id} · ${b.board.pack.label}`;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" class="board" role="img" aria-label="${esc(name + ': every pin and what it carries')}"><rect width="${W}" height="${H}" rx="10" fill="${COLOR.ground}"/>`;
  for (let k = 40; k < W; k += 40) s += `<line x1="${k}" y1="0" x2="${k}" y2="${H}" stroke="${COLOR.grid}" stroke-width="1"/>`;
  s += text(18, 31, name, 17, COLOR.title, 'start', 700);
  let x = W - 18;
  for (const [st, t] of [['fixed', 'power / bus'], ['free', 'free'], ['used', 'used']] as [State, string][]) {
    x -= t.length * 6 + 22;
    s += dot(x, 30, st, color) + text(x + 17, 30, t, 12, '#d9d6c8', 'start');
    x -= 10;
  }
  return s;
}

function blocksSVG(j: Job, b: PlacedBoard, color: string): string {
  const d = b.board.pack.diagram;
  if (d.kind !== 'blocks') return '';
  const W = 930, colW = 290, gap = 15, pad = 15, top = 48, bottom = [0, 0, 0];
  const placed = d.blocks.map(block => {
    const h = 40 + block.rows.length * ROW + 6, col = bottom.indexOf(Math.min(...bottom)), y = bottom[col]!;
    bottom[col]! += h + gap;
    return { block, h, x: pad + col * (colW + gap), y: top + y };
  });
  let s = frame(b, W, top + Math.max(...bottom) - gap + pad, color);
  for (const { block, h, x, y } of placed) {
    s += `<rect x="${x}" y="${y}" width="${colW}" height="${h}" rx="6" fill="${COLOR.panel}" stroke="${COLOR.edge}" stroke-width="1.5"/>` + text(x + 10, y + 18, block.title, 13, COLOR.placard, 'start', 700);
    if (block.sub) s += text(x + 10, y + 32, block.sub, 10.5, COLOR.dim, 'start', 500);
    s += block.rows.map((r, i) => rowSVG(lineFor(j, b, r), x, y + 53 + i * ROW, colW, color)).join('');
  }
  return s + '</svg>';
}

function twoSidedSVG(j: Job, b: PlacedBoard, color: string): string {
  const d = b.board.pack.diagram;
  if (d.kind !== 'two-sided') return '';
  const W = 930, rh = 27, n = Math.max(d.left.length, d.right.length), top = 80, bw = 150, bx = (W - bw) / 2, mid = bx + bw / 2, cy = top + (n * rh) / 2;
  let s = frame(b, W, top + n * rh + 24, color)
    + `<rect x="${bx}" y="${top - 26}" width="${bw}" height="${n * rh + 30}" rx="8" fill="${COLOR.panel}" stroke="${COLOR.olive}" stroke-width="1.6"/>`
    + `<rect x="${mid - 22}" y="${top - 40}" width="44" height="20" rx="3" fill="#8a8b84" stroke="${COLOR.edge}"/>` + text(mid, top - 26, 'USB', 10, COLOR.panel, 'middle', 700)
    + text(mid, cy, d.name, 14, '#5f6156', 'middle', 700, `transform="rotate(-90 ${mid} ${cy})"`);
  const side = (rows: Row[], left: boolean) => rows.forEach((r, i) => {
    const l = lineFor(j, b, r), y = top + i * rh + 8, out = left ? -1 : 1, edge = left ? bx : bx + bw, px = edge - out * 16;
    const fill = { fixed: '#4a4c46', used: color, conflict: COLOR.bad, free: 'none' }[l.state];
    s += wrap(l, `<circle cx="${px}" cy="${y - 4}" r="6.5" fill="${fill}" stroke="${l.state === 'free' ? '#a3aa8a' : '#0b0d08'}" stroke-width="1.2"${l.state === 'free' ? ' stroke-dasharray="2 1.6"' : ''}/>`
      + text(px - out * 12, y, l.name, 11, '#b9bba6', left ? 'start' : 'end', 700)
      + `<line x1="${edge}" y1="${y - 4}" x2="${edge + out * 8}" y2="${y - 4}" stroke="${COLOR.olive}" stroke-width="1"/>`
      + text(edge + out * 14, y, clip(l.text, 58), 12, TEXT[l.state], left ? 'end' : 'start', l.state === 'used' ? 600 : 500));
  });
  side(d.left, true);
  side(d.right, false);
  return s + '</svg>';
}

export function boardSVG(j: Job, b: PlacedBoard): string {
  const color = j.cat.aircraft.slot.get(b.slot)!.color;
  return b.board.pack.diagram.kind === 'two-sided' ? twoSidedSVG(j, b, color) : blocksSVG(j, b, color);
}
