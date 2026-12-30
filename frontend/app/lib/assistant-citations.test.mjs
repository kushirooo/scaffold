import test from 'node:test';
import assert from 'node:assert/strict';
import { getAssistantCitationDestination } from './assistant-citations.ts';
import { registerHooks } from 'node:module';

// Node's native TypeScript runner does not resolve the Next.js @/ alias.
const aliases = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier === '@/lib/api' ? new URL('./api.ts', import.meta.url).href : specifier, context);
  },
});
const { createAttachmentFetcher } = await import('../services/attachmentService.ts');
aliases.deregister();

const baseCitation = {
  type: 'PROJECT',
  id: 'source-id',
  label: 'Sample source',
  projectId: 'project/id',
  policyId: null,
  attachmentId: null,
};

const citation = (type, updates = {}) => ({ ...baseCitation, type, ...updates });

test('all Sprint 3 citation types map to their exact contract destinations', () => {
  const project = 'project%2Fid';
  const entries = [
    [citation('PROJECT'), { kind: 'route', href: `/projects/${project}` }],
    [citation('TASK'), { kind: 'route', href: `/projects/${project}/tasks/source-id` }],
    [citation('MILESTONE'), { kind: 'route', href: `/projects/${project}` }],
    [citation('DELAY_LOG'), { kind: 'route', href: `/projects/${project}?tab=history` }],
    [citation('BUDGET'), { kind: 'route', href: `/projects/${project}?tab=budget` }],
    [citation('EXPENSE'), { kind: 'route', href: `/projects/${project}?tab=budget` }],
    [citation('RECEIPT', { attachmentId: 'file/id' }), { kind: 'attachment', attachmentId: 'file/id' }],
    [citation('POLICY', { policyId: 'policy/id' }), { kind: 'route', href: '/policies/policy%2Fid' }],
    [citation('POLICY_IMAGE', { policyId: 'policy/id', attachmentId: 'file/id' }), { kind: 'attachment', attachmentId: 'file/id', policyHref: '/policies/policy%2Fid' }],
    [citation('ADMIN_REPLY', { id: 'conversation/id' }), { kind: 'route', href: '/assistant?conversationId=conversation%2Fid' }],
    [citation('SYSTEM_GUIDE', { id: 'project-health', projectId: null }), { kind: 'info' }],
  ];

  for (const [source, expected] of entries) {
    assert.deepEqual(getAssistantCitationDestination(source, 'PROJECT_MANAGER'), expected, source.type);
  }
  assert.deepEqual(getAssistantCitationDestination(citation('SYSTEM_GUIDE', { id: 'project-health', projectId: null }), 'WORKER'), { kind: 'info' });
  assert.equal(getAssistantCitationDestination(citation('SYSTEM_GUIDE', { id: 'project-health', projectId: null }), 'VIEWER'), null);
});

test('missing citation identifiers produce no invented route', () => {
  const cases = [
    citation('PROJECT', { projectId: null }),
    citation('TASK', { id: ' ', projectId: null }),
    citation('MILESTONE', { projectId: null }),
    citation('DELAY_LOG', { projectId: null }),
    citation('BUDGET', { projectId: null }),
    citation('EXPENSE', { projectId: null }),
    citation('RECEIPT', { attachmentId: null }),
    citation('POLICY', { policyId: null }),
    citation('POLICY_IMAGE', { policyId: 'policy', attachmentId: null }),
    citation('ADMIN_REPLY', { id: '' }),
  ];
  for (const source of cases) assert.equal(getAssistantCitationDestination(source, 'PROJECT_MANAGER'), null, source.type);
});

test('worker and admin role restrictions suppress budget, expense, receipt and admin reply destinations', () => {
  for (const type of ['BUDGET', 'EXPENSE', 'RECEIPT']) {
    assert.equal(getAssistantCitationDestination(citation(type, { attachmentId: 'file-id' }), 'WORKER'), null);
  }
  assert.equal(getAssistantCitationDestination(citation('ADMIN_REPLY', { id: 'conversation-id' }), 'ADMIN'), null);
  for (const type of ['PROJECT', 'TASK', 'MILESTONE', 'DELAY_LOG', 'BUDGET', 'EXPENSE', 'RECEIPT']) {
    assert.equal(getAssistantCitationDestination(citation(type, { attachmentId: 'file-id' }), 'ADMIN'), null);
  }
  assert.deepEqual(getAssistantCitationDestination(citation('POLICY', { policyId: 'policy-id' }), 'ADMIN'), { kind: 'route', href: '/policies/policy-id' });
  assert.equal(getAssistantCitationDestination(citation('POLICY', { policyId: 'policy-id' }), 'VIEWER'), null);
  assert.deepEqual(
    getAssistantCitationDestination(citation('TASK'), 'WORKER'),
    { kind: 'route', href: '/projects/project%2Fid/tasks/source-id' },
  );
});

test('attachment fetch preserves session credentials, URL encoding, and raw response bytes', async () => {
  const calls = [];
  const download = createAttachmentFetcher('https://mars.test/', async (url, init) => {
    calls.push({ url, init });
    return new Response(new Uint8Array([80, 68, 70]), { status: 200, headers: { 'Content-Type': 'application/pdf' } });
  });
  const blob = await download('attachment/id');
  assert.equal(calls[0].url, 'https://mars.test/attachments/attachment%2Fid');
  assert.equal(calls[0].init.credentials, 'include');
  assert.equal(calls[0].init.cache, 'no-store');
  assert.equal(blob.type, 'application/pdf');
  assert.equal(await blob.text(), 'PDF');
  await assert.rejects(download('  '), /Attachment ID is required/);
});

test('attachment fetch surfaces protected endpoint and network errors', async () => {
  const forbidden = createAttachmentFetcher('https://mars.test', async () =>
    new Response(JSON.stringify({ message: 'This file is not available to your role.' }), { status: 403 }),
  );
  await assert.rejects(forbidden('private-file'), (error) =>
    error.status === 403 && /not available to your role/.test(error.message),
  );

  const offline = createAttachmentFetcher('https://mars.test', async () => { throw new Error('offline'); });
  await assert.rejects(offline('file-id'), (error) => error.code === 'NETWORK_ERROR');
});
