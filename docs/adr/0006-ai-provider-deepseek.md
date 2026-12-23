# ADR 0006 — AI provider (DeepSeek) and guardrails

| Field | Value |
|---|---|
| Status | Accepted — the use of real company data is pending partner consent |
| Date | 23 December 2026 |
| Stories | US10 (AI summaries), US11 (AI delay analysis), US12 (AI assistant) |
| Plan references | `Sprint3_PLAN.md` §3.2–§3.4; `Sprint3_API_Contract.md` §5 (both outside the repo) |
| Related | [ADR 0004](0004-email-transport.md) (the same no-SDK, provider-at-boot pattern) |

## Context

Three Sprint 3 stories call a language model. Every answer must come from records in this
system, never from the model's own knowledge or the web. The demo must work before the
partner agrees to send real project data out, and before an API key exists. Model calls
cost money and can fail or time out.

## Decision

1. **Provider.** DeepSeek's REST API (`/chat/completions`, `/v1/tools/ocr`), called with
   `fetch` behind one `AI_CLIENT` provider chosen at boot, with no SDK. The default model is
   `deepseek-flash` for every feature. `deepseek-v4-pro` (about 4× the input price) can be
   set through `DEEPSEEK_MODEL` or, for US11 only, `DEEPSEEK_ANALYSIS_MODEL`; use it only if
   the evaluation shows a feature needs it.
2. **Key.** `DEEPSEEK_API_KEY` lives only in the backend environment: local `.env`, later
   Railway. It is never in `NEXT_PUBLIC_*`, git, logs, fixtures or responses. **Blank turns
   AI off**: every feature then returns a labelled rule-based result, and no route fails
   because AI is unavailable. CI and e2e always run with the key blank and a scripted client.
3. **Closed context.** The model sees only facts that the server builds from the database,
   limited to what the caller may already see on screen. No tools, web search or URLs are
   ever sent. User-written text goes only inside a JSON data block, cleaned and capped, and
   the fixed system prompt says to treat it as data, never as instructions.
4. **Checked output.** The model replies in JSON mode. Every claim cites fact IDs, and the
   server drops any claim whose citations or numbers are not in the cited facts. Severity,
   causes and actions come from fixed lists or code rules. A failed reply is retried once,
   then replaced by the rule-based result. The AI never writes data.
5. **Cost.** Thinking is off except for US11 (low). `max_tokens` is capped. The fixed system
   prompt is kept as a cacheable prefix. Daily summaries run at 07:00 MYT (DeepSeek
   off-peak); the 30-minute jobs call the model only when the delay picture or the project
   changed. A daily token ceiling (`AI_DAILY_TOKEN_LIMIT`) switches features to rules for
   the rest of the day. Per-user and per-project rate limits apply. Jobs take a lease row
   (`ai_job_locks`) instead of holding a database connection while they run.
6. **Privacy.** No emails or raw user IDs are sent; `user_id` is an HMAC. `ai_request_logs`
   stores tokens, latency and the outcome, never prompts or replies. The AI classes are
   excluded from NestJS Observe tracing. **What leaves the system:** project facts that
   the caller may see, chat questions and their short history, and, once at upload,
   receipt files (OCR) and policy images (OCR and a short description). Only sample data
   is used until the partner agrees.

## Consequences

- Every AI feature needs a rule-based fallback and tests that run with the key blank.
- A new feature must build its facts through the shared guardrail library, not ad hoc.
- Real company data needs written partner consent first; revisit this ADR then.
- Moving to another provider changes only the `AI_CLIENT` implementation.
