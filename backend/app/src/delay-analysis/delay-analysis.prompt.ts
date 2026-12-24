import { BASE_SYSTEM_RULES } from '../ai/guardrails/index.js';
import type { Fact } from '../ai/guardrails/index.js';
import {
  SUGGESTION_ACTIONS,
  type DelayCause,
  type DelaySeverityValue,
} from './delay-analysis.types.js';

/** The `task` field of the data block. It never changes. */
export const DELAY_ANALYSIS_TASK =
  'Explain why this project is delayed, using only the facts.';

const TASK_RULES = [
  'Task: explain why the project is delayed, so that the project manager can decide what to do.',
  '7. primaryCause.cause must be one of allowedCauses. Give the main reason for the delay and cite the facts that show it.',
  '8. Give 2 to 4 factors. Give exactly 1 factor when the facts show only one active indicator. Each factor has a cause from allowedCauses, one short sentence, and evidence.',
  '9. Give 2 to 4 suggestions. Give exactly 1 suggestion when the facts show only one active indicator. Each suggestion has an actionType from allowedActions, a target, a factor and evidence.',
  '10. target is the ID of a TASK, MILESTONE or PROJECT fact. factor is the index of the factor the suggestion addresses, starting at 0.',
  '11. The target must fit the actionType: EDIT_TASK needs a TASK fact; EDIT_MILESTONE needs a MILESTONE fact; EDIT_PROJECT, MANAGE_TEAM and REVIEW_EXPENSES need the PROJECT fact; LOG_DELAY may use a TASK, MILESTONE or PROJECT fact.',
  '12. Every primaryCause, factor and suggestion lists evidence: the IDs of the facts it comes from.',
  '13. The explanation is plain language and at most 120 words.',
  '14. The severity and severityReasons are given. Do not change the severity and do not argue with it.',
].join('\n');

const REPLY_EXAMPLE = JSON.stringify(
  {
    primaryCause: {
      cause: 'RESOURCE_SHORTAGE',
      explanation:
        'Two of the three recent delays were logged as resource shortages on the slab work.',
      evidence: ['F7', 'F8'],
    },
    factors: [
      {
        cause: 'SCHEDULE_SLIPPAGE',
        text: '"Pour slab" is 12 days late, which holds up the foundation milestone.',
        evidence: ['F2', 'F4'],
      },
    ],
    suggestions: [
      {
        text: 'Add a worker to "Pour slab" or move one from a task that is on time.',
        actionType: 'MANAGE_TEAM',
        target: 'F1',
        factor: 0,
        evidence: ['F2', 'F7'],
      },
    ],
    explanation:
      'The foundation is late because slab work is short of people and equipment.',
  },
  null,
  2,
);

/**
 * The fixed system prompt of the delay analysis (contract 5.2). It holds the
 * shared rules, the task rules and one example reply. It never contains data,
 * so it stays a cacheable prefix.
 */
export const DELAY_ANALYSIS_SYSTEM_PROMPT = [
  BASE_SYSTEM_RULES,
  TASK_RULES,
  'The data block has the fields task, severity, severityReasons, allowedCauses, allowedActions and facts.',
  `Reply with a json object in this shape (the example only shows the shape):\n${REPLY_EXAMPLE}`,
].join('\n\n');

export interface AnalysisDataBlock {
  task: string;
  severity: DelaySeverityValue;
  severityReasons: string[];
  allowedCauses: DelayCause[];
  allowedActions: string[];
  facts: Fact[];
}

/** The user message of the call: everything that depends on the project. */
export function buildAnalysisData(input: {
  severity: DelaySeverityValue;
  severityReasons: string[];
  allowedCauses: DelayCause[];
  facts: Fact[];
}): AnalysisDataBlock {
  return {
    task: DELAY_ANALYSIS_TASK,
    severity: input.severity,
    severityReasons: input.severityReasons,
    allowedCauses: input.allowedCauses,
    allowedActions: [...SUGGESTION_ACTIONS],
    facts: input.facts,
  };
}
