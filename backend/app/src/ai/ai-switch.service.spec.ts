import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ScriptedAiClient } from '../../test/support/scripted-ai-client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { AiAvailabilityService } from './ai-availability.service.js';
import { AiCreditService } from './ai-credit.service.js';
import { AI_SWITCH_REFRESH_MS, AiSwitchService } from './ai-switch.service.js';
import type { AiUsageRecord, AiUsageService } from './ai-usage.service.js';
import { AiService } from './ai.service.js';
import { DisabledAiClient } from './disabled-ai.client.js';
import type { AiClient } from './ai-client.js';

const ADMIN = { id: 'admin-1', fullName: 'Alex Admin' };

function fakePrisma() {
  const aiSettings = {
    findUnique: vi.fn(),
    upsert: vi.fn(),
  };
  return {
    aiSettings,
    prisma: { aiSettings } as unknown as PrismaService,
  };
}

describe('AiSwitchService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('means on when there is no row', async () => {
    const { aiSettings, prisma } = fakePrisma();
    aiSettings.findUnique.mockResolvedValue(null);
    const service = new AiSwitchService(prisma);

    await expect(service.isEnabled()).resolves.toBe(true);
    expect(aiSettings.findUnique).toHaveBeenCalledTimes(1);
  });

  it('reads the database at most every 15 seconds', async () => {
    const { aiSettings, prisma } = fakePrisma();
    aiSettings.findUnique.mockResolvedValue({ enabled: false });
    const service = new AiSwitchService(prisma);

    await expect(service.isEnabled()).resolves.toBe(false);
    vi.advanceTimersByTime(AI_SWITCH_REFRESH_MS - 1);
    await service.isEnabled();
    await service.isEnabled();
    expect(aiSettings.findUnique).toHaveBeenCalledTimes(1);

    aiSettings.findUnique.mockResolvedValue({ enabled: true });
    vi.advanceTimersByTime(1);
    await expect(service.isEnabled()).resolves.toBe(true);
    expect(aiSettings.findUnique).toHaveBeenCalledTimes(2);
  });

  it('shares one read between concurrent callers', async () => {
    const { aiSettings, prisma } = fakePrisma();
    aiSettings.findUnique.mockResolvedValue({ enabled: false });
    const service = new AiSwitchService(prisma);

    const answers = await Promise.all([
      service.isEnabled(),
      service.isEnabled(),
      service.isEnabled(),
    ]);
    expect(answers).toEqual([false, false, false]);
    expect(aiSettings.findUnique).toHaveBeenCalledTimes(1);
  });

  it('keeps the last value when a read fails, and never throws', async () => {
    const { aiSettings, prisma } = fakePrisma();
    aiSettings.findUnique.mockResolvedValueOnce({ enabled: false });
    const service = new AiSwitchService(prisma);
    await expect(service.isEnabled()).resolves.toBe(false);

    aiSettings.findUnique.mockRejectedValue(new Error('db down'));
    vi.advanceTimersByTime(AI_SWITCH_REFRESH_MS);
    await expect(service.isEnabled()).resolves.toBe(false);
    // The failed read is not retried on every call.
    await service.isEnabled();
    expect(aiSettings.findUnique).toHaveBeenCalledTimes(2);
  });

  it('defaults to on when the first read fails', async () => {
    const { aiSettings, prisma } = fakePrisma();
    aiSettings.findUnique.mockRejectedValue(new Error('db down'));
    const service = new AiSwitchService(prisma);

    await expect(service.isEnabled()).resolves.toBe(true);
  });

  it('setEnabled stores the row, updates the cache and logs one line', async () => {
    const { aiSettings, prisma } = fakePrisma();
    const log = vi.spyOn(Logger.prototype, 'log');
    aiSettings.findUnique.mockResolvedValue(null);
    aiSettings.upsert.mockResolvedValue({
      enabled: false,
      updatedByName: ADMIN.fullName,
      updatedAt: new Date('2026-12-25T10:00:00.000Z'),
    });
    const service = new AiSwitchService(prisma);
    await service.isEnabled();

    const state = await service.setEnabled(false, ADMIN);

    expect(state).toEqual({
      enabled: false,
      updatedByName: 'Alex Admin',
      updatedAt: '2026-12-25T10:00:00.000Z',
    });
    expect(aiSettings.upsert).toHaveBeenCalledWith({
      where: { id: 1 },
      create: {
        id: 1,
        enabled: false,
        updatedBy: 'admin-1',
        updatedByName: 'Alex Admin',
      },
      update: {
        enabled: false,
        updatedBy: 'admin-1',
        updatedByName: 'Alex Admin',
      },
    });
    // The cache follows at once, without another read.
    await expect(service.isEnabled()).resolves.toBe(false);
    expect(aiSettings.findUnique).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith({
      event: 'ai_switch_changed',
      enabled: false,
      by: 'admin-1',
    });
  });

  /** A `findUnique` that answers when the test says so. */
  function deferredRead() {
    let resolve!: (row: { enabled: boolean } | null) => void;
    const promise = new Promise<{ enabled: boolean } | null>((done) => {
      resolve = done;
    });
    return { promise, resolve };
  }

  it('a refresh that started before setEnabled does not write the old value back', async () => {
    const { aiSettings, prisma } = fakePrisma();
    const read = deferredRead();
    aiSettings.findUnique.mockReturnValueOnce(read.promise);
    aiSettings.upsert.mockResolvedValue({
      enabled: false,
      updatedByName: ADMIN.fullName,
      updatedAt: new Date('2026-12-25T10:00:00.000Z'),
    });
    const service = new AiSwitchService(prisma);

    const refreshing = service.isEnabled();
    await service.setEnabled(false, ADMIN);
    // The SELECT ran before the upsert and still sees the old row (on).
    read.resolve({ enabled: true });

    await expect(refreshing).resolves.toBe(false);
    await expect(service.isEnabled()).resolves.toBe(false);
    expect(aiSettings.findUnique).toHaveBeenCalledTimes(1);
  });

  it('a state() read that started before setEnabled does not write the old value back', async () => {
    const { aiSettings, prisma } = fakePrisma();
    const read = deferredRead();
    aiSettings.findUnique.mockReturnValueOnce(read.promise);
    aiSettings.upsert.mockResolvedValue({
      enabled: false,
      updatedByName: ADMIN.fullName,
      updatedAt: new Date('2026-12-25T10:00:00.000Z'),
    });
    const service = new AiSwitchService(prisma);

    const reading = service.state();
    await service.setEnabled(false, ADMIN);
    read.resolve({ enabled: true });

    await expect(reading).resolves.toMatchObject({ enabled: false });
    await expect(service.isEnabled()).resolves.toBe(false);
    expect(aiSettings.findUnique).toHaveBeenCalledTimes(1);
  });

  it('runs the turned-on listeners when the switch goes from off to on, here or elsewhere', async () => {
    const { aiSettings, prisma } = fakePrisma();
    const service = new AiSwitchService(prisma);
    const listener = vi.fn();
    service.onTurnedOn(listener);
    service.onTurnedOn(() => {
      throw new Error('a listener fails');
    });
    aiSettings.upsert.mockImplementation(
      async ({ create }: { create: { enabled: boolean } }) => ({
        enabled: create.enabled,
        updatedByName: ADMIN.fullName,
        updatedAt: new Date('2026-12-25T10:00:00.000Z'),
      }),
    );

    await service.setEnabled(true, ADMIN);
    expect(listener).not.toHaveBeenCalled();
    await service.setEnabled(false, ADMIN);
    await service.setEnabled(true, ADMIN);
    expect(listener).toHaveBeenCalledTimes(1);

    // Another instance turns it off, then on: a later read notices the change.
    aiSettings.findUnique.mockResolvedValueOnce({ enabled: false });
    vi.advanceTimersByTime(AI_SWITCH_REFRESH_MS);
    await service.isEnabled();
    aiSettings.findUnique.mockResolvedValueOnce({ enabled: true });
    vi.advanceTimersByTime(AI_SWITCH_REFRESH_MS);
    await service.isEnabled();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('state() reports the stored row, or on with no author when there is none', async () => {
    const { aiSettings, prisma } = fakePrisma();
    const service = new AiSwitchService(prisma);
    aiSettings.findUnique.mockResolvedValueOnce(null);
    await expect(service.state()).resolves.toEqual({
      enabled: true,
      updatedByName: null,
      updatedAt: null,
    });

    aiSettings.findUnique.mockResolvedValueOnce({
      enabled: false,
      updatedByName: 'Alex Admin',
      updatedAt: new Date('2026-12-25T10:00:00.000Z'),
    });
    await expect(service.state()).resolves.toEqual({
      enabled: false,
      updatedByName: 'Alex Admin',
      updatedAt: '2026-12-25T10:00:00.000Z',
    });

    aiSettings.findUnique.mockRejectedValueOnce(new Error('db down'));
    await expect(service.state()).resolves.toMatchObject({ enabled: false });
  });
});

