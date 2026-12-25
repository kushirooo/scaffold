import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AI_FEATURE_LABELS,
  AI_SWITCH_CONFIRM_TEXT,
  aiSwitchRequestBody,
  aiSwitchStatusLine,
  aiFeatureLabel,
  formatAmount,
  formatBalance,
  formatCheckedAgo,
  formatCount,
  formatTokenLine,
  getAiUsageWarnings,
  isCreditLow,
  isCreditStale,
  lowCreditThreshold,
  parseAiSwitchResponse,
  parseAiUsage,
  progressWidth,
} from './ai-usage.ts';

const usage = { tokensToday: 12400, dailyLimit: 1000000, percentOfLimit: 1.2, callsToday: 9, byFeature: [{ feature: 'SUMMARY', calls: 9, tokens: 12400 }] };
const credit = (over = {}) => ({ isAvailable: true, balances: [{ currency: 'USD', total: 5 }], checkedAt: '2026-05-10T04:00:00.000Z', lastError: null, ...over });
const reply = (over = {}) => ({ data: { aiEnabled: true, creditCheck: 'ON', credit: credit(), usage, ...over } });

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
  assert.equal(formatAmount(5), '5.00');
  assert.equal(formatAmount(1250.5), '1,250.50');
  assert.equal(formatBalance({ currency: 'USD', total: 12345.678 }), 'USD 12,345.68');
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

test('low credit uses a threshold per currency, 1.00 by default', () => {
  assert.equal(lowCreditThreshold('USD'), 1);
  assert.equal(lowCreditThreshold('CNY'), 7);
  assert.equal(lowCreditThreshold('EUR'), 1);
  assert.equal(lowCreditThreshold('constructor'), 1);
  assert.equal(isCreditLow({ balances: [{ currency: 'USD', total: 0.5 }] }), true);
  assert.equal(isCreditLow({ balances: [{ currency: 'USD', total: 1 }] }), false);
  assert.equal(isCreditLow({ balances: [{ currency: 'CNY', total: 6.99 }] }), true);
  assert.equal(isCreditLow({ balances: [{ currency: 'CNY', total: 7 }] }), false);
  assert.equal(isCreditLow({ balances: [{ currency: 'EUR', total: 0.99 }] }), true);
  assert.equal(isCreditLow({ balances: [{ currency: 'USD', total: 0.5 }, { currency: 'CNY', total: 40 }] }), false);
  assert.equal(isCreditLow({ balances: [{ currency: 'USD', total: 0.5 }, { currency: 'CNY', total: 3 }] }), true);
  assert.equal(isCreditLow({ balances: [] }), false);
});

test('the balance is stale whenever the last check failed', () => {
  assert.equal(isCreditStale({ lastError: null }), false);
  for (const lastError of ['UNREACHABLE', 'KEY_REJECTED', 'NO_CREDIT']) assert.equal(isCreditStale({ lastError }), true);
});

