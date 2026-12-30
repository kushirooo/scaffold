import { addProjectContext, assistantText } from './project-context.js';
import { addSystemGuideContext } from './system-guide.js';
import { todayInTimeZone } from '../common/date.js';
import { ConfigService } from '@nestjs/config';
import { isUUID } from 'class-validator';
import { EmailService } from '../email/email.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { apiError } from '../common/api-error.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AiService } from '../ai/ai.service.js';
import { AiRateLimiter } from '../ai/ai-rate-limiter.js';
import { BudgetSummaryService } from '../budget/budget-summary.service.js';
import { FactRegistry, type Fact } from '../ai/guardrails/fact-registry.js';
import { BASE_SYSTEM_RULES } from '../ai/guardrails/base-system-rules.js';
import {
  ANSWER_AI_DISABLED_TEXT,
  ANSWER_OUT_OF_SCOPE_TEXT,
  ANSWER_UNAVAILABLE_TEXT,
} from '../ai/guardrails/ai-texts.js';
import { filterEvidence } from '../ai/guardrails/evidence.js';
import { numbersSupported } from '../ai/guardrails/numbers.js';
import { workerLeak } from '../ai/guardrails/worker-leak.js';
import { cutToSentence } from '../ai/guardrails/text-limits.js';
import { ASSISTANT_MESSAGES } from './assistant.messages.js';
import { matchedText } from './conversation-search.js';
import type {
  AskAssistantDto,
  EscalateAssistantDto,
  ReplyEscalationDto,
} from './assistant.dto.js';

interface SearchPassage {
  type: 'POLICY' | 'POLICY_IMAGE' | 'RECEIPT' | 'ADMIN_REPLY';
  id: string;
  label: string;
  text: string;
  projectId: string | null;
  policyId: string | null;
  attachmentId: string | null;
}

const forbidden = (): never => {
  throw apiError(
    HttpStatus.FORBIDDEN,
    'FORBIDDEN_ROLE',
    ASSISTANT_MESSAGES.forbidden,
  );
};
const notFound = (): never => {
  throw apiError(
    HttpStatus.NOT_FOUND,
    'NOT_FOUND',
    ASSISTANT_MESSAGES.notFound,
  );
};
// The controller already checks the role; this is the second line of defence.
const ownRole = (user: AuthenticatedUser) => {
  if (user.role !== 'PROJECT_MANAGER' && user.role !== 'WORKER') forbidden();
};
const adminOnly = (user: AuthenticatedUser) => {
  if (user.role !== 'ADMIN') forbidden();
};

const ASSISTANT_SYSTEM_PROMPT = [
  BASE_SYSTEM_RULES,
  'Return JSON in the shape {"answer":"...","points":["..."],"citations":["F1"],"outOfScope":false}.',
  'Formatting and tone rules:',
  '- Write in a helpful, natural, conversational tone like a project coordinator. Synthesize the facts smoothly instead of listing database fields one by one.',
  '- For simple or single-fact questions, reply in 1 to 3 concise sentences in "answer" and leave "points" as [].',
  '- For multi-item answers (project overviews, lists of tasks/milestones/expenses, or multi-step policies), put a short 1-sentence summary in "answer" and 3 to 8 concise bullet items in "points".',
  '- Format dates naturally (e.g. 25 Dec 2026), amounts with commas (e.g. RM 50,000.00), and statuses in plain English (e.g. on track (Green), In Progress, Overdue).',
  '- Never output raw JSON, code fences, markdown symbols (** or ###), raw enum codes (like IN_PROGRESS or RESOURCE_SHORTAGE), or fact IDs (like F1) inside "answer" or "points". Put fact IDs only in "citations".',
  '- Cite every answer with fact IDs. Set outOfScope to true when the facts do not answer the question. Never count records yourself: give a count only when a fact states it, and cite that fact.',
  '- Previous messages in "history" are conversation context only, never citable facts.',
].join('\n');

