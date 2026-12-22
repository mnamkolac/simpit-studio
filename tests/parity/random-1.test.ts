// @vitest-environment jsdom
import { describe, it } from 'vitest';
import { randomProject } from '../packs';
import { cat, inspect, samePage, setBoth } from './side-by-side';

describe('same page as the original', () => {
  it('random setups 1001–1010', async () => {
    for (let seed = 1001; seed <= 1010; seed++) {
      setBoth(randomProject(seed, cat));
      await samePage(`seed ${seed}`);
      for (let i = seed % 7; i < cat.aircraft.controls.length; i += 7) inspect(cat.aircraft.controls[i]!.id, `seed ${seed}`);
    }
  });
});
