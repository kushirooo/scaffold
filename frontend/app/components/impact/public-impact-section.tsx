'use client';

import { useState } from 'react';
import type { PublicImpact, PublicImpactLogEntry } from '@/types/impact';
import {
  IMPACT_ACTION_LABELS,
  formatActorRoleLabel,
  formatFundsRaised,
  formatImpactDate,
  formatImpactStatusLine,
  formatImpactTimelineLabel,
  getPublicFileUrl,
} from '@/lib/impact';

interface PublicImpactSectionProps {
  impact: PublicImpact;
  history?: PublicImpactLogEntry[];
}

export function PublicImpactSection({
  impact,
  history = [],
}: PublicImpactSectionProps) {
  const [showHistory, setShowHistory] = useState(false);

  return (
    <section className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            Community Impact
          </h2>
          <p className="text-sm text-slate-500">
            Verified outcomes recorded for this project.
          </p>
        </div>
        {impact.lastChangedAt && (
          <p className="text-xs text-slate-400">
            Last updated {formatImpactDate(impact.lastChangedAt)}
          </p>
        )}
      </div>

      {/* Empty State */}
      {impact.entries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-500">
          No verified impact information yet.
        </div>
      ) : (
        <>
          {/* Totals Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-medium text-slate-500">
                Beneficiaries served
              </p>
              <p className="mt-1 text-2xl font-semibold text-[#08086F]">
                {impact.totals.beneficiaries !== null
                  ? impact.totals.beneficiaries.toLocaleString()
                  : '—'}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-medium text-slate-500">Hours worked</p>
              <p className="mt-1 text-2xl font-semibold text-[#08086F]">
                {impact.totals.hoursWorked !== null
                  ? impact.totals.hoursWorked.toLocaleString()
                  : '—'}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-medium text-slate-500">Funds raised</p>
              <p className="mt-1 text-2xl font-semibold text-[#08086F]">
                {formatFundsRaised(impact.totals.fundsRaised)}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-medium text-slate-500">
                Verified entries
              </p>
              <p className="mt-1 text-2xl font-semibold text-[#08086F]">
                {impact.totals.entryCount}
              </p>
            </div>
          </div>

          {/* Timeline */}
          <ol className="relative space-y-5 border-l-2 border-slate-200 pl-6">
            {impact.entries.map((entry) => (
              <li key={entry.id} className="relative space-y-2">
                <span className="absolute -left-[31px] top-1.5 h-3 w-3 rounded-full border-2 border-white bg-[#08086F]" />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-slate-900">
                    {formatImpactTimelineLabel(entry.occurredOn, entry.title)}
                  </h3>
                  <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                    {formatImpactStatusLine('VERIFIED', entry.verifiedAt)}
                  </span>
                </div>

                {entry.description && (
                  <p className="text-sm text-slate-600">{entry.description}</p>
                )}

                {/* Per-entry metrics */}
                <div className="flex flex-wrap gap-3 text-xs text-slate-600">
                  {entry.beneficiaries !== null && (
                    <span className="rounded-md bg-slate-100 px-2 py-1 font-medium">
                      {entry.beneficiaries.toLocaleString()} beneficiaries
                    </span>
                  )}
                  {entry.hoursWorked !== null && (
                    <span className="rounded-md bg-slate-100 px-2 py-1 font-medium">
                      {entry.hoursWorked.toLocaleString()} hours
                    </span>
                  )}
                  {entry.fundsRaised !== null && (
                    <span className="rounded-md bg-slate-100 px-2 py-1 font-medium">
                      {formatFundsRaised(entry.fundsRaised)} raised
                    </span>
                  )}
                </div>

                {/* Attached Reports / Images */}
                {entry.files.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {entry.files.map((file) => (
                      <a
                        key={file.id}
                        href={getPublicFileUrl(file.id)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-[#08086F] hover:bg-slate-100"
                      >
                        <span>{file.fileName}</span>
                      </a>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ol>

          {/* Public Change History (roles only, no names) */}
          {history.length > 0 && (
            <div className="border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={() => setShowHistory((prev) => !prev)}
                className="text-xs font-medium text-[#08086F] hover:underline"
              >
                {showHistory
                  ? 'Hide change history'
                  : `View change history (${history.length})`}
              </button>

              {showHistory && (
                <ul className="mt-3 space-y-2">
                  {history.map((item, idx) => (
                    <li
                      key={`${item.at}-${idx}`}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600"
                    >
                      <span className="font-semibold text-slate-800">
                        {IMPACT_ACTION_LABELS[item.action]}
                      </span>{' '}
                      · {item.entryTitle} ·{' '}
                      <span className="font-medium">
                        {formatActorRoleLabel(item.actorRole)}
                      </span>{' '}
                      · {formatImpactDate(item.at)}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}