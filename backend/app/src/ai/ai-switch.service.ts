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
  /**
   * Counts the writes this instance has made. A read that started before a
   * write may finish after it, so it keeps its result only when the count is
   * unchanged.
   */
  private generation = 0;
  private readonly turnedOnListeners: Array<() => void> = [];

  constructor(private readonly prisma: PrismaService) {}

  /** The last known value, with no read. Used where the caller cannot wait. */
  get cachedEnabled(): boolean {
    return this.enabled;
  }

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

  /**
   * Runs `listener` each time the switch goes from off to on, whether this
   * instance flipped it or a read found it flipped elsewhere. A throwing
   * listener is ignored.
   */
  onTurnedOn(listener: () => void): void {
    this.turnedOnListeners.push(listener);
  }

  /** The stored switch for the Admin card. A failed read gives the cached value. */
  async state(): Promise<AiSwitchState> {
    const generation = this.generation;
    try {
      const row = await this.prisma.aiSettings.findUnique({
        where: { id: SETTINGS_ID },
      });
      if (generation !== this.generation) {
        // A write finished while this read was running: the read may be stale.
        return { ...toState(row), enabled: this.enabled };
      }
      this.adopt(row?.enabled ?? true);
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
    const generation = this.generation;
    try {
      const row = await this.prisma.aiSettings.findUnique({
        where: { id: SETTINGS_ID },
        select: { enabled: true },
      });
      // Drop the result when a write finished while the read was running.
      if (generation === this.generation) this.adopt(row?.enabled ?? true);
    } catch {
      // Keep the last value; try again after the interval.
      if (generation === this.generation) this.checkedAt = Date.now();
    }
  }

  /** A write made here: the new value wins over any read still in flight. */
  private remember(enabled: boolean): void {
    this.generation += 1;
    this.adopt(enabled);
  }

  private adopt(enabled: boolean): void {
    const wasOff = !this.enabled;
    this.enabled = enabled;
    this.checkedAt = Date.now();
    if (wasOff && enabled) this.notifyTurnedOn();
  }

  private notifyTurnedOn(): void {
    for (const listener of this.turnedOnListeners) {
      try {
        listener();
      } catch {
        // A listener must never break the switch.
      }
    }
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
