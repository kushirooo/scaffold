import {
  AiProviderError,
  type AiChatRequest,
  type AiOcrRequest,
} from './ai-client.js';
import {
  DeepSeekAiClient,
  stripOcrLayoutTokens,
} from './deepseek-ai.client.js';

const KEY = 'sk-unit-test-key-not-real';
const BASE = 'https://api.deepseek.com';

interface Call {
  url: string;
  init: RequestInit;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function chatReply(overrides: Record<string, unknown> = {}): unknown {
  return {
    model: 'deepseek-flash',
    choices: [
      {
        finish_reason: 'stop',
        message: { role: 'assistant', content: '{"ok":true}' },
      },
    ],
    usage: {
      prompt_tokens: 120,
      prompt_cache_hit_tokens: 100,
      completion_tokens: 30,
    },
    ...overrides,
  };
}

/** A fetch that records calls and answers from a queue. */
function fakeFetch(
  ...answers: Array<Response | Error | (() => Response | Promise<Response>)>
) {
  const calls: Call[] = [];
  const fetchImpl = vi.fn(
    async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      const next = answers.shift();
      if (next === undefined) throw new Error('fake fetch: no answer queued');
      if (next instanceof Error) throw next;
      return typeof next === 'function' ? next() : next;
    },
  );
  return { fetchImpl: fetchImpl as unknown as typeof fetch, calls };
}

function chatRequest(overrides: Partial<AiChatRequest> = {}): AiChatRequest {
  return {
    feature: 'SUMMARY',
    model: 'deepseek-flash',
    system: 'SYSTEM json',
    user: '{"facts":[]}',
    maxTokens: 700,
    thinking: { type: 'disabled' },
    userId: 'mars-system',
    timeoutMs: 20_000,
    ...overrides,
  };
}

function ocrRequest(overrides: Partial<AiOcrRequest> = {}): AiOcrRequest {
  return {
    bytes: new Uint8Array([1, 2, 3]),
    fileName: 'receipt.png',
    mimeType: 'image/png',
    timeoutMs: 60_000,
    ...overrides,
  };
}

function bodyOf(call: Call | undefined): Record<string, unknown> {
  return JSON.parse(String(call?.init.body)) as Record<string, unknown>;
}

function client(fetchImpl: typeof fetch): DeepSeekAiClient {
  return new DeepSeekAiClient({ apiKey: KEY, baseUrl: BASE }, fetchImpl);
}

async function failureOf(promise: Promise<unknown>): Promise<AiProviderError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(AiProviderError);
    return error as AiProviderError;
  }
  throw new Error('expected the call to fail');
}

