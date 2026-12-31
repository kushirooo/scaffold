import { HttpException } from '@nestjs/common';
import { STATUS_CODES } from 'node:http';

export interface ErrorBody {
  statusCode: number;
  error: string;
  message: string | string[];
  code: string;
  /** Extra fields from a custom exception body (for example `stage`). */
  [key: string]: unknown;
}

/** Contract messages that carry a specific error code. */
const MESSAGE_CODES: ReadonlyMap<string, string> = new Map([
  ['Missing or invalid CSRF header', 'CSRF_MISSING'],
  ['Enter a valid due date.', 'INVALID_DUE_DATE'],
  ['Enter a valid target date.', 'INVALID_TARGET_DATE'],
  ['Select a valid priority.', 'INVALID_PRIORITY'],
  ['Select a valid status.', 'INVALID_STATUS'],
  [
    'The assignee must be an active worker in this project.',
    'ASSIGNEE_NOT_IN_PROJECT',
  ],
  [
    'The milestone must be in the same project as the task.',
    'MILESTONE_WRONG_PROJECT',
  ],
  ['Due date cannot be in the past.', 'DUE_DATE_IN_PAST'],
  ['A completed task cannot be edited.', 'TASK_COMPLETED'],
  [
    'Only the assigned person can change the status of this task.',
    'NOT_ASSIGNEE',
  ],
  [
    'Task status can only move from Pending to In Progress to Completed.',
    'INVALID_STATUS_TRANSITION',
  ],
  ['The delay must be for a task or a milestone.', 'INVALID_TARGET_TYPE'],
  ['Select a valid delay category.', 'INVALID_CATEGORY'],
  ['The explanation must be 500 characters or fewer.', 'EXPLANATION_TOO_LONG'],
  ['Select a target type to filter by target.', 'TARGET_TYPE_REQUIRED'],
  [
    'The selected task or milestone is not in this project.',
    'TARGET_NOT_IN_PROJECT',
  ],
  ['Choose a file to upload.', 'FILE_REQUIRED'],
  ['Upload a JPEG, PNG, WebP or PDF file.', 'INVALID_FILE_TYPE'],
  ['Upload a JPEG, PNG or WebP image.', 'INVALID_FILE_TYPE'],
  ['The file must be 5 MB or smaller.', 'FILE_TOO_LARGE'],
  ['The identifier is not valid.', 'INVALID_ID'],
  ['The item was not found.', 'NOT_FOUND'],
  ['You do not have permission to do this.', 'FORBIDDEN_ROLE'],
  ['Too many AI requests. Try again later.', 'AI_RATE_LIMITED'],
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
  ['Questions must be 1,000 characters or fewer.', 'QUESTION_TOO_LONG'],
  ['Select a valid policy category.', 'INVALID_POLICY_CATEGORY'],
  ['A policy can have at most 10 images.', 'TOO_MANY_IMAGES'],
  ['This answer has already been sent to an admin.', 'ALREADY_ESCALATED'],
  ['This question already has a reply.', 'ESCALATION_CLOSED'],
  ['Too many requests. Try again in a minute.', 'RATE_LIMITED'],
  ['Select a valid category.', 'INVALID_GALLERY_CATEGORY'],
  ['Select a valid filter.', 'INVALID_GALLERY_FILTER'],
  ["Choose one of this listing's images as the cover.", 'INVALID_COVER_IMAGE'],
  ['Enter a reason.', 'REASON_REQUIRED'],
  ['Enter a valid date that is not in the future.', 'INVALID_IMPACT_DATE'],
  ['Enter a whole number from 0 to 10,000,000.', 'INVALID_IMPACT_NUMBER'],
  ['Enter an amount from 0 to 999,999,999,999.99 with at most 2 decimal places.', 'INVALID_AMOUNT'],
]);

function defaultMessage(status: number): string {
  switch (status) {
    case 400:
      return 'Request failed.';
    case 401:
      return 'Authentication required';
    case 403:
      return 'You do not have permission to do this.';
    case 404:
      return 'The item was not found.';
    case 409:
      return 'Request conflicts with the current state.';
    default:
      return 'Something went wrong. Try again.';
  }
}

function defaultCode(status: number): string {
  switch (status) {
    case 400:
      return 'BAD_REQUEST';
    case 401:
      return 'UNAUTHENTICATED';
    case 403:
      return 'FORBIDDEN_ROLE';
    case 404:
      return 'NOT_FOUND';
    case 409:
      return 'CONFLICT';
    default:
      return 'INTERNAL_ERROR';
  }
}

function readStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const strings = value.filter(
    (item): item is string => typeof item === 'string',
  );
  return strings.length > 0 ? strings : undefined;
}

interface NormaliseOptions {
  /** Keep only the first validation message. */
  flatten: boolean;
}

/**
 * Build one response body for every exception. `flatten` is false for the
 * global envelope filter (legacy routes keep their message arrays and the
 * frontend keeps their `details`) and true for the Sprint 2 routes (one
 * message, as the Sprint 2 contract requires).
 */
export function buildErrorBody(
  exception: unknown,
  options: NormaliseOptions,
): ErrorBody {
  let statusCode = 500;
  let messages: string[] | undefined;
  let wasArray = false;
  let explicitCode: string | undefined;
  const extras: Record<string, unknown> = {};

  if (exception instanceof HttpException) {
    statusCode = exception.getStatus();
    const response = exception.getResponse();

    if (typeof response === 'string') {
      messages = [response];
    } else if (Array.isArray(response)) {
      wasArray = true;
      messages = readStringArray(response);
    } else if (response !== null && typeof response === 'object') {
      const record = response as Record<string, unknown>;
      const normalisedKeys = new Set([
        'statusCode',
        'error',
        'message',
        'code',
      ]);
      for (const [key, value] of Object.entries(record)) {
        if (!normalisedKeys.has(key)) {
          extras[key] = value;
        }
      }

      if (Array.isArray(record.message)) {
        wasArray = true;
        messages = readStringArray(record.message);
      } else if (typeof record.message === 'string') {
        messages = [record.message];
      } else if (typeof record.error === 'string') {
        messages = [record.error];
      }

      if (typeof record.code === 'string' && record.code.trim()) {
        explicitCode = record.code;
      }
    }
  }

  if (!messages || messages.length === 0) {
    messages = [defaultMessage(statusCode)];
    wasArray = false;
  }

  const first = messages[0] ?? defaultMessage(statusCode);
  const mappedCode = MESSAGE_CODES.get(first);
  const code =
    explicitCode ??
    mappedCode ??
    (wasArray ? 'VALIDATION_FAILED' : defaultCode(statusCode));

  const message: string | string[] = options.flatten
    ? first
    : wasArray
      ? messages
      : first;

  return {
    ...extras,
    statusCode,
    error: STATUS_CODES[statusCode] ?? 'Error',
    message,
    code,
  };
}
