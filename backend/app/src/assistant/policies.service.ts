import { HttpStatus, Injectable, type OnModuleInit } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { apiError } from '../common/api-error.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AttachmentAccessRegistry } from '../attachments/attachment-access.registry.js';
import { AttachmentsService } from '../attachments/attachments.service.js';
import type { UploadedFile } from '../attachments/attachment.types.js';
import { ASSISTANT_MESSAGES } from './assistant.messages.js';
import { policyImageLabel, policySectionLabel } from './knowledge-labels.js';
import type {
  CreatePolicyDto,
  PolicyListQueryDto,
  UpdatePolicyDto,
} from './policies.dto.js';

const MAX_POLICY_IMAGES = 10;
/** The longest fact text of a passage (contract 5.3). */
const MAX_FACT_CHARS = 1200;

const includeImages = {
  images: {
    select: {
      id: true,
      fileName: true,
      mimeType: true,
      sizeBytes: true,
      caption: true,
      readStatus: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'asc' as const },
  },
};
const notFound = (): never => {
  throw apiError(
    HttpStatus.NOT_FOUND,
    'NOT_FOUND',
    ASSISTANT_MESSAGES.notFound,
  );
};
const adminOnly = (user: AuthenticatedUser) => {
  if (user.role !== 'ADMIN')
    throw apiError(
      HttpStatus.FORBIDDEN,
      'FORBIDDEN_ROLE',
      ASSISTANT_MESSAGES.forbidden,
    );
};
const isAdmin = (user: AuthenticatedUser) => user.role === 'ADMIN';
const excerpt = (text: string) => {
  if (text.length <= 200) return text;
  const cut = text.slice(0, 200);
  const boundary = cut.lastIndexOf(' ');
  return `${cut.slice(0, boundary > 100 ? boundary : 200).trimEnd()}…`;
};

