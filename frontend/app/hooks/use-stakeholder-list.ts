'use client';

import { useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';

/** A null loader keeps the PM-only request off read-only project views. */
export function useStakeholderList<T>(load: (() => Promise<T[]>) | null) {
  const [rows, setRows] = useState<T[] | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!load) return;
    let active = true;
    load().then(
      (items) => {
        if (active) {
          setRows(items);
          setError('');
        }
      },
      (err) => {
        if (active) {
          setRows(null);
          setError(err instanceof ApiError ? err.message : 'Unable to load this list. Please try again.');
        }
      },
    );
    return () => { active = false; };
  }, [load, revision]);

  function reload() {
    setRows(null);
    setError('');
    setRevision((current) => current + 1);
  }

  return { rows, setRows, error, reload };
}
