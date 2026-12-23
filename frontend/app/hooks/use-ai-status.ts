'use client';

import { useEffect, useMemo, useState } from 'react';
import { apiRequest } from '@/lib/api';
import { createAiStatusController, type AiStatus } from '@/types/ai';

/** Loads AI availability without blocking the calling screen. */
export function useAiStatus(): { status: AiStatus | null; refresh: () => Promise<void> } {
  const [status, setStatus] = useState<AiStatus | null>(null);
  const controller = useMemo(() => createAiStatusController(
    () => apiRequest<unknown>('/ai/status'),
    setStatus,
    { addEventListener: (type, listener) => window.addEventListener(type, listener), removeEventListener: (type, listener) => window.removeEventListener(type, listener) },
  ), []);
  useEffect(() => controller.mount(), [controller]);
  return { status, refresh: controller.refresh };
}
