import test from 'node:test';
import assert from 'node:assert/strict';
import { createPolicyApiService } from '../services/policyService.ts';

const policy = {
  id: 'policy/id', title: 'A policy', category: 'GENERAL', body: '## Scope\nBody', status: 'DRAFT', images: [],
  createdByName: 'Admin', updatedByName: 'Admin', createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', publishedAt: null,
};
const image = { id: 'file/id', fileName: 'policy.png', mimeType: 'image/png', sizeBytes: 10, caption: 'A caption', readStatus: 'SKIPPED', createdAt: '2026-12-01T00:00:00Z' };

test('policy API service uses exact JSON and multipart endpoint contracts', async () => {
  const calls = [];
  const request = async (path, init) => {
    calls.push({ path, init });
    const responses = [
      { data: [{ id: 'policy/id' }] },
      { data: policy },
      { message: 'created', data: policy },
      { message: 'updated', data: policy },
      { message: 'image added', data: image },
      { message: 'image removed', data: { id: 'file/id' } },
    ];
    return responses[calls.length - 1];
  };
  const service = createPolicyApiService(request);
  await service.listPolicies({ search: 'site safety', category: 'SAFETY', status: 'PUBLISHED' });
  await service.getPolicy('policy/id');
  await service.createPolicy({ title: 'A policy', category: 'GENERAL', body: 'Body' });
  await service.updatePolicy('policy/id', { status: 'PUBLISHED' });
  const file = new File([new Uint8Array([1, 2])], 'policy.png', { type: 'image/png' });
  await service.addImage('policy/id', { file, caption: 'A caption' });
  await service.removeImage('policy/id', 'file/id');

  assert.equal(calls[0].path, '/policies?search=site+safety&category=SAFETY&status=PUBLISHED');
  assert.equal(calls[1].path, '/policies/policy%2Fid');
  assert.equal(calls[2].path, '/policies');
  assert.equal(calls[2].init.method, 'POST');
  assert.deepEqual(JSON.parse(calls[2].init.body), { title: 'A policy', category: 'GENERAL', body: 'Body' });
  assert.equal(calls[3].path, '/policies/policy%2Fid');
  assert.equal(calls[3].init.method, 'PATCH');
  assert.equal(calls[4].path, '/policies/policy%2Fid/images');
  assert.equal(calls[4].init.method, 'POST');
  assert.ok(calls[4].init.body instanceof FormData);
  assert.equal(calls[4].init.body.get('file').name, 'policy.png');
  assert.equal(calls[4].init.body.get('caption'), 'A caption');
  assert.equal(calls[5].path, '/policies/policy%2Fid/images/file%2Fid');
  assert.equal(calls[5].init.method, 'DELETE');
});
