import test from 'node:test';
import assert from 'node:assert/strict';
import { isPublicLinkActive, resolvePublicContentTab } from './public-site.ts';

const tabs = [
  { id: 'gallery', label: 'Gallery' },
  { id: 'milestones', label: 'Milestones' },
];

test('resolvePublicContentTab keeps a known tab and falls back to the first', () => {
  assert.equal(resolvePublicContentTab('milestones', tabs), 'milestones');
  assert.equal(resolvePublicContentTab('nope', tabs), 'gallery');
  assert.equal(resolvePublicContentTab(null, tabs), 'gallery');
});

test('resolvePublicContentTab returns null when there are no tabs', () => {
  assert.equal(resolvePublicContentTab('gallery', []), null);
});

test('isPublicLinkActive matches the page and its children only', () => {
  assert.equal(isPublicLinkActive('/portfolio', '/portfolio'), true);
  assert.equal(isPublicLinkActive('/portfolio/abc', '/portfolio'), true);
  assert.equal(isPublicLinkActive('/portfolio-old', '/portfolio'), false);
  assert.equal(isPublicLinkActive('/', '/portfolio'), false);
});
