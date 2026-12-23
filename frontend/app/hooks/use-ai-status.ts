'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from '@/lib/api';
import type { AiStatus } from '@/types/ai';

export function useAiStatus(active = true) {
  const [status, setStatus] = useState<AiStatus | null>(null);
  const latest = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    if (!active) return;
    latest.current?.abort();
    const controller = new AbortController();
    latest.current = controller;
    const result = await apiRequest<{ data: AiStatus }>('/ai/status', {
      signal: controller.signal,
    }).catch(() => null);
    if (!controller.signal.aborted) setStatus(result?.data ?? null);
  }, [active]);

  useEffect(() => {
    if (!active) return;
    const onFocus = () => { void refresh(); };
    onFocus();
    window.addEventListener('focus', onFocus);
    return () => {
      latest.current?.abort();
      window.removeEventListener('focus', onFocus);
    };
  }, [active, refresh]);

  return { status: active ? status : null, refresh };
}
