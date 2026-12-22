// Small helpers for drawings. Every drawing is a pure function that returns SVG text.
const FONT = "'Barlow Condensed','Roboto Condensed','Arial Narrow',sans-serif";
export const COLOR = {
  ground: '#55633f', grid: '#4d5a39', panel: '#1a1b19', edge: '#3c3e38', placard: '#ece8dc', dim: '#9c9a90', bad: '#ff6a55',
  title: '#f1eee2', seam: '#1d1f1b', olive: '#8c9874',
};
export type Anchor = 'start' | 'middle' | 'end';

export const esc = (s: string): string => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
export const f1 = (x: number): string => x.toFixed(1);
/** Rounds halves to even. */
export const round = (x: number): number => { const f = Math.floor(x), d = x - f; return d > 0.5 ? f + 1 : d < 0.5 ? f : f % 2 ? f + 1 : f; };
export const rad = (deg: number): number => (deg * Math.PI) / 180;

export function text(x: number, y: number, s: string, size = 10, fill = COLOR.placard, anchor: Anchor = 'middle', weight = 600, extra = ''): string {
  return `<text x="${f1(x)}" y="${f1(y)}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" ${extra}>${esc(s)}</text>`;
}
/** Dashed edge that marks a second board. */
export const secondEdge = (second: boolean): string => (second ? ` stroke-dasharray="3 2" stroke="${COLOR.seam}"` : '');
