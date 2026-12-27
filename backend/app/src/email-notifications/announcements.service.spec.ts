import { HttpException } from '@nestjs/common';
import { parseAnnouncementRoles } from './announcements.service.js';

function codeOf(run: () => unknown): string | undefined {
  try {
    run();
  } catch (error) {
    if (error instanceof HttpException) {
      const body = error.getResponse() as { code?: string };
      return body.code;
    }
  }
  return undefined;
}

describe('parseAnnouncementRoles (contract 14.5)', () => {
  it('defaults to all four roles', () => {
    expect(parseAnnouncementRoles(undefined)).toEqual([
      'ADMIN',
      'PROJECT_MANAGER',
      'WORKER',
      'VIEWER',
    ]);
  });

  it('keeps a list of different roles in the order sent', () => {
    expect(parseAnnouncementRoles(['WORKER', 'PROJECT_MANAGER'])).toEqual([
      'WORKER',
      'PROJECT_MANAGER',
    ]);
  });

  it.each([
    ['an empty list', []],
    ['a repeated role', ['WORKER', 'WORKER']],
    ['an unknown role', ['WORKER', 'CEO']],
    ['a lower-case role', ['worker']],
    ['a string', 'WORKER'],
    ['null', null],
    ['a number in the list', [1]],
    ['an object', { 0: 'WORKER' }],
  ])('refuses %s with INVALID_ROLE', (_name, value) => {
    expect(codeOf(() => parseAnnouncementRoles(value))).toBe('INVALID_ROLE');
  });
});