test('warnings follow the rules', () => {
  assert.deepEqual(getAiUsageWarnings(reply().data), []);

  assert.deepEqual(getAiUsageWarnings({ aiEnabled: false, credit: null }), [{ kind: 'NOT_SET_UP', text: 'AI is not set up.', tone: 'soft' }]);

  const none = getAiUsageWarnings({ aiEnabled: true, credit: credit({ isAvailable: false, balances: [{ currency: 'USD', total: 0 }] }) });
  assert.deepEqual(none.map((w) => [w.kind, w.text, w.tone]), [['NO_CREDIT', 'No credit left. Top up to turn AI back on.', 'strong']]);

  const low = getAiUsageWarnings({ aiEnabled: true, credit: credit({ balances: [{ currency: 'USD', total: 0.4 }] }) });
  assert.deepEqual(low.map((w) => [w.kind, w.text]), [['LOW_CREDIT', 'Credit is running low.']]);

  const errors = {
    UNREACHABLE: ['Last check failed: DeepSeek could not be reached.', 'soft'],
    KEY_REJECTED: ['Last check failed: DeepSeek rejected the key.', 'strong'],
  };
  for (const [lastError, [text, tone]] of Object.entries(errors)) {
    const warnings = getAiUsageWarnings({ aiEnabled: true, credit: credit({ lastError }) });
    assert.deepEqual(warnings.map((w) => [w.kind, w.text, w.tone]), [['LAST_ERROR', text, tone]]);
  }

  // A 402 on the last check is a strong no-credit warning even if the last good read said available.
  const staleAvailable = getAiUsageWarnings({ aiEnabled: true, credit: credit({ isAvailable: true, lastError: 'NO_CREDIT' }) });
  assert.deepEqual(staleAvailable.map((w) => [w.kind, w.text, w.tone]), [['NO_CREDIT', 'No credit left. Top up to turn AI back on.', 'strong']]);

  // Low credit still shows next to a transient failure, judged on the last known balance.
  const lowStale = getAiUsageWarnings({ aiEnabled: true, credit: credit({ balances: [{ currency: 'CNY', total: 3 }], lastError: 'UNREACHABLE' }) });
  assert.deepEqual(lowStale.map((w) => w.kind), ['LOW_CREDIT', 'LAST_ERROR']);

  // The credit check being off is explained; a blank key only says AI is not set up.
  assert.deepEqual(getAiUsageWarnings({ aiEnabled: true, creditCheck: 'OFF', credit: null }).map((w) => [w.kind, w.text]), [['CREDIT_CHECK_OFF', 'Credit check is off (AI jobs disabled).']]);
  assert.deepEqual(getAiUsageWarnings({ aiEnabled: false, creditCheck: 'NOT_SET_UP', credit: null }).map((w) => w.kind), ['NOT_SET_UP']);
  assert.deepEqual(getAiUsageWarnings({ aiEnabled: true, creditCheck: 'ON', credit: credit() }), []);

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
  assert.deepEqual(parseAiUsage(reply({ usage: { ...usage, byFeature: [{ feature: 'NEW_FEATURE', calls: 1, tokens: 1 }] } })).usage.byFeature, [{ feature: 'NEW_FEATURE', calls: 1, tokens: 1 }]);
  assert.equal(parseAiUsage(reply({ usage: { ...usage, byFeature: [{ feature: 7, calls: 1, tokens: 1 }] } })), null);
  assert.equal(parseAiUsage(reply({ creditCheck: 'OFF' })).creditCheck, 'OFF');
  assert.equal(parseAiUsage(reply({ creditCheck: 'NOT_SET_UP' })).creditCheck, 'NOT_SET_UP');
  assert.equal(parseAiUsage(reply({ creditCheck: undefined })).creditCheck, 'ON');
  assert.equal(parseAiUsage(reply({ creditCheck: 'WEIRD' })).creditCheck, 'ON');
  assert.equal(parseAiUsage(reply({ usage: { ...usage, tokensToday: '1' } })), null);
});

test('the AI switch helpers build the body, the confirm text and the status line', () => {
  assert.deepEqual(aiSwitchRequestBody(false), { enabled: false });
  assert.deepEqual(aiSwitchRequestBody(true), { enabled: true });
  assert.equal(
    AI_SWITCH_CONFIRM_TEXT,
    'Turn off all AI features? Summaries, delay analyses and the assistant will use rule-based answers, receipt and policy-image reading will wait, and no DeepSeek credit is used until you turn them back on.',
  );
  // On: no line. Off: who and when, in a fixed time zone for the test.
  assert.equal(aiSwitchStatusLine({ enabled: true, updatedByName: 'Alex Admin', updatedAt: '2026-12-25T02:00:00.000Z' }), null);
  assert.equal(
    aiSwitchStatusLine({ enabled: false, updatedByName: 'Alex Admin', updatedAt: '2026-12-25T02:00:00.000Z' }, 'Asia/Kuala_Lumpur'),
    'Turned off by Alex Admin, 25 Dec 2026, 10:00',
  );
  assert.equal(aiSwitchStatusLine({ enabled: false, updatedByName: null, updatedAt: null }), 'Turned off by an admin');
  assert.equal(aiSwitchStatusLine({ enabled: false, updatedByName: 'Alex Admin', updatedAt: 'not a date' }), 'Turned off by Alex Admin');
});

test('parseAiUsage reads the aiSwitch and tolerates an older backend', () => {
  const stored = { enabled: false, updatedByName: 'Alex Admin', updatedAt: '2026-12-25T02:00:00.000Z' };
  assert.deepEqual(parseAiUsage(reply({ aiSwitch: stored })).aiSwitch, stored);
  assert.deepEqual(parseAiUsage(reply({ aiSwitch: { enabled: true, updatedByName: null, updatedAt: null } })).aiSwitch, { enabled: true, updatedByName: null, updatedAt: null });
  assert.equal(parseAiUsage(reply()).aiSwitch, null);
  assert.equal(parseAiUsage(reply({ aiSwitch: { enabled: 'yes' } })).aiSwitch, null);
});

test('parseAiSwitchResponse accepts the PATCH reply and rejects other shapes', () => {
  const data = { enabled: true, updatedByName: 'Alex Admin', updatedAt: '2026-12-25T02:00:00.000Z' };
  assert.deepEqual(parseAiSwitchResponse({ message: 'AI features turned on.', data }), { message: 'AI features turned on.', data });
  assert.equal(parseAiSwitchResponse({ message: 'ok' }), null);
  assert.equal(parseAiSwitchResponse({ data }), null);
  assert.equal(parseAiSwitchResponse(undefined), null);
});
