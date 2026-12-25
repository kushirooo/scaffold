import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AI_FEATURE_LABELS,
  aiFeatureLabel,
  formatBalance,
  formatCheckedAgo,
  formatCount,
  formatTokenLine,
  getAiUsageWarnings,
  isCreditLow,
  parseAiUsage,
  progressWidth,
} from './ai-usage.ts';

const usage = { tokensToday: 12400, dailyLimit: 1000000, percentOfLimit: 1.2, callsToday: 9, byFeature: [{ feature: 'SUMMARY', calls: 9, tokens: 12400 }] };
const credit = (over = {}) => ({ isAvailable: true, balances: [{ currency: 'USD', total: 5 }], checkedAt: '2026-05-10T04:00:00.000Z', lastError: null, ...over });
const reply = (over = {}) => ({ data: { aiEnabled: true, credit: credit(), usage, ...over } });

test('feature labels are friendly and unknown names pass through', () => {
  assert.deepEqual(AI_FEATURE_LABELS, {
    SUMMARY: 'Summaries',
    DELAY_ANALYSIS: 'Delay analysis',
    ASSISTANT: 'Assistant',
    RECEIPT_OCR: 'Receipt reading',
    IMAGE_READ: 'Image reading',
  });
  assert.equal(aiFeatureLabel('RECEIPT_OCR'), 'Receipt reading');
  assert.equal(aiFeatureLabel('toString'), 'toString');
  assert.equal(aiFeatureLabel('SOMETHING_NEW'), 'SOMETHING_NEW');
});

test('balances, counts and the token line are formatted', () => {
  assert.equal(formatBalance({ currency: 'USD', total: 5 }), 'USD 5.00');
  assert.equal(formatBalance({ currency: 'CNY', total: 110.5 }), 'CNY 110.50');
  assert.equal(formatCount(12400), '12,400');
  assert.equal(formatTokenLine(usage), '12,400 of 1,000,000 tokens (1.2%)');
  assert.equal(formatTokenLine({ tokensToday: 0, dailyLimit: 1000, percentOfLimit: 0 }), '0 of 1,000 tokens (0.0%)');
});

test('the progress bar is clamped to 0..100', () => {
  assert.equal(progressWidth(1.2), 1.2);
  assert.equal(progressWidth(130), 100);
  assert.equal(progressWidth(-3), 0);
  assert.equal(progressWidth(Number.NaN), 0);
});

test('"checked N min ago" counts whole minutes', () => {
  const now = Date.parse('2026-05-10T04:10:30.000Z');
  assert.equal(formatCheckedAgo('2026-05-10T04:10:00.000Z', now), 'checked just now');
  assert.equal(formatCheckedAgo('2026-05-10T04:07:00.000Z', now), 'checked 3 min ago');
  assert.equal(formatCheckedAgo('2026-05-10T01:00:00.000Z', now), 'checked 3 h ago');
  assert.equal(formatCheckedAgo('2026-05-10T04:30:00.000Z', now), 'checked just now');
  assert.equal(formatCheckedAgo(null, now), 'not checked yet');
  assert.equal(formatCheckedAgo('nope', now), 'not checked yet');
});

test('low credit needs every balance under 1.00', () => {
  assert.equal(isCreditLow({ balances: [{ currency: 'USD', total: 0.5 }] }), true);
  assert.equal(isCreditLow({ balances: [{ currency: 'USD', total: 0.5 }, { currency: 'CNY', total: 40 }] }), false);
  assert.equal(isCreditLow({ balances: [{ currency: 'USD', total: 1 }] }), false);
  assert.equal(isCreditLow({ balances: [] }), false);
});

test('warnings follow the rules', () => {
  assert.deepEqual(getAiUsageWarnings(reply().data), []);

  assert.deepEqual(getAiUsageWarnings({ aiEnabled: false, credit: null }), [{ kind: 'NOT_SET_UP', text: 'AI is not set up.', tone: 'soft' }]);

  const none = getAiUsageWarnings({ aiEnabled: true, credit: credit({ isAvailable: false, balances: [{ currency: 'USD', total: 0 }] }) });
  assert.deepEqual(none.map((w) => [w.kind, w.text, w.tone]), [['NO_CREDIT', 'No credit left. Top up to turn AI back on.', 'strong']]);

  const low = getAiUsageWarnings({ aiEnabled: true, credit: credit({ balances: [{ currency: 'USD', total: 0.4 }] }) });
  assert.deepEqual(low.map((w) => [w.kind, w.text]), [['LOW_CREDIT', 'Credit is running low.']]);

  const errors = {
    UNREACHABLE: 'Last check failed: DeepSeek could not be reached.',
    KEY_REJECTED: 'Last check failed: DeepSeek rejected the key.',
    NO_CREDIT: 'Last check failed: DeepSeek reports no credit.',
  };
  for (const [lastError, text] of Object.entries(errors)) {
    const [warning] = getAiUsageWarnings({ aiEnabled: true, credit: credit({ lastError }) });
    assert.deepEqual([warning.kind, warning.text], ['LAST_ERROR', text]);
  }

  // Never read, last check failed: no balance to judge, only the error line.
  const unread = getAiUsageWarnings({ aiEnabled: true, credit: credit({ isAvailable: null, balances: [], checkedAt: null, lastError: 'KEY_REJECTED' }) });
  assert.deepEqual(unread.map((w) => w.kind), ['LAST_ERROR']);
});

test('parseAiUsage accepts the reply shape and rejects anything else', () => {
  assert.deepEqual(parseAiUsage(reply()).usage, usage);
  assert.equal(parseAiUsage(reply({ credit: null })).credit, null);
  assert.equal(parseAiUsage(reply({ aiEnabled: false, credit: null })).aiEnabled, false);
  assert.equal(parseAiUsage(undefined), null);
  assert.equal(parseAiUsage({}), null);
  assert.equal(parseAiUsage({ data: null }), null);
  assert.equal(parseAiUsage(reply({ aiEnabled: 'yes' })), null);
  assert.equal(parseAiUsage(reply({ credit: credit({ lastError: 'BOOM' }) })), null);
  assert.equal(parseAiUsage(reply({ credit: credit({ balances: [{ currency: 'USD', total: '5.00' }] }) })), null);
  assert.equal(parseAiUsage(reply({ usage: { ...usage, byFeature: [{ feature: 'OTHER', calls: 1, tokens: 1 }] } })), null);
  assert.equal(parseAiUsage(reply({ usage: { ...usage, tokensToday: '1' } })), null);
});
