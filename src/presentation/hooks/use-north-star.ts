import { useCallback, useEffect, useState } from 'react';
import { type NorthStarSnapshot } from '@application';
import { useServices } from '../services-context';

/** Load the local North Star snapshot and expose a refresh for after capture/retrieval events. */
export function useNorthStar(): {
  snapshot: NorthStarSnapshot | null;
  refresh: () => Promise<void>;
} {
  const { getNorthStar } = useServices();
  const [snapshot, setSnapshot] = useState<NorthStarSnapshot | null>(null);

  const refresh = useCallback(async () => {
    setSnapshot(await getNorthStar.execute());
  }, [getNorthStar]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { snapshot, refresh };
}