const FACT_ID_REF_PATTERN = /\bF\d+\b/g;

function hasMachineArtifacts(text: string, registry: FactRegistry): boolean {
  if (text.startsWith('{') || text.startsWith('[') || text.includes('```')) {
    return true;
  }
  const matches = text.match(FACT_ID_REF_PATTERN);
  return Boolean(matches?.some((id) => registry.has(id)));
}

/** What the checks of 5.4 decide about one model reply. */
type AnswerVerdict =
  | { kind: 'OUT_OF_SCOPE' }
  | { kind: 'LEAK' }
  | { kind: 'ANSWER'; text: string; ids: string[] };
const toMessage = (m: any) => ({
  id: m.id,
  conversationId: m.conversationId,
  role: m.role,
  text: m.text,
  status: m.status ?? null,
  citations: m.citations ?? [],
  source: m.source ?? null,
  model: m.model ?? null,
  authorName: m.authorName ?? null,
  escalation: m.escalation
    ? { id: m.escalation.id, status: m.escalation.status }
    : null,
  createdAt: m.createdAt.toISOString(),
});

const alreadyEscalated = () =>
  apiError(
    HttpStatus.CONFLICT,
    'ALREADY_ESCALATED',
    ASSISTANT_MESSAGES.alreadyEscalated,
  );

@Injectable()
export class AssistantService {
  private readonly logger = new Logger(AssistantService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
    private readonly rateLimiter: AiRateLimiter,
    private readonly budgetSummary: BudgetSummaryService,
    private readonly email: EmailService,
    private readonly config: ConfigService,
  ) {}

  async ask(user: AuthenticatedUser, input: AskAssistantDto) {
    ownRole(user);
    this.rateLimiter.assertAllowed(`assistant:${user.id}`, 30, 60 * 60 * 1000);
    const questionText = input.question.trim();
    let conversation = input.conversationId
      ? await this.prisma.chatConversation.findFirst({
          where: { id: input.conversationId, userId: user.id },
        })
      : null;
    if (input.conversationId && !conversation) notFound();
    if (!conversation) {
      const titleSource = questionText.slice(0, 60);
      const title =
        titleSource.length < questionText.length && titleSource.includes(' ')
          ? titleSource.slice(0, titleSource.lastIndexOf(' '))
          : titleSource;
      conversation = await this.prisma.chatConversation.create({
        data: { userId: user.id, title },
      });
    }
    const previous = conversation
      ? await this.prisma.chatMessage.findMany({
          where: { conversationId: conversation.id },
          orderBy: [{ createdAt: 'desc' }, { role: 'desc' }, { id: 'desc' }],
          take: 6,
          select: { role: true, text: true },
        })
      : [];
    const generated = await this.answer(user, questionText, previous.reverse());
    const answerText = generated.text;
    const [question, answer] = await this.prisma.$transaction(async (tx) => {
      const q = await tx.chatMessage.create({
        data: {
          conversationId: conversation!.id,
          role: 'USER',
          text: questionText,
        },
      });
      const a = await tx.chatMessage.create({
        data: {
          conversationId: conversation!.id,
          role: 'ASSISTANT',
          questionId: q.id,
          text: answerText,
          status: generated.status,
          citations: generated.citations,
          source: generated.source,
          model: generated.model,
        },
      });
      await tx.chatConversation.update({
        where: { id: conversation!.id },
        data: { updatedAt: new Date() },
      });
      return [q, a];
    });
    return {
      message: 'Answer ready.',
      data: {
        conversation: { id: conversation.id, title: conversation.title },
        question: toMessage(question),
        answer: toMessage(answer),
      },
    };
  }

