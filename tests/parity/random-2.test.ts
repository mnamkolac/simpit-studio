// @vitest-environment jsdom
import { describe, it } from 'vitest';
import { randomProject } from '../packs';
import { cat, inspect, samePage, setBoth } from './side-by-side';

describe('same page as the original', () => {
  it('random setups 1011–1020', async () => {
    for (let seed = 1011; seed <= 1020; seed++) {
      setBoth(randomProject(seed, cat));
      await samePage(`seed ${seed}`);
      for (let i = seed % 7; i < cat.aircraft.controls.length; i += 7) inspect(cat.aircraft.controls[i]!.id, `seed ${seed}`);
    }
  });
});
