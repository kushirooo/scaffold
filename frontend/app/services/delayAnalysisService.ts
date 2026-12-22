import type { DelayAnalysis } from '@/types/delay-analysis';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? '';

function buildApiUrl(path: string): string {
  const base = API_BASE_URL.replace(/\/+$/, '');
  return `${base}${path}`;
}

async function parseErrorMessage(
  response: Response,
  fallback: string
): Promise<string> {
  try {
    const body = (await response.json()) as { message?: string };
    if (body?.message) return body.message;
  } catch {
    // Keep fallback if response body is not JSON
  }
  return fallback;
}

export async function getDelayAnalysis(
  projectId: string
): Promise<DelayAnalysis | null> {
  const response = await fetch(
    buildApiUrl(`/projects/${projectId}/delay-analysis`),
    {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
      },
    }
  );

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, 'Failed to load AI delay analysis.')
    );
  }

  const payload = (await response.json()) as { data: DelayAnalysis | null };
  return payload.data ?? null;
}

export async function runDelayAnalysis(
  projectId: string
): Promise<DelayAnalysis> {
  const response = await fetch(
    buildApiUrl(`/projects/${projectId}/delay-analysis`),
    {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
    }
  );

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, 'Failed to run AI delay analysis.')
    );
  }

  const payload = (await response.json()) as { data: DelayAnalysis };
  return payload.data;
}