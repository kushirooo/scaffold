'use client';

import type { BudgetSummary } from '@/types/budget';
import { BUDGET_ALERT_LEVEL_LABELS } from '@/types/expenses';
import { HEALTH_STATUS_LABELS } from '@/types/dashboard';
import {
  BUDGET_BAR_FILL,
  formatMoneyRM,
  formatPercent,
  getBudgetAlertStyles,
  getBudgetBarPercent,
  getHealthStatusStyles,
} from '@/lib/budget';

interface ProjectSummaryCompactProps {
  summary: BudgetSummary;
  onViewDetails?: () => void;
}

export function ProjectSummaryCompact({
  summary,
  onViewDetails,
}: ProjectSummaryCompactProps) {
  const { budget, progress, timeline } = summary;
  const alertStyles = getBudgetAlertStyles(budget.alertLevel);
  const barPercent = getBudgetBarPercent(budget.percentUsed);

  return (
    <div
      className={`rounded-xl border bg-white p-4 shadow-sm ${alertStyles.border}`}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">
          Budget &amp; Summary
        </h3>
        <span
          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${alertStyles.badge}`}
        >
          {BUDGET_ALERT_LEVEL_LABELS[budget.alertLevel]}
        </span>
      </div>

      <div className="space-y-3">
        <div>
          <div className="mb-1 flex items-center justify-between text-xs text-slate-600">
            <span>Spent</span>
            <span className="font-medium text-slate-900">
              {formatPercent(budget.percentUsed)}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full transition-all duration-300 ${BUDGET_BAR_FILL}`}
              style={{ width: `${barPercent}%` }}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg bg-slate-50 p-2">
            <p className="text-slate-500">Total</p>
            <p className="mt-0.5 font-semibold text-slate-900">
              {formatMoneyRM(budget.total)}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 p-2">
            <p className="text-slate-500">Remaining</p>
            <p
              className={`mt-0.5 font-semibold ${
                budget.remaining < 0 ? 'text-red-700' : 'text-slate-900'
              }`}
            >
              {formatMoneyRM(budget.remaining)}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-xs">
          <div>
            <span className="text-slate-500">Completion: </span>
            <span className="font-semibold text-slate-900">
              {progress.completionPercent}%
            </span>
          </div>
          <span
            className={`inline-flex items-center rounded-full border px-2 py-0.5 font-medium ${getHealthStatusStyles(
              timeline.healthStatus
            )}`}
          >
            {HEALTH_STATUS_LABELS[timeline.healthStatus]}
          </span>
        </div>

        {onViewDetails && (
          <button
            type="button"
            onClick={onViewDetails}
            className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            View detailed summary
          </button>
        )}
      </div>
    </div>
  );
}