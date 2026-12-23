ALTER TABLE "chat_messages" ADD COLUMN "question_id" UUID;

-- Older clients wrote either a shared transaction timestamp or separate times.
-- Match a unique pair at the same instant, or an isolated question immediately
-- followed by an isolated answer. Never reuse a question from an earlier pair.
WITH instants AS (
  SELECT conversation_id, created_at,
         count(*) FILTER (WHERE role = 'USER') AS questions,
         count(*) FILTER (WHERE role = 'ASSISTANT') AS answers,
         (array_agg(id) FILTER (WHERE role = 'USER'))[1] AS question_id
  FROM chat_messages
  WHERE role IN ('USER', 'ASSISTANT')
  GROUP BY conversation_id, created_at
), pairs AS (
  SELECT conversation_id, created_at,
         CASE WHEN answers = 1 AND questions = 1 THEN question_id
              WHEN answers = 1 AND questions = 0 AND lag(questions) OVER w = 1
                   AND lag(answers) OVER w = 0 THEN lag(question_id) OVER w
         END AS question_id
  FROM instants
  WINDOW w AS (PARTITION BY conversation_id ORDER BY created_at)
)
UPDATE chat_messages AS answer
SET question_id = pairs.question_id
FROM pairs
WHERE answer.conversation_id = pairs.conversation_id
  AND answer.created_at = pairs.created_at
  AND pairs.question_id IS NOT NULL
  AND answer.role = 'ASSISTANT';

CREATE UNIQUE INDEX "chat_messages_question_id_key" ON "chat_messages"("question_id");
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_question_id_fkey"
  FOREIGN KEY ("question_id") REFERENCES "chat_messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;
