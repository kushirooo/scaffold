'use client';

import React, { useState } from 'react';
import { Download, Printer } from 'lucide-react';
import type { BudgetSummary } from '@/types/budget';
import {
  BUDGET_ALERT_LEVEL_LABELS,
  EXPENSE_CATEGORY_LABELS,
} from '@/types/expenses';
import { HEALTH_STATUS_LABELS } from '@/types/dashboard';
import {
  BUDGET_BAR_FILL,
  formatMoneyRM,
  formatMonthLabel,
  formatPercent,
  getBudgetBarPercent,
  getDaysLeftLabel,
} from '@/lib/budget';
import { downloadBudgetSummaryCsv } from '@/services/budgetService';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Message,
  sectionTitleClasses,
  tableClasses,
} from '@/components/ui';
import { cx } from '@/lib/cx';
import { formatDate } from '@/lib/format';
import { BUDGET_ALERT_TONE, HEALTH_TONE, TONE_TEXT } from '@/lib/tones';

const CARD_PRINT = 'print:break-inside-avoid print:p-3';
const KPI_LABEL = 'text-sm text-muted print:text-body';
const KPI_VALUE = 'mt-2 font-mono text-2xl font-semibold tabular-nums';
const KPI_META = 'mt-1 text-xs text-muted print:text-body';
const TRACK = 'w-full overflow-hidden rounded-full border border-edge bg-canvas';

function Row({ label, children, valueClassName }: { label: string; children: React.ReactNode; valueClassName?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <dt className="text-muted print:text-body">{label}</dt>
      <dd className={cx('whitespace-nowrap text-right font-mono font-medium tabular-nums', valueClassName ?? 'text-ink')}>
        {children}
      </dd>
    </div>
  );
}

interface ProjectSummaryDetailedProps {
  summary: BudgetSummary;
  /** Stored project status; a COMPLETED project shows "Completed" instead of days left. */
  projectStatus?: string;
  onRefresh?: () => void;
  isRefreshing?: boolean;
}

