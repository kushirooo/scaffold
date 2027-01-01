'use client';

import { useEffect, useState } from 'react';

/** Loads a US21 view on mount and on explicit retry. Ignore late results after a tab change. */
export function useEmailData<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    load().then(
      (result) => {
        if (!active) return;
        setError(null);
        setData(result);
      },
      (failure) => {
        if (!active) return;
        setError(failure instanceof Error ? failure : new Error('Could not load the data. Please try again.'));
      },
    );
    return () => { active = false; };
  }, [load, revision]);

  function reload() {
    setError(null);
    setData(null);
    setRevision((previous) => previous + 1);
  }

  return { data, setData, error, reload };
}