describe('DeepSeekAiClient.chat request', () => {
  it('posts to /chat/completions with the bearer key and a JSON body', async () => {
    const { fetchImpl, calls } = fakeFetch(jsonResponse(chatReply()));
    await client(fetchImpl).chat(chatRequest());

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(`${BASE}/chat/completions`);
    expect(calls[0]?.init.method).toBe('POST');
    expect(calls[0]?.init.headers).toMatchObject({
      Authorization: `Bearer ${KEY}`,
      'Content-Type': 'application/json',
    });
    expect(calls[0]?.init.signal).toBeInstanceOf(AbortSignal);
  });

  it('is enabled', () => {
    expect(client(fakeFetch().fetchImpl).enabled).toBe(true);
  });

  it('sends one system and one user message, JSON output, and no stream', async () => {
    const { fetchImpl, calls } = fakeFetch(jsonResponse(chatReply()));
    await client(fetchImpl).chat(chatRequest({ userId: 'abc123' }));

    expect(bodyOf(calls[0])).toEqual({
      model: 'deepseek-flash',
      messages: [
        { role: 'system', content: 'SYSTEM json' },
        { role: 'user', content: '{"facts":[]}' },
      ],
      stream: false,
      response_format: { type: 'json_object' },
      max_tokens: 700,
      thinking: { type: 'disabled' },
      user_id: 'abc123',
    });
  });

  it('never sends tools, tool_choice or any web tool (G1)', async () => {
    const { fetchImpl, calls } = fakeFetch(
      jsonResponse(chatReply()),
      jsonResponse(chatReply()),
    );
    const ai = client(fetchImpl);
    await ai.chat(chatRequest());
    await ai.chat(
      chatRequest({
        thinking: { type: 'enabled', effort: 'low' },
        safetyCheck: 'high',
        temperature: 0.2,
        image: { mimeType: 'image/png', base64: 'AAAA' },
      }),
    );

    for (const call of calls) {
      const body = bodyOf(call);
      const raw = String(call.init.body);
      expect(Object.keys(body)).not.toContain('tools');
      expect(Object.keys(body)).not.toContain('tool_choice');
      expect(Object.keys(body)).not.toContain('web_search');
      expect(raw).not.toMatch(/"tools"|"tool_choice"|web_search|"functions"/);
    }
  });

  it('sends thinking disabled without reasoning_effort', async () => {
    const { fetchImpl, calls } = fakeFetch(jsonResponse(chatReply()));
    await client(fetchImpl).chat(chatRequest());

    const body = bodyOf(calls[0]);
    expect(body.thinking).toEqual({ type: 'disabled' });
    expect('reasoning_effort' in body).toBe(false);
  });

  it('sends reasoning_effort only when thinking is enabled', async () => {
    const { fetchImpl, calls } = fakeFetch(
      jsonResponse(chatReply()),
      jsonResponse(chatReply()),
    );
    const ai = client(fetchImpl);
    await ai.chat(
      chatRequest({ thinking: { type: 'enabled', effort: 'low' } }),
    );
    await ai.chat(
      chatRequest({ thinking: { type: 'enabled', effort: 'high' } }),
    );

    expect(bodyOf(calls[0])).toMatchObject({
      thinking: { type: 'enabled' },
      reasoning_effort: 'low',
    });
    expect(bodyOf(calls[1])).toMatchObject({
      thinking: { type: 'enabled' },
      reasoning_effort: 'high',
    });
  });

  it('sends the temperature only when thinking is disabled', async () => {
    const { fetchImpl, calls } = fakeFetch(
      jsonResponse(chatReply()),
      jsonResponse(chatReply()),
      jsonResponse(chatReply()),
    );
    const ai = client(fetchImpl);
    await ai.chat(chatRequest({ temperature: 0.2 }));
    await ai.chat(
      chatRequest({
        thinking: { type: 'enabled', effort: 'low' },
        temperature: 0.2,
      }),
    );
    await ai.chat(chatRequest());

    expect(bodyOf(calls[0]).temperature).toBe(0.2);
    expect('temperature' in bodyOf(calls[1])).toBe(false);
    expect('temperature' in bodyOf(calls[2])).toBe(false);
  });

  it('sends safety_check only when it is set', async () => {
    const { fetchImpl, calls } = fakeFetch(
      jsonResponse(chatReply()),
      jsonResponse(chatReply()),
    );
    const ai = client(fetchImpl);
    await ai.chat(chatRequest({ safetyCheck: 'low' }));
    await ai.chat(chatRequest());

    expect(bodyOf(calls[0]).safety_check).toEqual({ level: 'low' });
    expect('safety_check' in bodyOf(calls[1])).toBe(false);
  });

  it('sends an image as a text part plus an image_url data URL', async () => {
    const { fetchImpl, calls } = fakeFetch(jsonResponse(chatReply()));
    await client(fetchImpl).chat(
      chatRequest({ image: { mimeType: 'image/webp', base64: 'QUJD' } }),
    );

    const messages = bodyOf(calls[0]).messages as Array<{
      role: string;
      content: unknown;
    }>;
    expect(messages[0]).toEqual({ role: 'system', content: 'SYSTEM json' });
    expect(messages[1]?.content).toEqual([
      { type: 'text', text: '{"facts":[]}' },
      {
        type: 'image_url',
        image_url: { url: 'data:image/webp;base64,QUJD' },
      },
    ]);
  });

  it('uses the model and the base URL it was given', async () => {
    const { fetchImpl, calls } = fakeFetch(jsonResponse(chatReply()));
    await new DeepSeekAiClient(
      { apiKey: KEY, baseUrl: 'https://proxy.example:8443/' },
      fetchImpl,
    ).chat(chatRequest({ model: 'deepseek-v4-pro' }));

    expect(calls[0]?.url).toBe('https://proxy.example:8443/chat/completions');
    expect(bodyOf(calls[0]).model).toBe('deepseek-v4-pro');
  });

  it('aborts after the timeout it was given', async () => {
    const { fetchImpl, calls } = fakeFetch(jsonResponse(chatReply()));
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    await client(fetchImpl).chat(chatRequest({ timeoutMs: 1234 }));

    expect(timeout).toHaveBeenCalledWith(1234);
    expect(calls[0]?.init.signal).toBeDefined();
    timeout.mockRestore();
  });
});

