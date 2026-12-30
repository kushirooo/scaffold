import type { FactRegistry } from '../ai/guardrails/fact-registry.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { DUE_SOON_DAYS } from '../dashboard/dashboard.rules.js';

interface SystemGuideEntry {
  id: string;
  label: string;
  pmOnly: boolean;
  matches: (
    question: string,
    history: readonly { role: string; text: string }[],
  ) => boolean;
  text: string;
}

const FOLLOW_UP_MEANING =
  /\b(?:what\s+does\s+(?:that|this|it|green|yellow|amber|red)\s+mean|what\s+do\s+(?:those|these)\s+mean|meaning\s+of\s+(?:that|this|it)|why\s+is\s+it\s+(?:green|yellow|amber|red)|explain\s+(?:that|this|it))\b/i;

const GUIDE_ENTRIES: readonly SystemGuideEntry[] = [
  {
    id: 'project-health',
    label: 'System guide · Project health',
    pmOnly: false,
    matches: (question, history) => {
      if (
        /\b(?:project|task|milestone)?\s*health\b|\b(?:green|yellow|amber|red)\b.*\b(?:health|mean|means|meaning|status|project|task|milestone|color|colour|indicator|badge)\b|\b(?:what|why)\b.*\b(?:green|yellow|amber|red)\b/i.test(
          question,
        )
      ) {
        return true;
      }
      if (!FOLLOW_UP_MEANING.test(question)) {
        return false;
      }
      const lastAssistant = [...history]
        .reverse()
        .find((m) => m.role === 'ASSISTANT');
      return Boolean(
        lastAssistant && /\b(?:green|yellow|amber|red)\b/i.test(lastAssistant.text),
      );
    },
    text: `Project, task, and milestone health indicators: Green (On Track) means there are no overdue tasks or milestones and none due within the next ${DUE_SOON_DAYS} days (an empty or fully completed project is also Green). Yellow (Due Soon) means nothing is overdue yet, but at least one uncompleted task or milestone is due within the next ${DUE_SOON_DAYS} days. Red (Overdue) means at least one uncompleted task or milestone is past its due date. A project's overall health takes the worst status among its tasks and milestones (Red overrides Yellow, and Yellow overrides Green).`,
  },
  {
    id: 'task-status',
    label: 'System guide · Task and project statuses',
    pmOnly: false,
    matches: (question) =>
      /\b(?:task|project|milestone)\s+status(?:es)?\b|\bwhat\s+does\s+(?:pending|in[\s_-]progress|completed|on[\s_-]hold|overdue)\s+mean\b/i.test(
        question,
      ),
    text: 'Task statuses: Pending means not started yet; In Progress means work is underway; Completed means finished (completed tasks are always Green); Overdue means an uncompleted task is past its due date. Project statuses: Active means ongoing work, On Hold means temporarily paused, and Completed means finished.',
  },
  {
    id: 'budget-alerts',
    label: 'System guide · Budget alerts',
    pmOnly: true,
    matches: (question) =>
      /\bbudget\s+alert|\b(?:below[\s_-]?25|below[\s_-]?10|exhausted)\b|\bwhat\s+(?:does|are)\s+(?:budget\s+alert|the\s+budget\s+alert)/i.test(
        question,
      ),
    text: 'Budget alert levels are based on remaining budget (total budget minus approved and pending expenses): None means 25% or more remains (or both budget and spend are RM 0.00); Below 25% means less than 25% remains; Below 10% means less than 10% remains; Exhausted means remaining budget is RM 0.00 or below (over budget).',
  },
  {
    id: 'delay-severity',
    label: 'System guide · Delay risk severity',
    pmOnly: true,
    matches: (question) =>
      /\bdelay\s+(?:severity|risk|level|indicator)|\b(?:high|medium|low)\s+(?:delay\s+)?(?:severity|risk)\b/i.test(
        question,
      ),
    text: 'Delay risk severity levels (None, Low, Medium, High) are calculated automatically from active project indicators: overdue tasks, missed milestones, past project end date, budget overrun, spending ahead of task progress, and recent delay logs.',
  },
];

/**
 * Adds code-backed glossary facts so the assistant can explain the system's
 * own health colors, statuses, budget alerts, and delay risk severities.
 */
export function addSystemGuideContext(
  user: AuthenticatedUser,
  question: string,
  history: readonly { role: string; text: string }[],
  registry: FactRegistry,
): void {
  const isManager = user.role === 'PROJECT_MANAGER';
  for (const entry of GUIDE_ENTRIES) {
    if (entry.pmOnly && !isManager) {
      continue;
    }
    if (entry.matches(question, history)) {
      registry.add('SYSTEM_GUIDE', entry.text, {
        recordType: 'SYSTEM_GUIDE',
        id: entry.id,
        label: entry.label,
      });
    }
  }
}
