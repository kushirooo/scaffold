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
  });
  afterEach(() => {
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
});
