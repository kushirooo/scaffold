import { FactRegistry } from '../ai/guardrails/index.js';
import { validateAnalysisReply } from './delay-analysis.validator.js';
import type { DelayCause } from './delay-analysis.types.js';

function registry(): FactRegistry {
  const facts = new FactRegistry();
  facts.add(
    'PROJECT',
    'Project "P": Active, 2026-09-01 to 2027-06-30, 25 tasks (12 done, 2 overdue), 6 milestones (1 overdue).',
    { recordType: 'PROJECT', id: 'project-id' },
  );
  facts.add(
    'INDICATOR',
    '3 tasks are overdue. The worst, "Pour slab", is 12 days late.',
  );
  facts.add(
    'TASK',
    'Task "Pour slab": In Progress, due 2026-12-01, 12 days overdue, assigned to Mei Ling Tan.',
    { recordType: 'TASK', id: 'task-id' },
  );
  facts.add(
    'DELAY_LOG',
    'Delay logged 2026-12-05 on task "Pour slab": Resource Shortage.',
    { recordType: 'DELAY_LOG', id: 'log-id' },
  );
  facts.add(
    'MILESTONE',
    'Milestone "Roof": target 2026-12-07, 6 days overdue, 60% of its tasks done.',
    {
      recordType: 'MILESTONE',
      id: 'milestone-id',
    },
  );
  return facts;
}

const TITLES = new Map([
  ['F1', 'P'],
  ['F3', 'Pour slab'],
  ['F5', 'Roof'],
]);

const ALLOWED: DelayCause[] = ['RESOURCE_SHORTAGE', 'SCHEDULE_SLIPPAGE'];

function context(activeIndicatorCount = 2) {
  return {
    allowedCauses: ALLOWED,
    activeIndicatorCount,
    titleOf: (id: string) => TITLES.get(id),
  };
}

function reply(overrides: Record<string, unknown> = {}) {
  return {
    primaryCause: {
      cause: 'SCHEDULE_SLIPPAGE',
      explanation: '"Pour slab" is 12 days late.',
      evidence: ['F2', 'F3'],
    },
    factors: [
      {
        cause: 'SCHEDULE_SLIPPAGE',
        text: '3 tasks are overdue.',
        evidence: ['F2'],
      },
      {
        cause: 'RESOURCE_SHORTAGE',
        text: 'A delay was logged for "Pour slab".',
        evidence: ['F4'],
      },
    ],
    suggestions: [
      {
        text: 'Re-plan "Pour slab".',
        actionType: 'EDIT_TASK',
        target: 'F3',
        factor: 1,
        evidence: ['F3', 'F4'],
      },
      {
        text: 'Re-plan the dates.',
        actionType: 'EDIT_PROJECT',
        target: 'F1',
        factor: 0,
        evidence: ['F2'],
      },
    ],
    explanation: 'The slab work is late.',
    ...overrides,
  };
}

function factor(overrides: Record<string, unknown> = {}) {
  return {
    cause: 'SCHEDULE_SLIPPAGE',
    text: '3 tasks are overdue.',
    evidence: ['F2'],
    ...overrides,
  };
}

function suggestion(overrides: Record<string, unknown> = {}) {
  return {
    text: 'Re-plan the dates.',
    actionType: 'EDIT_PROJECT',
    target: 'F1',
    factor: 0,
    evidence: ['F2'],
    ...overrides,
  };
}

