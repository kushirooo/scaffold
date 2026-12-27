import {
  compareProjectsForPublic,
  completionBand,
  decidePublish,
  defaultNextAction,
  publicMilestoneStatus,
  publicProjectColour,
  statusColour,
  updateSummary,
} from './stakeholder.rules.js';

const TODAY = '2027-01-10';

describe('publicMilestoneStatus (contract 4.1)', () => {
  it.each([
    ['completed wins even when late', '2027-01-01', true, 'COMPLETED'],
    ['yesterday is overdue', '2027-01-09', false, 'OVERDUE'],
    ['today is at risk', '2027-01-10', false, 'AT_RISK'],
    ['today + 3 is at risk', '2027-01-13', false, 'AT_RISK'],
    ['today + 4 is on track', '2027-01-14', false, 'ON_TRACK'],
    ['far away is on track', '2027-06-01', false, 'ON_TRACK'],
  ] as const)('%s', (_label, targetDate, isCompleted, expected) => {
    expect(publicMilestoneStatus(targetDate, isCompleted, TODAY)).toBe(
      expected,
    );
  });

  it('is not completed without tasks (no tasks, due soon)', () => {
    // `isCompleted` is false for a milestone with no live tasks (Sprint 2).
    expect(publicMilestoneStatus('2027-01-12', false, TODAY)).toBe('AT_RISK');
  });
});

describe('colours (contract 4.1, 4.2)', () => {
  it('maps a status to its colour', () => {
    expect(statusColour('OVERDUE')).toBe('RED');
    expect(statusColour('AT_RISK')).toBe('YELLOW');
    expect(statusColour('ON_TRACK')).toBe('GREEN');
    expect(statusColour('COMPLETED')).toBe('GREEN');
  });

  it('takes the worst colour of the milestones', () => {
    expect(publicProjectColour(['ON_TRACK', 'COMPLETED'])).toBe('GREEN');
    expect(publicProjectColour(['ON_TRACK', 'AT_RISK'])).toBe('YELLOW');
    expect(publicProjectColour(['AT_RISK', 'OVERDUE', 'COMPLETED'])).toBe(
      'RED',
    );
    expect(publicProjectColour([])).toBe('GREEN');
  });

  it('orders projects RED, YELLOW, GREEN, then name, then id', () => {
    const projects = [
      { id: '3', name: 'B', health: 'GREEN' as const },
      { id: '2', name: 'Z', health: 'RED' as const },
      { id: '1', name: 'A', health: 'GREEN' as const },
      { id: '4', name: 'M', health: 'YELLOW' as const },
      { id: '0', name: 'A', health: 'GREEN' as const },
    ];
    expect(
      [...projects].sort(compareProjectsForPublic).map((p) => p.id),
    ).toEqual(['2', '4', '0', '1', '3']);
  });
});

describe('completionBand', () => {
  it.each([
    [0, 0],
    [24, 0],
    [25, 25],
    [49, 25],
    [50, 50],
    [74, 50],
    [75, 75],
    [99, 75],
    [100, 100],
  ])('%i%% is band %i', (percent, band) => {
    expect(completionBand(percent)).toBe(band);
  });
});

describe('decidePublish (contract 4.3)', () => {
  const snapshot = { lastStatus: 'ON_TRACK', lastBand: 25 } as const;

  it('publishes STATUS_CHANGED when the status differs, whatever the band', () => {
    expect(decidePublish(snapshot, { status: 'AT_RISK', band: 25 })).toEqual({
      kind: 'STATUS_CHANGED',
      next: { lastStatus: 'AT_RISK', lastBand: 25 },
      snapshotChanged: true,
    });
    expect(
      decidePublish(snapshot, { status: 'COMPLETED', band: 100 }).kind,
    ).toBe('STATUS_CHANGED');
    expect(
      decidePublish(snapshot, { status: 'OVERDUE', band: 0 }).next,
    ).toEqual({ lastStatus: 'OVERDUE', lastBand: 0 });
  });

  it('publishes PROGRESS when the band is higher', () => {
    expect(decidePublish(snapshot, { status: 'ON_TRACK', band: 50 })).toEqual({
      kind: 'PROGRESS',
      next: { lastStatus: 'ON_TRACK', lastBand: 50 },
      snapshotChanged: true,
    });
  });

  it('publishes nothing but stores a lower band, so a later rise publishes again', () => {
    const lower = decidePublish(snapshot, { status: 'ON_TRACK', band: 0 });
    expect(lower).toEqual({
      kind: null,
      next: { lastStatus: 'ON_TRACK', lastBand: 0 },
      snapshotChanged: true,
    });
    expect(
      decidePublish(lower.next, { status: 'ON_TRACK', band: 25 }).kind,
    ).toBe('PROGRESS');
  });

  it('publishes nothing and changes nothing when nothing changed', () => {
    expect(decidePublish(snapshot, { status: 'ON_TRACK', band: 25 })).toEqual({
      kind: null,
      next: { lastStatus: 'ON_TRACK', lastBand: 25 },
      snapshotChanged: false,
    });
  });

  it('only stores a snapshot when the share has none', () => {
    const decision = decidePublish(
      { lastStatus: null, lastBand: null },
      { status: 'AT_RISK', band: 50 },
    );
    expect(decision.kind).toBeNull();
    expect(decision.snapshotChanged).toBe(true);
  });
});

