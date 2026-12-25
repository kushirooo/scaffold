'use client';

import { useState } from 'react';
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
  getBudgetAlertStyles,
  getBudgetBarPercent,
  getDaysLeftLabel,
  getHealthStatusStyles,
} from '@/lib/budget';
import { downloadBudgetSummaryCsv } from '@/services/budgetService';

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

  const alertStyles = getBudgetAlertStyles(budget.alertLevel);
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
    <div className="space-y-6 print:space-y-4 print:text-black print:[-webkit-print-color-adjust:exact] print:[print-color-adjust:exact]">
      {/* Header & Export Actions */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            {projectName} — Budget &amp; Project Summary
          </h2>
          <p className="text-xs text-slate-500 print:text-slate-700">As of {today}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {isRefreshing ? 'Refreshing...' : 'Refresh'}
            </button>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={isExporting}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {isExporting ? 'Exporting...' : 'Export CSV'}
          </button>
          <button
            type="button"
            onClick={handlePrintPdf}
            className="rounded-lg bg-brand-navy px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-navy-raised"
          >
            Print / Save as PDF
          </button>
        </div>
      </div>

      {exportError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 print:hidden">
          {exportError}
        </div>
      )}

      {/* Alert Banner when below 25%, 10%, or exhausted */}
      {budget.alertLevel !== 'NONE' && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${alertStyles.badge}`}
        >
          Budget alert: {BUDGET_ALERT_LEVEL_LABELS[budget.alertLevel]} (
          {formatMoneyRM(budget.remaining)} remaining of{' '}
          {formatMoneyRM(budget.total)})
        </div>
      )}

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-4 print:gap-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 print:break-inside-avoid print:p-3">
          <p className="text-xs font-medium text-slate-500 print:text-slate-700">Total Budget</p>
          <p className="mt-1 text-xl font-bold text-slate-900">
            {formatMoneyRM(budget.total)}
          </p>
          <p className="mt-1 text-xs text-slate-500 print:text-slate-700">
            {expenseCounts.approved} approved · {expenseCounts.pending} pending
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 print:break-inside-avoid print:p-3">
          <p className="text-xs font-medium text-slate-500 print:text-slate-700">
            Spent (Approved + Pending)
          </p>
          <p className="mt-1 text-xl font-bold text-slate-900">
            {formatMoneyRM(budget.spent)}
          </p>
          <p className="mt-1 text-xs text-slate-500 print:text-slate-700">
            Approved {formatMoneyRM(budget.approved)} · Pending{' '}
            {formatMoneyRM(budget.pending)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 print:break-inside-avoid print:p-3">
          <p className="text-xs font-medium text-slate-500 print:text-slate-700">Remaining</p>
          <p
            className={`mt-1 text-xl font-bold ${
              budget.remaining < 0 ? 'text-red-700' : 'text-slate-900'
            }`}
          >
            {formatMoneyRM(budget.remaining)}
          </p>
          <p className="mt-1 text-xs text-slate-500 print:text-slate-700">
            {formatPercent(budget.remainingPercent)} left
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 print:break-inside-avoid print:p-3">
          <p className="text-xs font-medium text-slate-500 print:text-slate-700">
            Completion &amp; Timeline
          </p>
          <p className="mt-1 text-xl font-bold text-slate-900">
            {progress.completionPercent}%
          </p>
          <div className="mt-1 flex items-center gap-2">
            <span
              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${getHealthStatusStyles(
                timeline.healthStatus
              )}`}
            >
              {HEALTH_STATUS_LABELS[timeline.healthStatus]}
            </span>
            <span className="text-xs text-slate-500 print:text-slate-700">
              {getDaysLeftLabel(timeline, projectStatus)}
            </span>
          </div>
        </div>
      </div>

      {/* Budget Progress Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 print:break-inside-avoid print:p-3">
        <div className="mb-2 flex items-center justify-between text-xs">
          <span className="font-medium text-slate-700">Budget Utilisation</span>
          <span className="font-semibold text-slate-900">
            {formatPercent(budget.percentUsed)} used
          </span>
        </div>
        <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className={`h-full transition-all duration-300 ${BUDGET_BAR_FILL}`}
            style={{ width: `${barPercent}%` }}
          />
        </div>
      </div>

      {/* Progress, Milestones & Timeline */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 print:grid-cols-3 print:gap-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 print:break-inside-avoid print:p-3">
          <h3 className="mb-3 text-sm font-semibold text-slate-900">Tasks</h3>
          <dl className="space-y-2 text-xs">
            <div className="flex justify-between">
              <dt className="text-slate-500 print:text-slate-700">Total tasks</dt>
              <dd className="font-medium text-slate-900">
                {progress.totalTasks}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500 print:text-slate-700">Completed</dt>
              <dd className="font-medium text-emerald-700">
                {progress.completedTasks}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500 print:text-slate-700">Overdue tasks</dt>
              <dd
                className={`font-semibold ${
                  progress.overdueTasks > 0 ? 'text-red-700' : 'text-slate-900'
                }`}
              >
                {progress.overdueTasks}
              </dd>
            </div>
          </dl>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 print:break-inside-avoid print:p-3">
          <h3 className="mb-3 text-sm font-semibold text-slate-900">
            Milestones
          </h3>
          <dl className="space-y-2 text-xs">
            <div className="flex justify-between">
              <dt className="text-slate-500 print:text-slate-700">Total milestones</dt>
              <dd className="font-medium text-slate-900">{milestones.total}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500 print:text-slate-700">Completed</dt>
              <dd className="font-medium text-emerald-700">
                {milestones.completed}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500 print:text-slate-700">On track</dt>
              <dd className="font-medium text-slate-900">
                {milestones.onTrack}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500 print:text-slate-700">Overdue</dt>
              <dd
                className={`font-semibold ${
                  milestones.overdue > 0 ? 'text-red-700' : 'text-slate-900'
                }`}
              >
                {milestones.overdue}
              </dd>
            </div>
          </dl>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 print:break-inside-avoid print:p-3">
          <h3 className="mb-3 text-sm font-semibold text-slate-900">
            Timeline
          </h3>
          <dl className="space-y-2 text-xs">
            <div className="flex justify-between">
              <dt className="text-slate-500 print:text-slate-700">Start date</dt>
              <dd className="font-medium text-slate-900">
                {timeline.startDate}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500 print:text-slate-700">End date</dt>
              <dd className="font-medium text-slate-900">{timeline.endDate}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500 print:text-slate-700">Time elapsed</dt>
              <dd className="font-medium text-slate-900">
                {timeline.elapsedPercent}%
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500 print:text-slate-700">Equipment cost (info only)</dt>
              <dd className="font-medium text-slate-900">
                {formatMoneyRM(equipment.cost)}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      {/* Spending by Category & Month */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 print:grid-cols-2 print:gap-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 print:break-inside-avoid print:p-3">
          <h3 className="mb-3 text-sm font-semibold text-slate-900">
            Spending by Category
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500 print:text-slate-700">
                  <th className="pb-2 font-medium">Category</th>
                  <th className="pb-2 text-right font-medium">Approved</th>
                  <th className="pb-2 text-right font-medium">Pending</th>
                  <th className="pb-2 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {byCategory.map((row) => (
                  <tr key={row.category}>
                    <td className="py-2 text-slate-700">
                      {EXPENSE_CATEGORY_LABELS[row.category]}
                    </td>
                    <td className="py-2 text-right text-slate-600">
                      {formatMoneyRM(row.approved)}
                    </td>
                    <td className="py-2 text-right text-slate-600">
                      {formatMoneyRM(row.pending)}
                    </td>
                    <td className="py-2 text-right font-medium text-slate-900">
                      {formatMoneyRM(row.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 print:break-inside-avoid print:p-3">
          <h3 className="mb-3 text-sm font-semibold text-slate-900">
            Last 6 Months Spending
          </h3>
          <div className="space-y-3">
            {byMonth.map((row) => {
              const width = Math.max(
                0,
                Math.min(100, Math.round((row.total / maxMonthTotal) * 100))
              );
              return (
                <div key={row.month} className="space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-600">
                      {formatMonthLabel(row.month)}
                    </span>
                    <span className="font-medium text-slate-900">
                      {formatMoneyRM(row.total)}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-brand-navy"
                      style={{ width: `${width}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}