describe('validateAnalysisReply', () => {
  it('accepts a valid reply and resolves the targets on the server', () => {
    const result = validateAnalysisReply(reply(), registry(), context());

    expect(result).toEqual({
      primaryCause: {
        cause: 'SCHEDULE_SLIPPAGE',
        explanation: '"Pour slab" is 12 days late.',
        evidence: ['F2', 'F3'],
      },
      factors: [
        {
          cause: 'SCHEDULE_SLIPPAGE',
          text: '3 tasks are overdue.',
          evidence: ['F2'],
        },
        {
          cause: 'RESOURCE_SHORTAGE',
          text: 'A delay was logged for "Pour slab".',
          evidence: ['F4'],
        },
      ],
      suggestions: [
        {
          text: 'Re-plan "Pour slab".',
          actionType: 'EDIT_TASK',
          targetType: 'TASK',
          targetId: 'task-id',
          targetTitle: 'Pour slab',
          factorIndex: 1,
          evidence: ['F3', 'F4'],
        },
        {
          text: 'Re-plan the dates.',
          actionType: 'EDIT_PROJECT',
          targetType: 'PROJECT',
          targetId: 'project-id',
          targetTitle: 'P',
          factorIndex: 0,
          evidence: ['F2'],
        },
      ],
      explanation: 'The slab work is late.',
    });
  });

  it.each([null, 'text', 5, [], {}])('rejects the wrong shape %j', (value) => {
    expect(validateAnalysisReply(value, registry(), context())).toBeNull();
  });

  describe('evidence', () => {
    it('removes a fact ID that was never sent', () => {
      const result = validateAnalysisReply(
        reply({
          primaryCause: {
            cause: 'SCHEDULE_SLIPPAGE',
            explanation: '"Pour slab" is 12 days late.',
            evidence: ['F2', 'F99', 'F2', 7],
          },
        }),
        registry(),
        context(),
      );
      expect(result?.primaryCause?.evidence).toEqual(['F2']);
    });

    it('fails the reply when the primary cause has no valid evidence', () => {
      expect(
        validateAnalysisReply(
          reply({
            primaryCause: {
              cause: 'SCHEDULE_SLIPPAGE',
              explanation: 'Late.',
              evidence: ['F99'],
            },
          }),
          registry(),
          context(),
        ),
      ).toBeNull();
    });

    it('drops a factor and a suggestion with no valid evidence', () => {
      const result = validateAnalysisReply(
        reply({
          factors: [factor(), factor({ evidence: ['F98'] }), factor()],
          suggestions: [
            suggestion(),
            suggestion({ evidence: ['F97'] }),
            suggestion({ text: 'Another.' }),
          ],
        }),
        registry(),
        context(),
      );
      expect(result?.factors).toHaveLength(2);
      expect(result?.suggestions).toHaveLength(2);
    });
  });

  describe('fixed lists', () => {
    it('fails the reply for an invented primary cause', () => {
      for (const cause of ['SCOPE_CHANGE', 'MADE_UP', 5, undefined]) {
        expect(
          validateAnalysisReply(
            reply({
              primaryCause: {
                cause,
                explanation: 'Late.',
                evidence: ['F2'],
              },
            }),
            registry(),
            context(),
          ),
        ).toBeNull();
      }
    });

    it('drops a factor with a cause that is not allowed', () => {
      const result = validateAnalysisReply(
        reply({
          factors: [
            factor(),
            factor({ cause: 'BUDGET_PRESSURE' }),
            factor({
              cause: 'RESOURCE_SHORTAGE',
              evidence: ['F4'],
              text: 'Resources.',
            }),
          ],
          suggestions: [suggestion({ factor: 0 }), suggestion({ factor: 2 })],
        }),
        registry(),
        context(),
      );
      expect(result?.factors.map((item) => item.cause)).toEqual([
        'SCHEDULE_SLIPPAGE',
        'RESOURCE_SHORTAGE',
      ]);
    });

    it('drops a suggestion with an unknown action', () => {
      const result = validateAnalysisReply(
        reply({
          suggestions: [
            suggestion({ actionType: 'DELETE_PROJECT' }),
            suggestion(),
            suggestion({ text: 'Another.' }),
          ],
        }),
        registry(),
        context(),
      );
      expect(result?.suggestions).toHaveLength(2);
    });

    it('drops a suggestion whose target was not sent or is not a target', () => {
      const result = validateAnalysisReply(
        reply({
          suggestions: [
            suggestion({ target: 'F99' }),
            suggestion({ target: 'F4' }),
            suggestion({ target: 'F2' }),
            suggestion({ target: 5 }),
            suggestion({ target: 'F5', actionType: 'EDIT_MILESTONE' }),
            suggestion({ target: 'F3', actionType: 'EDIT_TASK' }),
          ],
        }),
        registry(),
        context(),
      );
      expect(result?.suggestions.map((item) => item.targetType)).toEqual([
        'MILESTONE',
        'TASK',
      ]);
      expect(result?.suggestions[0]).toMatchObject({
        targetId: 'milestone-id',
        targetTitle: 'Roof',
      });
    });
  });

  describe('action and target pairs (contract 13.5)', () => {
    const accepted = [
      ['EDIT_TASK', 'F3', 'TASK'],
      ['EDIT_MILESTONE', 'F5', 'MILESTONE'],
      ['EDIT_PROJECT', 'F1', 'PROJECT'],
      ['MANAGE_TEAM', 'F1', 'PROJECT'],
      ['REVIEW_EXPENSES', 'F1', 'PROJECT'],
      ['LOG_DELAY', 'F3', 'TASK'],
      ['LOG_DELAY', 'F5', 'MILESTONE'],
      ['LOG_DELAY', 'F1', 'PROJECT'],
    ] as const;

    it.each(accepted)('accepts %s on %s (%s)', (actionType, target, type) => {
      const result = validateAnalysisReply(
        reply({
          suggestions: [
            suggestion({ actionType, target }),
            suggestion({ text: 'Another.' }),
          ],
        }),
        registry(),
        context(),
      );
      expect(result?.suggestions[0]?.targetType).toBe(type);
    });

    it.each([
      ['EDIT_TASK', 'F1'],
      ['EDIT_TASK', 'F5'],
      ['EDIT_MILESTONE', 'F3'],
      ['EDIT_MILESTONE', 'F1'],
      ['EDIT_PROJECT', 'F3'],
      ['EDIT_PROJECT', 'F5'],
      ['MANAGE_TEAM', 'F3'],
      ['MANAGE_TEAM', 'F5'],
      ['REVIEW_EXPENSES', 'F3'],
      ['REVIEW_EXPENSES', 'F5'],
    ])('drops %s on %s', (actionType, target) => {
      const result = validateAnalysisReply(
        reply({
          suggestions: [
            suggestion({ actionType, target, text: 'Wrong pair.' }),
            suggestion(),
            suggestion({ text: 'Another.' }),
          ],
        }),
        registry(),
        context(),
      );
      expect(result?.suggestions.map((item) => item.text)).toEqual([
        'Re-plan the dates.',
        'Another.',
      ]);
    });
  });

  describe('numbers', () => {
    it('fails the reply for an invented number in the primary cause', () => {
      expect(
        validateAnalysisReply(
          reply({
            primaryCause: {
              cause: 'SCHEDULE_SLIPPAGE',
              explanation: '"Pour slab" is 40 days late.',
              evidence: ['F2', 'F3'],
            },
          }),
          registry(),
          context(),
        ),
      ).toBeNull();
    });

    it('drops a factor and a suggestion with an invented number', () => {
      const result = validateAnalysisReply(
        reply({
          factors: [
            factor(),
            factor({ text: '9 tasks are overdue.' }),
            factor({ text: '12 days late.' }),
          ],
          suggestions: [
            suggestion({ text: 'Fix it in 30 days.' }),
            suggestion(),
            suggestion({ text: 'Re-plan the 12 days.' }),
          ],
        }),
        registry(),
        context(),
      );
      expect(result?.factors.map((item) => item.text)).toEqual([
        '3 tasks are overdue.',
        '12 days late.',
      ]);
      expect(result?.suggestions.map((item) => item.text)).toEqual([
        'Re-plan the dates.',
        'Re-plan the 12 days.',
      ]);
    });

    it('accepts a number that is written another way, like "RM 4,250"', () => {
      const facts = registry();
      facts.add('BUDGET', 'Budget RM 4,250.00; spent RM 1,000.00.');
      const result = validateAnalysisReply(
        reply({
          factors: [
            factor(),
            factor({ text: 'The budget is RM 4,250.', evidence: ['F6'] }),
          ],
        }),
        facts,
        context(),
      );
      expect(result?.factors).toHaveLength(2);
    });

    it('fails the reply when the explanation has a number that no cited fact has', () => {
      expect(
        validateAnalysisReply(
          reply({ explanation: 'It is 99 days late.' }),
          registry(),
          context(),
        ),
      ).toBeNull();
      // The explanation may use numbers of the facts behind the kept factors.
      expect(
        validateAnalysisReply(
          reply({ explanation: '3 tasks are late, 12 days at worst.' }),
          registry(),
          context(),
        ),
      ).not.toBeNull();
    });
  });

  describe('factors and suggestions', () => {
    it('re-maps the factor index after a factor was dropped', () => {
      const result = validateAnalysisReply(
        reply({
          factors: [
            factor({ cause: 'BUDGET_PRESSURE' }),
            factor({ text: 'First kept.' }),
            factor({ text: 'Second kept.' }),
          ],
          suggestions: [
            suggestion({ factor: 2, text: 'On the second kept.' }),
            suggestion({ factor: 1, text: 'On the first kept.' }),
            suggestion({ factor: 0, text: 'On the dropped one.' }),
            suggestion({ factor: 7, text: 'On nothing.' }),
            suggestion({ factor: 'x', text: 'Not a number.' }),
            suggestion({ factor: 1.5, text: 'Not an integer.' }),
          ],
        }),
        registry(),
        context(),
      );
      expect(
        result?.suggestions.map((item) => [item.text, item.factorIndex]),
      ).toEqual([
        ['On the second kept.', 1],
        ['On the first kept.', 0],
      ]);
    });

    it('keeps only the first 4 valid factors and the first 4 valid suggestions', () => {
      const result = validateAnalysisReply(
        reply({
          factors: Array.from({ length: 6 }, (_, index) =>
            factor({ text: `Factor ${index}.`.replace(/\d/, '') }),
          ),
          suggestions: Array.from({ length: 6 }, (_, index) =>
            suggestion({ factor: index }),
          ),
        }),
        registry(),
        context(),
      );
      expect(result?.factors).toHaveLength(4);
      // Factors 4 and 5 were cut, so their suggestions go too.
      expect(result?.suggestions).toHaveLength(4);
      expect(result?.suggestions.map((item) => item.factorIndex)).toEqual([
        0, 1, 2, 3,
      ]);
    });

    it('cuts long item text to 200 characters after a full sentence', () => {
      const long = `${'Short sentence. '.repeat(20)}Tail without end`;
      const result = validateAnalysisReply(
        reply({
          factors: [factor({ text: long }), factor()],
          suggestions: [suggestion({ text: long }), suggestion()],
        }),
        registry(),
        context(),
      );
      expect(result?.factors[0]?.text.length).toBeLessThanOrEqual(200);
      expect(result?.factors[0]?.text.endsWith('.')).toBe(true);
      expect(result?.suggestions[0]?.text.length).toBeLessThanOrEqual(200);
    });
  });

  describe('explanation', () => {
    it('cuts an explanation of more than 120 words', () => {
      const long = `${'The slab work is late. '.repeat(40)}`;
      const result = validateAnalysisReply(
        reply({ explanation: long }),
        registry(),
        context(),
      );
      const words = result?.explanation.split(/\s+/).filter(Boolean) ?? [];
      expect(words.length).toBeGreaterThan(0);
      expect(words.length).toBeLessThanOrEqual(120);
      expect(result?.explanation.endsWith('.')).toBe(true);
    });

    it.each([undefined, '', '   ', 5])(
      'fails for the explanation %j',
      (value) => {
        expect(
          validateAnalysisReply(
            reply({ explanation: value }),
            registry(),
            context(),
          ),
        ).toBeNull();
      },
    );
  });

  describe('minimum content', () => {
    it('needs 2 factors and 2 suggestions when several indicators are active', () => {
      expect(
        validateAnalysisReply(
          reply({ factors: [factor()] }),
          registry(),
          context(2),
        ),
      ).toBeNull();
      expect(
        validateAnalysisReply(
          reply({ suggestions: [suggestion()] }),
          registry(),
          context(2),
        ),
      ).toBeNull();
      expect(
        validateAnalysisReply(
          reply({ factors: [], suggestions: [] }),
          registry(),
          context(2),
        ),
      ).toBeNull();
    });

    it('needs only 1 of each when one indicator is active', () => {
      const result = validateAnalysisReply(
        reply({ factors: [factor()], suggestions: [suggestion()] }),
        registry(),
        context(1),
      );
      expect(result?.factors).toHaveLength(1);
      expect(result?.suggestions).toHaveLength(1);
    });

    it('keeps exactly the first valid factor and suggestion for one indicator', () => {
      const result = validateAnalysisReply(
        reply({
          factors: [
            factor({ cause: 'BUDGET_PRESSURE', text: 'Not allowed.' }),
            factor({ text: 'First valid.' }),
            factor({ text: 'Second valid.' }),
          ],
          suggestions: [
            suggestion({ factor: 0, text: 'On the dropped factor.' }),
            suggestion({ factor: 1, text: 'First valid.' }),
            suggestion({ factor: 2, text: 'Second valid.' }),
          ],
        }),
        registry(),
        context(1),
      );
      expect(result?.factors.map((item) => item.text)).toEqual([
        'First valid.',
      ]);
      expect(result?.suggestions.map((item) => item.text)).toEqual([
        'First valid.',
      ]);
      expect(result?.suggestions[0]?.factorIndex).toBe(0);
    });

    it('still needs 1 of each when one indicator is active', () => {
      expect(
        validateAnalysisReply(reply({ factors: [] }), registry(), context(1)),
      ).toBeNull();
      expect(
        validateAnalysisReply(
          reply({ suggestions: 'none' }),
          registry(),
          context(1),
        ),
      ).toBeNull();
    });
  });
});
