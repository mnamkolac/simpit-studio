// One drawing per control symbol. Options come from the aircraft pack (control.draw).
import type { Control } from '../../generated/aircraft-pack';
import { COLOR, esc, f1, rad, round, text } from './svg';

type Draw = NonNullable<Control['draw']> & Record<string, any>;
const P = COLOR.placard;
const { cos, sin, abs } = Math;

function toggle({ x, y, guard }: Draw): string {
  return (guard ? `<rect x="${x - 13}" y="${y - 27}" width="26" height="44" rx="5" fill="#b3261e" fill-opacity=".28" stroke="#d1372e" stroke-width="2.4"/>` : '')
    + `<circle cx="${x}" cy="${y}" r="8" fill="#7d817a" stroke="#4d504a" stroke-width="1.5"/><circle cx="${x}" cy="${y}" r="4" fill="#5a5d57"/>`
    + `<line x1="${x}" y1="${y}" x2="${x}" y2="${y - 17}" stroke="#e3e5df" stroke-width="4.5" stroke-linecap="round"/><circle cx="${x}" cy="${y - 18}" r="3.2" fill="#f4f5f1"/>`;
}

function rotary(d: Draw): string {
  const { x, y, r = 20, big } = d;
  let s = `<circle cx="${x}" cy="${y}" r="${r}" fill="#0e0e0d" stroke="#8a8a84" stroke-width="2"/>`;
  for (const [deg, label] of (d.angles ?? []) as [number, string][]) {
    const c = cos(rad(deg)), n = sin(rad(deg));
    s += `<line x1="${f1(x + (r + 2) * c)}" y1="${f1(y - (r + 2) * n)}" x2="${f1(x + (r + 7) * c)}" y2="${f1(y - (r + 7) * n)}" stroke="${P}" stroke-width="1.6"/>`;
    if (!label) continue;
    const anchor = abs(c) < 0.35 ? 'middle' : c > 0 ? 'start' : 'end';
    s += text(x + (r + (anchor === 'middle' ? 16 : 10)) * c, y - (r + 16) * n + 3.5, label, big ? 10 : 8.5, P, anchor);
  }
  // bar-shaped pointer knob
  const a = rad(d.ptr ?? 90), w = r * (big ? 0.32 : 0.42), px = cos(a), py = -sin(a), qx = -py, qy = px;
  const pts = [[.85, .35], [.85, -.35], [-.6, -1], [-.6, 1]].map(([l, m]) => `${f1(x + px * r * l! + qx * w * m!)},${f1(y + py * r * l! + qy * w * m!)}`);
  return s + `<polygon points="${pts.join(' ')}" fill="#d7d9d2" stroke="#2a2a28" stroke-width="1"/>`;
}

function knob({ x, y, r = 16, red, dial }: Draw): string {
  let s = `<circle cx="${x}" cy="${y}" r="${r + 3}" fill="#000" fill-opacity=".35"/>`;
  if (dial) {
    for (let k = 0; k < 9; k++) s += tick(x, y, r + 6, r + 11, 200 - k * 27.5);
    s += `<polygon points="${x - 4},${y - r - 14} ${x + 4},${y - r - 14} ${x},${y - r - 5}" fill="#ffd54a"/>`;
  }
  return s + `<circle cx="${x}" cy="${y}" r="${r}" fill="${red ? '#a3201b' : '#151514'}" stroke="#a5a59e" stroke-width="2.4" stroke-dasharray="2 2.2"/>`
    + `<line x1="${x}" y1="${y}" x2="${f1(x - r * .55)}" y2="${f1(y - r * .55)}" stroke="#f0f0ea" stroke-width="2.6" stroke-linecap="round"/>`;
}
function tick(x: number, y: number, r1: number, r2: number, deg: number, stroke = P, width = 1.4): string {
  const c = cos(rad(deg)), n = sin(rad(deg));
  return `<line x1="${f1(x + r1 * c)}" y1="${f1(y - r1 * n)}" x2="${f1(x + r2 * c)}" y2="${f1(y - r2 * n)}" stroke="${stroke}" stroke-width="${width}"/>`;
}

function encoder(d: Draw): string {
  const { x, y, r = 14 } = d, R = r + 6;
  const at = (deg: number) => `${f1(x + R * cos(rad(deg)))},${f1(y - R * sin(rad(deg)))}`;
  // the knob keeps its own default size
  return knob(d) + [200, 20].map(a => `<path d="M${at(a)} A${R},${R} 0 0 0 ${at(a + 60)}" fill="none" stroke="#e9c46a" stroke-width="1.8" marker-end="url(#arr)"/>`).join('');
}

function push({ x, y, r = 9, red, lamp }: Draw): string {
  let s = `<circle cx="${x}" cy="${y}" r="${r + 3}" fill="#6f716b" stroke="#3a3c37"/><circle cx="${x}" cy="${y}" r="${r}" fill="${red ? '#b0241d' : '#0b0b0a'}" stroke="#cfcfc8" stroke-width="1.2"/>`;
  if (lamp) s += `<circle cx="${lamp[0]}" cy="${y}" r="11" fill="${lamp[1]}" fill-opacity=".22"/><circle cx="${lamp[0]}" cy="${y}" r="6.5" fill="${lamp[1]}" stroke="#0b0b0a"/>`;
  return s;
}

const lamp = ({ x, y, color = '#ffb21e' }: Draw): string =>
  `<circle cx="${x}" cy="${y}" r="15" fill="${color}" fill-opacity=".22"/><circle cx="${x}" cy="${y}" r="11" fill="#2d2e2b" stroke="#8b8d86" stroke-width="1.5"/><circle cx="${x}" cy="${y}" r="7.5" fill="${color}"/>`;

