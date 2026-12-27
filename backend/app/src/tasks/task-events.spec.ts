import { distinctMilestoneIds } from './task-events.js';

describe('distinctMilestoneIds', () => {
  it('keeps the old then the new milestone, without repeats or nulls', () => {
    expect(distinctMilestoneIds('a', 'b')).toEqual(['a', 'b']);
    expect(distinctMilestoneIds('a', 'a')).toEqual(['a']);
    expect(distinctMilestoneIds(null, 'b')).toEqual(['b']);
    expect(distinctMilestoneIds('a', null)).toEqual(['a']);
    expect(distinctMilestoneIds(null, undefined)).toEqual([]);
  });
});
