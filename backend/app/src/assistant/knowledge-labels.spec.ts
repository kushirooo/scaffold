import {
  policyImageLabel,
  policySectionLabel,
  receiptLabel,
} from './knowledge-labels.js';

describe('passage labels (contract 9.3)', () => {
  it('labels a receipt with the description and the expense date', () => {
    expect(receiptLabel('Cement bags', '2026-12-10')).toBe(
      'Receipt: Cement bags (2026-12-10)',
    );
  });

  it('labels a policy section with its number', () => {
    expect(policySectionLabel('Site Safety Policy', 2)).toBe(
      'Site Safety Policy §2',
    );
  });

  it('labels a policy image with the caption, or the file name', () => {
    expect(policyImageLabel('Site Safety Policy', ' Gate sign ', 'a.png')).toBe(
      'Site Safety Policy · image "Gate sign"',
    );
    expect(policyImageLabel('Site Safety Policy', null, 'a.png')).toBe(
      'Site Safety Policy · image "a.png"',
    );
    expect(policyImageLabel('Site Safety Policy', '  ', 'a.png')).toBe(
      'Site Safety Policy · image "a.png"',
    );
  });
});
