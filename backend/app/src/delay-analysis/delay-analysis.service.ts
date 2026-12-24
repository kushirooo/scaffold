import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiService } from '../ai/ai.service.js';
import { AI_RATE_LIMITED_MESSAGE } from '../ai/ai-rate-limiter.js';
import { startOfDayInTimeZone } from '../ai/day-start.js';
import type { Fact } from '../ai/guardrails/index.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { apiError } from '../common/api-error.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  buildFallbackAnalysis,
  buildNoneAnalysis,
} from './delay-analysis.fallback.js';
import { buildAnalysisFacts } from './delay-analysis.facts.js';
import {
  buildAnalysisData,
  DELAY_ANALYSIS_SYSTEM_PROMPT,
} from './delay-analysis.prompt.js';
import { validateAnalysisReply } from './delay-analysis.validator.js';
import {
  DELAY_CAUSE_LABELS,
  DELAY_SEVERITY_LABELS,
  type AnalysisContent,
  type AnalysisFactor,
  type AnalysisSuggestion,
  type DelayCause,
  type DelayIndicators,
  type DelaySeverityValue,
  type SuggestionAction,
  type SuggestionTargetType,
} from './delay-analysis.types.js';
import {
  DelayIndicatorsService,
  type DelayIndicatorSnapshot,
} from './delay-indicators.service.js';

/** Contract 5.7: manual analyses per project and day. */
export const MANUAL_ANALYSES_PER_DAY = 10;
/** Contract 13.2: the list holds the newest 5. */
export const ANALYSIS_LIST_LIMIT = 5;
/** Contract 5.2: the analysis call. */
export const ANALYSIS_MAX_TOKENS = 4000;
export const ANALYSIS_TIMEOUT_MS = 40_000;

export interface DelayAnalysisResponse {
  id: string;
  projectId: string;
  trigger: 'AUTO' | 'MANUAL';
  severity: DelaySeverityValue;
  severityReasons: string[];
  primaryCause: {
    code: DelayCause;
    label: string;
    explanation: string;
    evidence: string[];
  } | null;
  factors: Array<{
    cause: DelayCause;
    label: string;
    text: string;
    evidence: string[];
  }>;
  suggestions: Array<{
    text: string;
    actionType: SuggestionAction;
    targetType: SuggestionTargetType;
    targetId: string;
    targetTitle: string;
    factorIndex: number;
    evidence: string[];
  }>;
  explanation: string;
  indicators: DelayIndicators;
  facts: Fact[];
  source: 'AI' | 'RULES';
  model: string | null;
  generatedAt: string;
  requestedByName: string | null;
}

export interface AnalyseParams {
  projectId: string;
  trigger: 'AUTO' | 'MANUAL';
  /** Fires when the job's lease is about to end (AUTO). */
  signal?: AbortSignal;
  /** A snapshot that the caller already took, so it is not taken twice. */
  snapshot?: DelayIndicatorSnapshot;
  /** The signed-in PM, for a `MANUAL` analysis. */
  requester?: { id: string; fullName: string };
}

/** The job's signal fired: nothing was stored. */
export class AnalysisAbortedError extends Error {
  constructor() {
    super('The analysis was aborted.');
    this.name = 'AnalysisAbortedError';
  }
}

/** A JSON column read back. Only this service writes it, in this shape. */
function readJson<T>(value: Prisma.JsonValue): T {
  return value as unknown as T;
}

/** A value for a JSON column. */
function toJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value));
}

/**
 * Delay analysis (Sprint 3 contract 13.2, 13.3). It never fails because AI is
 * unavailable: with a blank key, a reached ceiling or a bad reply it stores a
 * rule-based analysis labelled `RULES` (contract 1.6, 5.5).
 */
