import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { buildErrorBody } from './error-body.js';

describe('buildErrorBody', () => {
  it('keeps the legacy validation array by default', () => {
    const body = buildErrorBody(
      new BadRequestException(['Title is required.', 'Title is too long.']),
      { flatten: false },
    );

    expect(body.statusCode).toBe(400);
    expect(body.error).toBe('Bad Request');
    expect(body.message).toEqual(['Title is required.', 'Title is too long.']);
    expect(body.code).toBe('VALIDATION_FAILED');
  });

  it('flattens to the first message for Sprint 2 routes', () => {
    const body = buildErrorBody(
      new BadRequestException(['Title is required.', 'Title is too long.']),
      { flatten: true },
    );

    expect(body.message).toBe('Title is required.');
    expect(body.code).toBe('VALIDATION_FAILED');
  });

  it('maps a contract message to its code', () => {
    const body = buildErrorBody(
      new BadRequestException(['Enter a valid due date.']),
      { flatten: true },
    );

    expect(body.message).toBe('Enter a valid due date.');
    expect(body.code).toBe('INVALID_DUE_DATE');
  });

  it('maps the milestone target date message to INVALID_TARGET_DATE', () => {
    const body = buildErrorBody(
      new BadRequestException(['Enter a valid target date.']),
      { flatten: true },
    );

    expect(body.message).toBe('Enter a valid target date.');
    expect(body.code).toBe('INVALID_TARGET_DATE');
  });

  it('keeps an explicit code and message', () => {
    const body = buildErrorBody(
      new HttpException(
        {
          code: 'DUE_DATE_IN_PAST',
          message: 'Due date cannot be in the past.',
        },
        400,
      ),
      { flatten: true },
    );

    expect(body).toMatchObject({
      statusCode: 400,
      error: 'Bad Request',
      code: 'DUE_DATE_IN_PAST',
      message: 'Due date cannot be in the past.',
    });
  });

  it('maps the CSRF guard message to CSRF_MISSING', () => {
    const body = buildErrorBody(
      new ForbiddenException('Missing or invalid CSRF header'),
      { flatten: false },
    );

    expect(body).toMatchObject({
      statusCode: 403,
      error: 'Forbidden',
      code: 'CSRF_MISSING',
      message: 'Missing or invalid CSRF header',
    });
  });

  it('keeps a legacy not-found message and code', () => {
    const body = buildErrorBody(
      new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'User not found.',
      }),
      { flatten: false },
    );

    expect(body).toMatchObject({
      statusCode: 404,
      error: 'Not Found',
      code: 'USER_NOT_FOUND',
      message: 'User not found.',
    });
  });

  it('returns a generic 500 body for an unknown error', () => {
    const body = buildErrorBody(new Error('boom'), { flatten: false });

    expect(body).toMatchObject({
      statusCode: 500,
      error: 'Internal Server Error',
      code: 'INTERNAL_ERROR',
      message: 'Something went wrong. Try again.',
    });
  });
});

describe('buildErrorBody delay codes', () => {
  it.each([
    ['The delay must be for a task or a milestone.', 'INVALID_TARGET_TYPE'],
    ['Select a valid delay category.', 'INVALID_CATEGORY'],
    [
      'The explanation must be 500 characters or fewer.',
      'EXPLANATION_TOO_LONG',
    ],
    ['Select a target type to filter by target.', 'TARGET_TYPE_REQUIRED'],
    [
      'The selected task or milestone is not in this project.',
      'TARGET_NOT_IN_PROJECT',
    ],
  ])('maps "%s" to %s', (message, code) => {
    const body = buildErrorBody(new BadRequestException([message]), {
      flatten: true,
    });
    expect(body.code).toBe(code);
    expect(body.message).toBe(message);
  });
});

describe('buildErrorBody AI codes', () => {
  it('maps the AI rate-limit message to AI_RATE_LIMITED', () => {
    const body = buildErrorBody(
      new HttpException('Too many AI requests. Try again later.', 429),
      { flatten: true },
    );

    expect(body).toMatchObject({
      statusCode: 429,
      error: 'Too Many Requests',
      code: 'AI_RATE_LIMITED',
      message: 'Too many AI requests. Try again later.',
    });
  });
});

