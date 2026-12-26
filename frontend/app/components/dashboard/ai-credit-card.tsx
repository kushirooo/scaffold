'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Dialog, Message, SkeletonBlock, tileClasses } from '@/components/ui';
import { cx } from '@/lib/cx';
import { apiRequest } from '@/lib/api';
import { ApiError } from '@/lib/api';
import {
  AI_SWITCH_CONFIRM_TEXT,
  aiFeatureLabel,
  aiSwitchRequestBody,
  aiSwitchStatusLine,
  formatBalance,
  formatCheckedAgo,
  formatCount,
  formatTokenLine,
  getAiUsageWarnings,
  isCreditStale,
  parseAiSwitchResponse,
  parseAiUsage,
  progressWidth,
} from '@/lib/ai-usage';
import type { AiSwitch, AiUsageData } from '@/types/ai-usage';

type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; data: AiUsageData; refreshFailed: boolean };

/** A tab focus within this long of the last finished read does not read again. */
const FOCUS_REFRESH_GAP_MS = 30_000;

function Row({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-t border-edge py-2 first:border-t-0 first:pt-0">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-right font-mono text-sm font-medium tabular-nums text-ink">{value}</dd>
    </div>
  );
}

function SwitchRow({ aiSwitch, saving, error, onToggle }: { aiSwitch: AiSwitch; saving: boolean; error: string | null; onToggle: () => void }) {
  const statusLine = aiSwitchStatusLine(aiSwitch);
  return (
    <div className="mt-3">
      <div className="flex items-center justify-between gap-3">
        <span id="ai-switch-label" className="text-sm font-semibold text-ink">
          AI Features
        </span>
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-brand-navy">{aiSwitch.enabled ? 'On' : 'Off'}</span>
          <button
            type="button"
            role="switch"
            aria-checked={aiSwitch.enabled}
            aria-labelledby="ai-switch-label"
            disabled={saving}
            onClick={onToggle}
            className={cx(
              'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-brand-navy transition-colors disabled:opacity-50',
              aiSwitch.enabled ? 'bg-brand-navy hover:bg-brand-navy/90' : 'bg-surface hover:bg-brand-navy/10',
            )}
          >
            <span
              aria-hidden="true"
              className={cx(
                'inline-block size-4 rounded-full transition-transform',
                aiSwitch.enabled ? 'translate-x-6 bg-surface' : 'translate-x-1 bg-brand-navy',
              )}
            />
          </button>
        </div>
      </div>
      {statusLine && <p className="mt-1 text-xs text-muted">{statusLine}</p>}
      {error && (
        <Message tone="error" className="mt-2">
          {error}
        </Message>
      )}
    </div>
  );
}

