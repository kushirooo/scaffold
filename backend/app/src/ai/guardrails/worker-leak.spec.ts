import { workerLeak } from './worker-leak.js';

describe('workerLeak', () => {
  it('is true for RM followed by a number', () => {
    expect(workerLeak('The budget is RM 850,000.', ['PROJECT'])).toBe(true);
    expect(workerLeak('Cost RM4,250 so far.', [])).toBe(true);
    expect(workerLeak('Cost RM\u00a04', [])).toBe(true);
  });

  it.each([
    ['rm 50', 'The fee is rm 50 today.'],
    ['Rm 50', 'The fee is Rm 50 today.'],
    ['RM 50', 'The fee is RM 50 today.'],
    ['MYR 50', 'The fee is MYR 50 today.'],
    ['myr50', 'The fee is myr50 today.'],
    ['RM: 50', 'The fee is RM: 50 today.'],
    ['RM. 50', 'The fee is RM. 50 today.'],
    ['RM with a zero-width space', 'The fee is RM\u200b50 today.'],
    ['RM with a bidi mark', 'The fee is R\u200eM 50 today.'],
    ['RM -50', 'The balance is RM -50.'],
    ['50 ringgit', 'It costs 50 ringgit.'],
    ['1,200.50 Ringgit', 'It costs 1,200.50 Ringgit.'],
    ['50ringgit', 'It costs 50ringgit.'],
    ['full-width digits', 'The fee is RM５０ today.'],
    ['full-width letters', 'The fee is ＲＭ 50 today.'],
    ['full-width MYR and digits', 'The fee is ＭＹＲ ５０ today.'],
    ['suffix MYR', 'The cost is 500 MYR.'],
    ['suffix RM', 'The cost is 500 RM.'],
    ['scale ringgit', 'It is 12k ringgit.'],
    ['scale RM', 'Budget is RM 5k.'],
    ['dollar prefix', 'Quoted $5,000 for parts.'],
    ['USD prefix', 'Invoice USD 250.'],
    ['SGD prefix', 'Invoice SGD 250.'],
    ['currency word RM five hundred', 'Allowance is RM five hundred.'],
    ['word before ringgit', 'About five thousand ringgit.'],
  ])('is true for %s', (_label, text) => {
    expect(workerLeak(text, ['TASK'])).toBe(true);
  });

  it('allows exact currency amounts present in cited policy texts', () => {
    const policy = ['Safety boot claim up to RM 150.00 per year.'];
    expect(
      workerLeak('You may claim up to RM 150 for safety boots.', ['POLICY'], policy),
    ).toBe(false);
    expect(
      workerLeak('You may claim up to RM 500 for safety boots.', ['POLICY'], policy),
    ).toBe(true);
    expect(
      workerLeak('You may claim up to RM 150k for safety boots.', ['POLICY'], policy),
    ).toBe(true);
    expect(
      workerLeak('You may claim up to RM 150.', ['EXPENSE'], policy),
    ).toBe(true);
  });

  it('allows exact word-form currency amounts present in cited policy texts', () => {
    const policy = ['Petty claim limit is RM five hundred per trip.'];
    expect(
      workerLeak('The limit is RM five hundred per trip.', ['POLICY'], policy),
    ).toBe(false);
    expect(
      workerLeak('The limit is RM five thousand per trip.', ['POLICY'], policy),
    ).toBe(true);
  });

  it.each([
    'The ringgit is the currency of Malaysia.',
    'MYR is the code.',
    'Wear boots in zone 5.',
    'Perform 5 checks and inform 3 people.',
    'The rm command is not used.',
  ])('is false for "%s"', (text) => {
    expect(workerLeak(text, ['POLICY'])).toBe(false);
  });

  it('is true when a BUDGET, EXPENSE or RECEIPT fact is cited', () => {
    for (const type of ['BUDGET', 'EXPENSE', 'RECEIPT']) {
      expect(workerLeak('Plain words.', ['TASK', type])).toBe(true);
    }
  });

  it('is false for a normal answer from allowed facts', () => {
    expect(
      workerLeak('Wear a hard hat on site.', ['POLICY', 'TASK', 'PROJECT']),
    ).toBe(false);
  });

  it('is false for words that merely contain RM', () => {
    expect(workerLeak('Perform the form check.', ['TASK'])).toBe(false);
    expect(workerLeak('The RM team will help.', ['TASK'])).toBe(false);
  });

  it('accepts any iterable of cited types', () => {
    expect(workerLeak('x', new Set(['EXPENSE']))).toBe(true);
  });
});
