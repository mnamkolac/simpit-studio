// @vitest-environment jsdom
import { describe, it } from 'vitest';
import { emptyProject } from '../../src/core/project';
import { cat, inspect, samePage, setBoth } from './side-by-side';

describe('same page as the original', () => {
  it.each([['simpanel56']])('%s in every slot, with every control opened', async id => {
    setBoth({ ...emptyProject(cat), boards: Object.fromEntries(cat.aircraft.slots.map(s => [s.id, [{ board: id }]])) });
    await samePage(id);
    for (const c of cat.aircraft.controls) inspect(c.id, id);
  });
});
