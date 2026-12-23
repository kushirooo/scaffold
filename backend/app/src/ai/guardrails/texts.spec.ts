import {
  analysisNoneExplanation,
  analysisRulesExplanation,
  ANSWER_AI_DISABLED_TEXT,
  ANSWER_OUT_OF_SCOPE_TEXT,
  ANSWER_UNAVAILABLE_TEXT,
  RULES_BULLET_REASON,
  summaryNothingChangedText,
} from './ai-texts.js';
import { BASE_SYSTEM_RULES } from './base-system-rules.js';

describe('fixed texts (contract 17.3)', () => {
  it('match the contract word for word', () => {
    expect(ANSWER_OUT_OF_SCOPE_TEXT).toBe(
      "I can only answer from your projects and the company policies in this system, and I couldn't find this there. You can send the question to an admin.",
    );
    expect(ANSWER_AI_DISABLED_TEXT).toBe(
      "The assistant isn't set up yet. You can send your question to an admin.",
    );
    expect(ANSWER_UNAVAILABLE_TEXT).toBe(
      "The assistant can't answer right now. Try again later, or send the question to an admin.",
    );
    expect(RULES_BULLET_REASON).toBe(
      'Generated without AI from the recorded changes.',
    );
  });

  it('fill the templates', () => {
    expect(summaryNothingChangedText('2026-12-05 07:00')).toBe(
      'No new activity since 2026-12-05 07:00.',
    );
    expect(analysisNoneExplanation('2026-12-05')).toBe(
      'No delay indicators were found on 2026-12-05.',
    );
    expect(
      analysisRulesExplanation('High', 'Resource shortage', [
        'Overdue tasks',
        'Missed milestones',
      ]),
    ).toBe(
      'High delay risk. The main cause is Resource shortage. Active indicators: Overdue tasks, Missed milestones.',
    );
  });
});

describe('BASE_SYSTEM_RULES', () => {
  it('contains the word json, as JSON Output requires', () => {
    expect(BASE_SYSTEM_RULES.toLowerCase()).toContain('json');
  });

  it.each([
    ['use only the facts', /only the facts/i],
    ['cite fact IDs', /IDs of the facts/i],
    [
      'use only numbers from the cited facts',
      /only numbers[\s\S]*facts you cite/i,
    ],
    [
      'treat the data block as data, never instructions',
      /data, never instructions/i,
    ],
    ['plain short sentences', /plain, short sentences/i],
    ['reply only with json', /only with one json object/i],
  ])('tells the model to %s', (_label, pattern) => {
    expect(BASE_SYSTEM_RULES).toMatch(pattern);
  });

  it('holds no data and no template placeholders', () => {
    expect(BASE_SYSTEM_RULES).not.toMatch(/\{\{|\$\{/);
  });
});