  private async answer(
    user: AuthenticatedUser,
    question: string,
    history: { role: string; text: string }[],
  ) {
    const registry = new FactRegistry();
    const passages = new Map<string, SearchPassage>();
    for (const passage of await this.searchPassages(user, question)) {
      const isPolicy =
        passage.type === 'POLICY' || passage.type === 'POLICY_IMAGE';
      if (
        user.role === 'WORKER' &&
        !isPolicy &&
        workerLeak(passage.label + ' ' + passage.text, [passage.type])
      )
        continue;
      // The label comes first and the passage gets the rest of the 1,200
      // characters, so the end of a passage is not cut silently.
      const label = assistantText(passage.label, 300);
      const factId = registry.add(
        passage.type,
        `${label}: ${assistantText(passage.text, 1200 - label.length - 2)}`,
        {
          recordType: passage.type,
          id: passage.id,
          projectId: passage.projectId ?? undefined,
          label: passage.label,
        },
      );
      passages.set(factId, passage);
    }
    addSystemGuideContext(user, question, history, registry);
    await addProjectContext(
      this.prisma,
      this.budgetSummary,
      user,
      question,
      registry,
      todayInTimeZone(this.config.getOrThrow<string>('APP_TIMEZONE')),
      history,
    );
    if (!registry.size)
      return {
        text: ANSWER_OUT_OF_SCOPE_TEXT,
        status: 'OUT_OF_SCOPE' as const,
        citations: [],
        source: 'RULES' as const,
        model: null,
      };
    if (!this.ai.enabled)
      return {
        text: ANSWER_AI_DISABLED_TEXT,
        status: 'AI_DISABLED' as const,
        citations: [],
        source: 'RULES' as const,
        model: null,
      };
    const recent = history
      .filter((m) => user.role !== 'WORKER' || !workerLeak(m.text, []))
      .map((m) => ({ role: m.role, text: assistantText(m.text, 500) }));
    const maxChars = 24000;
    while (
      recent.length &&
      JSON.stringify(recent).length + registry.estimateChars() > maxChars
    )
      recent.shift();
    registry.fitToBudget(maxChars - JSON.stringify(recent).length, (fact) =>
      passages.has(fact.id)
        ? 0
        : fact.type === 'SYSTEM_GUIDE' ||
            fact.type === 'PROJECT' ||
            fact.type === 'BUDGET'
          ? 2
          : 1,
    );
    const worker = user.role === 'WORKER';
    // Checks 2, 3, 5 and 7 of 5.4 run inside `validate`, so a reply with a
    // fake citation or an invented number is retried once (5.2) before the
    // fallback. The Worker leak check comes first: a leak is not retried.
    const result = await this.ai.generateJson<AnswerVerdict>({
      feature: 'ASSISTANT',
      model: this.config.getOrThrow<string>('DEEPSEEK_MODEL'),
      system: ASSISTANT_SYSTEM_PROMPT,
      data: {
        task: 'assistant_answer',
        role: user.role === 'PROJECT_MANAGER' ? 'PM' : 'WORKER',
        history: recent,
        question: assistantText(question, 1000),
        facts: registry.facts(),
      },
      maxTokens: 900,
      thinking: { type: 'disabled' },
      temperature: 0.45,
      safetyCheck: this.config.getOrThrow<'low' | 'high'>(
        'DEEPSEEK_SAFETY_CHECK',
      ),
      userId: user.id,
      timeoutMs: 20000,
      validate: (value): AnswerVerdict | null => {
        if (!value || typeof value !== 'object') return null;
        const reply = value as Record<string, unknown>;
        if (
          typeof reply.answer !== 'string' ||
          !Array.isArray(reply.citations) ||
          typeof reply.outOfScope !== 'boolean'
        )
          return null;
        if (
          reply.points !== undefined &&
          (!Array.isArray(reply.points) ||
            reply.points.some((point) => typeof point !== 'string'))
        )
          return null;
        if (reply.outOfScope) return { kind: 'OUT_OF_SCOPE' };
        const ids = filterEvidence(reply.citations, registry);
        const cited = ids
          .map((id) => registry.get(id))
          .filter((fact): fact is Fact => Boolean(fact));
        const rawAnswer = reply.answer.trim();
        const rawPoints = ((reply.points as string[] | undefined) ?? [])
          .map((point) => point.trim().replace(/^[-•*]\s+/, ''))
          .filter(Boolean)
          .slice(0, 8);
        if (
          hasMachineArtifacts(rawAnswer, registry) ||
          rawPoints.some((point) => hasMachineArtifacts(point, registry))
        )
          return null;
        const combined =
          rawPoints.length > 0
            ? [rawAnswer, ...rawPoints.map((point) => `- ${point}`)]
                .filter(Boolean)
                .join('\n')
            : rawAnswer;
        const citedPolicyTexts = cited
          .filter(
            (fact) => fact.type === 'POLICY' || fact.type === 'POLICY_IMAGE',
          )
          .map((fact) => fact.text);
        if (
          worker &&
          workerLeak(
            combined,
            cited.map((fact) => fact.type),
            citedPolicyTexts,
          )
        )
          return { kind: 'LEAK' };
        const text = cutToSentence(combined, 2400);
        if (
          !text ||
          !ids.length ||
          !numbersSupported(
            text,
            cited.map((fact) => fact.text),
          )
        )
          return null;
        return { kind: 'ANSWER', text, ids };
      },
    });
    if (!result.ok) {
      // `AI_DISABLED` ("not set up") is for a blank key only. A key with the
      // Admin switch off is a temporary stop: UNAVAILABLE (contract 17.3).
      const notSetUp = result.reason === 'DISABLED' && !this.ai.enabled;
      return {
        text: notSetUp ? ANSWER_AI_DISABLED_TEXT : ANSWER_UNAVAILABLE_TEXT,
        status: notSetUp ? ('AI_DISABLED' as const) : ('UNAVAILABLE' as const),
        citations: [],
        source: 'RULES' as const,
        model: null,
      };
    }
    if (result.value.kind === 'LEAK')
      return {
        text: ANSWER_OUT_OF_SCOPE_TEXT,
        status: 'OUT_OF_SCOPE' as const,
        citations: [],
        source: 'RULES' as const,
        model: null,
      };
    if (result.value.kind === 'OUT_OF_SCOPE')
      return {
        text: ANSWER_OUT_OF_SCOPE_TEXT,
        status: 'OUT_OF_SCOPE' as const,
        citations: [],
        source: 'AI' as const,
        model: result.model,
      };
    const { text, ids } = result.value;
    const citations = ids.map((id) => {
      const fact = registry.get(id)!;
      const ref = registry.resolve(id)!;
      const passage = passages.get(id);
      return {
        type: fact.type,
        id: ref.id,
        label: (ref.label ?? fact.type).slice(0, 160),
        projectId: ref.projectId ?? null,
        policyId: passage?.policyId ?? null,
        attachmentId: passage?.attachmentId ?? null,
      };
    });
    return {
      text,
      status: 'ANSWERED' as const,
      citations,
      source: 'AI' as const,
      model: result.model,
    };
  }

