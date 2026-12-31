"use client";

import { useEffect, useState } from "react";

type Result<T> = { data: T; error?: never } | { error: string; data?: never };

export function useImpactRequest<T>(load: () => Promise<T>) {
  const [result, setResult] = useState<Result<T> | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void load()
      .then((data) => {
        if (active) setResult({ data });
      })
      .catch((failure: unknown) => {
        if (active)
          setResult({
            error:
              failure instanceof Error
                ? failure.message
                : "Could not load impact information.",
          });
      });
    return () => {
      active = false;
    };
  }, [load, attempt]);

  return {
    result,
    retry() {
      setResult(null);
      setAttempt((value) => value + 1);
    },
  };
}