describe('DeepSeekAiClient.chat response', () => {
  it('returns the content, finish reason, usage and model', async () => {
    const { fetchImpl } = fakeFetch(jsonResponse(chatReply()));
    const response = await client(fetchImpl).chat(chatRequest());

    expect(response).toEqual({
      content: '{"ok":true}',
      finishReason: 'stop',
      usage: { promptTokens: 120, cacheHitTokens: 100, completionTokens: 30 },
      model: 'deepseek-flash',
    });
  });

  it('reports zero usage when the provider sends none', async () => {
    const { fetchImpl } = fakeFetch(
      jsonResponse(chatReply({ usage: undefined })),
    );
    const response = await client(fetchImpl).chat(chatRequest());
    expect(response.usage).toEqual({
      promptTokens: 0,
      cacheHitTokens: 0,
      completionTokens: 0,
    });
  });

  it('passes through finish_reason length and blank content for the caller to retry', async () => {
    const { fetchImpl } = fakeFetch(
      jsonResponse(
        chatReply({
          choices: [{ finish_reason: 'length', message: { content: '   ' } }],
        }),
      ),
    );
    const response = await client(fetchImpl).chat(chatRequest());
    expect(response.finishReason).toBe('length');
    expect(response.content).toBe('   ');
  });
});

describe('DeepSeekAiClient.chat errors', () => {
  it.each([429, 500, 502, 503])(
    'maps %s to a retryable http error',
    async (status) => {
      const { fetchImpl } = fakeFetch(jsonResponse({ error: 'x' }, status));
      const error = await failureOf(client(fetchImpl).chat(chatRequest()));

      expect(error.kind).toBe('http');
      expect(error.status).toBe(status);
      expect(error.retryable).toBe(true);
    },
  );

  it.each([400, 401, 402, 404, 422])(
    'maps %s to a non-retryable http error',
    async (status) => {
      const { fetchImpl } = fakeFetch(jsonResponse({ error: 'x' }, status));
      const error = await failureOf(client(fetchImpl).chat(chatRequest()));

      expect(error.kind).toBe('http');
      expect(error.status).toBe(status);
      expect(error.retryable).toBe(false);
    },
  );

  it('maps a timeout abort to a retryable timeout error', async () => {
    const abort = new DOMException('The operation timed out.', 'TimeoutError');
    const { fetchImpl } = fakeFetch(abort);
    const error = await failureOf(client(fetchImpl).chat(chatRequest()));

    expect(error.kind).toBe('timeout');
    expect(error.retryable).toBe(true);
  });

  it('maps an AbortError to a retryable timeout error', async () => {
    const abort = new DOMException('aborted', 'AbortError');
    const { fetchImpl } = fakeFetch(abort);
    const error = await failureOf(client(fetchImpl).chat(chatRequest()));

    expect(error.kind).toBe('timeout');
    expect(error.retryable).toBe(true);
  });

  it('maps a fetch failure to a retryable network error', async () => {
    const { fetchImpl } = fakeFetch(new TypeError('fetch failed'));
    const error = await failureOf(client(fetchImpl).chat(chatRequest()));

    expect(error.kind).toBe('network');
    expect(error.retryable).toBe(true);
  });

  it('maps finish_reason content_filter to a non-retryable refusal', async () => {
    const { fetchImpl } = fakeFetch(
      jsonResponse(
        chatReply({
          choices: [
            { finish_reason: 'content_filter', message: { content: '' } },
          ],
        }),
      ),
    );
    const error = await failureOf(client(fetchImpl).chat(chatRequest()));

    expect(error.kind).toBe('refused');
    expect(error.retryable).toBe(false);
  });

  it('maps message.refusal to a non-retryable refusal', async () => {
    const { fetchImpl } = fakeFetch(
      jsonResponse(
        chatReply({
          choices: [
            {
              finish_reason: 'stop',
              message: { content: null, refusal: 'I cannot help with that.' },
            },
          ],
        }),
      ),
    );
    const error = await failureOf(client(fetchImpl).chat(chatRequest()));

    expect(error.kind).toBe('refused');
    expect(error.retryable).toBe(false);
  });

  it('treats an empty refusal field as no refusal', async () => {
    const { fetchImpl } = fakeFetch(
      jsonResponse(
        chatReply({
          choices: [
            {
              finish_reason: 'stop',
              message: { content: '{"a":1}', refusal: null },
            },
          ],
        }),
      ),
    );
    await expect(client(fetchImpl).chat(chatRequest())).resolves.toMatchObject({
      content: '{"a":1}',
    });
  });

  it('maps a reply that is not JSON, or has no choices, to a retryable invalid error', async () => {
    for (const answer of [
      new Response('<html>oops</html>', { status: 200 }),
      jsonResponse({ id: 'x' }),
      jsonResponse({ choices: [] }),
    ]) {
      const { fetchImpl } = fakeFetch(answer);
      const error = await failureOf(client(fetchImpl).chat(chatRequest()));
      expect(error.kind).toBe('invalid');
      expect(error.retryable).toBe(true);
    }
  });

  it('keeps the key, the prompt and the reply out of every error message', async () => {
    const secretPrompt = 'SECRET-PROJECT-DATA';
    const answers = [
      jsonResponse({ error: { message: `echo ${secretPrompt} ${KEY}` } }, 400),
      jsonResponse({ error: { message: `echo ${secretPrompt} ${KEY}` } }, 503),
      new TypeError(`fetch failed ${KEY}`),
      new Response(`not json ${secretPrompt}`, { status: 200 }),
    ];
    for (const answer of answers) {
      const { fetchImpl } = fakeFetch(answer);
      const error = await failureOf(
        client(fetchImpl).chat(chatRequest({ user: secretPrompt })),
      );
      expect(error.message).not.toContain(KEY);
      expect(error.message).not.toContain(secretPrompt);
    }
  });
});

