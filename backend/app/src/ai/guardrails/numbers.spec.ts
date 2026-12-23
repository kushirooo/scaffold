import { extractNumbers, numbersSupported } from './numbers.js';

describe('extractNumbers', () => {
  it('normalises separators, leading zeros and trailing decimal zeros', () => {
    expect(extractNumbers('RM 4,250.00')).toEqual(['4250']);
    expect(extractNumbers('RM 4,250')).toEqual(['4250']);
    expect(extractNumbers('35.0% left')).toEqual(['35']);
    expect(extractNumbers('007 and 0.50')).toEqual(['7', '0.5']);
    expect(extractNumbers('RM 512,300.50')).toEqual(['512300.5']);
  });

  it('reads a list of small numbers as separate numbers', () => {
    expect(extractNumbers('tasks 1,2,3')).toEqual(['1', '2', '3']);
  });

  it('does not take the full stop of a sentence as a decimal point', () => {
    expect(extractNumbers('It cost RM 4,250.')).toEqual(['4250']);
  });

  it('splits an ISO date into year, month and day', () => {
    expect(extractNumbers('due 2026-12-01')).toEqual(['2026', '12', '1']);
  });

  it('ignores fact IDs such as F12', () => {
    expect(extractNumbers('See F12 and F3.')).toEqual([]);
  });

  it('reads full-width digits as the digits they look like', () => {
    expect(extractNumbers('RM ４，２５０．００')).toEqual(['4250']);
    expect(extractNumbers('４２５０')).toEqual(['4250']);
    expect(extractNumbers('３５％')).toEqual(['35']);
  });

  it('keeps a leading minus as part of the number', () => {
    expect(extractNumbers('balance -4,250.00')).toEqual(['-4250']);
    expect(extractNumbers('(-12)')).toEqual(['-12']);
    expect(extractNumbers('change \u22125')).toEqual(['-5']);
  });

  it('does not take the dash of a date or a range for a minus', () => {
    expect(extractNumbers('2026-12-01')).toEqual(['2026', '12', '1']);
    expect(extractNumbers('3-5 tasks')).toEqual(['3', '5']);
    expect(extractNumbers('RM-50')).toEqual(['50']);
  });

  it('does not keep a minus on zero', () => {
    expect(extractNumbers('-0.00')).toEqual(['0']);
  });

  it('finds no numbers in words', () => {
    expect(extractNumbers('three tasks are late')).toEqual([]);
  });
});

describe('numbersSupported', () => {
  const budget =
    'Budget RM 850,000.00; spent RM 552,500.50; remaining RM 297,499.50 (35.0%).';

  it('accepts text with no numbers', () => {
    expect(numbersSupported('The project is on track.', [])).toBe(true);
  });

  it('matches RM 4,250 with RM 4,250.00', () => {
    expect(
      numbersSupported('One expense of RM 4,250 is waiting.', [
        'Expense 2026-12-10, Materials, RM 4,250.00, pending approval.',
      ]),
    ).toBe(true);
  });

  it('matches the other way round: RM 4,250.00 against RM 4,250', () => {
    expect(numbersSupported('RM 4,250.00 is waiting.', ['RM 4,250'])).toBe(
      true,
    );
  });

  it('matches "1 December" with 2026-12-01', () => {
    expect(
      numbersSupported('The task was due on 1 December.', [
        'Task "Pour slab": due 2026-12-01.',
      ]),
    ).toBe(true);
  });

  it('rejects a number that is not in the cited facts', () => {
    expect(numbersSupported('The budget is RM 900,000.', [budget])).toBe(false);
  });

  it('rejects when one of several numbers is invented', () => {
    expect(
      numbersSupported('Spent RM 552,500.50 and 36% is left.', [budget]),
    ).toBe(false);
    expect(
      numbersSupported('Spent RM 552,500.50 and 35% is left.', [budget]),
    ).toBe(true);
  });

  it('rejects a near miss of the decimals', () => {
    expect(numbersSupported('RM 4,250.50 was spent.', ['RM 4,250.00'])).toBe(
      false,
    );
  });

  it('rejects any number when no fact is cited', () => {
    expect(numbersSupported('There are 3 late tasks.', [])).toBe(false);
  });

  it('does not check numbers written as words', () => {
    expect(
      numbersSupported('Three tasks are late.', ['3 tasks are overdue.']),
    ).toBe(true);
    expect(
      numbersSupported('Nine tasks are late.', ['3 tasks are overdue.']),
    ).toBe(true);
  });

  it('reads numbers across all cited facts', () => {
    expect(
      numbersSupported('12 days late and 3 tasks overdue.', [
        'Task: 12 days overdue.',
        '3 tasks are overdue.',
      ]),
    ).toBe(true);
  });

  it('does not match -4,250 with 4,250, in either direction', () => {
    expect(numbersSupported('A loss of -4,250.', ['Expense RM 4,250.00'])).toBe(
      false,
    );
    expect(numbersSupported('A cost of RM 4,250.', ['Balance -4,250.00'])).toBe(
      false,
    );
    expect(numbersSupported('Balance -4,250.', ['Balance -4,250.00'])).toBe(
      true,
    );
  });

  it('accepts full-width digits that match the facts, and rejects ones that do not', () => {
    expect(numbersSupported('RM ４，２５０', ['Expense RM 4,250.00'])).toBe(
      true,
    );
    expect(numbersSupported('RM ９，９９９', ['Expense RM 4,250.00'])).toBe(
      false,
    );
    expect(
      numbersSupported('Cost 4,250', ['Expense RM ４，２５０．００']),
    ).toBe(true);
  });

  it('still matches a date written in words against an ISO date', () => {
    expect(
      numbersSupported('Due on 1 December 2026.', ['Task due 2026-12-01.']),
    ).toBe(true);
  });

  it('does not count a fact ID the model wrote in its text', () => {
    expect(numbersSupported('The task is late (F2).', ['Task is late.'])).toBe(
      true,
    );
  });
});
