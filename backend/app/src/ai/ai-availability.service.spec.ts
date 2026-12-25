import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ScriptedAiClient } from '../../test/support/scripted-ai-client.js';
import { AiAvailabilityService } from './ai-availability.service.js';
import { AiProviderError } from './ai-client.js';
import type { AiUsageService } from './ai-usage.service.js';

function setup(jobs = false) {
  const usage = { isOverDailyLimit: vi.fn().mockResolvedValue(false) };
  const config = new ConfigService({
    AI_JOBS_ENABLED: jobs,
    DEEPSEEK_API_KEY: jobs ? 'test-only' : '',
    DEEPSEEK_BASE_URL: 'https://provider.invalid/',
  });
  const availability = new AiAvailabilityService(
    new ScriptedAiClient(),
    config,
    usage as unknown as AiUsageService,
  );
  return { usage, availability };
}

describe('AI availability', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn());
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('reports an outage after both attempts and clears it on success or after ten minutes', async () => {
    const { availability } = setup();
    availability.onModuleInit();
    expect(fetch).not.toHaveBeenCalled();
    const first = availability.failed(
      new AiProviderError('timeout', 'timeout', { retryable: true }),
      false,
    );
    expect((await availability.status(true)).state).toBe('ON');
    const error = new AiProviderError('http', 'busy', {
      retryable: true,
      status: 503,
    });
    availability.failed(error, first);
    expect((await availability.status(true)).reason).toBe('PROVIDER_DOWN');
    vi.advanceTimersByTime(600_000);
    expect((await availability.status(true)).state).toBe('ON');
    availability.failed(error, true);
    availability.succeeded();
    expect((await availability.status(true)).state).toBe('ON');
  });

  it('prioritizes account problems, then daily limit, then transient failure', async () => {
    const { availability, usage } = setup();
    availability.failed(
      new AiProviderError('network', 'offline', { retryable: true }),
      true,
    );
    usage.isOverDailyLimit.mockResolvedValue(true);
    expect((await availability.status(true)).reason).toBe('DAILY_LIMIT');
    availability.failed(
      new AiProviderError('http', 'empty', { retryable: false, status: 402 }),
      false,
    );
    availability.failed(
      new AiProviderError('invalid', 'invalid', { retryable: false }),
      false,
    );
    expect((await availability.status(true)).reason).toBe('NO_CREDIT');
    availability.succeeded();
    expect((await availability.status(true)).reason).toBe('DAILY_LIMIT');
    usage.isOverDailyLimit.mockResolvedValue(false);
    expect((await availability.status(true)).state).toBe('ON');
  });

  it('checks balance at startup and every five minutes, recovers from a top-up and stops on shutdown', async () => {
    const { availability } = setup(true);
    vi.mocked(fetch)
      .mockResolvedValueOnce(Response.json({ is_available: false }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json({ is_available: true }));
    availability.onModuleInit();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetch).toHaveBeenCalledWith(
      'https://provider.invalid/user/balance',
      expect.objectContaining({ redirect: 'error' }),
    );
    expect((await availability.status(true)).reason).toBe('NO_CREDIT');
    await vi.advanceTimersByTimeAsync(300_000);
    expect((await availability.status(true)).reason).toBe('NO_CREDIT');
    await vi.advanceTimersByTimeAsync(300_000);
    expect((await availability.status(true)).state).toBe('ON');
    availability.onModuleDestroy();
    await vi.advanceTimersByTimeAsync(300_000);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('writes one log line on each change of state, never the key or balance', async () => {
    const { availability, usage } = setup(true);
    const log = vi.mocked(Logger.prototype.log);
    vi.mocked(fetch).mockResolvedValueOnce(
      Response.json({
        is_available: false,
        balance_infos: [{ total: '9.99' }],
      }),
    );
    availability.onModuleInit();
    await vi.advanceTimersByTimeAsync(0);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenLastCalledWith({
      event: 'ai_state_changed',
      state: 'UNAVAILABLE',
      reason: 'NO_CREDIT',
    });
    await availability.status(true);
    await availability.status(false);
    expect(log).toHaveBeenCalledTimes(1);
    availability.succeeded();
    expect(log).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenLastCalledWith({
      event: 'ai_state_changed',
      state: 'ON',
      reason: null,
    });
    availability.succeeded();
    expect(log).toHaveBeenCalledTimes(2);
    usage.isOverDailyLimit.mockResolvedValue(true);
    await availability.status(false);
    expect(log).toHaveBeenLastCalledWith({
      event: 'ai_state_changed',
      state: 'UNAVAILABLE',
      reason: 'DAILY_LIMIT',
    });
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/test-only|9\.99/);
    availability.onModuleDestroy();
  });

  it('does not log a stale daily limit after a top-up', async () => {
    const { availability, usage } = setup(true);
    const log = vi.mocked(Logger.prototype.log);
    usage.isOverDailyLimit.mockResolvedValue(true);
    vi.mocked(fetch)
      .mockResolvedValueOnce(Response.json({ is_available: false }))
      .mockResolvedValueOnce(Response.json({ is_available: true }));
    availability.onModuleInit();
    await vi.advanceTimersByTimeAsync(0);
    expect(log).toHaveBeenLastCalledWith(
      expect.objectContaining({ state: 'UNAVAILABLE', reason: 'NO_CREDIT' }),
    );
    // The limit clears at midnight while the account problem is active.
    usage.isOverDailyLimit.mockResolvedValue(false);
    await availability.status(true);
    log.mockClear();
    // The top-up check passes: ON, with no DAILY_LIMIT line in between.
    await vi.advanceTimersByTimeAsync(300_000);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith({
      event: 'ai_state_changed',
      state: 'ON',
      reason: null,
    });
    // A successful call also clears a known daily limit.
    usage.isOverDailyLimit.mockResolvedValue(true);
    await availability.status(false);
    availability.succeeded();
    expect(log).toHaveBeenLastCalledWith({
      event: 'ai_state_changed',
      state: 'ON',
      reason: null,
    });
    availability.onModuleDestroy();
  });
});