describe('defaultNextAction (contract 4.4, 17.3)', () => {
  it('says the milestone is complete', () => {
    expect(
      defaultNextAction({
        isCompleted: true,
        totalTasks: 3,
        completedTasks: 3,
        targetDate: '2027-01-14',
      }),
    ).toBe('Milestone complete.');
  });

  it('says work has not started when there are no tasks', () => {
    expect(
      defaultNextAction({
        isCompleted: false,
        totalTasks: 0,
        completedTasks: 0,
        targetDate: '2027-01-14',
      }),
    ).toBe('Work on this milestone has not started yet.');
  });

  it('counts the remaining tasks: 1 task, 2 tasks', () => {
    expect(
      defaultNextAction({
        isCompleted: false,
        totalTasks: 3,
        completedTasks: 2,
        targetDate: '2027-01-14',
      }),
    ).toBe('Finish the remaining 1 task by 14 Jan 2027.');
    expect(
      defaultNextAction({
        isCompleted: false,
        totalTasks: 4,
        completedTasks: 2,
        targetDate: '2027-01-14',
      }),
    ).toBe('Finish the remaining 2 tasks by 14 Jan 2027.');
  });
});

describe('updateSummary (contract 17.3)', () => {
  const facts = {
    milestoneName: 'Foundation works',
    status: 'AT_RISK' as const,
    completionPercent: 62,
    targetDate: '2027-01-14',
    nextAction: 'Pour the slab for Block A',
    responsibleName: 'Hakim Worker',
  };

  it('writes the SHARED sentence', () => {
    expect(updateSummary('SHARED', facts)).toBe(
      'Foundation works is now on the public page: 62% complete, at risk, due 14 Jan 2027.',
    );
    expect(
      updateSummary('SHARED', {
        ...facts,
        status: 'COMPLETED',
        completionPercent: 100,
      }),
    ).toBe(
      'Foundation works is now on the public page: 100% complete, complete, due 14 Jan 2027.',
    );
  });

  it('writes the STATUS_CHANGED sentences', () => {
    expect(updateSummary('STATUS_CHANGED', facts)).toBe(
      'Foundation works is now at risk: 62% complete, due 14 Jan 2027.',
    );
    expect(
      updateSummary('STATUS_CHANGED', { ...facts, status: 'OVERDUE' }),
    ).toBe('Foundation works is now overdue: 62% complete, due 14 Jan 2027.');
    expect(
      updateSummary('STATUS_CHANGED', { ...facts, status: 'ON_TRACK' }),
    ).toBe('Foundation works is now on track: 62% complete, due 14 Jan 2027.');
    expect(
      updateSummary('STATUS_CHANGED', { ...facts, status: 'COMPLETED' }),
    ).toBe('Foundation works is complete.');
  });

  it('writes the PROGRESS and DETAILS_CHANGED sentences', () => {
    expect(updateSummary('PROGRESS', facts)).toBe(
      'Foundation works is now 62% complete.',
    );
    expect(updateSummary('DETAILS_CHANGED', facts)).toBe(
      'Next step for Foundation works: Pour the slab for Block A. Responsible: Hakim Worker.',
    );
    expect(
      updateSummary('DETAILS_CHANGED', {
        ...facts,
        nextAction: 'Milestone complete.',
      }),
    ).toBe(
      'Next step for Foundation works: Milestone complete. Responsible: Hakim Worker.',
    );
  });
});
