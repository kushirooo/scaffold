import test from 'node:test';
import assert from 'node:assert/strict';
import { apiRequest } from './api.ts';
import {
  GALLERY_CATEGORY_LABELS,
  GALLERY_FILTER_LABELS,
  LISTING_STATUS_LABELS,
  PUBLIC_PROJECT_STATUS_LABELS,
  MAX_GALLERY_IMAGES,
  MAX_FEATURED_PROJECTS,
  getListingStatusStyles,
  getPublicStatusStyles,
  getPublicFileUrl,
  formatGalleryDate,
  formatListingStatusLine,
} from './gallery.ts';

test('labels match Sprint 4 API contract §2 and §17.5', () => {
  assert.equal(GALLERY_CATEGORY_LABELS.EDUCATION, 'Education');
  assert.equal(GALLERY_CATEGORY_LABELS.INFRASTRUCTURE, 'Infrastructure');
  assert.equal(LISTING_STATUS_LABELS.PENDING, 'Waiting for approval');
  assert.equal(LISTING_STATUS_LABELS.APPROVED, 'Published');
  assert.equal(PUBLIC_PROJECT_STATUS_LABELS.ACTIVE, 'Active');
  assert.equal(GALLERY_FILTER_LABELS.completed, 'Recently Completed');
  assert.equal(GALLERY_FILTER_LABELS.featured, 'Featured Projects');
});

test('limits match contract §4.5', () => {
  assert.equal(MAX_GALLERY_IMAGES, 6);
  assert.equal(MAX_FEATURED_PROJECTS, 6);
});

test('status style helpers return distinct Tailwind classes', () => {
  assert.match(getListingStatusStyles('APPROVED'), /emerald/);
  assert.match(getListingStatusStyles('PENDING'), /amber/);
  assert.match(getListingStatusStyles('REJECTED'), /red/);
  assert.match(getListingStatusStyles('REMOVED'), /slate/);
  assert.match(getPublicStatusStyles('COMPLETED'), /emerald/);
  assert.match(getPublicStatusStyles('ACTIVE'), /blue/);
});

test('getPublicFileUrl strips trailing slashes and builds /public/files/:id', () => {
  assert.equal(
    getPublicFileUrl('abc-123', 'https://api.example.com/'),
    'https://api.example.com/public/files/abc-123'
  );
  assert.equal(
    getPublicFileUrl('abc-123', 'https://api.example.com'),
    'https://api.example.com/public/files/abc-123'
  );
});

test('public gallery reads can omit credentials without changing signed-in requests', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('{"data":[]}'));
  await apiRequest('/public/projects', { credentials: 'omit' });
  await apiRequest('/gallery-listings');
  assert.equal(fetch.mock.calls[0].arguments[1].credentials, 'omit');
  assert.equal(fetch.mock.calls[1].arguments[1].credentials, 'include');
});

test('formatGalleryDate handles empty and invalid values safely', () => {
  assert.equal(formatGalleryDate(null), '—');
  assert.equal(formatGalleryDate('not-a-date'), 'not-a-date');
  assert.match(formatGalleryDate('2026-03-01'), /2026/);
});

test('formatListingStatusLine includes rejection reason when rejected', () => {
  assert.equal(
    formatListingStatusLine('REJECTED', 'Needs a clearer cover photo.'),
    'Rejected: Needs a clearer cover photo.'
  );
  assert.equal(formatListingStatusLine('APPROVED', null), 'Published');
});
