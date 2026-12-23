import { ConfigService } from '@nestjs/config';
import { isUUID } from 'class-validator';
import { EmailService } from '../email/email.service.js';
import { Prisma } from '../generated/prisma/client.js';
import {
  Logger,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AiService } from '../ai/ai.service.js';
import { AiRateLimiter } from '../ai/ai-rate-limiter.js';
import { BudgetSummaryService } from '../budget/budget-summary.service.js';
import { FactRegistry } from '../ai/guardrails/fact-registry.js';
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

const ownRole = (user: AuthenticatedUser) => {
  if (user.role !== 'PROJECT_MANAGER' && user.role !== 'WORKER')
    throw new ForbiddenException('Project Manager or Worker role required.');
};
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
    if (!questionText || questionText.length > 1000)
      throw new ForbiddenException(
        'Question must be between 1 and 1000 characters.',
      );
    let conversation = input.conversationId
      ? await this.prisma.chatConversation.findFirst({
          where: { id: input.conversationId, userId: user.id },
        })
      : null;
    if (input.conversationId && !conversation)
      throw new NotFoundException('Conversation not found');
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
    const projects = await this.prisma.project.findMany({
      where: {
        isArchived: false,
        ...(user.role === 'PROJECT_MANAGER'
          ? { ownerId: user.id }
          : { members: { some: { userId: user.id } } }),
      },
      orderBy: { updatedAt: 'desc' },
      take: 50,
      select: {
        id: true,
        name: true,
        description: true,
        status: true,
        startDate: true,
        endDate: true,
        budget: true,
        tasks: {
          where: { deletedAt: null },
          orderBy: { dueDate: 'asc' },
          take: 40,
          select: { id: true, title: true, status: true, dueDate: true },
        },
        milestones: {
          orderBy: { targetDate: 'asc' },
          take: 20,
          select: { id: true, name: true, targetDate: true },
        },
        delayLogs: {
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: {
            id: true,
            category: true,
            explanation: true,
            createdAt: true,
          },
        },
      },
    });
    const registry = new FactRegistry();
    const projectMatch = projects.find(
      (project) =>
        question.toLowerCase().includes(project.name.toLowerCase()) ||
        project.name
          .split(/\W+/)
          .some(
            (word) =>
              word.length >= 4 &&
              question.toLowerCase().includes(word.toLowerCase()) &&
              projects.filter((other) =>
                other.name.toLowerCase().includes(word.toLowerCase()),
              ).length === 1,
          ),
    );
    const topic =
      /\b(task|milestone|deadline|due|overdue|late|delay|budget|expense|spend|cost|receipt|project|progress|team|worker|assign|schedule|status)\b/i.test(
        question,
      );
    const selected = projectMatch
      ? [projectMatch]
      : topic
        ? projects.slice(0, 10)
        : [];
    for (const project of selected) {
      const projectId = registry.add(
        'PROJECT',
        `Project "${project.name}": ${project.status}; ${project.startDate.toISOString().slice(0, 10)} to ${project.endDate.toISOString().slice(0, 10)}. ${project.description}`,
        { recordType: 'PROJECT', id: project.id, projectId: project.id },
      );
      void projectId;
      if (projectMatch) {
        for (const task of project.tasks)
          registry.add(
            'TASK',
            `Task "${task.title}": ${task.status}, due ${task.dueDate.toISOString().slice(0, 10)}.`,
            { recordType: 'TASK', id: task.id, projectId: project.id },
          );
        for (const milestone of project.milestones)
          registry.add(
            'MILESTONE',
            `Milestone "${milestone.name}": target ${milestone.targetDate.toISOString().slice(0, 10)}.`,
            {
              recordType: 'MILESTONE',
              id: milestone.id,
              projectId: project.id,
            },
          );
        for (const delay of project.delayLogs)
          registry.add(
            'DELAY_LOG',
            `Delay logged ${delay.createdAt.toISOString().slice(0, 10)}: ${delay.category}. ${delay.explanation ?? ''}`,
            { recordType: 'DELAY_LOG', id: delay.id, projectId: project.id },
          );
        if (user.role === 'PROJECT_MANAGER') {
          const figures = await this.budgetSummary.figures(
            project.id,
            this.prisma,
            { budget: project.budget },
          );
          registry.add(
            'BUDGET',
            `Budget for ${project.name}: total RM ${figures.total.toFixed(2)}, approved RM ${figures.approved.toFixed(2)}, pending RM ${figures.pending.toFixed(2)}, spent RM ${figures.spent.toFixed(2)}, remaining RM ${figures.remaining.toFixed(2)}.`,
            { recordType: 'BUDGET', id: project.id, projectId: project.id },
          );
          if (/\b(expense|spend|cost|receipt)\b/i.test(question)) {
            const expenses = await this.prisma.expense.findMany({
              where: { projectId: project.id, deletedAt: null },
              orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
              take: 8,
              select: {
                id: true,
                description: true,
                amount: true,
                expenseDate: true,
                category: true,
                status: true,
              },
            });
            for (const expense of expenses) {
              registry.add(
                'EXPENSE',
                `Expense for ${project.name}: ${expense.description}; RM ${expense.amount.toFixed(2)}; ${expense.category}; ${expense.status}; date ${expense.expenseDate.toISOString().slice(0, 10)}.`,
                {
                  recordType: 'EXPENSE',
                  id: expense.id,
                  projectId: project.id,
                },
              );
            }
          }
        }
      }
    }
    const passages = new Map<string, SearchPassage>();
    for (const passage of await this.searchPassages(user, question)) {
      if (
        user.role === 'WORKER' &&
        workerLeak(passage.label + ' ' + passage.text, [passage.type])
      )
        continue;
      const factId = registry.add(
        passage.type,
        `${passage.label}: ${passage.text}`,
        {
          recordType: passage.type,
          id: passage.id,
          projectId: passage.projectId ?? undefined,
        },
      );
      passages.set(factId, passage);
    }
    if (!projectMatch && selected.length === 0 && passages.size === 0)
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
    const result = await this.ai.generateJson({
      feature: 'ASSISTANT',
      model: 'deepseek-flash',
      system: `${BASE_SYSTEM_RULES}\nFor an assistant answer, return JSON {"answer":"...","citations":["F1"],"outOfScope":false}. Cite every answer with fact IDs.`,
      data: {
        task: 'assistant_answer',
        role: user.role === 'PROJECT_MANAGER' ? 'PM' : 'WORKER',
        history: history
          .filter((m) => user.role !== 'WORKER' || !workerLeak(m.text, []))
          .map((m) => ({ role: m.role, text: m.text.slice(0, 500) })),
        question,
        facts: registry.facts(),
      },
      maxTokens: 600,
      thinking: { type: 'disabled' },
      temperature: 0.2,
      safetyCheck: 'low',
      userId: user.id,
      timeoutMs: 20000,
      validate: (value) =>
        value &&
        typeof value === 'object' &&
        typeof (value as any).answer === 'string' &&
        Array.isArray((value as any).citations) &&
        typeof (value as any).outOfScope === 'boolean'
          ? (value as {
              answer: string;
              citations: unknown[];
              outOfScope: boolean;
            })
          : null,
    });
    if (!result.ok)
      return {
        text:
          result.reason === 'DISABLED'
            ? ANSWER_AI_DISABLED_TEXT
            : ANSWER_UNAVAILABLE_TEXT,
        status:
          result.reason === 'DISABLED'
            ? ('AI_DISABLED' as const)
            : ('UNAVAILABLE' as const),
        citations: [],
        source: 'RULES' as const,
        model: null,
      };
    if (result.value.outOfScope)
      return {
        text: ANSWER_OUT_OF_SCOPE_TEXT,
        status: 'OUT_OF_SCOPE' as const,
        citations: [],
        source: 'AI' as const,
        model: result.model,
      };
    const ids = filterEvidence(result.value.citations, registry);
    const text = cutToSentence(result.value.answer, 1200);
    const citedFacts = ids.map((id) => registry.get(id)!).filter(Boolean);
    if (
      !text ||
      !ids.length ||
      !numbersSupported(
        text,
        citedFacts.map((fact) => fact.text),
      ) ||
      (user.role === 'WORKER' &&
        workerLeak(
          text,
          citedFacts.map((fact) => fact.type),
        ))
    )
      return {
        text: ANSWER_UNAVAILABLE_TEXT,
        status: 'UNAVAILABLE' as const,
        citations: [],
        source: 'RULES' as const,
        model: null,
      };
    const citations = ids.map((id) => {
      const fact = registry.get(id)!;
      const ref = registry.resolve(id)!;
      const passage = passages.get(id);
      return {
        type: fact.type,
        id: ref.id,
        label: fact.text.slice(0, 160),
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
   */
  private async searchPassages(
    user: AuthenticatedUser,
    question: string,
  ): Promise<SearchPassage[]> {
    return this.prisma.$queryRaw<SearchPassage[]>`
      WITH search AS (
        SELECT websearch_to_tsquery('english', ${question}) AS query
      ), matches AS (
        SELECT
          chunk.source_type::text AS type,
          CASE WHEN chunk.source_type = 'POLICY' THEN chunk.policy_id
               ELSE chunk.attachment_id END AS id,
          chunk.label, chunk.text,
          chunk.project_id AS "projectId",
          chunk.policy_id AS "policyId",
          chunk.attachment_id AS "attachmentId",
          ts_rank(to_tsvector('english', chunk.text), search.query) AS rank,
          chunk.created_at AS created_at,
          chunk.id AS match_id
        FROM knowledge_chunks AS chunk
        CROSS JOIN search
        LEFT JOIN policy_articles AS policy ON policy.id = chunk.policy_id
        LEFT JOIN attachments AS attachment ON attachment.id = chunk.attachment_id
        LEFT JOIN projects AS project ON project.id = chunk.project_id
        LEFT JOIN expenses AS expense ON expense.receipt_id = attachment.id
        WHERE to_tsvector('english', chunk.text) @@ search.query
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
          ts_rank(to_tsvector('english', message.text), search.query) AS rank,
          message.created_at,
          message.id AS match_id
        FROM chat_messages AS message
        JOIN chat_conversations AS conversation ON conversation.id = message.conversation_id
        CROSS JOIN search
        WHERE message.role = 'ADMIN'
          AND conversation.user_id = ${user.id}::uuid
          AND to_tsvector('english', message.text) @@ search.query
      )
      SELECT type, id, label, text, "projectId", "policyId", "attachmentId"
      FROM matches
      ORDER BY rank DESC, created_at DESC, match_id ASC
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
          ? (c.messages[0]?.text.slice(0, 160) ?? null)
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
    if (!conversation) throw new NotFoundException('Conversation not found');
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
    if (!message) throw new NotFoundException('Assistant message not found');
    if (message.escalation) throw new ConflictException('ALREADY_ESCALATED');
    const escalation = await this.prisma.chatEscalation
      .create({
        data: { messageId, userId: user.id, note: input.note?.trim() || null },
      })
      .catch((error: unknown) => {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        )
          throw new ConflictException('ALREADY_ESCALATED');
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
    if (user.role !== 'ADMIN')
      throw new ForbiddenException('Administrator access required.');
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
    if (user.role !== 'ADMIN')
      throw new ForbiddenException('Administrator access required.');
    const found = await this.prisma.chatEscalation.findUnique({
      where: { id },
      include: { message: { include: { conversation: true } } },
    });
    if (!found) throw new NotFoundException('Escalation not found');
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
      if (!changed.count) throw new ConflictException('ESCALATION_CLOSED');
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