/** A switch the tests flip by hand. `turnOn` also runs the turned-on listeners. */
function fakeSwitch(enabled: boolean) {
  const state = { enabled };
  const listeners: Array<() => void> = [];
  return {
    state,
    turnOn() {
      state.enabled = true;
      listeners.forEach((listener) => listener());
    },
    service: {
      isEnabled: vi.fn(async () => state.enabled),
      get cachedEnabled() {
        return state.enabled;
      },
      onTurnedOn: (listener: () => void) => listeners.push(listener),
    } as unknown as AiSwitchService,
  };
}

class FakeUsage {
  readonly records: AiUsageRecord[] = [];
  checks = 0;
  async record(entry: AiUsageRecord): Promise<void> {
    this.records.push(entry);
  }
  async isOverDailyLimit(): Promise<boolean> {
    this.checks += 1;
    return false;
  }
}

describe('AiService with the Admin switch off', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  function setup(enabled: boolean, client: AiClient = new ScriptedAiClient()) {
    const usage = new FakeUsage();
    const aiSwitch = fakeSwitch(enabled);
    const service = new AiService(
      client,
      usage as unknown as AiUsageService,
      new ConfigService({ JWT_SECRET: 'unit-test-jwt-secret-with-32-chars!!' }),
      undefined,
      aiSwitch.service,
    );
    return { service, usage, aiSwitch, client };
  }

  const jsonParams = {
    feature: 'SUMMARY' as const,
    model: 'deepseek-flash',
    system: 'Reply with json.',
    data: { facts: [] },
    maxTokens: 700,
    thinking: { type: 'disabled' as const },
    timeoutMs: 20_000,
    validate: (parsed: unknown) => parsed,
  };

  it('generateJson makes zero client calls and logs no usage row', async () => {
    const client = new ScriptedAiClient().queueJson({ ok: 1 });
    const { service, usage } = setup(false, client);

    await expect(service.generateJson(jsonParams)).resolves.toEqual({
      ok: false,
      reason: 'DISABLED',
    });
    expect(client.chatRequests).toHaveLength(0);
    expect(usage.records).toHaveLength(0);
    expect(usage.checks).toBe(0);
  });

  it('ocrText makes zero client calls and logs no usage row', async () => {
    const client = new ScriptedAiClient().queueOcr('text');
    const { service, usage } = setup(false, client);

    await expect(
      service.ocrText({
        bytes: new Uint8Array([1]),
        fileName: 'a.png',
        mimeType: 'image/png',
      }),
    ).resolves.toEqual({ ok: false, reason: 'DISABLED' });
    expect(client.ocrRequests).toHaveLength(0);
    expect(usage.records).toHaveLength(0);
  });

  it('calls the client again once the switch is back on', async () => {
    const client = new ScriptedAiClient().queueJson({ ok: 1 });
    const { service, usage, aiSwitch } = setup(false, client);
    await service.generateJson(jsonParams);
    expect(client.chatRequests).toHaveLength(0);

    aiSwitch.state.enabled = true;
    const result = await service.generateJson(jsonParams);

    expect(result.ok).toBe(true);
    expect(client.chatRequests).toHaveLength(1);
    expect(usage.records).toHaveLength(1);
  });

  it('checks the switch again before the retry attempt', async () => {
    const client = new ScriptedAiClient()
      .queueProviderError('timeout', { retryable: true })
      .queueJson({ ok: 1 });
    const { service, usage, aiSwitch } = setup(true, client);
    // The first attempt fails; the Admin turns AI off before the retry.
    const chat = client.chat.bind(client);
    vi.spyOn(client, 'chat').mockImplementation(async (request) => {
      try {
        return await chat(request);
      } finally {
        aiSwitch.state.enabled = false;
      }
    });

    await expect(service.generateJson(jsonParams)).resolves.toEqual({
      ok: false,
      reason: 'DISABLED',
    });
    expect(client.chatRequests).toHaveLength(1);
    // Only the failed first attempt is logged.
    expect(usage.records).toHaveLength(1);
  });

  it('exposes switchedOn() for callers that load data first', async () => {
    const { service, aiSwitch } = setup(false);
    await expect(service.switchedOn()).resolves.toBe(false);
    aiSwitch.state.enabled = true;
    await expect(service.switchedOn()).resolves.toBe(true);
  });

  it('a blank key stays DISABLED without asking the switch', async () => {
    const { service, aiSwitch } = setup(true, new DisabledAiClient());

    await expect(service.generateJson(jsonParams)).resolves.toEqual({
      ok: false,
      reason: 'DISABLED',
    });
    expect(aiSwitch.service.isEnabled).not.toHaveBeenCalled();
  });
});

