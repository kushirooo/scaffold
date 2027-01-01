import test from 'node:test';
import assert from 'node:assert/strict';
import { API_BASE_URL, ApiError } from './api.ts';
import { PUBLIC_LINKS, resolvePublicContentTab } from './public-site.ts';
import { includeOlderPins, validatePublicUpdates, watchPublicUpdates } from './stakeholder-updates.ts';
import {
  decideShare, fetchProgressUpdates, fetchProjectShares, fetchPublicUpdates,
  fetchShareQueue, setUpdatePinned, shareMilestone, withdrawShare,
} from '../services/stakeholderUpdateService.ts';

const timestamp = '2027-01-10T01:55:00.000Z';
const details = {
  status: 'AT_RISK', completionPercent: 62, targetDate: '2027-01-12',
  nextAction: 'Pour the slab for Block A', responsibleName: 'Hakim Worker',
};
const update = {
  ...details, id: 'update', projectId: 'school', projectName: 'School',
  milestoneName: 'Foundation works', kind: 'STATUS_CHANGED',
  summary: 'Foundation works is now at risk.', isPinned: true, publishedAt: timestamp,
};
const project = {
  projectId: 'school', name: 'School', health: 'YELLOW',
  milestones: [{ ...details, milestoneId: 'foundation', name: 'Foundation works' }],
  updates: [update],
};
const feed = {
  generatedAt: timestamp, today: '2027-01-10', refreshSeconds: 300, projects: [project], pinned: [update],
};

function requests(t, response) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push([url.slice(API_BASE_URL.length), init.method, init.body && JSON.parse(init.body)]);
    assert.ok(url.startsWith(API_BASE_URL));
    if (init.method !== 'GET') {
      assert.equal(init.credentials, 'include');
      assert.equal(init.headers.get('X-MARS-CSRF'), '1');
    }
    return Response.json(response);
  });
  return calls;
}

test('the public page and both moderation tabs are registered', () => {
  assert.ok(PUBLIC_LINKS.some((link) => link.href === '/updates' && link.label === 'Project updates'));
  assert.equal(resolvePublicContentTab('milestones'), 'milestones');
  assert.equal(resolvePublicContentTab('pinned-updates'), 'pinned-updates');
});

test('share changes send just the two allowed fields and blank values reset to defaults', async (t) => {
  const calls = requests(t, { data: [], message: 'Saved' });
  assert.deepEqual(await fetchProjectShares('site/A'), []);
  await shareMilestone('a/b', { nextAction: '  Pour slab ', responsibleId: 'member', name: 'ignored' });
  await shareMilestone('a/b', { nextAction: '  ', responsibleId: '' });
  await withdrawShare('a/b');
  assert.deepEqual(calls, [
    ['/projects/site%2FA/milestone-shares', 'GET', undefined],
    ['/milestones/a%2Fb/share', 'PUT', { nextAction: 'Pour slab', responsibleId: 'member' }],
    ['/milestones/a%2Fb/share', 'PUT', { nextAction: null, responsibleId: null }],
    ['/milestones/a%2Fb/share', 'DELETE', undefined],
  ]);
});

test('moderation uses the reviewed timestamp for approval and reasoned rejection or removal', async (t) => {
  const calls = requests(t, { data: [] });
  const reviewed = { milestoneId: 'a/b', updatedAt: timestamp };
  await fetchShareQueue('PENDING');
  await fetchShareQueue('APPROVED');
  await fetchShareQueue('REJECTED');
  await decideShare(reviewed, { action: 'approve' });
  await decideShare(reviewed, { action: 'reject', reason: '  Await sign-off. ' });
  assert.deepEqual(calls, [
    ['/milestone-shares?status=PENDING', 'GET', undefined],
    ['/milestone-shares?status=APPROVED', 'GET', undefined],
    ['/milestone-shares?status=REJECTED', 'GET', undefined],
    ['/milestone-shares/a%2Fb/approve', 'POST', { expectedUpdatedAt: timestamp }],
    ['/milestone-shares/a%2Fb/reject', 'POST', { expectedUpdatedAt: timestamp, reason: 'Await sign-off.' }],
  ]);
});

