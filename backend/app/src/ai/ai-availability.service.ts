import {
  Inject,
  Injectable,
  type OnModuleInit,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AI_CLIENT, AiProviderError, type AiClient } from './ai-client.js';
import { AiUsageService } from './ai-usage.service.js';

type Reason = 'KEY_REJECTED' | 'NO_CREDIT' | 'PROVIDER_DOWN' | 'DAILY_LIMIT';
const MINUTE = 60_000;

// Sprint 3 §4.12. A per-process observation only. It never gates a request.
@Injectable()
export class AiAvailabilityService implements OnModuleInit, OnModuleDestroy {
  private accountIssue: Reason | null = null;
  private unavailableUntil = 0;
  private timer?: ReturnType<typeof setInterval>;
  constructor(
    @Inject(AI_CLIENT) private readonly client: AiClient,
    private readonly config: ConfigService,
    private readonly usage: AiUsageService,
  ) {}

  onModuleInit() {
    if (
      !this.client.enabled ||
      !this.config.getOrThrow<boolean>('AI_JOBS_ENABLED') ||
      !this.config.getOrThrow<string>('DEEPSEEK_API_KEY')
    )
      return;
    void this.checkBalance();
    this.timer = setInterval(() => void this.checkBalance(), 5 * MINUTE);
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async status(isAdmin: boolean) {
    if (!this.client.enabled)
      return { enabled: false, state: 'NOT_SET_UP', reason: null };
    let reason = this.accountIssue;
    if (!reason && (await this.usage.isOverDailyLimit()))
      reason = 'DAILY_LIMIT';
    if (!reason && Date.now() < this.unavailableUntil) reason = 'PROVIDER_DOWN';
    return {
      enabled: true,
      state: reason ? 'UNAVAILABLE' : 'ON',
      reason: isAdmin ? reason : null,
    };
  }

  succeeded() {
    this.accountIssue = null;
    this.unavailableUntil = 0;
  }

  // Track consecutive transient attempts within a single request.
  failed(error: unknown, previousTransient: boolean) {
    if (!(error instanceof AiProviderError)) return false;
    if (error.status === 401) this.accountIssue = 'KEY_REJECTED';
    if (error.status === 402) this.accountIssue = 'NO_CREDIT';
    const transient =
      error.kind === 'timeout' ||
      error.kind === 'network' ||
      error.status === 408 ||
      error.status === 429 ||
      (error.status ?? 0) >= 500;
    if (transient && previousTransient)
      this.unavailableUntil = Date.now() + 10 * MINUTE;
    return transient;
  }

  private async checkBalance() {
    const key = this.config.getOrThrow<string>('DEEPSEEK_API_KEY');
    const base = this.config
      .getOrThrow<string>('DEEPSEEK_BASE_URL')
      .replace(/\/+$/, '');
    try {
      const response = await fetch(base + '/user/balance', {
        headers: { Authorization: 'Bearer ' + key },
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      });
      if (response.status === 401) this.accountIssue = 'KEY_REJECTED';
      else if (response.status === 402) this.accountIssue = 'NO_CREDIT';
      else if (
        response.status === 408 ||
        response.status === 429 ||
        response.status >= 500
      )
        this.unavailableUntil = Date.now() + 10 * MINUTE;
      else if (response.ok) {
        const balance = (await response.json()) as {
          is_available?: boolean;
        } | null;
        if (balance?.is_available === true) this.accountIssue = null;
        if (balance?.is_available === false) this.accountIssue = 'NO_CREDIT';
      }
    } catch (error) {
      if (!(error instanceof SyntaxError))
        this.unavailableUntil = Date.now() + 10 * MINUTE;
    }
  }
}
