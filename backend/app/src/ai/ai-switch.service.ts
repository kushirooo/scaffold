import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

/** How long a read of the switch is trusted before the database is asked again. */
export const AI_SWITCH_REFRESH_MS = 15_000;
/** The one row of `ai_settings`. */
const SETTINGS_ID = 1;

/** What the Admin card shows about the switch. */
export interface AiSwitchState {
  enabled: boolean;
  updatedByName: string | null;
  /** ISO 8601, or null when nobody has changed the switch yet. */
  updatedAt: string | null;
}

/** The admin who flips the switch. */
export interface AiSwitchAdmin {
  id: string;
  fullName: string;
}

/**
 * The Admin switch for every AI feature. `AiService` asks `isEnabled()` before
 * each provider call. The value is cached in memory and read again from the
 * database at most every 15 seconds, so every app instance follows a change
 * within about that time. A missing row means on. It never throws: a failed
 * read keeps the last value.
 */
@Injectable()
export class AiSwitchService {
  private readonly logger = new Logger(AiSwitchService.name);
  private enabled = true;
  private checkedAt = 0;
  private reading?: Promise<void>;

  constructor(private readonly prisma: PrismaService) {}

  /** True when the AI features may run. Never rejects. */
  async isEnabled(): Promise<boolean> {
    if (Date.now() - this.checkedAt >= AI_SWITCH_REFRESH_MS) {
      this.reading ??= this.refresh().finally(() => {
        this.reading = undefined;
      });
      await this.reading;
    }
    return this.enabled;
  }

  /** The stored switch for the Admin card. A failed read gives the cached value. */
  async state(): Promise<AiSwitchState> {
    try {
      const row = await this.prisma.aiSettings.findUnique({
        where: { id: SETTINGS_ID },
      });
      this.remember(row?.enabled ?? true);
      return toState(row);
    } catch {
      return { enabled: this.enabled, updatedByName: null, updatedAt: null };
    }
  }

  /** Stores the switch and applies it on this instance at once. */
  async setEnabled(
    enabled: boolean,
    admin: AiSwitchAdmin,
  ): Promise<AiSwitchState> {
    const data = {
      enabled,
      updatedBy: admin.id,
      updatedByName: admin.fullName,
    };
    const row = await this.prisma.aiSettings.upsert({
      where: { id: SETTINGS_ID },
      create: { id: SETTINGS_ID, ...data },
      update: data,
    });
    this.remember(row.enabled);
    this.logger.log({ event: 'ai_switch_changed', enabled, by: admin.id });
    return toState(row);
  }

  private async refresh(): Promise<void> {
    try {
      const row = await this.prisma.aiSettings.findUnique({
        where: { id: SETTINGS_ID },
        select: { enabled: true },
      });
      this.enabled = row?.enabled ?? true;
    } catch {
      // Keep the last value; try again after the interval.
    }
    this.checkedAt = Date.now();
  }

  private remember(enabled: boolean): void {
    this.enabled = enabled;
    this.checkedAt = Date.now();
  }
}

function toState(
  row: {
    enabled: boolean;
    updatedByName: string | null;
    updatedAt: Date;
  } | null,
): AiSwitchState {
  return {
    enabled: row?.enabled ?? true,
    updatedByName: row?.updatedByName ?? null,
    updatedAt: row ? row.updatedAt.toISOString() : null,
  };
}
