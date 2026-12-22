'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { DelayAnalysis } from '@/types/delay-analysis';
import {
  PRIORITY_LABELS,
  SEVERITY_LABELS,
  formatAnalyzedDate,
  getPriorityStyles,
  getSeverityStyles,
} from '@/lib/delay-analysis';
import { runDelayAnalysis } from '@/services/delayAnalysisService';

interface DelayAnalysisPanelProps {
  projectId: string;
  initialAnalysis: DelayAnalysis | null;
  canManage?: boolean;
}

export function DelayAnalysisPanel({
  projectId,
  initialAnalysis,
  canManage = false,
}: DelayAnalysisPanelProps) {
  const [analysis, setAnalysis] = useState<DelayAnalysis | null>(
    initialAnalysis
  );
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleAnalyze() {
    setError(null);
    setIsAnalyzing(true);
    try {
      const result = await runDelayAnalysis(projectId);
      setAnalysis(result);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to run AI delay analysis.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  }

  return (
    <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            AI Delay Analysis
          </h2>
          <p className="text-xs text-slate-500">
            {analysis
              ? `Last analyzed: ${formatAnalyzedDate(analysis.analyzedAt)}`
              : 'No delay analysis has been run for this project yet.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManage && (
            <Link
              href={`/projects/${projectId}/edit`}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Edit Project Details
            </Link>
          )}
          <button
            type="button"
            onClick={handleAnalyze}
            disabled={isAnalyzing}
            className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {isAnalyzing
              ? 'Analyzing...'
              : analysis
                ? 'Re-analyze Delays'
                : 'Analyze Delays'}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Empty State */}
      {!analysis && !isAnalyzing && (
        <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-6 text-center">
          <p className="text-sm font-medium text-slate-700">
            Ready to review project delay risks
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Click &ldquo;Analyze Delays&rdquo; to inspect overdue tasks, missed
            milestones, and budget overruns in plain language.
          </p>
        </div>
      )}

      {/* Analysis Content */}
      {analysis && (() => {
        const severityStyles = getSeverityStyles(analysis.severityLevel);
        const { indicators } = analysis;

        return (
          <div className="space-y-5">
            {/* Severity & Plain Language Summary */}
            <div
              className={`rounded-xl border p-4 ${severityStyles.border} ${severityStyles.bg}`}
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Primary Cause
                </span>
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${severityStyles.badge}`}
                >
                  Severity: {SEVERITY_LABELS[analysis.severityLevel]}
                </span>
              </div>
              <p className="text-sm font-semibold text-slate-900">
                {analysis.primaryCause}
              </p>
              <p className="mt-2 text-sm leading-relaxed text-slate-700">
                {analysis.plainLanguageSummary}
              </p>
            </div>

            {/* Delay Indicators */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs text-slate-500">Overdue Tasks</p>
                <p
                  className={`mt-1 text-xl font-bold ${
                    indicators.overdueTasksCount > 0
                      ? 'text-red-700'
                      : 'text-slate-900'
                  }`}
                >
                  {indicators.overdueTasksCount}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs text-slate-500">Missed Milestones</p>
                <p
                  className={`mt-1 text-xl font-bold ${
                    indicators.missedMilestonesCount > 0
                      ? 'text-red-700'
                      : 'text-slate-900'
                  }`}
                >
                  {indicators.missedMilestonesCount}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs text-slate-500">Budget Overrun</p>
                <p
                  className={`mt-1 text-xl font-bold ${
                    indicators.budgetOverrunAmount > 0
                      ? 'text-red-700'
                      : 'text-slate-900'
                  }`}
                >
                  {indicators.budgetOverrunAmount > 0
                    ? `RM ${indicators.budgetOverrunAmount.toLocaleString('en-MY', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}`
                    : 'None'}
                </p>
                {indicators.budgetOverrunPercent !== null &&
                  indicators.budgetOverrunPercent > 0 && (
                    <p className="text-xs text-red-600">
                      {indicators.budgetOverrunPercent.toFixed(1)}% over budget
                    </p>
                  )}
              </div>
            </div>

            {/* Contributing Factors */}
            {analysis.contributingFactors.length > 0 && (
              <div>
                <h3 className="mb-2 text-sm font-semibold text-slate-900">
                  Contributing Factors
                </h3>
                <ul className="list-inside list-disc space-y-1 text-sm text-slate-700">
                  {analysis.contributingFactors.map((factor, index) => (
                    <li key={index}>{factor}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Suggested Mitigation Strategies */}
            {analysis.mitigationStrategies.length > 0 && (
              <div>
                <h3 className="mb-2 text-sm font-semibold text-slate-900">
                  Suggested Next Steps
                </h3>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {analysis.mitigationStrategies.map((strategy) => (
                    <div
                      key={strategy.id}
                      className="rounded-lg border border-slate-200 bg-white p-3"
                    >
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-900">
                          {strategy.title}
                        </p>
                        <span
                          className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${getPriorityStyles(
                            strategy.priority
                          )}`}
                        >
                          {PRIORITY_LABELS[strategy.priority]}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-slate-600">
                        {strategy.description}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {analysis.disclaimer && (
              <p className="text-[11px] text-slate-500">
                {analysis.disclaimer}
              </p>
            )}
          </div>
        );
      })()}
    </div>
  );
}