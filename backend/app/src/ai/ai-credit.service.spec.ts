import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiCreditService } from './ai-credit.service.js';

const KEY = 'sk-unit-test-key';

function setup(values: Record<string, unknown> = {}) {
  const config = new ConfigService({
    AI_JOBS_ENABLED: true,
    DEEPSEEK_API_KEY: KEY,
    DEEPSEEK_BASE_URL: 'https://provider.invalid/',
    ...values,
  });
  return new AiCreditService(config);
}

function reply(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    }),
  );
}

const USD_ONLY = {
  is_available: true,
  balance_infos: [
    {
      currency: 'USD',
      total_balance: '5.00',
      granted_balance: '0.00',
      topped_up_balance: '5.00',
    },
  ],
};

describe('AiCreditService', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let logs: ReturnType<typeof vi.spyOn>[];

  beforeEach(() => {
    vi.useFakeTimers();
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    logs = (['log', 'warn', 'error', 'debug', 'verbose'] as const).map(
      (method) =>
        vi.spyOn(Logger.prototype, method).mockImplementation(() => {}),
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('parses the balance and reads it from the provider URL with the key', async () => {
    fetchMock.mockReturnValue(reply(USD_ONLY));
    const service = setup();
    service.onModuleInit();
    await vi.advanceTimersByTimeAsync(0);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://provider.invalid/user/balance');
    expect(new Headers(init.headers).get('authorization')).toBe(
      'Bearer ' + KEY,
    );
    const { reading, lastError } = service.snapshot();
    expect(lastError).toBeNull();
    expect(reading?.isAvailable).toBe(true);
    expect(reading?.balances).toEqual([{ currency: 'USD', total: 5 }]);
    expect(reading?.checkedAt).toBeInstanceOf(Date);
    service.onModuleDestroy();
  });

  it('keeps every currency', async () => {
    fetchMock.mockReturnValue(
      reply({
        is_available: true,
        balance_infos: [
          { currency: 'USD', total_balance: '5.00' },
          { currency: 'CNY', total_balance: '110.50' },
        ],
      }),
    );
    const service = setup();
    await service.refresh();
    expect(service.snapshot().reading?.balances).toEqual([
      { currency: 'USD', total: 5 },
      { currency: 'CNY', total: 110.5 },
    ]);
  });

  it('accepts an amount sent as a number', async () => {
    fetchMock.mockReturnValue(
      reply({
        is_available: true,
        balance_infos: [{ currency: 'USD', total_balance: 5.25 }],
      }),
    );
    const service = setup();
    await service.refresh();
    expect(service.snapshot().reading?.balances).toEqual([
      { currency: 'USD', total: 5.25 },
    ]);
  });

  it('rejects an amount that is not finite', async () => {
    fetchMock.mockReturnValue(
      reply({
        is_available: true,
        balance_infos: [{ currency: 'USD', total_balance: null }],
      }),
    );
    const service = setup();
    await service.refresh();
    expect(service.snapshot()).toEqual({
      reading: null,
      lastError: 'UNREACHABLE',
    });
  });

  it('makes one fetch when two refreshes run at once', async () => {
    let finish: (response: Response) => void = () => {};
    fetchMock.mockReturnValue(
      new Promise<Response>((resolve) => {
        finish = resolve;
      }),
    );
    const service = setup();
    const first = service.refresh();
    const second = service.refresh();
    finish(new Response(JSON.stringify(USD_ONLY)));
    await Promise.all([first, second]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(service.snapshot().reading?.balances).toHaveLength(1);
  });

  it.each([
    ['a key and jobs on', {}, 'ON'],
    ['jobs off', { AI_JOBS_ENABLED: false }, 'OFF'],
    ['a blank key', { DEEPSEEK_API_KEY: '' }, 'NOT_SET_UP'],
    [
      'a blank key and jobs off',
      { DEEPSEEK_API_KEY: '', AI_JOBS_ENABLED: false },
      'NOT_SET_UP',
    ],
  ])('reports the check mode with %s', (_name, values, mode) => {
    expect(setup(values).checkMode()).toBe(mode);
  });

  it('refreshes every five minutes and stops after destroy', async () => {
    fetchMock.mockImplementation(() => reply(USD_ONLY));
    const service = setup();
    service.onModuleInit();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    service.onModuleDestroy();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('on 401 keeps the last good value and records KEY_REJECTED', async () => {
    fetchMock.mockReturnValueOnce(reply(USD_ONLY));
    const service = setup();
    await service.refresh();
    const good = service.snapshot().reading;

    fetchMock.mockReturnValueOnce(reply({ error: 'bad key' }, 401));
    await service.refresh();

    expect(service.snapshot()).toEqual({
      reading: good,
      lastError: 'KEY_REJECTED',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('on 402 records NO_CREDIT, and a later good read clears the error', async () => {
    fetchMock.mockReturnValueOnce(reply({}, 402));
    const service = setup();
    await service.refresh();
    expect(service.snapshot()).toEqual({
      reading: null,
      lastError: 'NO_CREDIT',
    });

    fetchMock.mockReturnValueOnce(reply(USD_ONLY));
    await service.refresh();
    expect(service.snapshot().lastError).toBeNull();
    expect(service.snapshot().reading?.balances).toHaveLength(1);
  });

  it('records UNREACHABLE after the 10-second timeout and does not retry', async () => {
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          );
        }),
    );
    const service = setup();
    const pending = service.refresh();
    await vi.advanceTimersByTimeAsync(9_999);
    expect(service.snapshot().lastError).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(service.snapshot()).toEqual({
      reading: null,
      lastError: 'UNREACHABLE',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a server error', () => reply({}, 503)],
    ['a network failure', () => Promise.reject(new TypeError('offline'))],
    ['a body that is not JSON', () => Promise.resolve(new Response('<html>'))],
    ['a missing balance list', () => reply({ is_available: true })],
    [
      'an amount that is not a number',
      () =>
        reply({
          is_available: true,
          balance_infos: [{ currency: 'USD', total_balance: 'lots' }],
        }),
    ],
  ])('treats %s as UNREACHABLE and keeps the last value', async (_n, next) => {
    fetchMock.mockReturnValueOnce(reply(USD_ONLY));
    const service = setup();
    await service.refresh();
    const good = service.snapshot().reading;

    fetchMock.mockImplementationOnce(next);
    await service.refresh();
    expect(service.snapshot()).toEqual({
      reading: good,
      lastError: 'UNREACHABLE',
    });
  });

  it.each([
    ['a blank key', { DEEPSEEK_API_KEY: '' }],
    ['AI_JOBS_ENABLED=false', { AI_JOBS_ENABLED: false }],
  ])('makes no call with %s', async (_name, values) => {
    const service = setup(values);
    service.onModuleInit();
    await service.refresh();
    await vi.advanceTimersByTimeAsync(20 * 60_000);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(service.snapshot()).toEqual({ reading: null, lastError: null });
    service.onModuleDestroy();
  });

  it('never writes the balance, the key or the body to a log', async () => {
    fetchMock.mockReturnValueOnce(reply(USD_ONLY));
    const service = setup();
    await service.refresh();
    fetchMock.mockReturnValueOnce(
      reply({ error: { message: 'secret body 5.00' } }, 401),
    );
    await service.refresh();
    fetchMock.mockReturnValueOnce(reply({}, 402));
    await service.refresh();

    const logged = JSON.stringify(logs.flatMap((spy) => spy.mock.calls));
    expect(logged).toContain('KEY_REJECTED');
    for (const secret of ['5.00', 'secret body', KEY, 'USD']) {
      expect(logged).not.toContain(secret);
    }
  });
});
