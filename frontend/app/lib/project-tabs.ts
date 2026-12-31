/**
 * Project detail tabs (contract §15 tab IDs).
 *
 * Kept free of React and `@/` imports so `node --test` can run it.
 */
export type ProjectTabId =
  | 'overview'
  | 'analytics'
  | 'history'
  | 'budget'
  | 'insights'
  | 'public';

export interface ProjectTabDefinition {
  id: ProjectTabId;
  label: string;
}

export const PROJECT_TABS: readonly ProjectTabDefinition[] = [
  { id: 'overview', label: 'Milestones & Tasks' },
  { id: 'analytics', label: 'Delay Analytics' },
  { id: 'history', label: 'Delay History' },
  { id: 'budget', label: 'Budget & Expenses' },
  { id: 'insights', label: 'AI Insights' },
  { id: 'public', label: 'Public page' },
];

/** The Budget & Expenses tab is for the owning Project Manager only. */
export function canViewBudgetTab(
  user: { id: string; role: string } | null | undefined,
  project: { ownerId: string } | null | undefined,
): boolean {
  return Boolean(
    user &&
    project &&
    user.role === 'PROJECT_MANAGER' &&
    project.ownerId === user.id,
  );
}

/** US09: the budget summary (compact card and detailed view) follows the same rule as the tab. */
export function canViewBudgetSummary(
  user: { id: string; role: string } | null | undefined,
  project: { ownerId: string } | null | undefined,
): boolean {
  return canViewBudgetTab(user, project);
}

/**
 * Tabs the current viewer may see, in display order: Budget & Expenses (owning
 * PM only), AI Insights and Public page are shown only when their flag is true.
 */
export function getVisibleTabs(
  showBudget: boolean,
  showInsights = false,
  showPublic = false,
): ProjectTabDefinition[] {
  return PROJECT_TABS.filter(
    (tab) =>
      (tab.id !== 'budget' || showBudget) &&
      (tab.id !== 'insights' || showInsights) &&
      (tab.id !== 'public' || showPublic),
  );
}

/** Resolve `?tab=`; unknown or hidden tabs fall back to `overview`. */
export function resolveProjectTab(
  value: string | null,
  showBudget: boolean,
  showInsights = false,
  showPublic = false,
): ProjectTabId {
  return (
    getVisibleTabs(showBudget, showInsights, showPublic).find((tab) => tab.id === value)
      ?.id ?? 'overview'
  );
}
