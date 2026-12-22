// What the sims call their switches: reads their own lists, and finds the names that fit a switch of the cockpit.
import type { AircraftPack } from '../generated/aircraft-pack';
import type { Importer } from '../importer/types';

/** `kind`: what it can do. A command is pressed, a value is set or read. */
export interface Name { name: string; text: string; kind: 'selector' | 'dial' | 'encoder' | 'lamp' | 'command' | 'value'; max?: number; positions?: string[] }
export interface SimInfo { id: string; name: string; /** Which file holds its names */ help: string; read(fileName: string, text: string, today: string): Name[] | null }

const KIND: Record<string, Name['kind']> = { selector: 'selector', dial: 'dial', 'endless-dial': 'encoder', indicator: 'lamp' };
export function namesOfPack(pack: AircraftPack): Name[] {
  return Object.entries(pack.signals).flatMap(([name, s]) => (KIND[s.kind] ? [{ name, text: [s.text, s.group].filter(Boolean).join(' · '), kind: KIND[s.kind]!, ...(s.read?.max ? { max: s.read.max } : {}), ...(s.read?.positions ? { positions: s.read.positions } : {}) }] : []));
}
/** X-Plane's DataRefs.txt and Commands.txt, both from Resources/plugins */
function xplane(text: string): Name[] | null {
  const lines = text.split(/\r?\n/).filter(l => /^sim\//.test(l));
  if (lines.length < 20) return null;
  return lines[0]!.includes('\t') || lines[1]!.includes('\t')
    ? lines.flatMap(l => { const [name, type = '', write, , about = ''] = l.split('\t'), many = type.includes('['); return /^(int|float|double)/.test(type) ? [{ name: `dref:${name}${many ? '[0]' : ''}`, text: about.trim(), kind: write === 'y' ? 'value' as const : 'lamp' as const }] : []; })
    : lines.flatMap(l => { const [, name, about = ''] = /^(\S+)\s*(.*)$/.exec(l)!; return [{ name: `cmd:${name}`, text: about.trim(), kind: 'command' as const }]; });
}
export const simInfos = (importer: Importer): SimInfo[] => [
  { id: 'dcs', name: 'DCS', help: 'The aircraft\'s list from Saved Games\\DCS\\Scripts\\DCS-BIOS\\doc\\json, for example F4U-1D.json.', read: (file, text, today) => { try { const got = importer.read(JSON.parse(text), file, today); return got && namesOfPack(got.pack); } catch { return null; } } },
  { id: 'xplane', name: 'X-Plane 12', help: 'DataRefs.txt and Commands.txt from Resources\\plugins in the X-Plane folder, one after the other.', read: (_f, text) => xplane(text) },
  { id: 'msfs', name: 'MSFS', help: 'MSFS has no list as a file. Names are in the SDK documentation under Event IDs and Simulation Variables: type them as event:GEAR_UP or var:STALL WARNING,bool.', read: () => null },
];

// ------------------------------------------------------------------ which name fits a switch
const SAME: string[][] = [
  ['left', 'l', 'lh', 'lft', '1', 'no1', 'port'], ['right', 'r', 'rh', 'rt', '2', 'no2', 'starboard'], ['gear', 'undercarriage', 'uc'], ['emergency', 'emerg', 'emer'], ['magneto', 'magnetos', 'mags', 'ignition', 'ign'],
  ['propeller', 'prop'], ['radio', 'vhf', 'uhf', 'comm', 'com'], ['light', 'lights', 'lamp', 'lt', 'lts', 'lighting'], ['jettison', 'jett', 'release'], ['booster', 'boost', 'pump', 'pumps'], ['cover', 'guard'], ['volume', 'vol'],
  ['blower', 'supercharger', 'charger'], ['cowl', 'cowling'], ['navigation', 'nav', 'position', 'wing'], ['gunsight', 'sight', 'reticle'], ['bright', 'brightness', 'dimmer', 'dim', 'intensity'], ['battery', 'batt', 'bat'],
  ['generator', 'gen', 'dynamo'], ['altimeter', 'pressure', 'baro'], ['canopy', 'hood'], ['throttle', 'throttles'], ['select', 'selector', 'sel'], ['engine', 'eng'], ['aileron', 'ail', 'roll'], ['elevator', 'elev', 'pitch'], ['rudder', 'yaw'],
  ['oxygen', 'oxy', 'o2'], ['landing', 'approach'], ['test', 'check'], ['extinguisher', 'ext', 'fire'], ['defrost', 'defog', 'demist'], ['heat', 'heater', 'heating'], ['cap', 'caution', 'warning', 'warn'], ['tank', 'tanks'], ['fuel', 'petrol'], ['centre', 'center', 'ctr', 'fuselage'], ['arm', 'arming', 'armament', 'master'],
];
const group = new Map<string, number>();
SAME.forEach((l, i) => l.forEach(w => group.set(w, i)));
const EMPTY = new Set('the of and a to for on off switch button knob lever handle control sim cockpit2 actuators in out open close up down'.split(' '));
const words = (t: string): string[] => [...new Set(t.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(w => w && !EMPTY.has(w)).map(w => (group.has(w) ? `#${group.get(w)}` : w.length > 4 ? w.replace(/(ing|ers|er|s)$/, '') : w)))];

export interface Wanted { label: string; panel: string; kind: 'selector' | 'dial' | 'encoder' | 'lamp'; positions: number }
const kindFits = (want: Wanted, n: Name): number => {
  if (want.kind === 'lamp') return n.kind === 'lamp' ? 1 : n.kind === 'command' ? 0 : 0.4;
  if (n.kind === 'lamp') return 0;
  if (n.kind === 'value' || n.kind === 'command') return 0.9;
  if (want.kind === n.kind) return want.kind === 'selector' && n.max !== undefined && n.max + 1 !== want.positions ? 0.85 : 1;
  return want.kind === 'encoder' && n.kind === 'dial' ? 0.8 : 0.45;
};
export interface Fit { name: Name; score: number }
/** An index over one list, because thousands of names are searched for a hundred switches */
export class Names {
  private list: { name: Name; words: string[] }[];
  private often = new Map<string, number>();
  constructor(readonly names: Name[]) {
    this.list = names.map(name => ({ name, words: words(`${name.text} ${name.name.replace(/^\w+:/, '').replace(/_/g, ' ')}`) }));
    for (const x of this.list) for (const w of x.words) this.often.set(w, (this.often.get(w) ?? 0) + 1);
  }
  private weight(w: string): number { return Math.log(1 + this.list.length / (1 + (this.often.get(w) ?? 0))); }
  /** The best names for a switch, best first; score 0 … 1 */
  fits(want: Wanted, count = 8): Fit[] {
    const label = words(want.label), panel = words(want.panel).filter(w => !label.includes(w)), full = label.reduce((s, w) => s + this.weight(w), 0) || 1;
    return this.list.map(x => {
      const hit = label.reduce((s, w) => s + (x.words.includes(w) ? this.weight(w) : 0), 0) / full, near = panel.some(w => x.words.includes(w)) ? 0.08 : 0, spare = x.words.reduce((s, w) => s + (label.includes(w) || panel.includes(w) ? 0 : this.weight(w)), 0);
      return { name: x.name, score: hit ? Math.min(1, (hit + near) * kindFits(want, x.name) / (1 + spare / (full * 8))) : 0 };
    }).filter(x => x.score > 0.05).sort((a, b) => b.score - a.score).slice(0, count);
  }
  /** What somebody typed: every word somewhere in the name or its text */
  search(typed: string, count = 30): Name[] {
    const t = typed.toLowerCase().split(/\s+/).filter(Boolean);
    return t.length ? this.names.filter(n => t.every(w => `${n.name} ${n.text}`.toLowerCase().includes(w))).slice(0, count) : [];
  }
}
