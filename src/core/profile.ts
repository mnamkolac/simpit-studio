// A cockpit has signals of its own; a profile says what they mean in one aircraft of one sim. Here: how well the two match.
import type { Control } from '../generated/aircraft-pack';
import type { Profile } from '../generated/profile';
import type { Aircraft } from './model';

export type { Profile };
export type Way = Profile['map'][number];
export type LampWay = Profile['out'][number];

export interface Coverage {
  profile: Profile;
  /** Controls that do something in this aircraft */
  used: Control[];
  idle: Control[];
  /** Switches whose directions the sim's list doesn't name: try them once */
  unsure: Control[];
}
const touches = (p: Profile, signal: string): boolean => !!p.same || p.map.some(w => w.from === signal) || p.out.some(l => l.to === signal);

/** A flight axis is a joystick axis: it works in every aircraft without a profile, once it is bound in the sim. */
const isAxis = (c: Control): boolean => !!c.contacts?.some(x => x.type === 'ax');

export function coverage(ac: Aircraft, profile: Profile): Coverage {
  const wired = ac.controls.filter(c => c.contacts?.length), used = wired.filter(c => isAxis(c) || c.signals?.some(s => touches(profile, s)));
  const doubt = new Set(unsureSignals(profile));
  return { profile, used, idle: wired.filter(c => !used.includes(c)), unsure: used.filter(c => c.signals?.some(s => doubt.has(s))) };
}
/** Signals with a switch whose directions are a guess */
export const unsureSignals = (p: Profile): string[] => [...new Set(p.map.filter(w => (w.values || w.acts) && !w.sure).map(w => w.from))];
/** The same profile with some switches the other way round: the builder tried them and they were wrong */
export function turned(p: Profile, signals: string[]): Profile {
  if (!signals.length) return p;
  const back = <X>(l: X[]): X[] => [...l].reverse();
  return { ...p, map: p.map.map(w => (signals.includes(w.from) ? { ...w, ...(w.values ? { values: back(w.values) } : {}), ...(w.acts ? { acts: back(w.acts) } : {}), ...(w.scale ? { scale: [w.scale[1], w.scale[0]] as [number, number] } : {}), ...(w.step ? { step: -w.step } : {}), ...(w.nudge ? { nudge: [w.nudge[1], w.nudge[0], w.nudge[2]] as [number, number, number] } : {}) } : w)) };
}
/** What a control is called in this aircraft; empty = it does nothing there */
export function meaning(c: Control, p: Profile): string[] {
  const mine = (s: string) => c.signals?.includes(s), texts = [...p.map.filter(w => mine(w.from)).map(w => w.text ?? w.to ?? ''), ...p.out.filter(l => mine(l.to)).map(l => l.text ?? l.from)].filter(Boolean);
  return texts.length ? [...new Set(texts)] : p.same && c.signals?.length ? ['the same'] : isAxis(c) ? ['joystick axis, bound in the sim'] : [];
}
/** A changed copy of a cockpit keeps the profiles of the first one: signals it no longer has are simply never sent. */
export const profilesFor = (all: Profile[], cockpit: string, from?: string): Profile[] => all.filter(p => p.cockpit === cockpit || p.cockpit === from).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
