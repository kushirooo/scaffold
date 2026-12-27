import { EmailSendError } from '../email/email-sender.js';
import {
  BACKOFF_MINUTES,
  LAST_ERROR_LIMIT,
  classifySendFailure,
  failureOutcome,
  lastErrorOf,
} from './email-delivery-rules.js';

function sendError(
  statusCode?: number,
  stage?: 'token' | 'send',
  providerMessage?: string,
): EmailSendError {
  return new EmailSendError('Gmail rejected the message', 'gmail-api', {
    statusCode,
    stage,
    providerMessage,
  });
}

const NOW = new Date('2027-01-10T01:00:00.000Z');

describe('classifySendFailure (contract 4.10, v1.1)', () => {
  it.each([400, 404, 410, 413, 422])('fails %i at once', (status) => {
    expect(classifySendFailure(sendError(status))).toBe('permanent');
  });

  it.each([401, 403, 408, 429, 500, 502, 503, 504])('retries %i', (status) => {
    expect(classifySendFailure(sendError(status))).toBe('retry');
  });

  it('retries an error with no status (a network or SMTP failure)', () => {
    expect(classifySendFailure(sendError(undefined))).toBe('retry');
    expect(classifySendFailure(new Error('socket hang up'))).toBe('retry');
    expect(classifySendFailure('boom')).toBe('retry');
  });

  it('tells an OAuth token failure apart, even with a 4xx status', () => {
    expect(classifySendFailure(sendError(400, 'token'))).toBe('token');
    expect(classifySendFailure(sendError(401, 'token'))).toBe('token');
    expect(classifySendFailure(sendError(undefined, 'token'))).toBe('token');
  });
});

describe('failureOutcome', () => {
  it('waits 1, 5, 30 and 120 minutes after attempts 1 to 4', () => {
    expect(BACKOFF_MINUTES).toEqual([1, 5, 30, 120]);
    const waits = [0, 1, 2, 3].map((previous) => {
      const outcome = failureOutcome(sendError(503), previous, NOW);
      if (outcome.status !== 'QUEUED') {
        throw new Error('expected a retry');
      }
      expect(outcome.attempts).toBe(previous + 1);
      return (outcome.nextAttemptAt.getTime() - NOW.getTime()) / 60_000;
    });
    expect(waits).toEqual([1, 5, 30, 120]);
  });

  it('fails the row on the 5th attempt', () => {
    expect(failureOutcome(sendError(503), 4, NOW)).toEqual({
      status: 'FAILED',
      attempts: 5,
      stopBatch: false,
    });
  });

  it('fails a permanent error on the first attempt', () => {
    expect(failureOutcome(sendError(422), 0, NOW)).toEqual({
      status: 'FAILED',
      attempts: 1,
      stopBatch: false,
    });
  });

  it('never counts a token failure: same attempts, 15 minutes, stop the batch', () => {
    for (const previous of [0, 3, 4]) {
      expect(failureOutcome(sendError(400, 'token'), previous, NOW)).toEqual({
        status: 'QUEUED',
        attempts: previous,
        nextAttemptAt: new Date(NOW.getTime() + 15 * 60_000),
        stopBatch: true,
      });
    }
  });
});

describe('lastErrorOf', () => {
  it('is `<error name>: <provider message>`', () => {
    expect(lastErrorOf(sendError(503, 'send', 'Gmail API returned 503'))).toBe(
      'EmailSendError: Gmail API returned 503',
    );
  });

  it('falls back to the generic message and to the error name', () => {
    expect(lastErrorOf(sendError(503))).toBe(
      'EmailSendError: Gmail rejected the message',
    );
    expect(lastErrorOf(new Error(''))).toBe('Error');
    expect(lastErrorOf('boom')).toBe('Error');
  });

  it('cuts the text to 300 characters', () => {
    const text = lastErrorOf(sendError(503, 'send', 'x'.repeat(1000)));
    expect(Array.from(text)).toHaveLength(LAST_ERROR_LIMIT);
    expect(text.startsWith('EmailSendError: xxx')).toBe(true);
  });

  it('keeps addresses and bearer tokens out', () => {
    const text = lastErrorOf(
      sendError(
        400,
        'send',
        'Invalid To header hakim@rafconsult.test Bearer ya29.secret',
      ),
    );
    expect(text).not.toContain('hakim@');
    expect(text).not.toContain('ya29');
    expect(text).toContain('[address]');
  });
});
