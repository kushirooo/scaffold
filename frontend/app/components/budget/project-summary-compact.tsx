'use client';

import type { BudgetSummary } from '@/types/budget';
import { BUDGET_ALERT_LEVEL_LABELS } from '@/types/expenses';
import { HEALTH_STATUS_LABELS } from '@/types/dashboard';
import {
  BUDGET_BAR_FILL,
  formatMoneyRM,
  formatPercent,
  getBudgetBarPercent,
} from '@/lib/budget';
import { Badge, Button, Card, CardHeader } from '@/components/ui';
import { cx } from '@/lib/cx';
import { BUDGET_ALERT_TONE, HEALTH_TONE, TONE_TEXT } from '@/lib/tones';

interface ProjectSummaryCompactProps {
  summary: BudgetSummary;
  onViewDetails?: () => void;
}

export function ProjectSummaryCompact({
  summary,
  onViewDetails,
}: ProjectSummaryCompactProps) {
  const { budget, progress, timeline } = summary;
  const barPercent = getBudgetBarPercent(budget.percentUsed);

  return (
    <Card>
      <CardHeader
        title="Budget & Summary"
        actions={
          <Badge tone={BUDGET_ALERT_TONE[budget.alertLevel]}>
            {BUDGET_ALERT_LEVEL_LABELS[budget.alertLevel]}
          </Badge>
        }
      />

      <div className="space-y-4">
        <div>
          <div className="mb-2 flex items-center justify-between text-sm">
            <span className="text-muted">Spent</span>
            <span className="font-mono font-medium tabular-nums text-ink">
              {formatPercent(budget.percentUsed)}
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Budget spent"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={barPercent}
            className="h-2 w-full overflow-hidden rounded-full border border-outline bg-canvas"
          >
            <div
              className={cx('h-full rounded-full transition-all duration-300', BUDGET_BAR_FILL)}
              style={{ width: `${barPercent}%` }}
            />
          </div>
        </div>

        <dl className="divide-y divide-divider text-sm">
          <div className="flex items-center justify-between gap-3 py-2">
            <dt className="text-muted">Total</dt>
            <dd className="text-right font-mono font-semibold tabular-nums text-ink">
              {formatMoneyRM(budget.total)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-2">
            <dt className="text-muted">Remaining</dt>
            <dd
              className={cx(
                'text-right font-mono font-semibold tabular-nums',
                budget.remaining < 0 ? TONE_TEXT.danger : 'text-ink',
              )}
            >
              {formatMoneyRM(budget.remaining)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-2">
            <dt className="text-muted">Completion</dt>
            <dd className="text-right font-mono font-semibold tabular-nums text-ink">
              {progress.completionPercent}%
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-2">
            <dt className="text-muted">Health</dt>
            <dd>
              <Badge tone={HEALTH_TONE[timeline.healthStatus]}>
                {HEALTH_STATUS_LABELS[timeline.healthStatus]}
              </Badge>
            </dd>
          </div>
        </dl>

        {onViewDetails && (
          <Button variant="secondary" size="compact" className="w-full" onClick={onViewDetails}>
            View Detailed Summary
          </Button>
        )}
      </div>
    </Card>
  );
}
