import assert from 'node:assert/strict';
import test from 'node:test';
import { API_BASE_URL, ApiError } from './api.ts';
import {
  ANNOUNCEMENT_LIMIT, announcementInput, announcementsToday,
  defaultChoices, preferenceChanges, visibleTopics,
} from './email-notifications.ts';
import {
  checkUnsubscribeLink, fetchAnnouncements, fetchEmailDeliveries, fetchEmailPreferences,
  retryEmailDelivery, saveEmailPreferences, sendAnnouncement, unsubscribe,
} from '../services/emailNotificationService.ts';

const topics = [
  ['TASK_ASSIGNED', true], ['MILESTONE_UPDATE', true], ['DEADLINE_APPROACHING', true],
  ['BUDGET_ALERT', true], ['PROJECT_ASSIGNED', false], ['EXPENSE_DECISION', false],
  ['AI_UPDATES', false], ['ANNOUNCEMENT', true],
].map(([topic, defaultEnabled]) => ({
  topic, defaultEnabled, enabled: !defaultEnabled, label: topic, description: 'Example',
}));

test('US21 offers only role-appropriate topics and restores the server defaults', () => {
  const defaults = (role) => defaultChoices(visibleTopics(topics, role));
  assert.deepEqual(defaults('WORKER'), {
    TASK_ASSIGNED: true, MILESTONE_UPDATE: true, DEADLINE_APPROACHING: true,
    PROJECT_ASSIGNED: false, ANNOUNCEMENT: true,
  });
  assert.deepEqual(defaults('PROJECT_MANAGER'), {
    MILESTONE_UPDATE: true, DEADLINE_APPROACHING: true, BUDGET_ALERT: true,
    EXPENSE_DECISION: false, AI_UPDATES: false, ANNOUNCEMENT: true,
  });
  for (const role of ['ADMIN', 'VIEWER']) assert.deepEqual(defaults(role), { ANNOUNCEMENT: true });
});

test('settings exclude hidden, unchanged and unknown topics and keep explicit false choices', () => {
  const worker = visibleTopics([...topics, { topic: 'PASSWORD_RESET' }], 'WORKER');
  assert.deepEqual(preferenceChanges(worker, {}), {});
  assert.deepEqual(preferenceChanges(worker, {
    BUDGET_ALERT: true, PROJECT_ASSIGNED: false, TASK_ASSIGNED: true, ANNOUNCEMENT: false,
  }), { projectAssigned: false, taskAssigned: true });
  assert.deepEqual(preferenceChanges(topics, defaultChoices(topics)), {
    taskAssigned: true, milestoneUpdate: true, deadlineApproaching: true, budgetAlert: true,
    projectAssigned: false, expenseDecision: false, aiUpdates: false, announcement: true,
  });
});

test('announcement input preserves plain text and omits roles only for the full audience', () => {
  const body = 'Opening hours\n\n<Friday> 9 am to 5 pm';
  assert.deepEqual(announcementInput(' Hours ', body, ['WORKER', 'ADMIN', 'VIEWER', 'PROJECT_MANAGER']),
    { subject: 'Hours', body });
  assert.deepEqual(announcementInput('Hours', body, ['VIEWER']),
    { subject: 'Hours', body, roles: ['VIEWER'] });
  for (const roles of [[], ['WORKER', 'WORKER'], ['UNKNOWN']]) {
    assert.throws(() => announcementInput('Hours', body, roles), /recipient role/);
  }
});

test('announcement validation enforces both contract length boundaries', () => {
  const input = (subject, body) => announcementInput(subject, body, ['WORKER']);
  assert.doesNotThrow(() => input('a'.repeat(150), 'b'.repeat(5000)));
  for (const subject of [' ', 'a'.repeat(151), 'Hello\nCc:']) {
    assert.throws(() => input(subject, 'message'), /subject/);
  }
  for (const body of ['\n', 'b'.repeat(5001)]) assert.throws(() => input('subject', body), /message/);
});

test('the daily limit counts sends across admins at the app timezone boundary', (t) => {
  const original = process.env.NEXT_PUBLIC_APP_TIMEZONE;
  t.after(() => {
    if (original === undefined) delete process.env.NEXT_PUBLIC_APP_TIMEZONE;
    else process.env.NEXT_PUBLIC_APP_TIMEZONE = original;
  });
  process.env.NEXT_PUBLIC_APP_TIMEZONE = 'Asia/Kuala_Lumpur';
  const history = [
    { createdAt: '2026-12-31T15:59:59Z' },
    ...Array.from({ length: 5 }, (_, i) => ({ createdAt: '2026-12-31T16:00:00Z', sentByName: 'Admin ' + i })),
  ];
  assert.equal(announcementsToday(history, '2026-12-31'), 1);
  assert.equal(announcementsToday(history, '2027-01-01'), 5);
  assert.equal(ANNOUNCEMENT_LIMIT, 5);
});