@Injectable()
export class PoliciesService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly attachments: AttachmentsService,
    private readonly attachmentAccess: AttachmentAccessRegistry,
  ) {}

  onModuleInit(): void {
    this.attachmentAccess.register('POLICY_IMAGE', async (user, attachment) => {
      const stored = await this.prisma.attachment.findUnique({
        where: { id: attachment.id },
        select: { policyId: true },
      });
      if (!stored?.policyId) return false;
      if (user.role === 'ADMIN') return true;
      if (user.role !== 'PROJECT_MANAGER' && user.role !== 'WORKER')
        return false;
      const policy = await this.prisma.policyArticle.findFirst({
        where: { id: stored.policyId, status: 'PUBLISHED' },
        select: { id: true },
      });
      return Boolean(policy);
    });
  }

  async list(user: AuthenticatedUser, query: PolicyListQueryDto) {
    const status = isAdmin(user) ? query.status : 'PUBLISHED';
    const count = { _count: { select: { images: true } } };
    let rows;
    if (query.search) {
      // Contract 3.2: the same expression as `policy_articles_search_idx`.
      const matches = await this.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
        SELECT id FROM policy_articles
        WHERE to_tsvector('english', title || ' ' || body)
              @@ websearch_to_tsquery('english', ${query.search})
          ${status ? Prisma.sql`AND status = ${status}::"PolicyStatus"` : Prisma.empty}
          ${query.category ? Prisma.sql`AND category = ${query.category}::"PolicyCategory"` : Prisma.empty}
        ORDER BY ts_rank(to_tsvector('english', title || ' ' || body),
                         websearch_to_tsquery('english', ${query.search})) DESC,
                 updated_at DESC, id ASC
        LIMIT 200
      `);
      const found = await this.prisma.policyArticle.findMany({
        where: { id: { in: matches.map((match) => match.id) } },
        include: count,
      });
      const byId = new Map(found.map((row) => [row.id, row]));
      rows = matches.flatMap((match) => byId.get(match.id) ?? []);
    } else {
      rows = await this.prisma.policyArticle.findMany({
        where: {
          ...(status ? { status } : {}),
          ...(query.category ? { category: query.category } : {}),
        },
        orderBy: { updatedAt: 'desc' },
        take: 200,
        include: count,
      });
    }
    return {
      data: rows.map((row) => ({
        id: row.id,
        title: row.title,
        category: row.category,
        status: row.status,
        excerpt: excerpt(row.body),
        imageCount: row._count.images,
        updatedAt: row.updatedAt.toISOString(),
        publishedAt: row.publishedAt?.toISOString() ?? null,
      })),
    };
  }

  async get(user: AuthenticatedUser, id: string) {
    const policy = await this.prisma.policyArticle.findUnique({
      where: { id },
      include: includeImages,
    });
    if (!policy || (!isAdmin(user) && policy.status !== 'PUBLISHED'))
      return notFound();
    return { data: this.toPolicy(policy) };
  }

  async create(user: AuthenticatedUser, input: CreatePolicyDto) {
    adminOnly(user);
    const policy = await this.prisma.$transaction(async (tx) => {
      const created = await tx.policyArticle.create({
        data: {
          title: input.title.trim(),
          category: input.category,
          body: input.body.trim(),
          status: input.status ?? 'DRAFT',
          createdBy: user.id,
          createdByName: user.fullName,
          updatedByName: user.fullName,
          ...(input.status === 'PUBLISHED' ? { publishedAt: new Date() } : {}),
        },
      });
      await this.replaceChunks(tx, created.id, created.title, created.body);
      return tx.policyArticle.findUniqueOrThrow({
        where: { id: created.id },
        include: includeImages,
      });
    });
    return { message: 'Policy created.', data: this.toPolicy(policy) };
  }

  async update(user: AuthenticatedUser, id: string, input: UpdatePolicyDto) {
    adminOnly(user);
    if (
      input.title === undefined &&
      input.category === undefined &&
      input.body === undefined &&
      input.status === undefined
    )
      throw apiError(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_FAILED',
        ASSISTANT_MESSAGES.nothingToUpdate,
      );
    const existing = await this.prisma.policyArticle.findUnique({
      where: { id },
    });
    if (!existing) return notFound();
    const policy = await this.prisma.$transaction(async (tx) => {
      const data: Prisma.PolicyArticleUpdateInput = {
        updatedByName: user.fullName,
      };
      if (input.title !== undefined) data.title = input.title.trim();
      if (input.category !== undefined) data.category = input.category;
      if (input.body !== undefined) data.body = input.body.trim();
      if (input.status !== undefined) data.status = input.status;
      if (input.status === 'PUBLISHED' && !existing.publishedAt)
        data.publishedAt = new Date();
      const updated = await tx.policyArticle.update({ where: { id }, data });
      if (input.title !== undefined || input.body !== undefined)
        await this.replaceChunks(tx, id, updated.title, updated.body);
      if (input.title !== undefined && updated.title !== existing.title)
        await this.relabelImageChunks(tx, id, updated.title);
      // A draft hides its image passages through the status filter of every
      // search, so only the text passages are removed here.
      if (updated.status !== 'PUBLISHED')
        await tx.knowledgeChunk.deleteMany({
          where: { policyId: id, sourceType: 'POLICY' },
        });
      else if (existing.status !== 'PUBLISHED')
        await this.replaceChunks(tx, id, updated.title, updated.body);
      return tx.policyArticle.findUniqueOrThrow({
        where: { id },
        include: includeImages,
      });
    });
    return { message: 'Policy updated.', data: this.toPolicy(policy) };
  }

  async addImage(
    user: AuthenticatedUser,
    id: string,
    file: UploadedFile | undefined,
    caption?: string,
  ) {
    adminOnly(user);
    const trimmed = caption?.trim() || null;
    const image = await this.prisma.$transaction(async (tx) => {
      // The row lock makes two uploads at once count one after the other, so
      // a policy can never end up with 11 images.
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM policy_articles WHERE id = ${id}::uuid FOR UPDATE
      `;
      if (!locked.length) return notFound();
      const count = await tx.attachment.count({
        where: { policyId: id, kind: 'POLICY_IMAGE' },
      });
      if (count >= MAX_POLICY_IMAGES)
        throw apiError(
          HttpStatus.CONFLICT,
          'TOO_MANY_IMAGES',
          ASSISTANT_MESSAGES.tooManyImages,
        );
      const meta = await this.attachments.store({
        file,
        kind: 'POLICY_IMAGE',
        uploader: user,
        caption: trimmed,
        tx,
      });
      await tx.attachment.update({
        where: { id: meta.id },
        data: { policyId: id },
      });
      return tx.attachment.findUniqueOrThrow({
        where: { id: meta.id },
        select: includeImages.images.select,
      });
    });
    await this.attachments.emitStored(image.id);
    return { message: 'Image added.', data: this.toImage(image) };
  }

  async removeImage(
    user: AuthenticatedUser,
    policyId: string,
    attachmentId: string,
  ) {
    adminOnly(user);
    const deleted = await this.prisma.attachment.deleteMany({
      where: { id: attachmentId, policyId, kind: 'POLICY_IMAGE' },
    });
    if (!deleted.count) return notFound();
    return { message: 'Image removed.', data: { id: attachmentId } };
  }

  /** Rebuilds the text passages. Image passages belong to the image reader. */
  private async replaceChunks(
    tx: Prisma.TransactionClient,
    policyId: string,
    title: string,
    body: string,
  ) {
    await tx.knowledgeChunk.deleteMany({
      where: { policyId, sourceType: 'POLICY' },
    });
    const sections = body.split(/(?=^## )/m);
    const chunks: { label: string; text: string; position: number }[] = [];
    sections.forEach((section, index) => {
      const content = section.replace(/^## .+\r?\n/m, '').trim();
      if (!content) return;
      let rest = content;
      const label = policySectionLabel(title, index + 1);
      // The fact text is `<label>: <passage>`, capped at 1,200 characters, so
      // the passage leaves room for the label and is never cut later.
      const limit = Math.max(300, MAX_FACT_CHARS - label.length - 2);
      while (rest.length) {
        let end = Math.min(limit, rest.length);
        if (end < rest.length) {
          const boundary = Math.max(
            rest.lastIndexOf('\n\n', end),
            rest.lastIndexOf('. ', end),
          );
          if (boundary > 500) end = boundary + (rest[boundary] === '.' ? 1 : 0);
        }
        const text = rest.slice(0, end).trim();
        if (text)
          chunks.push({
            label,
            text,
            position: chunks.length + 1,
          });
        rest = rest.slice(end).trim();
      }
    });
    if (chunks.length)
      await tx.knowledgeChunk.createMany({
        data: chunks.map((chunk) => ({
          ...chunk,
          sourceType: 'POLICY' as const,
          policyId,
        })),
      });
  }

  /** The image passages keep their text and take the new policy title. */
  private async relabelImageChunks(
    tx: Prisma.TransactionClient,
    policyId: string,
    title: string,
  ) {
    const images = await tx.attachment.findMany({
      where: { policyId, kind: 'POLICY_IMAGE' },
      select: { id: true, caption: true, fileName: true },
    });
    for (const image of images)
      await tx.knowledgeChunk.updateMany({
        where: { attachmentId: image.id, sourceType: 'POLICY_IMAGE' },
        data: { label: policyImageLabel(title, image.caption, image.fileName) },
      });
  }

  private toImage(image: {
    id: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    caption: string | null;
    readStatus: string;
    createdAt: Date;
  }) {
    return {
      id: image.id,
      fileName: image.fileName,
      mimeType: image.mimeType,
      sizeBytes: image.sizeBytes,
      caption: image.caption,
      readStatus: image.readStatus,
      createdAt: image.createdAt.toISOString(),
    };
  }

  private toPolicy(
    policy: Prisma.PolicyArticleGetPayload<{ include: typeof includeImages }>,
  ) {
    return {
      id: policy.id,
      title: policy.title,
      category: policy.category,
      body: policy.body,
      status: policy.status,
      images: policy.images.map((image) => this.toImage(image)),
      createdByName: policy.createdByName,
      updatedByName: policy.updatedByName,
      createdAt: policy.createdAt.toISOString(),
      updatedAt: policy.updatedAt.toISOString(),
      publishedAt: policy.publishedAt?.toISOString() ?? null,
    };
  }
}
