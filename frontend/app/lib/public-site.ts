/**
 * Public site registry (Sprint 4 plan §3.2). Each story adds its own line to
 * these lists, so the shell and the Admin page never change.
 *
 * Kept free of React and `@/` imports so `node --test` can run it.
 */
export interface PublicLink {
  href: string;
  label: string;
}

/** Links in the public header and on the landing page: US13 adds `/updates`, US14 `/portfolio`. */
export const PROJECT_UPDATES_LINK = { href: '/updates', label: 'Project updates' } as const;
export const PUBLIC_LINKS: readonly PublicLink[] = [PROJECT_UPDATES_LINK];

/** True on the linked page and on the pages below it. */
export function isPublicLinkActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export interface PublicContentTab {
  /** Value of `?tab=`. */
  id: string;
  label: string;
}

/**
 * Tabs of `/admin/public-content`: Gallery (US14), Impact (US15), Milestones
 * and Pinned updates (US13). A tab also needs its panel in
 * `components/public/public-content-panels.tsx`.
 */
export const PUBLIC_CONTENT_TABS: readonly PublicContentTab[] = [
  { id: 'milestones', label: 'Milestones' },
  { id: 'pinned-updates', label: 'Pinned updates' },
];

/** Resolve `?tab=`: an unknown value opens the first tab, no tabs gives null. */
export function resolvePublicContentTab(
  value: string | null,
  tabs: readonly PublicContentTab[] = PUBLIC_CONTENT_TABS,
): string | null {
  return tabs.find((tab) => tab.id === value)?.id ?? tabs[0]?.id ?? null;
}