test('pins use the update ID and preserve the optional project filter', async (t) => {
  const calls = requests(t, { data: update, message: 'Update pinned.' });
  await fetchProgressUpdates();
  await fetchProgressUpdates('site/?');
  assert.equal((await setUpdatePinned('u/1', true)).data.isPinned, true);
  await setUpdatePinned('u/1', false);
  assert.deepEqual(calls, [
    ['/progress-updates', 'GET', undefined],
    ['/progress-updates?projectId=site%2F%3F', 'GET', undefined],
    ['/progress-updates/u%2F1/pin', 'POST', undefined],
    ['/progress-updates/u%2F1/pin', 'DELETE', undefined],
  ]);
});

test('concurrent moderation and a fourth pin propagate the server conflict', async (t) => {
  for (const [code, action] of [
    ['SHARE_CHANGED', () => decideShare({ milestoneId: 'one', updatedAt: timestamp }, { action: 'approve' })],
    ['TOO_MANY_PINNED', () => setUpdatePinned('fourth', true)],
  ]) {
    const mock = t.mock.method(globalThis, 'fetch', async () =>
      Response.json({ code, message: 'Check again.' }, { status: 409 }));
    await assert.rejects(action(), (err) => err instanceof ApiError && err.status === 409 && err.code === code);
    mock.mock.restore();
  }
});

test('an older pin remains reachable alongside the newest 100 without double counting', () => {
  const recent = Array.from({ length: 100 }, (_, i) => ({ ...update, id: String(i), isPinned: i < 2 }));
  const all = includeOlderPins(recent, [update, recent[0], recent[1]]);
  assert.equal(all.length, 101);
  assert.deepEqual(all.filter((item) => item.isPinned).map((item) => item.id), ['update', '0', '1']);
});

test('signed-out data comes exclusively from the public endpoint and retains server health and snapshots', async (t) => {
  const calls = requests(t, { data: feed });
  assert.deepEqual(await fetchPublicUpdates(), feed);
  assert.deepEqual(calls, [['/public/progress-updates', 'GET', undefined]]);
  const empty = { ...feed, projects: [], pinned: [] };
  assert.deepEqual(validatePublicUpdates(empty), empty);
});

test('reject unexpected fields, private contact data and invalid public records at any depth', () => {
  for (const invalid of [
    { ...feed, tasks: [] },
    { ...feed, projects: [{ ...project, isArchived: true }] },
    { ...feed, projects: [{ ...project, milestones: [] }] },
    { ...feed, projects: [{ ...project, milestones: [{ ...project.milestones[0], status: 'PENDING' }] }] },
    { ...feed, projects: [{ ...project, updates: [{ ...update, pinnedByName: 'Admin' }] }] },
    { ...feed, pinned: [{ ...update, responsibleName: 'user@example.com' }] },
    { ...feed, pinned: [{ ...update, nextAction: 'Contact a1b2c3d4-1111-4a2b-8c3d-4e5f6a7b8c91' }] },
    { ...feed, pinned: [{ ...update, isPinned: false }] },
    { ...feed, pinned: Array(4).fill(update) },
  ]) assert.throws(() => validatePublicUpdates(invalid), /Invalid public/);
});

test('refreshes immediately, every five visible minutes and on return, then removes listeners', (t) => {
  const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const browser = new EventTarget();
  const intervals = new Map();
  let tick = 0;
  browser.setInterval = (fn, ms) => {
    assert.equal(ms, 300_000);
    intervals.set(++tick, fn);
    return tick;
  };
  browser.clearInterval = (id) => intervals.delete(id);
  globalThis.document = page;
  globalThis.window = browser;
  t.after(() => {
    delete globalThis.document;
    delete globalThis.window;
  });
  let calls = 0;
  let cancellations = 0;
  const stop = watchPublicUpdates(() => calls++, () => cancellations++);
  assert.equal(calls, 1);
  intervals.get(1)();
  assert.equal(calls, 2);
  page.visibilityState = 'hidden';
  page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(cancellations, 1);
  browser.dispatchEvent(new Event('focus'));
  assert.equal(intervals.size, 0);
  assert.equal(calls, 2);
  page.visibilityState = 'visible';
  page.dispatchEvent(new Event('visibilitychange'));
  browser.dispatchEvent(new Event('focus'));
  assert.equal(calls, 4);
  assert.equal(intervals.size, 1);
  stop();
  assert.equal(cancellations, 3);
  browser.dispatchEvent(new Event('focus'));
  page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(intervals.size, 0);
  assert.equal(calls, 4);
});
