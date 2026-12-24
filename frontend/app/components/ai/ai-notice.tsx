import { getAiNotice, type AiNoticeFeature, type AiStatus } from '@/types/ai';

interface AiNoticeProps {
  status: AiStatus | null;
  feature: AiNoticeFeature;
}

export function AiNotice({ status, feature }: AiNoticeProps) {
  const notice = getAiNotice(status, feature);
  if (!notice) return null;

  return (
    <div
      role={notice.role}
      aria-live="polite"
      className="flex items-start gap-3 rounded-xl border border-border-default bg-section-alt px-4 py-3 text-sm text-text-primary"
    >
      <svg
        aria-hidden="true"
        className="mt-0.5 h-5 w-5 shrink-0 text-brand-navy"
        viewBox="0 0 20 20"
        fill="none"
      >
        <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="1.7" />
        <path d="M10 9v4m0-6h.01" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
      <p>{notice.message}</p>
    </div>
  );
}
