import type { ComponentType } from 'react';
import MilestoneReviews from './milestone-reviews';
import PinnedUpdates from './pinned-updates';

/**
 * One panel per tab of `/admin/public-content`, keyed by the tab id in
 * `PUBLIC_CONTENT_TABS` (`lib/public-site.ts`).
 */
export const PUBLIC_CONTENT_PANELS: Readonly<Record<string, ComponentType>> = {
  milestones: MilestoneReviews,
  'pinned-updates': PinnedUpdates,
};
