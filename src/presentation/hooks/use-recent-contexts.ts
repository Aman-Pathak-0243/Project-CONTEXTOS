import { useCallback, useEffect, useState } from 'react';
import { type ContextObject } from '@domain';
import { useServices } from '../services-context';

/** Load the most-recent Context Objects (the default view) with a refresh for after capture. */
export function useRecentContexts(): {
  recent: ReadonlyArray<ContextObject>;
  loading: boolean;
  refresh: () => Promise<void>;
} {
  const { listRecentContexts } = useServices();
  const [recent, setRecent] = useState<ReadonlyArray<ContextObject>>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setRecent(await listRecentContexts.execute());
    } finally {
      setLoading(false);
    }
  }, [listRecentContexts]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { recent, loading, refresh };
}