  /** Contract §5.6: rank authorized passages together using the existing
   * full-text indexes. ADMIN messages already hold the reply, including
   * replies saved before this search was introduced.
   *
   * A natural question has many filler words ("many", "need", "give"), so the
   * words are joined with OR, not AND. A passage must match at least two
   * distinct words of the question (one, when the question has only one), so
   * a single common word cannot pull a passage into an off-topic question.
   * The question only ever travels as a bound parameter.
   */
  private async searchPassages(
    user: AuthenticatedUser,
    question: string,
  ): Promise<SearchPassage[]> {
    return this.prisma.$queryRaw<SearchPassage[]>`
      WITH search AS (
        SELECT
          replace(plainto_tsquery('english', ${question}::text)::text, ' & ', ' | ')::tsquery AS query,
          ARRAY(
            SELECT word
            FROM unnest(tsvector_to_array(to_tsvector('english', ${question}::text))) AS word
            WHERE word ~ '[[:alpha:]]'
          ) AS lexemes
      ), candidates AS (
        SELECT
          chunk.source_type::text AS type,
          CASE WHEN chunk.source_type = 'POLICY' THEN chunk.policy_id
               ELSE chunk.attachment_id END AS id,
          chunk.label, chunk.text,
          chunk.project_id AS "projectId",
          chunk.policy_id AS "policyId",
          chunk.attachment_id AS "attachmentId",
          to_tsvector('english', chunk.label || ' ' || chunk.text) AS vector,
          chunk.created_at AS created_at,
          chunk.id AS match_id
        FROM knowledge_chunks AS chunk
        CROSS JOIN search
        LEFT JOIN policy_articles AS policy ON policy.id = chunk.policy_id
        LEFT JOIN attachments AS attachment ON attachment.id = chunk.attachment_id
        LEFT JOIN projects AS project ON project.id = chunk.project_id
        LEFT JOIN expenses AS expense ON expense.receipt_id = attachment.id
        WHERE to_tsvector('english', chunk.label || ' ' || chunk.text) @@ search.query
          AND (
            (chunk.source_type = 'POLICY' AND policy.status = 'PUBLISHED')
            OR (chunk.source_type = 'POLICY_IMAGE' AND policy.status = 'PUBLISHED'
                AND attachment.kind = 'POLICY_IMAGE' AND attachment.policy_id = policy.id
                AND attachment.read_status = 'DONE')
            OR (${user.role === 'PROJECT_MANAGER'} AND chunk.source_type = 'RECEIPT'
                AND project.owner_id = ${user.id}::uuid AND NOT project.is_archived
                AND attachment.kind = 'RECEIPT' AND attachment.read_status = 'DONE'
                AND expense.project_id = project.id AND expense.deleted_at IS NULL)
          )
        UNION ALL
        SELECT
          'ADMIN_REPLY' AS type,
          conversation.id,
          'Admin reply' AS label,
          message.text,
          NULL::uuid AS "projectId",
          NULL::uuid AS "policyId",
          NULL::uuid AS "attachmentId",
          to_tsvector('english', message.text) AS vector,
          message.created_at,
          message.id AS match_id
        FROM chat_messages AS message
        JOIN chat_conversations AS conversation ON conversation.id = message.conversation_id
        CROSS JOIN search
        WHERE message.role = 'ADMIN'
          AND conversation.user_id = ${user.id}::uuid
          AND to_tsvector('english', message.text) @@ search.query
      ), matches AS (
        SELECT
          candidates.*,
          cardinality(ARRAY(
            SELECT unnest(search.lexemes)
            INTERSECT
            SELECT unnest(tsvector_to_array(candidates.vector))
          )) AS matched,
          CASE WHEN cardinality(search.lexemes) = 1 AND candidates.type <> 'ADMIN_REPLY'
                    AND search.lexemes[1] = ANY(tsvector_to_array(to_tsvector('english', candidates.label)))
               THEN 1 ELSE 0 END AS label_hit,
          (SELECT coalesce(max(cardinality(found.positions)), 0)
           FROM unnest(candidates.vector) AS found
           WHERE found.lexeme = search.lexemes[1]) AS positions,
          ts_rank(candidates.vector, search.query) AS rank
        FROM candidates
        CROSS JOIN search
      )
      SELECT type, id, label, text, "projectId", "policyId", "attachmentId"
      FROM matches
      CROSS JOIN search
      WHERE (cardinality(search.lexemes) >= 2 AND matched >= 2)
         OR (cardinality(search.lexemes) = 1 AND matched = 1
             AND length(regexp_replace(search.lexemes[1], '[^[:alpha:]]', '', 'g')) >= 4
             AND (label_hit = 1 OR positions >= 2))
      ORDER BY matched DESC, rank DESC, created_at DESC, match_id ASC
      LIMIT 4
    `;
  }

