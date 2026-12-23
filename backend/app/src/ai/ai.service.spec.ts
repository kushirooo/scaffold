import { createHmac } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ScriptedAiClient } from '../../test/support/scripted-ai-client.js';
import { AiProviderError, type AiClient } from './ai-client.js';
import type { AiUsageRecord, AiUsageService } from './ai-usage.service.js';
import { AiService, type GenerateJsonParams } from './ai.service.js';
import { DisabledAiClient } from './disabled-ai.client.js';

const JWT_SECRET = 'unit-test-jwt-secret-with-at-least-32-chars';

interface Summary {
  bullets: string[];
}

class FakeUsage {
  readonly records: AiUsageRecord[] = [];
  over = false;
  checks = 0;

  async record(entry: AiUsageRecord): Promise<void> {
    this.records.push(entry);
  }

  async isOverDailyLimit(): Promise<boolean> {
    this.checks += 1;
    return this.over;
  }
}

function setup(client: AiClient = new ScriptedAiClient()) {
  const usage = new FakeUsage();
  const service = new AiService(
    client,
    usage as unknown as AiUsageService,
    new ConfigService({ JWT_SECRET }),
  );
  return { service, usage, client };
}

function validSummary(parsed: unknown): Summary | null {
  const bullets = (parsed as { bullets?: unknown }).bullets;
  return Array.isArray(bullets) && bullets.length > 0
    ? { bullets: bullets as string[] }
    : null;
}

function params(
  overrides: Partial<GenerateJsonParams<Summary>> = {},
): GenerateJsonParams<Summary> {
  return {
    feature: 'SUMMARY',
    model: 'deepseek-flash',
    system: 'Reply with json.',
    data: {
      task: 'summarise',
      facts: [{ id: 'F1', type: 'PROJECT', text: 'P' }],
    },
    maxTokens: 700,
    thinking: { type: 'disabled' },
    temperature: 0.2,
    projectId: 'project-1',
    timeoutMs: 20_000,
    validate: validSummary,
    ...overrides,
  };
}