describe('DeepSeekAiClient.ocr', () => {
  function ocrReply(pages: string[], extra: Record<string, unknown> = {}) {
    return {
      id: 'ocr-1',
      object: 'ocr.result',
      purpose: 'text_recognition',
      page_count: pages.length,
      pages: pages.map((text, index) => ({
        index,
        text,
        finish_reason: 'stop',
      })),
      usage: { input_tokens: 1536, output_tokens: 412, total_tokens: 1948 },
      ...extra,
    };
  }

  it('posts multipart with a file and purpose=text_recognition and the bearer key', async () => {
    const { fetchImpl, calls } = fakeFetch(jsonResponse(ocrReply(['Hello'])));
    await client(fetchImpl).ocr(ocrRequest());

    expect(calls[0]?.url).toBe(`${BASE}/v1/tools/ocr`);
    expect(calls[0]?.init.method).toBe('POST');
    expect(calls[0]?.init.headers).toEqual({ Authorization: `Bearer ${KEY}` });

    const form = calls[0]?.init.body;
    expect(form).toBeInstanceOf(FormData);
    const data = form as FormData;
    expect([...data.keys()].sort()).toEqual(['file', 'purpose']);
    expect(data.get('purpose')).toBe('text_recognition');
    const file = data.get('file') as File;
    expect(file.name).toBe('receipt.png');
    expect(file.type).toBe('image/png');
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(
      new Uint8Array([1, 2, 3]),
    );
  });

  it('joins the pages with a blank line and reports the usage', async () => {
    const { fetchImpl } = fakeFetch(
      jsonResponse(ocrReply(['Page one', 'Page two', 'Page three'])),
    );
    const result = await client(fetchImpl).ocr(ocrRequest());

    expect(result.text).toBe('Page one\n\nPage two\n\nPage three');
    expect(result.usage).toEqual({
      promptTokens: 1536,
      cacheHitTokens: 0,
      completionTokens: 412,
    });
  });

  it('accepts a body that starts with keep-alive newlines', async () => {
    const body = `\n\n\n${JSON.stringify(ocrReply(['After the wait']))}`;
    const { fetchImpl } = fakeFetch(new Response(body, { status: 200 }));
    const result = await client(fetchImpl).ocr(ocrRequest());

    expect(result.text).toBe('After the wait');
  });

  it('treats {error} inside a 200 as a provider error', async () => {
    const { fetchImpl } = fakeFetch(
      new Response(
        `\n\n${JSON.stringify({
          error: {
            message:
              'Failed to recognize the file: the image could not be decoded',
            type: 'invalid_request_error',
            param: null,
            code: 'invalid_request_error',
          },
        })}`,
        { status: 200 },
      ),
    );
    const error = await failureOf(client(fetchImpl).ocr(ocrRequest()));

    expect(error.kind).toBe('http');
    expect(error.retryable).toBe(false);
    expect(error.message).not.toContain('decoded');
  });

  it('retries a transient error inside a 200', async () => {
    const { fetchImpl } = fakeFetch(
      jsonResponse({
        error: {
          message:
            'The OCR service is temporarily unavailable. Please try again later.',
        },
      }),
    );
    const error = await failureOf(client(fetchImpl).ocr(ocrRequest()));
    expect(error.retryable).toBe(true);
  });

  it('strips layout tokens from every page', async () => {
    const page =
      '<｜ref｜>Title<｜/ref｜><｜box｜>[[52, 40, 948, 96]]<｜/box｜>\nBody text';
    const { fetchImpl } = fakeFetch(jsonResponse(ocrReply([page, 'Second'])));
    const result = await client(fetchImpl).ocr(ocrRequest());

    expect(result.text).toBe('Title\nBody text\n\nSecond');
    expect(result.text).not.toContain('｜');
    expect(result.text).not.toContain('52');
  });

  it('maps 429, 5xx and other statuses like the chat call', async () => {
    for (const [status, retryable] of [
      [408, true],
      [429, true],
      [503, true],
      [400, false],
      [413, false],
      [402, false],
    ] as const) {
      const { fetchImpl } = fakeFetch(jsonResponse({ error: {} }, status));
      const error = await failureOf(client(fetchImpl).ocr(ocrRequest()));
      expect(error.kind).toBe('http');
      expect(error.retryable).toBe(retryable);
    }
  });

  it('maps a timeout and a network failure to retryable errors', async () => {
    const timeout = await failureOf(
      client(fakeFetch(new DOMException('t', 'TimeoutError')).fetchImpl).ocr(
        ocrRequest(),
      ),
    );
    expect(timeout.kind).toBe('timeout');
    expect(timeout.retryable).toBe(true);

    const network = await failureOf(
      client(fakeFetch(new TypeError('fetch failed')).fetchImpl).ocr(
        ocrRequest(),
      ),
    );
    expect(network.kind).toBe('network');
    expect(network.retryable).toBe(true);
  });

  it('fails with a retryable invalid error when the reply has no pages', async () => {
    const error = await failureOf(
      client(fakeFetch(jsonResponse({ id: 'ocr-1' })).fetchImpl).ocr(
        ocrRequest(),
      ),
    );
    expect(error.kind).toBe('invalid');
    expect(error.retryable).toBe(true);
  });

  it('flags incomplete when a page stopped at the output limit', async () => {
    const reply = ocrReply(['One', 'Two']);
    (reply.pages[1] as { finish_reason: string }).finish_reason = 'length';
    const result = await client(fakeFetch(jsonResponse(reply)).fetchImpl).ocr(
      ocrRequest(),
    );

    expect(result.incomplete).toBe(true);
    expect(result.text).toBe('One\n\nTwo');
  });

  it('is not incomplete when every page stopped by itself', async () => {
    const result = await client(
      fakeFetch(jsonResponse(ocrReply(['One', 'Two']))).fetchImpl,
    ).ocr(ocrRequest());

    expect(result.incomplete).toBe(false);
  });

  it('strips any other special token the OCR model leaves behind', async () => {
    const result = await client(
      fakeFetch(
        jsonResponse(
          ocrReply(['<｜det｜>Line one<｜/det｜> and <｜grounding｜>two']),
        ),
      ).fetchImpl,
    ).ocr(ocrRequest());

    expect(result.text).toBe('Line one and two');
  });

  it('returns an empty text for a file with no text', async () => {
    const { fetchImpl } = fakeFetch(jsonResponse(ocrReply(['', '  '])));
    const result = await client(fetchImpl).ocr(ocrRequest());
    expect(result.text).toBe('');
  });
});

