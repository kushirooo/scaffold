import { createAiClient } from './ai.module.js';
import { DeepSeekAiClient } from './deepseek-ai.client.js';
import { DisabledAiClient } from './disabled-ai.client.js';

function config(values: Record<string, unknown>) {
  return {
    getOrThrow<T>(key: string): T {
      if (!(key in values)) throw new Error(`missing ${key}`);
      return values[key] as T;
    },
  };
}

describe('createAiClient', () => {
  it('uses the disabled client when the key is blank', () => {
    const client = createAiClient(
      config({
        NODE_ENV: 'test',
        DEEPSEEK_API_KEY: '',
        DEEPSEEK_BASE_URL: 'https://api.deepseek.com',
      }),
    );
    expect(client).toBeInstanceOf(DisabledAiClient);
    expect(client.enabled).toBe(false);
  });

  it('uses DeepSeek when a key is set', () => {
    const client = createAiClient(
      config({
        NODE_ENV: 'test',
        DEEPSEEK_API_KEY: 'sk-not-a-real-key',
        DEEPSEEK_BASE_URL: 'https://api.deepseek.com',
      }),
    );
    expect(client).toBeInstanceOf(DeepSeekAiClient);
    expect(client.enabled).toBe(true);
  });

  it('the disabled client throws if it is ever called', async () => {
    const client = new DisabledAiClient();
    await expect(
      client.chat({
        feature: 'SUMMARY',
        model: 'm',
        system: 's',
        user: 'u',
        maxTokens: 1,
        thinking: { type: 'disabled' },
        userId: 'mars-system',
        timeoutMs: 1,
      }),
    ).rejects.toThrow();
    await expect(
      client.ocr({
        bytes: new Uint8Array(),
        fileName: 'f',
        mimeType: 'image/png',
        timeoutMs: 1,
      }),
    ).rejects.toThrow();
  });
});