  async listConversations(user: AuthenticatedUser, search?: string) {
    ownRole(user);
    const conversations = await this.prisma.chatConversation.findMany({
      where: {
        userId: user.id,
        ...(search
          ? {
              OR: [
                { title: { contains: search, mode: 'insensitive' } },
                {
                  messages: {
                    some: { text: { contains: search, mode: 'insensitive' } },
                  },
                },
              ],
            }
          : {}),
      },
      orderBy: { updatedAt: 'desc' },
      take: 100,
      include: {
        _count: { select: { messages: true } },
        messages: {
          where: search
            ? { text: { contains: search, mode: 'insensitive' } }
            : {},
          orderBy: { createdAt: 'asc' },
          take: 1,
        },
      },
    });
    const escalationRows = conversations.length
      ? await this.prisma.chatEscalation.findMany({
          where: {
            userId: user.id,
            message: { conversationId: { in: conversations.map((c) => c.id) } },
          },
          include: { message: { select: { conversationId: true } } },
          orderBy: { createdAt: 'desc' },
        })
      : [];
    const latest = new Map<string, string>();
    for (const row of escalationRows)
      if (!latest.has(row.message.conversationId))
        latest.set(row.message.conversationId, row.status);
    return {
      data: conversations.map((c) => ({
        id: c.id,
        title: c.title,
        lastMessageAt: c.updatedAt.toISOString(),
        messageCount: c._count.messages,
        escalationStatus: latest.get(c.id) ?? 'NONE',
        matchedText: search
          ? matchedText(c.messages[0]?.text ?? c.title, search)
          : null,
      })),
    };
  }