export function ProjectSummaryDetailed({
  summary,
  projectStatus,
  onRefresh,
  isRefreshing = false,
}: ProjectSummaryDetailedProps) {
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const {
    projectId,
    projectName,
    today,
    budget,
    progress,
    milestones,
    timeline,
    byCategory,
    byMonth,
    equipment,
    expenseCounts,
  } = summary;

  const alertTone = BUDGET_ALERT_TONE[budget.alertLevel];
  const barPercent = getBudgetBarPercent(budget.percentUsed);
  const maxMonthTotal = Math.max(...byMonth.map((m) => m.total), 1);

  async function handleExportCsv() {
    setExportError(null);
    setIsExporting(true);
    try {
      await downloadBudgetSummaryCsv(projectId, today);
    } catch (error) {
      setExportError(
        error instanceof Error ? error.message : 'Failed to export CSV.'
      );
    } finally {
      setIsExporting(false);
    }
  }

  function handlePrintPdf() {
    window.print();
  }

  return (
    <div className="space-y-4 print:space-y-4 print:text-black print:[-webkit-print-color-adjust:exact] print:[print-color-adjust:exact]">
      {/* Header & Export Actions */}
      <div className="flex flex-col gap-4">
        <div>
          <h2 className={sectionTitleClasses}>
            {projectName}: Budget &amp; Project Summary
          </h2>
          <p className="mt-1 text-sm text-muted print:text-body">
            As of <span className="font-mono">{formatDate(today, today)}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 print:hidden">
          {onRefresh && (
            <Button variant="secondary" onClick={onRefresh} loading={isRefreshing}>
              {isRefreshing ? 'Refreshing…' : 'Refresh'}
            </Button>
          )}
          <Button
            variant="secondary"
            icon={<Download aria-hidden="true" />}
            onClick={handleExportCsv}
            loading={isExporting}
          >
            {isExporting ? 'Exporting…' : 'Export CSV'}
          </Button>
          <Button icon={<Printer aria-hidden="true" />} onClick={handlePrintPdf}>
            Print / Save as PDF
          </Button>
        </div>
      </div>

      {exportError && (
        <Message tone="error" className="print:hidden">
          {exportError}
        </Message>
      )}

      {/* Alert Banner when below 25%, 10%, or exhausted */}
      {budget.alertLevel !== 'NONE' && (
        <Message tone={alertTone === 'danger' ? 'error' : 'warning'} role="status">
          Budget alert: {BUDGET_ALERT_LEVEL_LABELS[budget.alertLevel]} (
          <span className="font-mono">{formatMoneyRM(budget.remaining)}</span> remaining of{' '}
          <span className="font-mono">{formatMoneyRM(budget.total)}</span>)
        </Message>
      )}

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 print:grid-cols-4 print:gap-2">
        <Card className={CARD_PRINT}>
          <p className={KPI_LABEL}>Total Budget</p>
          <p className={cx(KPI_VALUE, 'text-ink')}>{formatMoneyRM(budget.total)}</p>
          <p className={KPI_META}>
            <span className="font-mono">{expenseCounts.approved}</span> approved ·{' '}
            <span className="font-mono">{expenseCounts.pending}</span> pending
          </p>
        </Card>

        <Card className={CARD_PRINT}>
          <p className={KPI_LABEL}>Spent (Approved + Pending)</p>
          <p className={cx(KPI_VALUE, 'text-ink')}>{formatMoneyRM(budget.spent)}</p>
          <p className={KPI_META}>
            Approved <span className="font-mono">{formatMoneyRM(budget.approved)}</span> · Pending{' '}
            <span className="font-mono">{formatMoneyRM(budget.pending)}</span>
          </p>
        </Card>

        <Card className={CARD_PRINT}>
          <p className={KPI_LABEL}>Remaining</p>
          <p className={cx(KPI_VALUE, budget.remaining < 0 ? TONE_TEXT.danger : 'text-ink')}>
            {formatMoneyRM(budget.remaining)}
          </p>
          <p className={KPI_META}>
            <span className="font-mono">{formatPercent(budget.remainingPercent)}</span> left
          </p>
        </Card>

        <Card className={CARD_PRINT}>
          <p className={KPI_LABEL}>Completion &amp; Timeline</p>
          <p className={cx(KPI_VALUE, 'text-ink')}>{progress.completionPercent}%</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge tone={HEALTH_TONE[timeline.healthStatus]}>
              {HEALTH_STATUS_LABELS[timeline.healthStatus]}
            </Badge>
            <span className="font-mono text-xs text-muted print:text-body">
              {getDaysLeftLabel(timeline, projectStatus)}
            </span>
          </div>
        </Card>
      </div>

      {/* Budget Progress Bar */}
      <Card className={CARD_PRINT}>
        <div className="mb-3 flex items-center justify-between gap-3 text-sm">
          <span className="font-medium text-body">Budget Utilisation</span>
          <span className="font-mono font-semibold tabular-nums text-ink">
            {formatPercent(budget.percentUsed)} used
          </span>
        </div>
        <div
          role="progressbar"
          aria-label="Budget utilisation"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={barPercent}
          className={cx(TRACK, 'h-3')}
        >
          <div
            className={cx('h-full rounded-full transition-all duration-300', BUDGET_BAR_FILL)}
            style={{ width: `${barPercent}%` }}
          />
        </div>
      </Card>

      {/* Progress, Milestones & Timeline */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 print:grid-cols-3 print:gap-2">
        <Card className={CARD_PRINT}>
          <CardHeader as="h3" title="Tasks" className="mb-3" />
          <dl className="divide-y divide-divider text-sm">
            <Row label="Total Tasks">{progress.totalTasks}</Row>
            <Row label="Completed" valueClassName={TONE_TEXT.success}>
              {progress.completedTasks}
            </Row>
            <Row
              label="Overdue Tasks"
              valueClassName={progress.overdueTasks > 0 ? TONE_TEXT.danger : undefined}
            >
              {progress.overdueTasks}
            </Row>
          </dl>
        </Card>

        <Card className={CARD_PRINT}>
          <CardHeader as="h3" title="Milestones" className="mb-3" />
          <dl className="divide-y divide-divider text-sm">
            <Row label="Total Milestones">{milestones.total}</Row>
            <Row label="Completed" valueClassName={TONE_TEXT.success}>
              {milestones.completed}
            </Row>
            <Row label="On Track">{milestones.onTrack}</Row>
            <Row
              label="Overdue"
              valueClassName={milestones.overdue > 0 ? TONE_TEXT.danger : undefined}
            >
              {milestones.overdue}
            </Row>
          </dl>
        </Card>

        <Card className={CARD_PRINT}>
          <CardHeader as="h3" title="Timeline" className="mb-3" />
          <dl className="divide-y divide-divider text-sm">
            <Row label="Start Date">{formatDate(timeline.startDate)}</Row>
            <Row label="End Date">{formatDate(timeline.endDate)}</Row>
            <Row label="Time Elapsed">{timeline.elapsedPercent}%</Row>
            <Row label="Equipment Cost (Info Only)">{formatMoneyRM(equipment.cost)}</Row>
          </dl>
        </Card>
      </div>

      {/* Spending by Category & Month */}
      <div className="grid grid-cols-1 gap-4 print:grid-cols-2 print:gap-2">
        <Card className={CARD_PRINT}>
          <CardHeader as="h3" title="Spending by Category" className="mb-3" />
          <div className={cx(tableClasses.bleed, 'print:mx-0')}>
            <table className={tableClasses.table}>
              <thead>
                <tr className={tableClasses.headRow}>
                  <th className={tableClasses.th}>Category</th>
                  <th className={cx(tableClasses.th, 'text-right')}>Approved</th>
                  <th className={cx(tableClasses.th, 'text-right')}>Pending</th>
                  <th className={cx(tableClasses.th, 'text-right')}>Total</th>
                </tr>
              </thead>
              <tbody>
                {byCategory.map((row) => (
                  <tr key={row.category} className={tableClasses.row}>
                    <td className={tableClasses.td}>
                      {EXPENSE_CATEGORY_LABELS[row.category]}
                    </td>
                    <td className={cx(tableClasses.td, tableClasses.numeric, 'whitespace-nowrap')}>
                      {formatMoneyRM(row.approved)}
                    </td>
                    <td className={cx(tableClasses.td, tableClasses.numeric, 'whitespace-nowrap')}>
                      {formatMoneyRM(row.pending)}
                    </td>
                    <td
                      className={cx(
                        tableClasses.td,
                        tableClasses.numeric,
                        'whitespace-nowrap font-medium text-ink',
                      )}
                    >
                      {formatMoneyRM(row.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className={CARD_PRINT}>
          <CardHeader as="h3" title="Last 6 Months Spending" className="mb-3" />
          <div className="space-y-4">
            {byMonth.map((row) => {
              const width = Math.max(
                0,
                Math.min(100, Math.round((row.total / maxMonthTotal) * 100))
              );
              return (
                <div key={row.month} className="space-y-2 text-sm">
                  <div className="flex justify-between gap-3">
                    <span className="font-mono text-body">
                      {formatMonthLabel(row.month)}
                    </span>
                    <span className="font-mono font-medium tabular-nums text-ink">
                      {formatMoneyRM(row.total)}
                    </span>
                  </div>
                  <div className={cx(TRACK, 'h-2')}>
                    <div
                      className={cx('h-full rounded-full', BUDGET_BAR_FILL)}
                      style={{ width: `${width}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>
    </div>
  );
}
