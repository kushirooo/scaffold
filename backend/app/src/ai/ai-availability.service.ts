import {
  Inject,
  Injectable,
  Logger,
  type OnModuleInit,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AI_CLIENT, AiProviderError, type AiClient } from './ai-client.js';
import { AiSwitchService } from './ai-switch.service.js';
import { AiUsageService } from './ai-usage.service.js';

type Reason =
  'KEY_REJECTED' | 'NO_CREDIT' | 'PROVIDER_DOWN' | 'DAILY_LIMIT' | 'TURNED_OFF';
const MINUTE = 60_000;

// Sprint 3 §4.12. A per-process observation only. It never gates a request.
@Injectable()
export class AiAvailabilityService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AiAvailabilityService.name);
  private accountIssue: Reason | null = null;
  private unavailableUntil = 0;
  private overDailyLimit = false;
  private loggedState: string;
  private timer?: ReturnType<typeof setInterval>;
  constructor(
    @Inject(AI_CLIENT) private readonly client: AiClient,
    private readonly config: ConfigService,
    private readonly usage: AiUsageService,
    private readonly aiSwitch?: AiSwitchService,
  ) {
    this.loggedState = this.currentKey();
  }

  onModuleInit() {
    if (
      !this.client.enabled ||
      !this.config.getOrThrow<boolean>('AI_JOBS_ENABLED') ||
      !this.config.getOrThrow<string>('DEEPSEEK_API_KEY')
    )
      return;
    void this.checkBalance();
    // A stale NO_CREDIT clears at once when an Admin turns AI back on.
    this.aiSwitch?.onTurnedOn(() => void this.checkBalance());
    this.timer = setInterval(() => void this.checkBalance(), 5 * MINUTE);
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async status(isAdmin: boolean) {
    if (!this.client.enabled)
      return { enabled: false, state: 'NOT_SET_UP', reason: null };
    this.overDailyLimit = await this.usage.isOverDailyLimit();
    await this.aiSwitch?.isEnabled();
    const { state, reason } = this.observe();
    return { enabled: true, state, reason: isAdmin ? reason : null };
  }

  // The computed state, in the order of the §4.12 table.
  private compute(): { state: string; reason: Reason | null } {
    if (!this.client.enabled) return { state: 'NOT_SET_UP', reason: null };
    // The Admin switch comes first: nothing else matters while AI is off.
    if (this.aiSwitch && !this.aiSwitch.cachedEnabled)
      return { state: 'UNAVAILABLE', reason: 'TURNED_OFF' };
    let reason = this.accountIssue;
    if (!reason && this.overDailyLimit) reason = 'DAILY_LIMIT';
    if (!reason && Date.now() < this.unavailableUntil) reason = 'PROVIDER_DOWN';
    return { state: reason ? 'UNAVAILABLE' : 'ON', reason };
  }

  private currentKey() {
    const { state, reason } = this.compute();
    return state + ':' + (reason ?? '');
  }

  // One application log line on each change of state. Never the key or balance.
  private observe() {
    const current = this.compute();
    const key = current.state + ':' + (current.reason ?? '');
    if (key !== this.loggedState) {
      this.loggedState = key;
      this.logger.log({
        event: 'ai_state_changed',
        state: current.state,
        reason: current.reason,
      });
    }
    return current;
  }

  succeeded() {
    this.accountIssue = null;
    this.unavailableUntil = 0;
    // AiService only calls the model while under the ceiling.
    this.overDailyLimit = false;
    this.observe();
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
    this.observe();
    return transient;
  }

  private async switchedOn(): Promise<boolean> {
    return this.aiSwitch ? this.aiSwitch.isEnabled() : true;
  }

  private async checkBalance() {
    // No balance request while the Admin switch is off; the next tick after it
    // is turned back on checks again.
    if (!(await this.switchedOn())) return;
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
    try {
      this.overDailyLimit = await this.usage.isOverDailyLimit();
    } catch {
      // Keep the last known value; the next status() read refreshes it.
    }
    this.observe();
  }
}