describe('AiAvailabilityService with the Admin switch', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn());
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function setup(enabled: boolean, client: AiClient = new ScriptedAiClient()) {
    const usage = { isOverDailyLimit: vi.fn().mockResolvedValue(false) };
    const aiSwitch = fakeSwitch(enabled);
    const availability = new AiAvailabilityService(
      client,
      new ConfigService({
        AI_JOBS_ENABLED: true,
        DEEPSEEK_API_KEY: 'test-only',
        DEEPSEEK_BASE_URL: 'https://provider.invalid/',
      }),
      usage as unknown as AiUsageService,
      aiSwitch.service,
    );
    return { availability, aiSwitch };
  }

  it('maps the status: key and switch on -> ON', async () => {
    const { availability } = setup(true);
    expect(await availability.status(true)).toEqual({
      enabled: true,
      state: 'ON',
      reason: null,
    });
  });

  it('maps the status: key plus off -> UNAVAILABLE / TURNED_OFF, reason for Admin only', async () => {
    const { availability } = setup(false);

    expect(await availability.status(true)).toEqual({
      enabled: true,
      state: 'UNAVAILABLE',
      reason: 'TURNED_OFF',
    });
    expect(await availability.status(false)).toEqual({
      enabled: true,
      state: 'UNAVAILABLE',
      reason: null,
    });
  });

  it('maps the status: a blank key wins over the switch', async () => {
    const { availability } = setup(false, new DisabledAiClient());

    expect(await availability.status(true)).toEqual({
      enabled: false,
      state: 'NOT_SET_UP',
      reason: null,
    });
  });

  it('skips the balance check while off and resumes on the next tick after on', async () => {
    const { availability, aiSwitch } = setup(false);
    vi.mocked(fetch).mockResolvedValue(
      new Response(JSON.stringify({ is_available: true }), { status: 200 }),
    );

    availability.onModuleInit();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(fetch).not.toHaveBeenCalled();

    aiSwitch.state.enabled = true;
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(fetch).toHaveBeenCalledTimes(1);
    availability.onModuleDestroy();
  });

  it('clears NO_CREDIT and TURNED_OFF at once when the switch is turned back on', async () => {
    const { availability, aiSwitch } = setup(true);
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response('{}', { status: 402 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ is_available: true }), { status: 200 }),
      );
    availability.onModuleInit();
    await vi.advanceTimersByTimeAsync(0);
    expect((await availability.status(true)).reason).toBe('NO_CREDIT');

    // Off: the reason is TURNED_OFF, even from the observe paths, and a
    // success or failure does not hide it.
    aiSwitch.state.enabled = false;
    availability.succeeded();
    expect((await availability.status(true)).reason).toBe('TURNED_OFF');

    // On: one balance check runs straight away.
    aiSwitch.turnOn();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(await availability.status(true)).toEqual({
      enabled: true,
      state: 'ON',
      reason: null,
    });
    availability.onModuleDestroy();
  });
});

