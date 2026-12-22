// A printable page: one HTML file with everything in it, black on white, one board per sheet of paper.
import type { BoardJob, ProjectJob } from '../core/jobs';

export const esc = (t: string | number): string => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
export const rows = (head: string[], body: (string | number)[][]): string =>
  `<table><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${body.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
export const heading = (j: BoardJob, id = j.id, what = j.boards.map(b => b.board.pack.short).join(' + ')): string =>
  `<h2><b style="background:${esc(j.slot.color)};color:${esc(j.slot.ink)}">${esc(id)} · ${esc(j.name)}</b> ${esc(what)}</h2>`;

const CSS = `*{box-sizing:border-box}body{font:10.5pt/1.35 Barlow,'Segoe UI',Arial,sans-serif;color:#111;background:#fff;margin:0;padding:12mm}
h1{font-size:15pt;margin:0 0 1mm}h2{font-size:14pt;margin:0 0 2mm}h2 b{padding:.5mm 2mm;border-radius:1mm;-webkit-print-color-adjust:exact;print-color-adjust:exact}h3{font-size:11pt;margin:5mm 0 1mm}
p{margin:1mm 0;max-width:170mm}.sub{color:#444}section{break-after:page;margin-bottom:12mm}section:last-child{break-after:auto;margin-bottom:0}
table{border-collapse:collapse;width:100%;font-size:9.5pt}th{text-align:left;border-bottom:1.2pt solid #111;padding:1mm 2mm 1mm 0}td{border-bottom:.4pt solid #999;padding:1mm 2mm 1mm 0;vertical-align:top;overflow-wrap:anywhere}
tr,h3{break-inside:avoid}h3{break-after:avoid}td:first-child{white-space:nowrap;font-weight:600}ul{margin:1mm 0;padding-left:5mm}@page{size:A4;margin:12mm}@media print{body{padding:0}}`;
export const document = (title: string, project: ProjectJob, sections: string[]): string => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(title)}</title><style>${CSS}</style></head>
<body><h1>${esc(title)}</h1><p class="sub">${esc(project.cat.aircraft.pack.name)}, made by SimPit I/O Studio.</p>
${sections.map(s => `<section>${s}</section>`).join('\n')}
</body></html>
`;
