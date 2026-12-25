import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiSwitchService } from './ai-switch.service.js';

export type AiCreditError = 'UNREACHABLE' | 'KEY_REJECTED' | 'NO_CREDIT';

export interface AiCreditBalance {
  currency: string;
  total: number;
}

/** The last good read of the DeepSeek balance. Kept in memory only. */
export interface AiCreditReading {
  isAvailable: boolean;
  balances: AiCreditBalance[];
  checkedAt: Date;
}

export interface AiCreditSnapshot {
  reading: AiCreditReading | null;
  lastError: AiCreditError | null;
}

/** `OFF`: a key is set but `AI_JOBS_ENABLED=false`. `NOT_SET_UP`: the key is blank. */
export type AiCreditCheck = 'ON' | 'OFF' | 'NOT_SET_UP';

const MINUTE = 60_000;
const TIMEOUT_MS = 10_000;

/**
 * Admin-only view of the DeepSeek balance. One free `GET /user/balance` at
 * boot and every five minutes, with a 10-second timeout and no retry. It
 * never runs when the key is blank or `AI_JOBS_ENABLED=false`, like the
 * availability check. The balance lives in memory: it is never stored, never
 * logged, and a failed read keeps the last good value.
 */
@Injectable()
export class AiCreditService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AiCreditService.name);
  private reading: AiCreditReading | null = null;
  private lastError: AiCreditError | null = null;
  private running = false;
  private timer?: ReturnType<typeof setInterval>;

  constructor(
    private readonly config: ConfigService,
    private readonly aiSwitch?: AiSwitchService,
  ) {}

  onModuleInit() {
    if (!this.shouldRun()) return;
    void this.refresh();
    // Read the balance again at once when an Admin turns AI back on.
    this.aiSwitch?.onTurnedOn(() => void this.refresh());
    this.timer = setInterval(() => void this.refresh(), 5 * MINUTE);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  /** What the last checks found. Never calls the provider. */
  snapshot(): AiCreditSnapshot {
    return { reading: this.reading, lastError: this.lastError };
  }

  /** Whether the balance check runs at all, for the Admin card to explain. */
  checkMode(): AiCreditCheck {
    if (!this.config.getOrThrow<string>('DEEPSEEK_API_KEY'))
      return 'NOT_SET_UP';
    return this.config.getOrThrow<boolean>('AI_JOBS_ENABLED') ? 'ON' : 'OFF';
  }

  private shouldRun(): boolean {
    return this.checkMode() === 'ON';
  }

  /** One balance read. Public so a test can drive it without the timer. */
  async refresh(): Promise<void> {
    if (this.running || !this.shouldRun()) return;
    this.running = true;
    try {
      // No balance request while the Admin switch is off.
      if (this.aiSwitch && !(await this.aiSwitch.isEnabled())) return;
      const outcome = await this.read();
      if ('error' in outcome) {
        this.lastError = outcome.error;
        // Only the reason is logged, never the body, the key or an amount.
        this.logger.warn({
          event: 'ai_credit_check_failed',
          reason: outcome.error,
        });
      } else {
        this.reading = outcome.reading;
        this.lastError = null;
      }
    } finally {
      this.running = false;
    }
  }

  private async read(): Promise<
    { reading: AiCreditReading } | { error: AiCreditError }
  > {
    const key = this.config.getOrThrow<string>('DEEPSEEK_API_KEY');
    const base = this.config
      .getOrThrow<string>('DEEPSEEK_BASE_URL')
      .replace(/\/+$/, '');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetch(base + '/user/balance', {
        headers: { Authorization: 'Bearer ' + key },
        redirect: 'error',
        signal: controller.signal,
      });
      if (response.status === 401) return { error: 'KEY_REJECTED' };
      if (response.status === 402) return { error: 'NO_CREDIT' };
      if (!response.ok) return { error: 'UNREACHABLE' };
      const reading = parseBalance(await response.json(), new Date());
      return reading ? { reading } : { error: 'UNREACHABLE' };
    } catch {
      return { error: 'UNREACHABLE' };
    } finally {
      clearTimeout(timeout);
    }
  }
}

/** Reads `{ is_available, balance_infos }`. Null when the shape is wrong. */
export function parseBalance(
  body: unknown,
  checkedAt: Date,
): AiCreditReading | null {
  if (typeof body !== 'object' || body === null) return null;
  const { is_available: isAvailable, balance_infos: infos } = body as Record<
    string,
    unknown
  >;
  if (typeof isAvailable !== 'boolean' || !Array.isArray(infos)) return null;
  const balances: AiCreditBalance[] = [];
  for (const info of infos as unknown[]) {
    if (typeof info !== 'object' || info === null) return null;
    const { currency, total_balance: raw } = info as Record<string, unknown>;
    if (typeof currency !== 'string' || currency === '') return null;
    if (typeof raw === 'string' ? raw.trim() === '' : typeof raw !== 'number')
      return null;
    const total = Number(raw);
    if (!Number.isFinite(total)) return null;
    balances.push({ currency, total });
  }
  return { isAvailable, balances, checkedAt };
}