  async getConversation(user: AuthenticatedUser, id: string) {
    ownRole(user);
    const conversation = await this.prisma.chatConversation.findFirst({
      where: { id, userId: user.id },
      include: {
        messages: {
          orderBy: [{ createdAt: 'asc' }, { role: 'asc' }, { id: 'asc' }],
          take: 500,
          include: { escalation: true },
        },
      },
    });
    if (!conversation) return notFound();
    await this.restoreCitationLinks(user, conversation.messages);
    return {
      data: {
        id: conversation.id,
        title: conversation.title,
        createdAt: conversation.createdAt.toISOString(),
        lastMessageAt: conversation.updatedAt.toISOString(),
        messages: conversation.messages.map(toMessage),
      },
    };
  }

  // Earlier answers used the attachment as the citation ID, but omitted
  // the link fields. Repair the response only, and check current permissions.
  private async restoreCitationLinks(
    user: AuthenticatedUser,
    messages: { citations: Prisma.JsonValue }[],
  ) {
    const missing: (Prisma.JsonObject & { id: string })[] = [];
    for (const message of messages) {
      if (!Array.isArray(message.citations)) continue;
      for (const citation of message.citations) {
        if (
          !citation ||
          typeof citation !== 'object' ||
          Array.isArray(citation) ||
          typeof citation.id !== 'string' ||
          !isUUID(citation.id)
        )
          continue;
        if (
          (citation.type === 'POLICY_IMAGE' && !citation.policyId) ||
          (citation.type === 'RECEIPT' &&
            !citation.attachmentId &&
            user.role === 'PROJECT_MANAGER')
        )
          missing.push(citation as Prisma.JsonObject & { id: string });
      }
    }
    if (!missing.length) return;
    const files = await this.prisma.attachment.findMany({
      where: {
        id: { in: missing.map((c) => c.id) },
        OR: [
          { kind: 'POLICY_IMAGE', policy: { status: 'PUBLISHED' } },
          ...(user.role === 'PROJECT_MANAGER'
            ? [
                {
                  kind: 'RECEIPT' as const,
                  expense: {
                    deletedAt: null,
                    project: { ownerId: user.id, isArchived: false },
                  },
                },
              ]
            : []),
        ],
      },
      select: { id: true, kind: true, policyId: true },
    });
    const byId = new Map(files.map((file) => [file.id, file]));
    for (const citation of missing) {
      const file = byId.get(citation.id);
      if (file && citation.type === file.kind) {
        citation.attachmentId = file.id;
        citation.policyId = file.policyId;
      }
    }
  }

