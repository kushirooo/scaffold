import { aiNoticeText, type AiFeature, type AiStatus } from '@/types/ai';

export function AiNotice({ status, feature }: { status: AiStatus | null; feature: AiFeature }) {
  const message = aiNoticeText(status, feature);
  if (!message) return null;
  return (
    <div role="status" className="flex shrink-0 items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-950">
      <svg aria-hidden="true" className="mt-0.5 size-4 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
        <circle cx="10" cy="10" r="8" />
        <path d="M10 5v2m0 2v6" />
      </svg>
      <span>{message}</span>
    </div>
  );
}