function lever({ x, y, top, bot, detents, wheel: wheelKnob, grip, knob: fill }: Draw): string {
  let s = `<rect x="${x - 4}" y="${top}" width="8" height="${bot - top}" rx="4" fill="#060606" stroke="#3f413c"/>`;
  if (detents) for (let k = 0; k < 6; k++) {
    const yy = f1(top + 3 + (k * (bot - top - 6)) / 5);
    s += `<line x1="${x + 7}" y1="${yy}" x2="${x + 17}" y2="${yy}" stroke="${P}" stroke-width="1.6"/>`;
  }
  const rod = (y1: number, y2: number, w: number) => `<line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" stroke="#9a9b95" stroke-width="${w}"/>`;
  if (wheelKnob) return s + rod(y, y - 30, 5) + `<circle cx="${x}" cy="${y - 36}" r="11" fill="${fill}" stroke="#55564f" stroke-width="2"/>`;
  if (grip) return s + rod(y + 40, y, 6) + `<rect x="${x - 16}" y="${y - 14}" width="50" height="26" rx="12" fill="${fill}" stroke="#666861" stroke-width="2"/>`;
  return s + rod(y + 30, y, 5) + `<circle cx="${x}" cy="${y}" r="12" fill="${fill}" stroke="#77786f" stroke-width="2"/>`;
}

const pull = ({ x, y }: Draw): string =>
  `<rect x="${x - 3}" y="${y - 4}" width="6" height="20" fill="#8e8f88"/><rect x="${x - 15}" y="${y - 12}" width="30" height="12" rx="5" fill="#c32a22" stroke="#6e130f" stroke-width="1.5"/>`;

const wheel = ({ x, y, r }: Draw): string =>
  `<circle cx="${x}" cy="${y}" r="${r + 3}" fill="#000" fill-opacity=".35"/><circle cx="${x}" cy="${y}" r="${r}" fill="#141413" stroke="#a5a59e" stroke-width="3" stroke-dasharray="3 2.5"/>`
  + `<circle cx="${x}" cy="${y}" r="${round(r * .55)}" fill="none" stroke="#575852" stroke-width="2"/>` + text(x, y - r * .2, 'NOSE ↑', 8.5) + text(x, y + r * .38, 'TAIL ↓', 8.5)
  + `<circle cx="${x}" cy="${y}" r="5" fill="#8a8b84"/>` + [70, 90, 110].map(a => tick(x, y, r - 8, r, a, '#ffd54a', 2)).join('');

function crank({ x, y, r }: Draw): string {
  const hx = round(x + r * .7), hy = round(y - r * .55);
  return `<circle cx="${x}" cy="${y}" r="${r}" fill="#121211" stroke="#8a8a84" stroke-width="2"/><line x1="${x}" y1="${y}" x2="${hx}" y2="${hy}" stroke="#c9cac3" stroke-width="7" stroke-linecap="round"/>`
    + `<circle cx="${hx}" cy="${hy}" r="9" fill="#2a2a28" stroke="#c9cac3" stroke-width="2"/><circle cx="${x}" cy="${y}" r="6" fill="#8a8b84"/>`;
}

const plate = ({ x, y, w, h }: Draw): string =>
  `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="3" fill="#2a2b28" stroke="#6b6d66" stroke-width="1.5"/>`
  + (h > 100 ? text(x + 4, y, 'CIRCUIT PROTECTORS · PUSH TO RESET', 9, P, 'middle', 600, `transform="rotate(-90 ${x + 4} ${y})"`) : '');

function meter({ x, y, r }: Draw): string {
  let s = `<circle cx="${x}" cy="${y}" r="${r}" fill="#0d0d0c" stroke="#5f615b" stroke-width="3"/>`;
  for (let k = 0; k < 9; k++) s += tick(x, y, r - 9, r - 3, 160 - k * 17.5);
  return s + text(x, y + 14, 'AMPS', 9) + `<line x1="${x}" y1="${y + 4}" x2="${f1(x - r * .6)}" y2="${f1(y - r * .3)}" stroke="#f4f2e8" stroke-width="2.2"/>`;
}

const SYMBOLS: Record<Draw['symbol'], (d: Draw) => string> = {
  tog: toggle, rot: rotary, knob, enc: encoder, push, lamp, lever, pull, wheel, crank, plate, meter, txt: () => '', none: () => '',
};
const ROUND = ['wheel', 'crank', 'rot', 'meter'];

/** The control, clickable, plus an empty slot for its tag. */
export function controlSVG(c: Control): string {
  const d = c.draw as Draw | undefined;
  if (!d || d.symbol === 'none') return '';
  const labels = ((d.labels ?? []) as [number, number, string, number][]).map(([dx, dy, t, size]) => text(d.x + dx, d.y + dy, t, size)).join('');
  const hit = d.symbol === 'plate'
    ? `<rect class="hit" x="${d.x - d.w / 2 - 4}" y="${d.y - d.h / 2 - 4}" width="${d.w + 8}" height="${d.h + 8}" fill="transparent"/>`
    : `<circle class="hit" cx="${d.x}" cy="${d.y}" r="${ROUND.includes(d.symbol) ? (d.r ?? 20) + 10 : 26}" fill="transparent"/>`;
  const id = esc(c.id), name = esc(c.label);
  return `<g class="ctl" data-id="${id}" tabindex="0" role="button" aria-label="${name}"><title>${name}</title>${SYMBOLS[d.symbol](d)}${labels}${hit}</g>`
    + (d.tag ? `<g class="tagslot" data-id="${id}" data-x="${d.tag[0]}" data-y="${d.tag[1]}"></g>` : '');
}
