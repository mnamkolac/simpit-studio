// @vitest-environment jsdom
import { describe, it } from 'vitest';
import { emptyProject } from '../../src/core/project';
import { cat, inspect, samePage, setBoth } from './side-by-side';

describe('same page as the original', () => {
  it('no boards, with every control opened', async () => {
    setBoth(emptyProject(cat));
    await samePage('blank');
    for (const c of cat.aircraft.controls) inspect(c.id, 'blank');
  });
});
