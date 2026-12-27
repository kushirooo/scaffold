import {
  toMilestoneShare,
  toProgressUpdate,
  toPublicMilestone,
  toPublicProgressUpdate,
  toPublicProgressUpdates,
  toPublicProject,
  toShareReview,
  type ShareRow,
  type UpdateRow,
} from './stakeholder.mapper.js';
import type { MilestoneView } from './stakeholder-view.service.js';

const VIEW: MilestoneView = {
  name: 'Foundation works',
  targetDate: '2027-01-14',
  completionPercent: 62,
  band: 50,
  isCompleted: false,
  status: 'AT_RISK',
  resolvedNextAction: 'Pour the slab',
  responsibleName: 'Hakim Worker',
};

const AT = new Date('2027-01-04T02:10:00.000Z');

const SHARE: ShareRow = {
  milestoneId: 'm1',
  projectId: 'p1',
  status: 'APPROVED',
  nextAction: null,
  responsibleId: null,
  requestedByName: 'Nur Aisyah',
  requestedAt: AT,
  decidedByName: null,
  decidedAt: null,
  rejectionReason: null,
  lastStatus: 'AT_RISK',
  lastBand: 50,
  updatedAt: AT,
  milestone: { name: 'Foundation works', targetDate: new Date('2027-01-14') },
  project: {
    name: 'Taman Ilmu',
    ownerId: 'u1',
    isArchived: false,
    owner: { fullName: 'Nur Aisyah' },
  },
};

const UPDATE: UpdateRow = {
  id: 'u1',
  projectId: 'p1',
  milestoneId: 'm1',
  kind: 'SHARED',
  milestoneName: 'Foundation works',
  status: 'AT_RISK',
  completionPercent: 62,
  targetDate: new Date('2027-01-14'),
  nextAction: 'Pour the slab',
  responsibleName: 'Hakim Worker',
  summary: 'x',
  pinnedAt: AT,
  pinnedByName: 'Farid Admin',
  createdAt: AT,
  project: { name: 'Taman Ilmu' },
};

const keys = (value: object): string[] => Object.keys(value).sort();

describe('stakeholder mappers (contract 5, P2 and P9)', () => {
  it('maps a public update to exactly the section 5 keys', () => {
    expect(keys(toPublicProgressUpdate(UPDATE))).toEqual(
      [
        'id',
        'projectId',
        'projectName',
        'milestoneName',
        'kind',
        'status',
        'completionPercent',
        'targetDate',
        'nextAction',
        'responsibleName',
        'summary',
        'isPinned',
        'publishedAt',
      ].sort(),
    );
  });

  it('keeps the milestone id and the pin fields out of the public update', () => {
    const publicUpdate = toPublicProgressUpdate({
      ...UPDATE,
      // Extra database columns must never appear.
      ...({ pinnedBy: 'secret-user-id' } as object),
    });
    expect(publicUpdate).not.toHaveProperty('milestoneId');
    expect(publicUpdate).not.toHaveProperty('pinnedAt');
    expect(publicUpdate).not.toHaveProperty('pinnedBy');
    expect(publicUpdate).not.toHaveProperty('pinnedByName');
    expect(publicUpdate.isPinned).toBe(true);
  });

  it('maps a public milestone to exactly the section 5 keys', () => {
    expect(keys(toPublicMilestone('m1', VIEW))).toEqual(
      [
        'milestoneId',
        'name',
        'targetDate',
        'completionPercent',
        'status',
        'nextAction',
        'responsibleName',
      ].sort(),
    );
  });

  it('maps a public project and the page to exactly the section 5 keys', () => {
    const project = toPublicProject({
      projectId: 'p1',
      name: 'Taman Ilmu',
      health: 'YELLOW',
      milestones: [],
      updates: [],
    });
    expect(keys(project)).toEqual(
      ['projectId', 'name', 'health', 'milestones', 'updates'].sort(),
    );
    const page = toPublicProgressUpdates({
      generatedAt: AT,
      today: '2027-01-10',
      refreshSeconds: 300,
      pinned: [],
      projects: [project],
    });
    expect(keys(page)).toEqual(
      ['generatedAt', 'today', 'refreshSeconds', 'pinned', 'projects'].sort(),
    );
  });

  it('maps the Admin update with the pin fields and milestone id', () => {
    const update = toProgressUpdate(UPDATE);
    expect(keys(update)).toEqual(
      [
        'id',
        'projectId',
        'milestoneId',
        'projectName',
        'milestoneName',
        'kind',
        'status',
        'completionPercent',
        'targetDate',
        'nextAction',
        'responsibleName',
        'summary',
        'isPinned',
        'pinnedAt',
        'pinnedByName',
        'publishedAt',
      ].sort(),
    );
    expect(update.targetDate).toBe('2027-01-14');
    expect(update.pinnedByName).toBe('Farid Admin');
  });

  it('maps the share and the review without internal columns', () => {
    const share = toMilestoneShare(SHARE, VIEW);
    expect(keys(share)).toEqual(
      [
        'milestoneId',
        'projectId',
        'milestoneName',
        'targetDate',
        'status',
        'nextAction',
        'resolvedNextAction',
        'responsibleId',
        'responsibleName',
        'publicStatus',
        'completionPercent',
        'rejectionReason',
        'requestedByName',
        'requestedAt',
        'decidedByName',
        'decidedAt',
        'updatedAt',
      ].sort(),
    );
    expect(keys(toShareReview(SHARE, VIEW))).toEqual(
      [...keys(share), 'projectName', 'ownerName'].sort(),
    );
  });
});