describe('AiCreditService with the Admin switch', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn());
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('skips the balance check while off and reads again once on', async () => {
    const aiSwitch = fakeSwitch(false);
    const service = new AiCreditService(
      new ConfigService({
        AI_JOBS_ENABLED: true,
        DEEPSEEK_API_KEY: 'test-only',
        DEEPSEEK_BASE_URL: 'https://provider.invalid/',
      }),
      aiSwitch.service,
    );
    vi.mocked(fetch).mockImplementation(async () =>
      Response.json({
        is_available: true,
        balance_infos: [{ currency: 'USD', total_balance: '1.00' }],
      }),
    );

    await service.refresh();
    expect(fetch).not.toHaveBeenCalled();
    expect(service.snapshot()).toEqual({ reading: null, lastError: null });

    aiSwitch.state.enabled = true;
    await service.refresh();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(service.snapshot().reading?.isAvailable).toBe(true);
  });

  it('reads the balance at once when the switch is turned back on', async () => {
    const aiSwitch = fakeSwitch(false);
    const service = new AiCreditService(
      new ConfigService({
        AI_JOBS_ENABLED: true,
        DEEPSEEK_API_KEY: 'test-only',
        DEEPSEEK_BASE_URL: 'https://provider.invalid/',
      }),
      aiSwitch.service,
    );
    vi.mocked(fetch).mockImplementation(async () =>
      Response.json({
        is_available: true,
        balance_infos: [{ currency: 'USD', total_balance: '1.00' }],
      }),
    );
    service.onModuleInit();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetch).not.toHaveBeenCalled();

    aiSwitch.turnOn();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(service.snapshot().reading?.isAvailable).toBe(true);
    service.onModuleDestroy();
  });
});
