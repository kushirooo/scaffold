'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from '@/lib/api';
import {
  aiFeatureLabel,
  formatBalance,
  formatCheckedAgo,
  formatCount,
  formatTokenLine,
  getAiUsageWarnings,
  parseAiUsage,
  progressWidth,
} from '@/lib/ai-usage';
import type { AiUsageData } from '@/types/ai-usage';

type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; data: AiUsageData };

function Row({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-t border-slate-100 py-1.5 first:border-t-0 first:pt-0">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="text-sm font-mono font-medium text-slate-900">{value}</dd>
    </div>
  );
}

function Body({ data }: { data: AiUsageData }) {
  const warnings = getAiUsageWarnings(data);
  const { usage, credit } = data;
  return (
    <>
      {warnings.length > 0 && (
        <ul className="mt-2 space-y-1.5" aria-label="AI warnings">
          {warnings.map((warning) => (
            <li
              key={warning.kind}
              className={
                warning.tone === 'strong'
                  ? 'rounded-lg border border-brand-navy bg-brand-navy px-3 py-1.5 text-xs font-medium text-white'
                  : 'rounded-lg border border-brand-navy bg-white px-3 py-1.5 text-xs text-brand-navy'
              }
            >
              {warning.text}
            </li>
          ))}
        </ul>
      )}

      {credit && credit.balances.length > 0 && (
        <div className="mt-3">
          <p className="text-xs font-semibold text-slate-900">DeepSeek credit</p>
          <dl className="mt-1">
            {credit.balances.map((balance) => (
              <Row key={balance.currency} label={balance.currency} value={formatBalance(balance)} />
            ))}
          </dl>
          <p className="mt-1 text-xs text-slate-500">{formatCheckedAgo(credit.checkedAt)}</p>
        </div>
      )}

      <div className="mt-3">
        <p className="text-xs font-semibold text-slate-900">Today&apos;s AI use</p>
        <p className="mt-1 text-sm font-mono font-medium text-slate-900">{formatTokenLine(usage)}</p>
        <div
          role="progressbar"
          aria-label="Share of the daily token limit used"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progressWidth(usage.percentOfLimit)}
          className="mt-1.5 h-2 overflow-hidden rounded-full border border-brand-navy bg-canvas"
        >
          <div className="h-full bg-brand-navy" style={{ width: `${progressWidth(usage.percentOfLimit)}%` }} />
        </div>
        <dl className="mt-2">
          <Row label="Calls today" value={formatCount(usage.callsToday)} />
          {usage.byFeature.map((entry) => (
            <Row
              key={entry.feature}
              label={aiFeatureLabel(entry.feature)}
              value={`${formatCount(entry.calls)} calls, ${formatCount(entry.tokens)} tokens`}
            />
          ))}
        </dl>
      </div>
    </>
  );
}

/** Admin-only AI credit and usage. A failed read shows one quiet line and never throws. */
export default function AiCreditCard() {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);
  const mounted = useRef(true);

  const load = useCallback(async () => {
    const request = ++latest.current;
    let next: State;
    try {
      const parsed = parseAiUsage(await apiRequest<unknown>('/ai/usage'));
      next = parsed ? { kind: 'ready', data: parsed } : { kind: 'error' };
    } catch {
      next = { kind: 'error' };
    }
    // Ignore a reply that a newer request has overtaken, or one after unmount.
    if (mounted.current && request === latest.current) setState(next);
  }, []);

  useEffect(() => {
    mounted.current = true;
    const onFocus = () => void load();
    void load();
    window.addEventListener('focus', onFocus);
    return () => {
      mounted.current = false;
      window.removeEventListener('focus', onFocus);
    };
  }, [load]);

  const refresh = async () => {
    setBusy(true);
    await load();
    if (mounted.current) setBusy(false);
  };

  return (
    <div role="group" className="rounded-xl border border-slate-200 p-4" aria-labelledby="ai-credit-heading">
      <div className="flex items-center justify-between gap-3">
        <h3 id="ai-credit-heading" className="text-sm font-semibold text-slate-900">
          AI credit and usage
        </h3>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={busy}
          className="rounded-lg border border-brand-navy px-2.5 py-1 text-xs font-medium text-brand-navy transition hover:bg-brand-navy hover:text-white disabled:opacity-50"
        >
          {busy ? 'Refreshing' : 'Refresh'}
        </button>
      </div>
      {state.kind === 'loading' && <p className="mt-2 text-xs text-slate-500">Loading</p>}
      {state.kind === 'error' && <p className="mt-2 text-xs text-slate-500">Usage unavailable</p>}
      {state.kind === 'ready' && <Body data={state.data} />}
    </div>
  );
}
