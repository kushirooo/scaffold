import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addMockPolicyImage,
  createMockPolicy,
  getMockPolicy,
  getMockPolicyImageBlob,
  listMockPolicies,
  removeMockPolicyImage,
  updateMockPolicy,
} from '../services/policyMockService.ts';
import { policyBodyBlocks } from './policies.ts';

const DRAFT_ID = 'b15a4e3f-7d9c-4f0a-be3b-8c5d4e6f7082';
const PUBLISHED_ID = '9f3e2c1d-5b7a-4d8e-9c1f-6a3b2d4e5f70';
const IMAGE_ID = '567f8091-a2b3-44c5-e67f-8091a2b3c4d5';

test('PM and Worker list and detail mock data expose published policies only', async () => {
  for (const role of ['PROJECT_MANAGER', 'WORKER']) {
    const items = await listMockPolicies(role);
    assert.ok(items.length > 0);
    assert.ok(items.every((item) => item.status === 'PUBLISHED'));
    assert.ok(items.every((item) => item.id !== DRAFT_ID));
    assert.equal((await getMockPolicy(PUBLISHED_ID, role)).status, 'PUBLISHED');
    await assert.rejects(getMockPolicy(DRAFT_ID, role), /Policy not found/);
  }
});

test('Admin mock list and detail include drafts and published policies', async () => {
  const items = await listMockPolicies('ADMIN');
  assert.ok(items.some((item) => item.status === 'DRAFT'));
  assert.ok(items.some((item) => item.status === 'PUBLISHED'));
  assert.equal((await getMockPolicy(DRAFT_ID, 'ADMIN')).status, 'DRAFT');
});

test('Viewer cannot list or retrieve policy mock data', async () => {
  await assert.rejects(listMockPolicies('VIEWER'), /not available to Viewers/);
  await assert.rejects(getMockPolicy(PUBLISHED_ID, 'VIEWER'), /not available to Viewers/);
});

test('policy search matches body text and applies category filter', async () => {
  const results = await listMockPolicies('PROJECT_MANAGER', { search: 'protective equipment', category: 'SAFETY' });
  assert.equal(results.length, 1);
  assert.equal(results[0].id, PUBLISHED_ID);
  assert.equal((await listMockPolicies('ADMIN', { category: 'HR' })).every((item) => item.category === 'HR'), true);
  await assert.rejects(listMockPolicies('WORKER', { search: 'x' }), /2 and 100 characters/);
});

test('policy image mock preview enforces role visibility and returns image bytes', async () => {
  const blob = await getMockPolicyImageBlob(PUBLISHED_ID, IMAGE_ID, 'WORKER');
  assert.equal(blob.type, 'image/svg+xml');
  assert.match(await blob.text(), /SAMPLE POLICY IMAGE/);
  await assert.rejects(getMockPolicyImageBlob(DRAFT_ID, IMAGE_ID, 'WORKER'), /Policy not found/);
});

test('policy bodies turn only `## ` plain-text lines into headings', () => {
  const blocks = policyBodyBlocks('Intro <b>literal</b>\n\n## Scope\nText remains plain.\n## Steps\n1. Do this.');
  assert.deepEqual(blocks, [
    { type: 'paragraph', text: 'Intro <b>literal</b>' },
    { type: 'heading', text: 'Scope' },
    { type: 'paragraph', text: 'Text remains plain.' },
    { type: 'heading', text: 'Steps' },
    { type: 'paragraph', text: '1. Do this.' },
  ]);
});

test('Admin can create, edit, publish and unpublish a policy while public lists stay filtered', async () => {
  const created = await createMockPolicy({ title: 'Stage Six Example', category: 'GENERAL', body: '## Scope\nSample body.' }, 'ADMIN');
  assert.equal(created.status, 'DRAFT');
  assert.equal(created.publishedAt, null);
  assert.ok((await listMockPolicies('ADMIN')).some((item) => item.id === created.id));
  assert.ok(!(await listMockPolicies('WORKER')).some((item) => item.id === created.id));

  const published = await updateMockPolicy(created.id, { title: 'Stage Six Updated', status: 'PUBLISHED' }, 'ADMIN');
  assert.equal(published.title, 'Stage Six Updated');
  assert.equal(published.status, 'PUBLISHED');
  assert.ok(published.publishedAt);
  assert.ok((await listMockPolicies('WORKER')).some((item) => item.id === created.id));

  const unpublished = await updateMockPolicy(created.id, { status: 'DRAFT' }, 'ADMIN');
  assert.equal(unpublished.status, 'DRAFT');
  assert.ok(!(await listMockPolicies('PROJECT_MANAGER')).some((item) => item.id === created.id));
  await assert.rejects(createMockPolicy({ title: 'No', category: 'GENERAL', body: 'Body' }, 'WORKER'), /Only an Admin/);
});

test('mock policy validation enforces create and update contract limits', async () => {
  await assert.rejects(createMockPolicy({ title: '', category: 'GENERAL', body: 'Body' }, 'ADMIN'), /Title must be/);
  await assert.rejects(createMockPolicy({ title: 'A'.repeat(201), category: 'GENERAL', body: 'Body' }, 'ADMIN'), /Title must be/);
  await assert.rejects(createMockPolicy({ title: 'Title', category: 'GENERAL', body: '  ' }, 'ADMIN'), /Policy body must be/);
  await assert.rejects(createMockPolicy({ title: 'Title', category: 'GENERAL', body: 'x'.repeat(20001) }, 'ADMIN'), /Policy body must be/);
  await assert.rejects(updateMockPolicy(PUBLISHED_ID, {}, 'ADMIN'), /Change at least one/);
});

test('mock policy image upload enforces file type, size, caption, count and removal permissions', async () => {
  const png = (name) => new File([new Uint8Array([1, 2, 3])], name, { type: 'image/png' });
  await assert.rejects(addMockPolicyImage(PUBLISHED_ID, { file: new File(['x'], 'note.txt', { type: 'text/plain' }) }, 'ADMIN'), /JPEG, PNG or WebP/);
  await assert.rejects(addMockPolicyImage(PUBLISHED_ID, { file: new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'large.png', { type: 'image/png' }) }, 'ADMIN'), /5 MB or smaller/);
  await assert.rejects(addMockPolicyImage(PUBLISHED_ID, { file: png('caption.png'), caption: 'c'.repeat(201) }, 'ADMIN'), /200 characters/);
  await assert.rejects(addMockPolicyImage(PUBLISHED_ID, { file: png('forbidden.png') }, 'WORKER'), /Only an Admin/);

  const added = [];
  for (let index = 0; index < 8; index += 1) added.push(await addMockPolicyImage(PUBLISHED_ID, { file: png(`sample-${index}.png`) }, 'ADMIN'));
  await assert.rejects(addMockPolicyImage(PUBLISHED_ID, { file: png('eleventh.png') }, 'ADMIN'), /at most 10 images/);
  assert.equal((await getMockPolicy(PUBLISHED_ID, 'ADMIN')).images.length, 10);
  assert.equal((await getMockPolicy(PUBLISHED_ID, 'WORKER')).images.length, 10);
  assert.deepEqual(await removeMockPolicyImage(PUBLISHED_ID, added[0].id, 'ADMIN'), { id: added[0].id });
  await assert.rejects(removeMockPolicyImage(PUBLISHED_ID, IMAGE_ID, 'PROJECT_MANAGER'), /Only an Admin/);
});
