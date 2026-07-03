import { useCallback, useEffect, useRef, useState } from 'react';
import { type ContextId } from '@domain';
import { type RetrievalMatch } from '@application';
import { useServices } from '../services-context';

const DEBOUNCE_MS = 150;

/**
 * Drives the retrieve-by-keyword surface: debounced search-as-you-type, the ranked matches, and
 * the "act on a result" outcome that turns a search into a *meaningful* retrieval (the North Star).
 * The session id links the search to the result the user opens (PDR-0005). Local reads have no
 * network, so there are no spinners for sub-frame work (UI_DESIGN_SYSTEM.md).
 */
export function useRetrieval(): {
  query: string;
  setQuery: (value: string) => void;
  matches: ReadonlyArray<RetrievalMatch>;
  tookMs: number | null;
  searching: boolean;
  hasQuery: boolean;
  actOnResult: (contextId: ContextId, rank: number) => Promise<void>;
} {
  const { retrieveContext, recordRetrievalOutcome } = useServices();
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<ReadonlyArray<RetrievalMatch>>([]);
  const [tookMs, setTookMs] = useState<number | null>(null);
  const [searching, setSearching] = useState(false);
  const sessionRef = useRef<string | null>(null);

  const trimmed = query.trim();
  const hasQuery = trimmed.length > 0;

  useEffect(() => {
    if (!hasQuery) {
      setMatches([]);
      setTookMs(null);
      sessionRef.current = null;
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);

    const run = async (): Promise<void> => {
      try {
        const result = await retrieveContext.execute({ text: trimmed });
        if (cancelled) {
          return;
        }
        sessionRef.current = result.sessionId;
        setMatches(result.matches);
        setTookMs(result.tookMs ?? null);
      } catch {
        // A failed retrieval must not leave a hung state or an unhandled rejection: clear results.
        if (!cancelled) {
          setMatches([]);
          setTookMs(null);
          sessionRef.current = null;
        }
      } finally {
        if (!cancelled) {
          setSearching(false);
        }
      }
    };

    const handle = setTimeout(() => void run(), DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [trimmed, hasQuery, retrieveContext]);

  const actOnResult = useCallback(
    async (contextId: ContextId, rank: number) => {
      const sessionId = sessionRef.current;
      if (sessionId === null) {
        return;
      }
      await recordRetrievalOutcome.execute({ sessionId, contextId, resultRank: rank });
    },
    [recordRetrievalOutcome],
  );

  return { query, setQuery, matches, tookMs, searching, hasQuery, actOnResult };
}
