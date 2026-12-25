import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { apiError } from '../common/api-error.js';
import { AiSwitchService } from './ai-switch.service.js';

export const AI_SWITCH_INVALID_MESSAGE =
  'Choose on or off for the AI features.';
export const AI_SWITCH_OFF_MESSAGE = 'AI features turned off.';
export const AI_SWITCH_ON_MESSAGE = 'AI features turned on.';

/** `PATCH /ai/settings`: validates `{ enabled: boolean }` and flips the switch. */
@Injectable()
export class AiSettingsService {
  constructor(private readonly aiSwitch: AiSwitchService) {}

  async update(admin: AuthenticatedUser, body: unknown) {
    const enabled = readEnabled(body);
    const data = await this.aiSwitch.setEnabled(enabled, admin);
    return {
      message: enabled ? AI_SWITCH_ON_MESSAGE : AI_SWITCH_OFF_MESSAGE,
      data,
    };
  }
}

/** The body must be exactly `{ enabled: boolean }`. */
function readEnabled(body: unknown): boolean {
  if (typeof body === 'object' && body !== null && !Array.isArray(body)) {
    const keys = Object.keys(body);
    const { enabled } = body as Record<string, unknown>;
    if (keys.length === 1 && typeof enabled === 'boolean') return enabled;
  }
  throw apiError(
    HttpStatus.BAD_REQUEST,
    'VALIDATION_FAILED',
    AI_SWITCH_INVALID_MESSAGE,
  );
}
