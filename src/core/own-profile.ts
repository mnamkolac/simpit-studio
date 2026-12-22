// Aircraft the builder adds: profiles kept in the project, so they are saved with the setup.
import type { AircraftPack } from '../generated/aircraft-pack';
import type { LampWay, Profile, Way } from './profile';
import type { Project } from './project';

export const ownProfiles = (p: Project): Profile[] => (p.profiles ?? []) as Profile[];
const withOwn = (p: Project, list: Profile[]): Project => { const { profiles: _, ...rest } = p; return list.length ? { ...rest, profiles: list } as Project : rest as Project; };
export const isOwn = (id: string): boolean => /^mine-\d+$/.test(id);

export function addProfile(p: Project, cockpit: string, sim: { id: string; name: string }, from?: Profile): { project: Project; id: string } {
  const list = ownProfiles(p), id = `mine-${Math.max(0, ...list.map(x => Number(x.id.slice(5)))) + 1}`;
  const fresh: Profile = from ? { ...structuredClone(from), id, cockpit, name: `${from.name} (mine)` } : { format: 'simpit-profile', version: 1, id, cockpit, name: 'New aircraft', sim: sim.id, simName: sim.name, map: [], out: [] };
  return { project: withOwn(p, [...list, fresh]), id };
}
export const removeProfile = (p: Project, id: string): Project => withOwn(p, ownProfiles(p).filter(x => x.id !== id));
export const updateProfile = (p: Project, id: string, change: (x: Profile) => Profile): Project => withOwn(p, ownProfiles(p).map(x => (x.id === id ? change(x) : x)));

/** Names the sim gives the aircraft, typed with commas between; none = any aircraft */
export function setMatch(x: Profile, typed: string): Profile { const { match: _, ...rest } = x, list = typed.split(',').map(t => t.trim()).filter(Boolean); return list.length ? { ...rest, match: list } : rest; }

type Signal = AircraftPack['signals'][string];
export interface Known { name: string; text?: string; kind?: string; max?: number; positions?: string[] }
/** Is it pressed, or does it take a value? */
export const isCommand = (name: string): boolean => /^cmd:/.test(name) || (/^event:/.test(name) && !/(^event:|_)SET(_|$)/.test(name));
/** A first way from a switch to a name, as good as the sim's list allows. Never marked as sure. */
export function wayFor(signal: string, s: Signal, k: Known): Way {
  const base = { from: signal, ...(k.text ? { text: k.text.split(' · ')[0]! } : {}) }, n = (s.read?.max ?? 1) + 1;
  if (s.kind === 'dial') return { ...base, to: k.name, scale: [0, k.max ?? (/^\w+:/.test(k.name) ? 1 : 65535)] };
  if (s.kind === 'endless-dial') return isCommand(k.name) ? { ...base, acts: [null, k.name] } : { ...base, to: k.name, step: /^\w+:/.test(k.name) ? 1 : k.kind === 'selector' ? 0 : 3200 };
  if (isCommand(k.name)) return { ...base, acts: Array.from({ length: n }, (_, i) => (i === n - 1 ? k.name : null)) };
  const low = (t = '') => t.toLowerCase().trim(), mine = s.read?.positions, theirs = k.positions;
  const values = Array.from({ length: n }, (_, i) => { const at = theirs && mine?.[i] ? theirs.findIndex(t => low(t) === low(mine[i])) : -1; return at >= 0 ? at : k.max === undefined || i <= k.max ? i : k.max; });
  return { ...base, to: k.name, values };
}
export const lampFor = (signal: string, k: Known): LampWay => ({ from: k.name, to: signal, ...(k.text ? { text: k.text.split(' · ')[0]! } : {}) });

export const setWay = (x: Profile, index: number, way: Way | null): Profile => ({ ...x, map: way ? (index < x.map.length && index >= 0 ? x.map.map((w, i) => (i === index ? way : w)) : [...x.map, way]) : x.map.filter((_, i) => i !== index) });
export const setLamp = (x: Profile, index: number, way: LampWay | null): Profile => ({ ...x, out: way ? (index < x.out.length && index >= 0 ? x.out.map((w, i) => (i === index ? way : w)) : [...x.out, way]) : x.out.filter((_, i) => i !== index) });
/** One number or one name of a way. `field`: values.2, acts.1, scale.0, step, on.0 */
export function setPart<W extends Way | LampWay>(w: W, field: string, typed: string): W {
  const [key, at] = field.split('.') as [string, string?], t = typed.trim().replace(',', '.'), n = t === '' ? null : Number(t);
  if (key !== 'acts' && n !== null && !Number.isFinite(n)) return w;
  if (key === 'step') return n === null ? w : { ...w, step: n };
  const old = (w as unknown as Record<string, unknown>)[key] as (number | string | null)[] | undefined, list = [...(old ?? (key === 'on' ? [1, 1] : []))];
  list[Number(at)] = key === 'acts' ? typed.trim() || null : n;
  if (key === 'on' && n === null) { const { on: _, ...rest } = w as LampWay; return rest as W; }
  if (key === 'scale' && n === null) return w;
  return { ...w, [key]: list, ...('from' in w && key !== 'on' ? { sure: undefined } : {}) } as W;
}
