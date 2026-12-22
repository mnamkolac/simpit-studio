// A target turns jobs into files for one kind of firmware or sheet. Adding one never changes the core or the page.
import type { BoardJob, ProjectJob } from '../core/jobs';

/** error = nothing is generated for this board until it is solved. */
export interface Problem { level: 'error' | 'warning'; text: string; key?: string }
/** `note`: what somebody must know before using a shared file, for the page. `fqbn`: the board a shared sketch is for */
export interface GeneratedFile { path: string; text: string; note?: string; fqbn?: string }

export interface Target {
  id: string;
  name: string;
  /** One line for the page: what to flash with, and onto what */
  about: string;
  /** Ids of the sims it speaks to (`sim.id` of the aircraft pack). Left out = any. */
  sims?: string[];
  supports(job: BoardJob): boolean;
  /** Targets of one group are different ways to the same end: the project picks one (`firmware`), the first by default. */
  group?: string;
  /** One board may speak for the others on the bus */
  mainBoard?: boolean;
  /** One line about this board's part in the whole */
  says?(job: BoardJob, project: ProjectJob): string;
  /** For the guided page: what to do with it, in plain words. Sheets below 3 come before the firmware, those above it after. */
  task?: { title: string; text: string; order: number };
  /** Works only while this app runs on the PC */
  pcProgram?: boolean;
  /** Files are pages to print, not firmware */
  sheet?: boolean;
  check(job: BoardJob, project: ProjectJob): Problem[];
  /** Same input, same text. Call it only when check() finds no error. */
  generate(job: BoardJob, project: ProjectJob): GeneratedFile[];
  /** Files for the whole project, such as a bus master and a read-me; `ready` = the boards that were generated */
  generateShared?(project: ProjectJob, ready: BoardJob[]): GeneratedFile[];
}

export interface Built { job: BoardJob; problems: Problem[]; files: GeneratedFile[] }

export function build(target: Target, project: ProjectJob): { boards: Built[]; shared: GeneratedFile[] } {
  const speaks = !target.sims || target.sims.includes(project.cat.aircraft.pack.sim.id), boards = project.jobs.filter(j => speaks && target.supports(j)).map(job => {
    const problems = target.check(job, project);
    return { job, problems, files: problems.some(p => p.level === 'error') ? [] : target.generate(job, project) };
  });
  const ready = boards.filter(b => b.files.length).map(b => b.job);
  return { boards, shared: ready.length ? target.generateShared?.(project, ready) ?? [] : [] };
}