beforeEach(() => {
  // The service logs one warning per failed attempt; keep the test output clean.
  vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

const GOOD = JSON.stringify({ bullets: ['One.'] });
const USAGE = { promptTokens: 100, cacheHitTokens: 40, completionTokens: 20 };

describe('AiService.generateJson', () => {
  it('returns DISABLED with no call and no log when the client is disabled', async () => {
    const { service, usage } = setup(new DisabledAiClient());
    const chat = vi.spyOn(DisabledAiClient.prototype, 'chat');

    await expect(service.generateJson(params())).resolves.toEqual({
      ok: false,
      reason: 'DISABLED',
    });
    expect(chat).not.toHaveBeenCalled();
    expect(usage.records).toHaveLength(0);
    chat.mockRestore();
  });

  it('returns CEILING with no call when the daily limit is reached', async () => {
    const client = new ScriptedAiClient().queueContent(GOOD);
    const { service, usage } = setup(client);
    usage.over = true;

    await expect(service.generateJson(params())).resolves.toEqual({
      ok: false,
      reason: 'CEILING',
    });
    expect(client.chatRequests).toHaveLength(0);
    expect(usage.records).toHaveLength(0);
  });

  it('calls the provider when under the ceiling', async () => {
    const client = new ScriptedAiClient().queueContent(GOOD);
    const { service, usage } = setup(client);

    const result = await service.generateJson(params());
    expect(result.ok).toBe(true);
    expect(usage.checks).toBe(1);
    expect(client.chatRequests).toHaveLength(1);
  });

  it('returns the validated value, model and attempts on the first good reply', async () => {
    const client = new ScriptedAiClient().queueChat({
      content: GOOD,
      usage: USAGE,
      model: 'deepseek-flash',
    });
    const { service, usage } = setup(client);

    await expect(service.generateJson(params())).resolves.toEqual({
      ok: true,
      value: { bullets: ['One.'] },
      model: 'deepseek-flash',
      attempts: 1,
    });
    expect(usage.records).toEqual([
      {
        feature: 'SUMMARY',
        model: 'deepseek-flash',
        projectId: 'project-1',
        usage: USAGE,
        latencyMs: expect.any(Number),
        outcome: 'OK',
      },
    ]);
  });

  it('builds the request: data serialised as JSON, hashed user id, all fields passed on', async () => {
    const client = new ScriptedAiClient().queueContent(GOOD);
    const { service } = setup(client);
    const data = {
      task: 'x',
      facts: [{ id: 'F1', type: 'PROJECT', text: 'Hi' }],
    };

    await service.generateJson(
      params({
        data,
        feature: 'ASSISTANT',
        model: 'deepseek-v4-pro',
        thinking: { type: 'enabled', effort: 'low' },
        safetyCheck: 'high',
        image: { mimeType: 'image/png', base64: 'AAAA' },
        maxTokens: 600,
        timeoutMs: 1234,
        userId: 'user-42',
      }),
    );

    const request = client.chatRequests[0]!;
    expect(request.user).toBe(JSON.stringify(data));
    expect(request.system).toBe('Reply with json.');
    expect(request).toMatchObject({
      feature: 'ASSISTANT',
      model: 'deepseek-v4-pro',
      thinking: { type: 'enabled', effort: 'low' },
      safetyCheck: 'high',
      image: { mimeType: 'image/png', base64: 'AAAA' },
      maxTokens: 600,
      timeoutMs: 1234,
      temperature: 0.2,
    });
    expect(request.userId).toBe(
      createHmac('sha256', JWT_SECRET)
        .update('user-42')
        .digest('hex')
        .slice(0, 32),
    );
    expect(request.userId).not.toContain('user-42');
  });

  it.each(['SUMMARY', 'DELAY_ANALYSIS', 'RECEIPT_OCR', 'IMAGE_READ'] as const)(
    'sends mars-system for %s even when a user id is passed',
    async (feature) => {
      const client = new ScriptedAiClient().queueContent(GOOD);
      await setup(client).service.generateJson(
        params({ feature, userId: 'user-42' }),
      );
      expect(client.chatRequests[0]?.userId).toBe('mars-system');
    },
  );

  it('hashes the user only for the assistant, and sends mars-system when it has none', async () => {
    const client = new ScriptedAiClient().queueContent(GOOD).queueContent(GOOD);
    const { service } = setup(client);

    await service.generateJson(
      params({ feature: 'ASSISTANT', userId: 'user-42' }),
    );
    await service.generateJson(params({ feature: 'ASSISTANT' }));

    expect(client.chatRequests[0]?.userId).toBe(service.hashUserId('user-42'));
    expect(client.chatRequests[0]?.userId).not.toBe('mars-system');
    expect(client.chatRequests[1]?.userId).toBe('mars-system');
  });

  it('sends mars-system when there is no user', async () => {
    const client = new ScriptedAiClient().queueContent(GOOD);
    await setup(client).service.generateJson(params());
    expect(client.chatRequests[0]?.userId).toBe('mars-system');
  });

  it.each([
    ['empty', ''],
    ['spaces', '   \n '],
  ])(
    'retries after %s content and succeeds on attempt 2',
    async (_label, blank) => {
      const client = new ScriptedAiClient()
        .queueChat({ content: blank, usage: USAGE })
        .queueContent(GOOD);
      const { service, usage } = setup(client);

      await expect(service.generateJson(params())).resolves.toMatchObject({
        ok: true,
        attempts: 2,
      });
      expect(client.chatRequests).toHaveLength(2);
      expect(usage.records.map((r) => r.outcome)).toEqual([
        'INVALID_OUTPUT',
        'OK',
      ]);
      expect(usage.records[0]?.usage).toEqual(USAGE);
    },
  );

  it.each([
    'length',
    'insufficient_system_resource',
    'aborted',
    'tool_calls',
    'content_filter',
    '',
  ])(
    'retries when finish_reason is "%s", even if the content parses',
    async (finishReason) => {
      const client = new ScriptedAiClient()
        .queueChat({ content: GOOD, finishReason })
        .queueContent(GOOD);
      const { service, usage } = setup(client);

      await expect(service.generateJson(params())).resolves.toMatchObject({
        ok: true,
        attempts: 2,
      });
      expect(usage.records.map((r) => r.outcome)).toEqual([
        'INVALID_OUTPUT',
        'OK',
      ]);
    },
  );

  it('fails when both replies end with a finish_reason other than stop', async () => {
    const client = new ScriptedAiClient()
      .queueChat({ content: GOOD, finishReason: 'length' })
      .queueChat({ content: GOOD, finishReason: 'aborted' });
    const { service, usage } = setup(client);

    await expect(service.generateJson(params())).resolves.toEqual({
      ok: false,
      reason: 'FAILED',
    });
    expect(usage.records.map((r) => r.outcome)).toEqual([
      'INVALID_OUTPUT',
      'INVALID_OUTPUT',
    ]);
  });

  it('fails after two invalid JSON replies, with two log rows', async () => {
    const client = new ScriptedAiClient()
      .queueContent('not json')
      .queueContent('{"bullets":');
    const { service, usage } = setup(client);

    await expect(service.generateJson(params())).resolves.toEqual({
      ok: false,
      reason: 'FAILED',
    });
    expect(client.chatRequests).toHaveLength(2);
    expect(usage.records.map((r) => r.outcome)).toEqual([
      'INVALID_OUTPUT',
      'INVALID_OUTPUT',
    ]);
  });

  it.each([
    ['an array', '[1]'],
    ['a string', '"x"'],
    ['null', 'null'],
  ])('retries when the reply is %s, not an object', async (_label, content) => {
    const client = new ScriptedAiClient()
      .queueContent(content)
      .queueContent(GOOD);
    const { service } = setup(client);

    await expect(service.generateJson(params())).resolves.toMatchObject({
      ok: true,
      attempts: 2,
    });
  });

  it('retries when validate returns null', async () => {
    const client = new ScriptedAiClient()
      .queueJson({ bullets: [] })
      .queueJson({ bullets: ['Fine.'] });
    const { service, usage } = setup(client);
    const validate = vi.fn(validSummary);

    await expect(
      service.generateJson(params({ validate })),
    ).resolves.toMatchObject({
      ok: true,
      value: { bullets: ['Fine.'] },
      attempts: 2,
    });
    expect(validate).toHaveBeenCalledTimes(2);
    expect(usage.records.map((r) => r.outcome)).toEqual([
      'INVALID_OUTPUT',
      'OK',
    ]);
  });

  it('fails when validate rejects both replies', async () => {
    const client = new ScriptedAiClient()
      .queueJson({ no: 1 })
      .queueJson({ no: 2 });
    const { service } = setup(client);

    await expect(service.generateJson(params())).resolves.toEqual({
      ok: false,
      reason: 'FAILED',
    });
    expect(client.chatRequests).toHaveLength(2);
  });

  it('treats a throwing validate as invalid output', async () => {
    const client = new ScriptedAiClient()
      .queueJson({ a: 1 })
      .queueJson({ a: 1 });
    const { service } = setup(client);

    await expect(
      service.generateJson(
        params({
          validate: () => {
            throw new Error('bug in validate');
          },
        }),
      ),
    ).resolves.toEqual({ ok: false, reason: 'FAILED' });
  });

  it('stops at once on a non-retryable 400: FAILED after one attempt', async () => {
    const client = new ScriptedAiClient()
      .queueProviderError('http', { retryable: false, status: 400 })
      .queueContent(GOOD);
    const { service, usage } = setup(client);

    await expect(service.generateJson(params())).resolves.toEqual({
      ok: false,
      reason: 'FAILED',
    });
    expect(client.chatRequests).toHaveLength(1);
    expect(usage.records.map((r) => r.outcome)).toEqual(['PROVIDER_ERROR']);
  });

  it('retries a 429 once and logs PROVIDER_ERROR then OK', async () => {
    const client = new ScriptedAiClient()
      .queueProviderError('http', { retryable: true, status: 429 })
      .queueContent(GOOD);
    const { service, usage } = setup(client);

    await expect(service.generateJson(params())).resolves.toMatchObject({
      ok: true,
      attempts: 2,
    });
    expect(usage.records.map((r) => r.outcome)).toEqual([
      'PROVIDER_ERROR',
      'OK',
    ]);
  });

  it('retries a timeout once and logs TIMEOUT', async () => {
    const client = new ScriptedAiClient()
      .queueProviderError('timeout', { retryable: true })
      .queueProviderError('timeout', { retryable: true });
    const { service, usage } = setup(client);

    await expect(service.generateJson(params())).resolves.toEqual({
      ok: false,
      reason: 'FAILED',
    });
    expect(usage.records.map((r) => r.outcome)).toEqual(['TIMEOUT', 'TIMEOUT']);
  });

  it('retries a network error and fails after the second one', async () => {
    const client = new ScriptedAiClient()
      .queueProviderError('network', { retryable: true })
      .queueProviderError('http', { retryable: true, status: 503 });
    const { service, usage } = setup(client);

    await expect(service.generateJson(params())).resolves.toEqual({
      ok: false,
      reason: 'FAILED',
    });
    expect(client.chatRequests).toHaveLength(2);
    expect(usage.records.map((r) => r.outcome)).toEqual([
      'PROVIDER_ERROR',
      'PROVIDER_ERROR',
    ]);
  });

  it('returns REFUSED at once, without a retry, and logs REFUSED', async () => {
    const client = new ScriptedAiClient()
      .queueProviderError('refused', { retryable: false })
      .queueContent(GOOD);
    const { service, usage } = setup(client);

    await expect(service.generateJson(params())).resolves.toEqual({
      ok: false,
      reason: 'REFUSED',
    });
    expect(client.chatRequests).toHaveLength(1);
    expect(usage.records.map((r) => r.outcome)).toEqual(['REFUSED']);
  });

  it('does not retry an unexpected error', async () => {
    const client = new ScriptedAiClient()
      .queueError(new Error('boom'))
      .queueContent(GOOD);
    const { service, usage } = setup(client);

    await expect(service.generateJson(params())).resolves.toEqual({
      ok: false,
      reason: 'FAILED',
    });
    expect(client.chatRequests).toHaveLength(1);
    expect(usage.records.map((r) => r.outcome)).toEqual(['PROVIDER_ERROR']);
  });

  it('never makes more than two attempts', async () => {
    const client = new ScriptedAiClient()
      .queueContent('')
      .queueContent('')
      .queueContent(GOOD);
    const { service } = setup(client);

    await service.generateJson(params());
    expect(client.chatRequests).toHaveLength(2);
  });

  it('writes the feature and project on every log row, never the content', async () => {
    const client = new ScriptedAiClient()
      .queueContent('')
      .queueChat({ content: GOOD, usage: USAGE });
    const { service, usage } = setup(client);

    await service.generateJson(
      params({ feature: 'DELAY_ANALYSIS', projectId: 'p-9' }),
    );

    for (const record of usage.records) {
      expect(record.feature).toBe('DELAY_ANALYSIS');
      expect(record.projectId).toBe('p-9');
      expect(JSON.stringify(record)).not.toContain('Reply with json');
      expect(JSON.stringify(record)).not.toContain('One.');
    }
  });
});

describe('AiService.ocrText', () => {
  const file = {
    bytes: new Uint8Array([1, 2]),
    fileName: 'r.png',
    mimeType: 'image/png',
    projectId: 'p-1',
  };

  it('returns DISABLED with no call when the client is disabled', async () => {
    const { service, usage } = setup(new DisabledAiClient());
    await expect(service.ocrText(file)).resolves.toEqual({
      ok: false,
      reason: 'DISABLED',
    });
    expect(usage.records).toHaveLength(0);
  });

  it('returns CEILING with no call when the daily limit is reached', async () => {
    const client = new ScriptedAiClient().queueOcr('text');
    const { service, usage } = setup(client);
    usage.over = true;

    await expect(service.ocrText(file)).resolves.toEqual({
      ok: false,
      reason: 'CEILING',
    });
    expect(client.ocrRequests).toHaveLength(0);
  });

  it('returns the text and logs one OK row with model ocr', async () => {
    const client = new ScriptedAiClient().queueOcr('Total RM 4,250.00', USAGE);
    const { service, usage } = setup(client);

    await expect(service.ocrText(file)).resolves.toEqual({
      ok: true,
      text: 'Total RM 4,250.00',
      attempts: 1,
      incomplete: false,
    });
    expect(client.ocrRequests[0]).toMatchObject({
      fileName: 'r.png',
      mimeType: 'image/png',
      timeoutMs: 60_000,
    });
    expect(usage.records).toEqual([
      {
        feature: 'RECEIPT_OCR',
        model: 'ocr',
        projectId: 'p-1',
        usage: USAGE,
        latencyMs: expect.any(Number),
        outcome: 'OK',
      },
    ]);
  });

  it('logs IMAGE_READ when asked for a policy image', async () => {
    const client = new ScriptedAiClient().queueOcr('x');
    const { service, usage } = setup(client);

    await service.ocrText({ ...file, feature: 'IMAGE_READ', projectId: null });
    expect(usage.records[0]).toMatchObject({
      feature: 'IMAGE_READ',
      model: 'ocr',
    });
  });

  it('does not retry an unexpected (non-provider) error', async () => {
    const client = new ScriptedAiClient()
      .queueOcrError(new Error('boom'))
      .queueOcr('never used');
    const { service } = setup(client);

    await expect(service.ocrText(file)).resolves.toEqual({
      ok: false,
      reason: 'FAILED',
    });
    expect(client.ocrRequests).toHaveLength(1);
  });

  it('retries a provider error that is retryable and logs both attempts', async () => {
    const client = new ScriptedAiClient()
      .queueOcrError(new AiProviderError('timeout', 't', { retryable: true }))
      .queueOcr('second time');
    const { service, usage } = setup(client);

    await expect(service.ocrText(file)).resolves.toEqual({
      ok: true,
      text: 'second time',
      attempts: 2,
      incomplete: false,
    });
    expect(usage.records.map((r) => r.outcome)).toEqual(['TIMEOUT', 'OK']);
    expect(usage.records.every((r) => r.model === 'ocr')).toBe(true);
  });

  it('fails at once on a non-retryable error', async () => {
    const client = new ScriptedAiClient()
      .queueOcrError(
        new AiProviderError('http', 'bad file', {
          retryable: false,
          status: 400,
        }),
      )
      .queueOcr('never used');
    const { service, usage } = setup(client);

    await expect(service.ocrText(file)).resolves.toEqual({
      ok: false,
      reason: 'FAILED',
    });
    expect(client.ocrRequests).toHaveLength(1);
    expect(usage.records.map((r) => r.outcome)).toEqual(['PROVIDER_ERROR']);
  });

  it('gives up after two retryable errors', async () => {
    const client = new ScriptedAiClient()
      .queueOcrError(
        new AiProviderError('http', 'a', { retryable: true, status: 503 }),
      )
      .queueOcrError(
        new AiProviderError('http', 'b', { retryable: true, status: 503 }),
      );
    const { service, usage } = setup(client);

    await expect(service.ocrText(file)).resolves.toEqual({
      ok: false,
      reason: 'FAILED',
    });
    expect(usage.records).toHaveLength(2);
  });

  it('treats a file with no text as a valid empty result, with no retry', async () => {
    const client = new ScriptedAiClient().queueOcr('');
    const { service } = setup(client);

    await expect(service.ocrText(file)).resolves.toEqual({
      ok: true,
      text: '',
      attempts: 1,
      incomplete: false,
    });
    expect(client.ocrRequests).toHaveLength(1);
  });
});

describe('AiService never rejects', () => {
  it('returns FAILED, with no provider call, when the ceiling check throws', async () => {
    const client = new ScriptedAiClient().queueContent(GOOD);
    const { service, usage } = setup(client);
    usage.isOverDailyLimit = async () => {
      throw new Error('db down');
    };

    await expect(service.generateJson(params())).resolves.toEqual({
      ok: false,
      reason: 'FAILED',
    });
    expect(client.chatRequests).toHaveLength(0);
  });

  it('returns FAILED for OCR, with no provider call, when the ceiling check throws', async () => {
    const client = new ScriptedAiClient().queueOcr('text');
    const { service, usage } = setup(client);
    usage.isOverDailyLimit = async () => {
      throw new Error('db down');
    };

    await expect(
      service.ocrText({
        bytes: new Uint8Array([1]),
        fileName: 'r.png',
        mimeType: 'image/png',
      }),
    ).resolves.toEqual({ ok: false, reason: 'FAILED' });
    expect(client.ocrRequests).toHaveLength(0);
  });

  it('keeps the result when the log write throws', async () => {
    const client = new ScriptedAiClient().queueContent('').queueContent(GOOD);
    const { service, usage } = setup(client);
    usage.record = async () => {
      throw new Error('insert failed');
    };

    await expect(service.generateJson(params())).resolves.toMatchObject({
      ok: true,
      attempts: 2,
    });
  });

  it('keeps the failure reason when the log write throws', async () => {
    const client = new ScriptedAiClient().queueProviderError('refused', {
      retryable: false,
    });
    const { service, usage } = setup(client);
    usage.record = async () => {
      throw new Error('insert failed');
    };

    await expect(service.generateJson(params())).resolves.toEqual({
      ok: false,
      reason: 'REFUSED',
    });
  });

  it('keeps the OCR result when the log write throws', async () => {
    const client = new ScriptedAiClient().queueOcr('text');
    const { service, usage } = setup(client);
    usage.record = async () => {
      throw new Error('insert failed');
    };

    await expect(
      service.ocrText({
        bytes: new Uint8Array([1]),
        fileName: 'r.png',
        mimeType: 'image/png',
      }),
    ).resolves.toMatchObject({ ok: true, text: 'text' });
  });

  it('returns FAILED when the data cannot be serialised', async () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    const client = new ScriptedAiClient().queueContent(GOOD);
    const { service } = setup(client);

    await expect(
      service.generateJson(params({ data: circular })),
    ).resolves.toEqual({ ok: false, reason: 'FAILED' });
    expect(client.chatRequests).toHaveLength(0);
  });
});

describe('AiService OCR incomplete flag', () => {
  it('passes incomplete through to the ok result', async () => {
    const client = new ScriptedAiClient().queueOcr('cut text', undefined, true);
    const { service } = setup(client);

    await expect(
      service.ocrText({
        bytes: new Uint8Array([1]),
        fileName: 'r.png',
        mimeType: 'image/png',
      }),
    ).resolves.toEqual({
      ok: true,
      text: 'cut text',
      attempts: 1,
      incomplete: true,
    });
  });
});

describe('AiService.hashUserId', () => {
  const { service } = setup();

  it('is the first 32 hex characters of HMAC-SHA256 keyed with JWT_SECRET', () => {
    const expected = createHmac('sha256', JWT_SECRET)
      .update('0b1f2a3c-user')
      .digest('hex')
      .slice(0, 32);

    expect(service.hashUserId('0b1f2a3c-user')).toBe(expected);
    expect(service.hashUserId('0b1f2a3c-user')).toMatch(/^[0-9a-f]{32}$/);
  });

  it('differs per user and per secret', () => {
    expect(service.hashUserId('a')).not.toBe(service.hashUserId('b'));
    const other = new AiService(
      new ScriptedAiClient(),
      new FakeUsage() as unknown as AiUsageService,
      new ConfigService({
        JWT_SECRET: 'another-secret-with-at-least-32-chars!!',
      }),
    );
    expect(other.hashUserId('a')).not.toBe(service.hashUserId('a'));
  });

  it('is mars-system for no user', () => {
    expect(service.hashUserId()).toBe('mars-system');
    expect(service.hashUserId(null)).toBe('mars-system');
    expect(service.hashUserId('')).toBe('mars-system');
  });
});

describe('AiService.enabled', () => {
  it('follows the client', () => {
    expect(setup(new DisabledAiClient()).service.enabled).toBe(false);
    expect(setup(new ScriptedAiClient()).service.enabled).toBe(true);
  });
});
