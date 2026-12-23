import { ConflictException, ForbiddenException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AttachmentAccessRegistry } from '../attachments/attachment-access.registry.js';
import { AttachmentsService } from '../attachments/attachments.service.js';
import type { UploadedFile } from '../attachments/attachment.types.js';
import type { CreatePolicyDto, PolicyListQueryDto, UpdatePolicyDto } from './policies.dto.js';

const includeImages = { images: { select: { id: true, fileName: true, mimeType: true, sizeBytes: true, caption: true, readStatus: true, createdAt: true }, orderBy: { createdAt: 'asc' as const } } };
const adminOnly = (user: AuthenticatedUser) => { if (user.role !== 'ADMIN') throw new ForbiddenException('Administrator access required.'); };
const isAdmin = (user: AuthenticatedUser) => user.role === 'ADMIN';
const excerpt = (text: string) => { if (text.length <= 200) return text; const cut = text.slice(0, 200); const boundary = cut.lastIndexOf(' '); return `${cut.slice(0, boundary > 100 ? boundary : 200).trimEnd()}…`; };

@Injectable()
export class PoliciesService implements OnModuleInit {
  constructor(private readonly prisma: PrismaService, private readonly attachments: AttachmentsService, private readonly attachmentAccess: AttachmentAccessRegistry) {}

  onModuleInit(): void {
    this.attachmentAccess.register('POLICY_IMAGE', async (user, attachment) => {
      const stored = await this.prisma.attachment.findUnique({ where: { id: attachment.id }, select: { policyId: true } });
      if (!stored?.policyId) return false;
      if (user.role === 'ADMIN') return true;
      if (user.role !== 'PROJECT_MANAGER' && user.role !== 'WORKER') return false;
      const policy = await this.prisma.policyArticle.findFirst({ where: { id: stored.policyId, status: 'PUBLISHED' }, select: { id: true } });
      return Boolean(policy);
    });
  }

  async list(user: AuthenticatedUser, query: PolicyListQueryDto) {
    const status = isAdmin(user) ? query.status : 'PUBLISHED';
    const rows = await this.prisma.policyArticle.findMany({
      where: {
        ...(status ? { status } : {}), ...(query.category ? { category: query.category } : {}),
        ...(query.search ? { OR: [{ title: { contains: query.search, mode: 'insensitive' } }, { body: { contains: query.search, mode: 'insensitive' } }] } : {}),
      }, orderBy: { updatedAt: 'desc' }, take: 200, include: { _count: { select: { images: true } } },
    });
    return { data: rows.map((row) => ({ id: row.id, title: row.title, category: row.category, status: row.status, excerpt: excerpt(row.body), imageCount: row._count.images, updatedAt: row.updatedAt.toISOString(), publishedAt: row.publishedAt?.toISOString() ?? null })) };
  }

  async get(user: AuthenticatedUser, id: string) {
    const policy = await this.prisma.policyArticle.findUnique({ where: { id }, include: includeImages });
    if (!policy || (!isAdmin(user) && policy.status !== 'PUBLISHED')) throw new NotFoundException('Policy not found');
    return { data: this.toPolicy(policy) };
  }

  async create(user: AuthenticatedUser, input: CreatePolicyDto) {
    adminOnly(user);
    const policy = await this.prisma.$transaction(async (tx) => {
      const created = await tx.policyArticle.create({ data: { title: input.title.trim(), category: input.category, body: input.body.trim(), status: input.status ?? 'DRAFT', createdBy: user.id, createdByName: user.fullName, updatedByName: user.fullName, ...(input.status === 'PUBLISHED' ? { publishedAt: new Date() } : {}) } });
      await this.replaceChunks(tx, created.id, created.title, created.body);
      return tx.policyArticle.findUniqueOrThrow({ where: { id: created.id }, include: includeImages });
    });
    return { message: 'Policy created.', data: this.toPolicy(policy) };
  }