function Body({ data, refreshFailed }: { data: AiUsageData; refreshFailed: boolean }) {
  const warnings = getAiUsageWarnings(data);
  const { usage, credit } = data;
  return (
    <>
      {warnings.length > 0 && (
        <ul className="mt-3 space-y-2" aria-label="AI warnings">
          {warnings.map((warning) => (
            <li key={warning.kind}>
              <Message tone={warning.tone === 'strong' ? 'error' : 'info'} role="status">
                {warning.text}
              </Message>
            </li>
          ))}
        </ul>
      )}

      {credit && credit.balances.length > 0 && (
        <div className="mt-4">
          <p className="text-sm font-semibold text-ink">DeepSeek Credit{isCreditStale(credit) ? ' (Last Known)' : ''}</p>
          <ul className="mt-1 space-y-0.5">
            {credit.balances.map((balance) => (
              <li key={balance.currency} className="font-mono text-sm font-medium tabular-nums text-ink">
                {formatBalance(balance)}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-muted">{formatCheckedAgo(credit.checkedAt)}</p>
        </div>
      )}

      <div className="mt-4">
        <p className="text-sm font-semibold text-ink">Today&apos;s AI Use</p>
        <p className="mt-1 font-mono text-sm font-medium tabular-nums text-ink">{formatTokenLine(usage)}</p>
        <div
          role="progressbar"
          aria-label="Share of the daily token limit used"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progressWidth(usage.percentOfLimit)}
          className="mt-2 h-2 overflow-hidden rounded-full bg-brand-navy/10"
        >
          <div className="h-full rounded-full bg-brand-navy" style={{ width: `${progressWidth(usage.percentOfLimit)}%` }} />
        </div>
        <dl className="mt-3">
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
      {refreshFailed && <p className="mt-2 text-xs text-muted">Couldn&apos;t refresh.</p>}
    </>
  );
}

/** Admin-only AI credit and usage. A failed read shows one quiet line and never throws. */
export default function AiCreditCard() {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);
  const [switchSaving, setSwitchSaving] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [confirmOff, setConfirmOff] = useState(false);
  const inFlight = useRef(false);
  const lastFinished = useRef(0);
  const mounted = useRef(true);

  const load = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    let parsed: AiUsageData | null = null;
    try {
      parsed = parseAiUsage(await apiRequest<unknown>('/ai/usage'));
    } catch {
      parsed = null;
    }
    inFlight.current = false;
    lastFinished.current = Date.now();
    if (!mounted.current) return;
    // A failed refresh keeps the last good data and only adds a note.
    setState((previous) =>
      parsed
        ? { kind: 'ready', data: parsed, refreshFailed: false }
        : previous.kind === 'ready'
          ? { ...previous, refreshFailed: true }
          : { kind: 'error' },
    );
  }, []);

  useEffect(() => {
    mounted.current = true;
    const onFocus = () => {
      if (inFlight.current || document.visibilityState !== 'visible') return;
      if (Date.now() - lastFinished.current < FOCUS_REFRESH_GAP_MS) return;
      void load();
    };
    void load();
    window.addEventListener('focus', onFocus);
    return () => {
      mounted.current = false;
      window.removeEventListener('focus', onFocus);
    };
  }, [load]);

  const refresh = async () => {
    if (inFlight.current) return;
    setBusy(true);
    await load();
    if (mounted.current) setBusy(false);
  };

  const saveSwitch = async (enabled: boolean) => {
    if (switchSaving) return;
    setConfirmOff(false);
    setSwitchSaving(true);
    setSwitchError(null);
    try {
      const reply = parseAiSwitchResponse(
        await apiRequest<unknown>('/ai/settings', { method: 'PATCH', body: JSON.stringify(aiSwitchRequestBody(enabled)) }),
      );
      if (!reply) throw new Error('The server sent an unexpected reply.');
      if (mounted.current) {
        const { data } = reply;
        setState((previous) => (previous.kind === 'ready' ? { ...previous, data: { ...previous.data, aiSwitch: data } } : previous));
      }
      // Reload the card's data, so the numbers and warnings match the new state.
      await load();
    } catch (error) {
      if (mounted.current) setSwitchError(error instanceof ApiError || error instanceof Error ? error.message : 'Could not change the AI switch.');
    } finally {
      if (mounted.current) setSwitchSaving(false);
    }
  };

  // Turning off asks first. Turning on does not.
  const toggleSwitch = () => {
    if (state.kind !== 'ready' || !state.data.aiSwitch || switchSaving) return;
    if (state.data.aiSwitch.enabled) setConfirmOff(true);
    else void saveSwitch(true);
  };

  return (
    <div role="group" className={tileClasses()} aria-labelledby="ai-credit-heading">
      <div className="flex items-center justify-between gap-3">
        <h3 id="ai-credit-heading" className="text-base font-semibold text-ink">
          AI Credit and Usage
        </h3>
        <Button variant="secondary" size="compact" onClick={() => void refresh()} loading={busy}>
          {busy ? 'Refreshing…' : 'Refresh'}
        </Button>
      </div>
      {state.kind === 'loading' && <SkeletonBlock label="Loading AI usage…" className="mt-4" />}
      {state.kind === 'error' && <p className="mt-3 text-sm text-muted">Usage unavailable.</p>}
      {state.kind === 'ready' && state.data.aiSwitch && (
        <SwitchRow aiSwitch={state.data.aiSwitch} saving={switchSaving} error={switchError} onToggle={toggleSwitch} />
      )}
      {state.kind === 'ready' && <Body data={state.data} refreshFailed={state.refreshFailed} />}
      <Dialog
        open={confirmOff}
        onClose={() => setConfirmOff(false)}
        title="Turn Off AI Features?"
        titleId="ai-switch-confirm-title"
        role="alertdialog"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmOff(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => void saveSwitch(false)}>
              Turn Off AI
            </Button>
          </>
        }
      >
        {/* The dialog title already asks the question the shared text starts with. */}
        <p className="text-sm text-body">{AI_SWITCH_CONFIRM_TEXT.replace(/^[^?]*\?\s*/, '')}</p>
      </Dialog>
    </div>
  );
}