describe('buildErrorBody upload codes', () => {
  it.each([
    ['Choose a file to upload.', 'FILE_REQUIRED'],
    ['Upload a JPEG, PNG, WebP or PDF file.', 'INVALID_FILE_TYPE'],
    ['Upload a JPEG, PNG or WebP image.', 'INVALID_FILE_TYPE'],
    ['The file must be 5 MB or smaller.', 'FILE_TOO_LARGE'],
  ])('maps "%s" to %s', (message, code) => {
    const body = buildErrorBody(new BadRequestException([message]), {
      flatten: true,
    });
    expect(body.code).toBe(code);
    expect(body.message).toBe(message);
  });
});

describe('buildErrorBody expense codes', () => {
  it.each([
    [
      'Enter an amount greater than 0 with no more than 2 decimal places.',
      'INVALID_AMOUNT',
    ],
    ['Enter a valid expense date.', 'INVALID_EXPENSE_DATE'],
    ['The expense date cannot be in the future.', 'EXPENSE_DATE_IN_FUTURE'],
    ['Select a valid expense category.', 'INVALID_EXPENSE_CATEGORY'],
    ['An approved expense cannot be changed.', 'EXPENSE_LOCKED'],
    ['Enter a reason for rejecting this expense.', 'REJECTION_REASON_REQUIRED'],
    [
      'This expense has already been approved or rejected.',
      'EXPENSE_NOT_PENDING',
    ],
    [
      'This expense changed after you opened it. Reload it and check it again.',
      'EXPENSE_CHANGED',
    ],
  ])('maps "%s" to %s', (message, code) => {
    const body = buildErrorBody(new BadRequestException([message]), {
      flatten: true,
    });
    expect(body.code).toBe(code);
    expect(body.message).toBe(message);
  });

  it.each([
    'Send the updatedAt value you last saw.',
    'The reason must be 500 characters or fewer.',
  ])('leaves "%s" as VALIDATION_FAILED', (message) => {
    const body = buildErrorBody(new BadRequestException([message]), {
      flatten: true,
    });
    expect(body.code).toBe('VALIDATION_FAILED');
  });

  it('leaves the description message as VALIDATION_FAILED', () => {
    const body = buildErrorBody(
      new BadRequestException(['Enter a description of up to 300 characters.']),
      { flatten: true },
    );
    expect(body.code).toBe('VALIDATION_FAILED');
  });
});

describe('buildErrorBody assistant and policy codes', () => {
  it.each([
    ['Questions must be 1,000 characters or fewer.', 'QUESTION_TOO_LONG'],
    ['Select a valid policy category.', 'INVALID_POLICY_CATEGORY'],
    ['A policy can have at most 10 images.', 'TOO_MANY_IMAGES'],
    ['This answer has already been sent to an admin.', 'ALREADY_ESCALATED'],
    ['This question already has a reply.', 'ESCALATION_CLOSED'],
    ['Select a valid status.', 'INVALID_STATUS'],
  ])('maps "%s" to %s', (message, code) => {
    const body = buildErrorBody(new BadRequestException([message]), {
      flatten: true,
    });
    expect(body.code).toBe(code);
    expect(body.message).toBe(message);
  });

  it('leaves the empty-question and empty-update messages as VALIDATION_FAILED', () => {
    for (const message of [
      'Enter a question.',
      'Provide at least one field to update.',
    ]) {
      const body = buildErrorBody(new BadRequestException([message]), {
        flatten: true,
      });
      expect(body.code).toBe('VALIDATION_FAILED');
    }
  });
});

describe('buildErrorBody stakeholder update codes (US13)', () => {
  it.each([
    ['Enter a reason.', 'REASON_REQUIRED'],
    [
      'The responsible person must be a member of this project.',
      'RESPONSIBLE_NOT_MEMBER',
    ],
    [
      'This milestone has already been approved or rejected.',
      'SHARE_NOT_PENDING',
    ],
    [
      'This milestone changed after you opened it. Reload it and check it again.',
      'SHARE_CHANGED',
    ],
    ['You can pin at most 3 updates. Unpin one first.', 'TOO_MANY_PINNED'],
  ])('maps "%s" to %s', (message, code) => {
    const body = buildErrorBody(new BadRequestException([message]), {
      flatten: true,
    });
    expect(body.code).toBe(code);
    expect(body.message).toBe(message);
  });

  it.each([
    'Enter a next action of 200 characters or fewer.',
    'The reason must be 500 characters or fewer.',
  ])('leaves "%s" as VALIDATION_FAILED', (message) => {
    const body = buildErrorBody(new BadRequestException([message]), {
      flatten: true,
    });
    expect(body.code).toBe('VALIDATION_FAILED');
  });
});
