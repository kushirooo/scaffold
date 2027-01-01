import {
  PUBLIC_STATUS_LABELS,
  UPDATE_KIND_LABELS,
  type PublicProgressUpdate,
  type PublicProgressUpdates,
} from '../types/stakeholder-updates.ts';

export const PIN_LIMIT = 3;
export const REFRESH_SECONDS = 300;

// §5 has an exact public allowlist. Refuse malformed responses, including
// authenticated rows accidentally returned by the public endpoint.
function record(value: unknown, keys: string[]): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    && Object.keys(value).length === keys.length
    && keys.every((key) => Object.hasOwn(value, key));
}

export function containsContactOrId(text: string) {
  return /[^\s@]+@[^\s@]+|\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b/i.test(text);
}

function publicText(value: unknown) {
  return typeof value === 'string' && !containsContactOrId(value);
}

function timestamp(value: unknown) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value)
    && Number.isFinite(Date.parse(value));
}

function dateOnly(value: unknown) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value));
}

const detailKeys = ['status', 'completionPercent', 'targetDate', 'nextAction', 'responsibleName'];

function validDetails(row: Record<string, unknown>) {
  return typeof row.status === 'string' && Object.hasOwn(PUBLIC_STATUS_LABELS, row.status)
    && typeof row.completionPercent === 'number' && Number.isInteger(row.completionPercent)
    && row.completionPercent >= 0 && row.completionPercent <= 100 && dateOnly(row.targetDate)
    && publicText(row.nextAction) && publicText(row.responsibleName);
}

function validUpdate(row: unknown): row is PublicProgressUpdate {
  return record(row, [...detailKeys, 'id', 'projectId', 'projectName', 'milestoneName',
    'kind', 'summary', 'isPinned', 'publishedAt'])
    && validDetails(row) && typeof row.id === 'string' && typeof row.projectId === 'string'
    && publicText(row.projectName) && publicText(row.milestoneName) && publicText(row.summary)
    && typeof row.kind === 'string' && Object.hasOwn(UPDATE_KIND_LABELS, row.kind)
    && typeof row.isPinned === 'boolean' && timestamp(row.publishedAt);
}

function validProject(project: unknown) {
  return record(project, ['projectId', 'name', 'health', 'milestones', 'updates'])
    && typeof project.projectId === 'string' && publicText(project.name)
    && (project.health === 'GREEN' || project.health === 'YELLOW' || project.health === 'RED')
    && Array.isArray(project.milestones) && project.milestones.length > 0 && project.milestones.length <= 20
    && project.milestones.every((m: unknown) =>
      record(m, [...detailKeys, 'milestoneId', 'name']) && typeof m.milestoneId === 'string'
      && publicText(m.name) && validDetails(m))
    && Array.isArray(project.updates) && project.updates.length <= 10
    && project.updates.every((u: unknown) => validUpdate(u) && u.projectId === project.projectId);
}

function validFeed(data: unknown): data is PublicProgressUpdates {
  return record(data, ['generatedAt', 'today', 'refreshSeconds', 'pinned', 'projects'])
    && timestamp(data.generatedAt) && dateOnly(data.today) && data.refreshSeconds === REFRESH_SECONDS
    && Array.isArray(data.pinned) && data.pinned.length <= PIN_LIMIT
    && data.pinned.every((u: unknown) => validUpdate(u) && u.isPinned)
    && Array.isArray(data.projects) && data.projects.length <= 50 && data.projects.every(validProject);
}

export function validatePublicUpdates(data: unknown): PublicProgressUpdates {
  if (!validFeed(data)) throw new Error('Invalid public update response.');
  return data;
}

// The admin list is capped at the latest 100 snapshots. Older pins must
// remain reachable, even after they drop out of that list.
export function includeOlderPins(recent: PublicProgressUpdate[], pinned: PublicProgressUpdate[]) {
  const ids = new Set(recent.map((update) => update.id));
  return [...pinned.filter((update) => !ids.has(update.id)), ...recent];
}

export function watchPublicUpdates(refresh: () => void, cancel: () => void) {
  let timer: number | undefined;
  function resume() {
    window.clearInterval(timer);
    if (document.visibilityState !== 'visible') {
      cancel();
      return;
    }
    refresh();
    timer = window.setInterval(refresh, REFRESH_SECONDS * 1000);
  }
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('focus', resume);
  resume();
  return () => {
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', resume);
    window.removeEventListener('focus', resume);
    cancel();
  };
}
