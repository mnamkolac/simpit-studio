import type { LinkOut } from '../../src/link/map';
import { Bench } from './bench';
import { universal } from './reference';

/** Three boards on one bus */
export async function three(name: string, cables = true) {
  const b = await Bench.of(name, universal({ P: { board: 'panel-56', link: 'main' }, F: { board: 'simpanel28' }, S: { board: 'nano-28' } }), cables), at = (key: string) => b.of(key).job.name;
  b.run(700);
  return {
    b,
    lampOn: (board: string): LinkOut | undefined => b.map.outs.find(o => !o.follows && at(o.key) === board),
    /** Lights that follow a dial on another board */
    crossing: () => b.map.outs.filter(o => o.follows?.when === 'dial' && at(o.follows.key) !== at(o.key)),
    /** How far a light is from where it should be, 0 … 255 */
    off: (key: string, share: number) => Math.abs(b.of(key).output(key) - share * 255),
    inputsOf: (board: string) => b.map.boards.find(x => x.name === board)!.inputs,
  };
}