  async update(user: AuthenticatedUser, id: string, input: UpdatePolicyDto) {
    adminOnly(user);
    if (!Object.keys(input).length) throw new NotFoundException('At least one policy field is required');
    const existing = await this.prisma.policyArticle.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Policy not found');
    const policy = await this.prisma.$transaction(async (tx) => {
      const data: Prisma.PolicyArticleUpdateInput = { updatedByName: user.fullName };
      if (input.title !== undefined) data.title = input.title.trim();
      if (input.category !== undefined) data.category = input.category;
      if (input.body !== undefined) data.body = input.body.trim();
      if (input.status !== undefined) data.status = input.status;
      if (input.status === 'PUBLISHED' && !existing.publishedAt) data.publishedAt = new Date();
      const updated = await tx.policyArticle.update({ where: { id }, data });
      if (input.title !== undefined || input.body !== undefined) await this.replaceChunks(tx, id, updated.title, updated.body);
      if (updated.status !== 'PUBLISHED') await tx.knowledgeChunk.deleteMany({ where: { policyId: id } });
      else if (existing.status !== 'PUBLISHED') await this.replaceChunks(tx, id, updated.title, updated.body);
      return tx.policyArticle.findUniqueOrThrow({ where: { id }, include: includeImages });
    });
    return { message: 'Policy updated.', data: this.toPolicy(policy) };
  }

  async addImage(user: AuthenticatedUser, id: string, file: UploadedFile | undefined, caption?: string) {
    adminOnly(user);
    if (caption && caption.length > 200) throw new NotFoundException('Caption must be 200 characters or fewer');
    const policy = await this.prisma.policyArticle.findUnique({ where: { id }, select: { id: true, title: true, _count: { select: { images: true } } } });
    if (!policy) throw new NotFoundException('Policy not found');
    if (policy._count.images >= 10) throw new ConflictException('TOO_MANY_IMAGES');
    const image = await this.prisma.$transaction(async (tx) => {
      const meta = await this.attachments.store({ file, kind: 'POLICY_IMAGE', uploader: user, caption: caption?.trim() || null, tx });
      await tx.attachment.update({ where: { id: meta.id }, data: { policyId: id } });
      return meta;
    });
    await this.attachments.emitStored(image.id);
    return { message: 'Image added.', data: { ...image, caption: caption?.trim() || null, createdAt: new Date().toISOString() } };
  }

  async removeImage(user: AuthenticatedUser, policyId: string, attachmentId: string) {
    adminOnly(user);
    const deleted = await this.prisma.attachment.deleteMany({ where: { id: attachmentId, policyId, kind: 'POLICY_IMAGE' } });
    if (!deleted.count) throw new NotFoundException('Policy image not found');
    return { message: 'Image removed.', data: { id: attachmentId } };
  }

  private async replaceChunks(tx: Prisma.TransactionClient, policyId: string, title: string, body: string) {
    await tx.knowledgeChunk.deleteMany({ where: { policyId } });
    const sections = body.split(/(?=^## )/m);
    const chunks: { label: string; text: string; position: number }[] = [];
    sections.forEach((section, index) => {
      const heading = section.match(/^## (.+)$/m)?.[1]?.trim();
      const content = section.replace(/^## .+\r?\n/m, '').trim();
      if (!content) return;
      let rest = content;
      while (rest.length) {
        let end = Math.min(1200, rest.length);
        if (end < rest.length) {
          const boundary = Math.max(rest.lastIndexOf('\n\n', end), rest.lastIndexOf('. ', end));
          if (boundary > 500) end = boundary + (rest[boundary] === '.' ? 1 : 0);
        }
        const text = rest.slice(0, end).trim();
        if (text) chunks.push({ label: `${title} §${index + 1}${heading ? ` ${heading}` : ''}`, text, position: chunks.length + 1 });
        rest = rest.slice(end).trim();
      }
    });
    if (chunks.length) await tx.knowledgeChunk.createMany({ data: chunks.map((chunk) => ({ ...chunk, sourceType: 'POLICY', policyId })) });
  }

  private toPolicy(policy: Prisma.PolicyArticleGetPayload<{ include: typeof includeImages }>) {
    return { id: policy.id, title: policy.title, category: policy.category, body: policy.body, status: policy.status, images: policy.images.map((image) => ({ id: image.id, fileName: image.fileName, mimeType: image.mimeType, sizeBytes: image.sizeBytes, caption: image.caption, readStatus: image.readStatus, createdAt: image.createdAt.toISOString() })), createdByName: policy.createdByName, updatedByName: policy.updatedByName, createdAt: policy.createdAt.toISOString(), updatedAt: policy.updatedAt.toISOString(), publishedAt: policy.publishedAt?.toISOString() ?? null };
  }
}