@Injectable()
export class DelayAnalysisService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly indicators: DelayIndicatorsService,
    private readonly ai: AiService,
  ) {}

  /** The newest 5 analyses of the project (contract 13.2). */
  async list(projectId: string): Promise<DelayAnalysisResponse[]> {
    const rows = await this.prisma.delayAnalysis.findMany({
      where: { projectId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: ANALYSIS_LIST_LIMIT,
    });
    return rows.map((row) => this.toResponse(row));
  }

  /**
   * "Analyse now" (contract 13.3). The daily limit counts the stored `MANUAL`
   * rows; a limited request makes no model call and stores nothing.
   *
   * Accepted race: the count is read from stored rows (contract 5.7) and is
   * not locked, because holding a lock during a model call of up to 90
   * seconds would tie up a pool connection. Parallel requests from the same
   * PM can pass the limit by a few; the daily token ceiling still caps the
   * cost.
   */
  async analyseNow(
    user: AuthenticatedUser,
    projectId: string,
  ): Promise<DelayAnalysisResponse> {
    const timeZone = this.config.getOrThrow<string>('APP_TIMEZONE');
    const today = await this.prisma.delayAnalysis.count({
      where: {
        projectId,
        trigger: 'MANUAL',
        createdAt: { gte: startOfDayInTimeZone(timeZone) },
      },
    });
    if (today >= MANUAL_ANALYSES_PER_DAY) {
      throw apiError(
        HttpStatus.TOO_MANY_REQUESTS,
        'AI_RATE_LIMITED',
        AI_RATE_LIMITED_MESSAGE,
      );
    }
    return this.analyse({
      projectId,
      trigger: 'MANUAL',
      requester: { id: user.id, fullName: user.fullName },
    });
  }

  /** Steps 2 to 6 of contract 13.3. No access check lives here. */
  async analyse(params: AnalyseParams): Promise<DelayAnalysisResponse> {
    if (params.signal?.aborted) {
      throw new AnalysisAbortedError();
    }
    const snapshot =
      params.snapshot ?? (await this.indicators.snapshot(params.projectId));
    const { indicators } = snapshot;

    let content: AnalysisContent;
    let facts: Fact[] = [];
    let source: 'AI' | 'RULES' = 'RULES';
    let model: string | null = null;

    if (!indicators.hasDelay) {
      // Nothing is wrong: no model call.
      content = buildNoneAnalysis(snapshot.today);
    } else {
      const analysisFacts = buildAnalysisFacts(snapshot);
      const { registry } = analysisFacts;
      facts = registry.facts();
      const result = await this.ai.generateJson<AnalysisContent>({
        feature: 'DELAY_ANALYSIS',
        model: this.config.getOrThrow<string>('DEEPSEEK_ANALYSIS_MODEL'),
        system: DELAY_ANALYSIS_SYSTEM_PROMPT,
        data: buildAnalysisData({
          severity: snapshot.severity,
          severityReasons: snapshot.severityReasonsForModel,
          allowedCauses: snapshot.allowedCauses,
          facts,
        }),
        maxTokens: ANALYSIS_MAX_TOKENS,
        thinking: { type: 'enabled', effort: 'low' },
        timeoutMs: ANALYSIS_TIMEOUT_MS,
        projectId: params.projectId,
        validate: (parsed) =>
          validateAnalysisReply(parsed, registry, {
            allowedCauses: snapshot.allowedCauses,
            activeIndicatorCount: indicators.active.length,
            titleOf: (factId) => analysisFacts.titles.get(factId),
          }),
      });
      if (result.ok) {
        content = result.value;
        source = 'AI';
        model = result.model;
      } else {
        content = buildFallbackAnalysis(snapshot, analysisFacts);
      }
    }

    // The lease may have ended during the model call: store nothing then.
    if (params.signal?.aborted) {
      throw new AnalysisAbortedError();
    }
    const row = await this.prisma.$transaction(async (tx) => {
      const created = await tx.delayAnalysis.create({
        data: {
          projectId: params.projectId,
          trigger: params.trigger,
          severity: snapshot.severity,
          severityReasons: toJson(snapshot.severityReasons),
          primaryCause: content.primaryCause
            ? toJson(content.primaryCause)
            : undefined,
          factors: toJson(content.factors),
          suggestions: toJson(content.suggestions),
          explanation: content.explanation,
          indicators: toJson(indicators),
          facts: toJson(facts),
          fingerprint: indicators.fingerprint,
          source,
          model,
          requestedBy:
            params.trigger === 'MANUAL' ? params.requester?.id : null,
          requestedByName:
            params.trigger === 'MANUAL' ? params.requester?.fullName : null,
        },
      });
      // An automatic analysis tells the PM (contract 15). Never a manual one.
      if (params.trigger === 'AUTO') {
        await tx.notification.create({
          data: {
            userId: snapshot.project.ownerId,
            projectId: params.projectId,
            type: 'DELAY_ANALYSIS_READY',
            title: 'Delay analysis ready',
            message: `${DELAY_SEVERITY_LABELS[snapshot.severity]} delay risk in ${snapshot.project.name}. Open the analysis to see the causes and suggestions.`,
          },
        });
      }
      return created;
    });

    return this.toResponse(row);
  }

  private toResponse(
    row: Prisma.DelayAnalysisGetPayload<object>,
  ): DelayAnalysisResponse {
    const primary = row.primaryCause
      ? readJson<{
          cause: DelayCause;
          explanation: string;
          evidence: string[];
        }>(row.primaryCause)
      : null;
    return {
      id: row.id,
      projectId: row.projectId,
      trigger: row.trigger,
      severity: row.severity,
      severityReasons: readJson<string[]>(row.severityReasons),
      primaryCause: primary
        ? {
            code: primary.cause,
            label: DELAY_CAUSE_LABELS[primary.cause],
            explanation: primary.explanation,
            evidence: primary.evidence,
          }
        : null,
      factors: readJson<AnalysisFactor[]>(row.factors).map((factor) => ({
        cause: factor.cause,
        label: DELAY_CAUSE_LABELS[factor.cause],
        text: factor.text,
        evidence: factor.evidence,
      })),
      suggestions: readJson<AnalysisSuggestion[]>(row.suggestions),
      explanation: row.explanation,
      indicators: readJson<DelayIndicators>(row.indicators),
      facts: readJson<Fact[]>(row.facts),
      source: row.source,
      model: row.model,
      generatedAt: row.createdAt.toISOString(),
      requestedByName: row.trigger === 'MANUAL' ? row.requestedByName : null,
    };
  }
}
