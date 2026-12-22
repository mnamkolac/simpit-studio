// Reads somebody else's list of controls and makes an aircraft pack of it. The page knows importers by this interface only.
import type { AircraftPack } from '../generated/aircraft-pack';

export interface Imported { pack: AircraftPack; /** What was left out or guessed, in plain words */ notes: string[] }
export interface Importer {
  id: string;
  /** Where to find the file, for the page */
  help: string;
  /** Null when the file is something else. Throws with a plain message when it is the right kind but damaged. */
  read(json: unknown, fileName: string, today: string): Imported | null;
}