describe('stripOcrLayoutTokens', () => {
  it('keeps the text inside ref tokens and drops box tokens with their coordinates', () => {
    expect(
      stripOcrLayoutTokens(
        '<｜ref｜>Total<｜/ref｜><｜box｜>[[10, 20, 30, 40]]<｜/box｜> RM 4,250.00',
      ),
    ).toBe('Total RM 4,250.00');
  });

  it('handles several tokens and leaves plain text alone', () => {
    expect(
      stripOcrLayoutTokens(
        '<｜ref｜>A<｜/ref｜><｜box｜>[[1,2,3,4]]<｜/box｜>\n<｜ref｜>B<｜/ref｜><｜box｜>[[5,6,7,8]]<｜/box｜>',
      ),
    ).toBe('A\nB');
    expect(stripOcrLayoutTokens('Plain | text with a pipe')).toBe(
      'Plain | text with a pipe',
    );
  });

  it('only matches the full-width bar, not an ASCII look-alike', () => {
    expect(stripOcrLayoutTokens('<|box|>[[1,2,3,4]]<|/box|>')).toBe(
      '<|box|>[[1,2,3,4]]<|/box|>',
    );
  });

  it('drops any other full-width special token of up to 32 characters', () => {
    expect(stripOcrLayoutTokens('A<｜det｜>B<｜/det｜>C<｜sep｜>D')).toBe(
      'ABCD',
    );
    // Longer than 32 characters is not a token.
    const long = `<｜${'x'.repeat(33)}｜>`;
    expect(stripOcrLayoutTokens(`A${long}B`)).toBe(`A${long}B`);
  });

  it('drops a stray token left without a partner', () => {
    expect(stripOcrLayoutTokens('Hello<｜/box｜>')).toBe('Hello');
  });
});
