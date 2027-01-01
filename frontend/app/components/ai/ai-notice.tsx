import { Info } from 'lucide-react';
import { getAiNotice, type AiNoticeFeature, type AiStatus } from '@/types/ai';

interface AiNoticeProps {
  status: AiStatus | null;
  feature: AiNoticeFeature;
}

/**
 * Compact info message (same look as `<Message tone="info">`). Classes are inlined
 * instead of importing components/ui because lib/ai.test.mjs loads this file
 * on its own with only the `@/types/ai` alias available.
 */
export function AiNotice({ status, feature }: AiNoticeProps) {
  const notice = getAiNotice(status, feature);
  if (!notice) return null;

  return (
    <div
      role={notice.role}
      aria-live="polite"
      className="flex items-start gap-2.5 rounded-message border border-info-edge bg-info-box px-4 py-3 text-sm text-info-text"
    >
      <Info aria-hidden="true" className="mt-0.5 size-[18px] shrink-0" />
      <p>{notice.message}</p>
    </div>
  );
}
