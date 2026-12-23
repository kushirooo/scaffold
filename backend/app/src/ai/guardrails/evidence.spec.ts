import { filterEvidence } from './evidence.js';
import { FactRegistry } from './fact-registry.js';

function registry(): FactRegistry {
  const facts = new FactRegistry();
  facts.add('PROJECT', 'Project');
  facts.add('TASK', 'Task');
  facts.add('BUDGET', 'Budget');
  return facts;
}

describe('filterEvidence', () => {
  it('keeps IDs that were sent and drops IDs that were not', () => {
    expect(filterEvidence(['F1', 'F9', 'F2', 'F0', 'x'], registry())).toEqual([
      'F1',
      'F2',
    ]);
  });

  it('removes duplicates and keeps the first order', () => {
    expect(filterEvidence(['F2', 'F1', 'F2'], registry())).toEqual([
      'F2',
      'F1',
    ]);
  });

  it('returns an empty list when the value is not a list', () => {
    expect(filterEvidence('F1', registry())).toEqual([]);
    expect(filterEvidence(undefined, registry())).toEqual([]);
    expect(filterEvidence({ 0: 'F1' }, registry())).toEqual([]);
  });

  it('ignores non-string entries', () => {
    expect(filterEvidence([1, null, {}, 'F1'], registry())).toEqual(['F1']);
  });

  it('trims the IDs', () => {
    expect(filterEvidence([' F1 '], registry())).toEqual(['F1']);
  });

  it('keeps only the allowed types when they are given', () => {
    expect(
      filterEvidence(['F1', 'F2', 'F3'], registry(), ['TASK', 'PROJECT']),
    ).toEqual(['F1', 'F2']);
    expect(filterEvidence(['F3'], registry(), ['TASK'])).toEqual([]);
  });
});
