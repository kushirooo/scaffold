import { AiAvailabilityService } from './ai-availability.service.js';
import { DEFAULT_DEEPSEEK_BASE_URL } from '../config/env.validation.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AiService } from './ai.service.js';
import { DeepSeekAiClient } from './deepseek-ai.client.js';
import { DisabledAiClient } from './disabled-ai.client.js';

/**
 * `new PrismaService()` returns the extended client that Prisma builds, not the
 * object `this` pointed to, so `instanceof PrismaService` is false for it. The
 * constructor check covers that case; `instanceof` stays for subclasses.
 */
function isPrismaService(instance: unknown): boolean {
  return (
    instance instanceof PrismaService ||
    (typeof instance === 'object' &&
      instance !== null &&
      (instance as { constructor?: unknown }).constructor === PrismaService)
  );
}

/**
 * Which providers `@nestjs/observe` must not wrap (Sprint 3 §5.8). Observe
 * proxies provider instances, and a proxy of the Prisma client breaks it. The
 * AI classes are skipped so prompts, replies and the key never reach traces.
 */
export function skipInstrumentation(instance: unknown): boolean {
  return (
    isPrismaService(instance) ||
    instance instanceof DeepSeekAiClient ||
    instance instanceof DisabledAiClient ||
    instance instanceof AiAvailabilityService ||
    instance instanceof AiService
  );
}

/**
 * True for a URL under `DEEPSEEK_BASE_URL`. Observe's outgoing HTTP option
 * `ignore` uses it, so a call to the provider gets no span and no trace header
 * (`x-request-id`). The variable is read on each call, because the `.env` file
 * is loaded after this module is imported.
 */
export function isAiProviderUrl(
  url: string,
  baseUrl: string | undefined = process.env.DEEPSEEK_BASE_URL,
): boolean {
  const base = (baseUrl?.trim() || DEFAULT_DEEPSEEK_BASE_URL).replace(
    /\/+$/,
    '',
  );
  if (!url.startsWith(base)) {
    return false;
  }
  const next = url.charAt(base.length);
  return next === '' || next === '/' || next === '?' || next === '#';
}