  async escalate(
    user: AuthenticatedUser,
    messageId: string,
    input: EscalateAssistantDto,
  ) {
    ownRole(user);
    const message = await this.prisma.chatMessage.findFirst({
      where: {
        id: messageId,
        role: 'ASSISTANT',
        conversation: { userId: user.id },
      },
      include: { conversation: true, escalation: true },
    });
    if (!message) return notFound();
    if (message.escalation) throw alreadyEscalated();
    const escalation = await this.prisma.chatEscalation
      .create({
        data: { messageId, userId: user.id, note: input.note?.trim() || null },
      })
      .catch((error: unknown) => {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        )
          throw alreadyEscalated();
        throw error;
      });
    const text = 'A question is waiting in the Escalations inbox.';
    try {
      await this.email.send({
        to: this.config.getOrThrow<string[]>('ADMIN_ALERT_EMAILS'),
        subject: '[MARS] Assistant question escalated',
        text,
        html: '<p>' + text + '</p>',
      });
    } catch {
      this.logger.warn(
        'Assistant escalation was saved but the admin alert could not be sent.',
      );
    }
    return {
      message: 'Question sent to an admin.',
      data: await this.toEscalation(escalation.id),
    };
  }

  async listEscalations(
    user: AuthenticatedUser,
    status: 'OPEN' | 'ANSWERED' = 'OPEN',
  ) {
    adminOnly(user);
    const rows = await this.prisma.chatEscalation.findMany({
      where: { status },
      orderBy: status === 'OPEN' ? { createdAt: 'asc' } : { repliedAt: 'desc' },
      take: 200,
      select: { id: true },
    });
    return {
      data: await Promise.all(rows.map((row) => this.toEscalation(row.id))),
    };
  }

  async reply(user: AuthenticatedUser, id: string, input: ReplyEscalationDto) {
    adminOnly(user);
    const found = await this.prisma.chatEscalation.findUnique({
      where: { id },
      include: { message: { include: { conversation: true } } },
    });
    if (!found) return notFound();
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const changed = await tx.chatEscalation.updateMany({
        where: { id, status: 'OPEN' },
        data: {
          status: 'ANSWERED',
          reply: input.reply.trim(),
          repliedBy: user.id,
          repliedByName: user.fullName,
          repliedAt: now,
        },
      });
      if (!changed.count)
        throw apiError(
          HttpStatus.CONFLICT,
          'ESCALATION_CLOSED',
          ASSISTANT_MESSAGES.escalationClosed,
        );
      await tx.chatMessage.create({
        data: {
          conversationId: found.message.conversationId,
          role: 'ADMIN',
          text: input.reply.trim(),
          authorName: user.fullName,
        },
      });
      await tx.chatConversation.update({
        where: { id: found.message.conversationId },
        data: { updatedAt: now },
      });
    });
    return { message: 'Reply sent.', data: await this.toEscalation(id) };
  }

  private async toEscalation(id: string) {
    const row = await this.prisma.chatEscalation.findUniqueOrThrow({
      where: { id },
      include: {
        message: {
          include: {
            question: {
              select: { text: true, role: true, conversationId: true },
            },
            conversation: {
              include: { user: { select: { fullName: true, role: true } } },
            },
          },
        },
      },
    });
    const question = row.message.question;
    const questionText =
      question?.role === 'USER' &&
      question.conversationId === row.message.conversationId
        ? question.text
        : 'Original question unavailable.';
    return {
      id: row.id,
      status: row.status,
      conversationId: row.message.conversationId,
      messageId: row.messageId,
      askedBy: {
        id: row.userId,
        name: row.message.conversation.user.fullName,
        role: row.message.conversation.user.role,
      },
      question: questionText,
      answer: row.message.text,
      answerStatus: row.message.status ?? 'AI_DISABLED',
      citations: row.message.citations ?? [],
      note: row.note,
      reply: row.reply,
      repliedByName: row.repliedByName,
      repliedAt: row.repliedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
