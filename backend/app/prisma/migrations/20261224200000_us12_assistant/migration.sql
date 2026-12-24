-- CreateEnum
CREATE TYPE "PolicyCategory" AS ENUM ('SAFETY', 'QUALITY', 'HR', 'FINANCE', 'PROJECT_DELIVERY', 'GENERAL');

-- CreateEnum
CREATE TYPE "PolicyStatus" AS ENUM ('DRAFT', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "KnowledgeSourceType" AS ENUM ('POLICY', 'POLICY_IMAGE', 'RECEIPT');

-- CreateEnum
CREATE TYPE "ChatRole" AS ENUM ('USER', 'ASSISTANT', 'ADMIN');

-- CreateEnum
CREATE TYPE "AnswerStatus" AS ENUM ('ANSWERED', 'OUT_OF_SCOPE', 'AI_DISABLED', 'UNAVAILABLE');

-- CreateEnum
CREATE TYPE "EscalationStatus" AS ENUM ('OPEN', 'ANSWERED');

-- AlterTable
ALTER TABLE "attachments" ADD COLUMN     "policy_id" UUID;

-- CreateTable
CREATE TABLE "policy_articles" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "category" "PolicyCategory" NOT NULL,
    "body" TEXT NOT NULL,
    "status" "PolicyStatus" NOT NULL DEFAULT 'DRAFT',
    "created_by" UUID NOT NULL,
    "created_by_name" TEXT NOT NULL,
    "updated_by_name" TEXT NOT NULL,
    "published_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "policy_articles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "knowledge_chunks" (
    "id" UUID NOT NULL,
    "source_type" "KnowledgeSourceType" NOT NULL,
    "policy_id" UUID,
    "attachment_id" UUID,
    "project_id" UUID,
    "label" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "knowledge_chunks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_conversations" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "chat_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_messages" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "question_id" UUID,
    "role" "ChatRole" NOT NULL,
    "text" TEXT NOT NULL,
    "status" "AnswerStatus",
    "citations" JSONB NOT NULL DEFAULT '[]',
    "source" "AiSource",
    "model" TEXT,
    "author_name" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_escalations" (
    "id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "note" TEXT,
    "status" "EscalationStatus" NOT NULL DEFAULT 'OPEN',
    "reply" TEXT,
    "replied_by" UUID,
    "replied_by_name" TEXT,
    "replied_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_escalations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "policy_articles_status_updated_at_idx" ON "policy_articles"("status", "updated_at");

-- CreateIndex
CREATE INDEX "knowledge_chunks_source_type_project_id_idx" ON "knowledge_chunks"("source_type", "project_id");

-- CreateIndex
CREATE INDEX "knowledge_chunks_policy_id_idx" ON "knowledge_chunks"("policy_id");

-- CreateIndex
CREATE INDEX "knowledge_chunks_attachment_id_idx" ON "knowledge_chunks"("attachment_id");

-- CreateIndex
CREATE INDEX "chat_conversations_user_id_updated_at_idx" ON "chat_conversations"("user_id", "updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "chat_messages_question_id_key" ON "chat_messages"("question_id");

-- CreateIndex
CREATE INDEX "chat_messages_conversation_id_created_at_idx" ON "chat_messages"("conversation_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "chat_escalations_message_id_key" ON "chat_escalations"("message_id");

-- CreateIndex
CREATE INDEX "chat_escalations_status_created_at_idx" ON "chat_escalations"("status", "created_at");

-- CreateIndex
CREATE INDEX "attachments_policy_id_idx" ON "attachments"("policy_id");

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "policy_articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "knowledge_chunks" ADD CONSTRAINT "knowledge_chunks_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "policy_articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "knowledge_chunks" ADD CONSTRAINT "knowledge_chunks_attachment_id_fkey" FOREIGN KEY ("attachment_id") REFERENCES "attachments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "knowledge_chunks" ADD CONSTRAINT "knowledge_chunks_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_conversations" ADD CONSTRAINT "chat_conversations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "chat_messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "chat_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_escalations" ADD CONSTRAINT "chat_escalations_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "chat_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Full-text search for the assistant (contract 5.6) and the policy list
-- (contract 14.7). Prisma cannot express these. Every query uses exactly the
-- same expression, so PostgreSQL can use the index.
CREATE INDEX "knowledge_chunks_search_idx" ON "knowledge_chunks"
  USING GIN (to_tsvector('english', label || ' ' || text));
CREATE INDEX "policy_articles_search_idx" ON "policy_articles"
  USING GIN (to_tsvector('english', title || ' ' || body));
-- Admin reply passages (contract 5.6): the assistant's full-text search over
-- ADMIN messages. The conversation list (14.2) searches with `contains`.
CREATE INDEX "chat_messages_search_idx" ON "chat_messages"
  USING GIN (to_tsvector('english', text));