// Exercise the real shared HTTP client without sending mail or requiring a backend.
function mockApi(t, payload, status = 200) {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    requests.push({
      url, method: init.method, body: init.body && JSON.parse(init.body),
      credentials: init.credentials, csrf: init.headers.get('X-MARS-CSRF'), referrer: init.referrerPolicy,
    });
    return Response.json(payload, { status });
  });
  return requests;
}

function request(path, method = 'GET', body, referrer) {
  return {
    url: API_BASE_URL + path, method, body, credentials: 'include',
    csrf: method === 'GET' ? null : '1', referrer,
  };
}

test('preferences use GET and PATCH only, with no mutation of bell notifications', async (t) => {
  const data = { email: 'user@example.test', topics: visibleTopics(topics, 'VIEWER') };
  const result = { message: 'Saved', data };
  const calls = mockApi(t, result);
  assert.deepEqual(await fetchEmailPreferences(), data);
  assert.deepEqual(await saveEmailPreferences({ announcement: false }), result);
  assert.deepEqual(calls, [
    request('/me/email-preferences'),
    request('/me/email-preferences', 'PATCH', { announcement: false }),
  ]);
});

test('opening a signed link only checks the opaque token, with no referrer or automatic opt-out', async (t) => {
  const data = { email: 'u***@example.test', topic: 'ANNOUNCEMENT', label: 'Announcements', enabled: true };
  const calls = mockApi(t, { data });
  assert.deepEqual(await checkUnsubscribeLink('a+b/c=d&x'), data);
  assert.deepEqual(calls, [
    request('/email-preferences/unsubscribe?token=a%2Bb%2Fc%3Dd%26x', 'GET', undefined, 'no-referrer'),
  ]);
});

for (const all of [false, true]) {
  test('unsubscribe sends the signed token with all=' + all, async (t) => {
    const result = { message: 'Updated', data: { topic: 'ANNOUNCEMENT', label: 'Announcements', all } };
    const calls = mockApi(t, result);
    assert.deepEqual(await unsubscribe('token', all), result);
    assert.deepEqual(calls, [
      request('/email-preferences/unsubscribe', 'POST', { token: 'token', all }, 'no-referrer'),
    ]);
  });
}

const input = { subject: 'Office hours', body: 'Open tomorrow', roles: ['WORKER'] };
const announcement = {
  ...input, id: 'a', sentByName: 'Admin', createdAt: '2027-01-01T07:00:00Z', recipientCount: 9,
  delivery: { queued: 3, sent: 5, failed: 1 },
};

test('admin history keeps delivery counts and recipient roles', async (t) => {
  const calls = mockApi(t, { data: [announcement] });
  assert.deepEqual(await fetchAnnouncements(), [announcement]);
  assert.deepEqual(calls, [request('/announcements')]);
});

test('sending queues one announcement with the selected roles', async (t) => {
  const result = { message: 'Announcement queued for 9 people.', data: announcement };
  const calls = mockApi(t, result, 201);
  assert.deepEqual(await sendAnnouncement(input), result);
  assert.deepEqual(calls, [request('/announcements', 'POST', input)]);
});

test('delivery list defaults to failures and supports both other filters', async (t) => {
  const calls = mockApi(t, { data: [] });
  for (const status of [undefined, 'QUEUED', 'SENT']) assert.deepEqual(await fetchEmailDeliveries(status), []);
  assert.deepEqual(calls, ['FAILED', 'QUEUED', 'SENT'].map((s) => request('/email-deliveries?status=' + s)));
});

test('retry encodes the delivery ID and queues it without a message body', async (t) => {
  const result = { message: 'Queued', data: { id: 'a/b ?', status: 'QUEUED' } };
  const calls = mockApi(t, result);
  assert.deepEqual(await retryEmailDelivery('a/b ?'), result);
  assert.deepEqual(calls, [request('/email-deliveries/a%2Fb%20%3F/retry', 'POST')]);
});

for (const [code, status, operation] of [
  ['INVALID_UNSUBSCRIBE_LINK', 400, () => checkUnsubscribeLink('invalid')],
  ['RATE_LIMITED', 429, () => unsubscribe('token', true)],
  ['NO_RECIPIENTS', 400, () => sendAnnouncement(input)],
  ['ANNOUNCEMENT_LIMIT', 429, () => sendAnnouncement(input)],
  ['FORBIDDEN', 403, fetchAnnouncements],
  ['DELIVERY_NOT_FAILED', 409, () => retryEmailDelivery('id')],
]) {
  test('US21 surfaces ' + code + ' without an automatic retry', async (t) => {
    const calls = mockApi(t, { code, message: 'Server message' }, status);
    await assert.rejects(operation, new ApiError('Server message', status, code));
    assert.equal(calls.length, 1);
  });
}
