import * as Toast from '@radix-ui/react-toast';
import * as Tooltip from '@radix-ui/react-tooltip';
import { HardDrive } from 'lucide-react';
import { useCallback, useRef, useState, type ReactElement } from 'react';
import { type ContextObject, type Tag } from '@domain';
import { type RetrievalMatch } from '@application';
import { useServices } from '../services-context';
import { useNorthStar } from '../hooks/use-north-star';
import { useRecentContexts } from '../hooks/use-recent-contexts';
import { useRetrieval } from '../hooks/use-retrieval';
import { CaptureForm } from './CaptureForm';
import { ContextDetailDialog } from './ContextDetailDialog';
import { NorthStarBar } from './NorthStarBar';
import { RecentList } from './RecentList';
import { ResultsList } from './ResultsList';
import { SearchBar } from './SearchBar';
import { SkipLink } from './SkipLink';
import { TagBrowseSection } from './TagBrowseSection';
import { ThemeToggle } from './ThemeToggle';

type Selected = { readonly object: ContextObject; readonly terms: ReadonlyArray<string> } | null;

/** The single screen of the Session-1 slice: capture on the left, retrieve on the right. */
export function App(): ReactElement {
  const { storeKind } = useServices();
  const retrieval = useRetrieval();
  const recent = useRecentContexts();
  const northStar = useNorthStar();
  const [selected, setSelected] = useState<Selected>(null);
  // Tag browse (ADR-0012): which tag is being browsed, and a version counter that tells the tag
  // surfaces to re-fetch after captures/mutations (they are metrics-free repository listings, so
  // refreshing them cannot distort the North Star — unlike the search results list, TD-0018).
  const [browsedTag, setBrowsedTag] = useState<Tag | null>(null);
  const [dataVersion, setDataVersion] = useState(0);
  // Each confirmation gets a fresh id: the Toast.Root is keyed by it, so a second confirmation
  // while one is showing remounts the toast — re-announced to screen readers, full duration.
  const [toast, setToast] = useState<{ readonly id: number; readonly message: string } | null>(
    null,
  );
  const toastIdRef = useRef(0);

  const notify = useCallback((message: string) => {
    toastIdRef.current += 1;
    setToast({ id: toastIdRef.current, message });
  }, []);

  const handleCaptured = useCallback(
    (title: string) => {
      notify(`Captured “${title}”`);
      void recent.refresh();
      void northStar.refresh();
      setDataVersion((version) => version + 1);
    },
    [notify, recent, northStar],
  );

  const handleOpenResult = useCallback(
    (match: RetrievalMatch, rank: number) => {
      setSelected({ object: match.object, terms: match.matchedTerms });
      void (async () => {
        await retrieval.actOnResult(match.object.id, rank);
        await northStar.refresh();
      })();
    },
    [retrieval, northStar],
  );

  const handleOpenRecent = useCallback((object: ContextObject) => {
    setSelected({ object, terms: [] });
  }, []);

  // An in-dialog mutation (edit, link, unlink) replaced the object: show the updated aggregate
  // and refresh the recent list (the dialog announces the confirmation itself). Active search
  // results are not re-queried — a silent re-query would distort the North Star's retrieval
  // counts (PDR-0005); see TD-0018.
  const handleObjectMutated = useCallback(
    (updated: ContextObject) => {
      // Identity guard: a slow mutation may resolve after the user navigated elsewhere or closed
      // the dialog — a late result for another object must not clobber what is on screen.
      setSelected((prev) =>
        prev !== null && prev.object.id === updated.id
          ? { object: updated, terms: prev.terms }
          : prev,
      );
      void recent.refresh();
      setDataVersion((version) => version + 1);
    },
    [recent],
  );

  const handleNavigate = useCallback((target: ContextObject) => {
    setSelected({ object: target, terms: [] });
  }, []);

  const storeLabels = {
    sqlite: 'On-device · SQLite',
    indexeddb: 'On-device · IndexedDB',
    'in-memory': 'In-memory · not persisted',
  } as const;
  const storeLabel = storeLabels[storeKind];

  return (
    <Tooltip.Provider delayDuration={300}>
      <Toast.Provider swipeDirection="right">
        <SkipLink />
        <div className="mx-auto flex min-h-screen max-w-6xl flex-col gap-6 px-4 py-6">
          <header className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-content">ContextOS</h1>
              <p className="mt-1 max-w-xl text-sm text-content-secondary">
                Capture knowledge as Context Objects and retrieve it by keyword. Local-first and
                private — your data stays on your device.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span
                className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1 text-xs text-content-secondary"
                title="Where your Context Objects are stored"
              >
                <HardDrive aria-hidden size={14} />
                {storeLabel}
              </span>
              <ThemeToggle />
            </div>
          </header>

          <NorthStarBar snapshot={northStar.snapshot} />

          <main
            id="main-content"
            className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,22rem)_1fr]"
          >
            <section
              aria-labelledby="capture-heading"
              className="rounded-lg border border-line bg-surface p-4 shadow-elevation-1"
            >
              <h2 id="capture-heading" className="mb-3 text-lg font-semibold text-content">
                Capture
              </h2>
              <CaptureForm onCaptured={handleCaptured} />
            </section>

            <section aria-labelledby="retrieve-heading" className="flex flex-col gap-3">
              <h2 id="retrieve-heading" className="text-lg font-semibold text-content">
                Retrieve
              </h2>
              <SearchBar value={retrieval.query} onChange={retrieval.setQuery} />

              {retrieval.hasQuery ? (
                <>
                  <p role="status" className="text-xs text-content-muted">
                    {retrieval.matches.length}{' '}
                    {retrieval.matches.length === 1 ? 'result' : 'results'}
                    {retrieval.tookMs !== null ? ` · ${retrieval.tookMs.toFixed(1)} ms` : ''}
                  </p>
                  <ResultsList matches={retrieval.matches} onOpen={handleOpenResult} />
                </>
              ) : (
                <>
                  <TagBrowseSection
                    activeTag={browsedTag}
                    onSelectTag={setBrowsedTag}
                    onOpen={handleOpenRecent}
                    dataVersion={dataVersion}
                  />
                  {browsedTag === null ? (
                    <RecentList objects={recent.recent} onOpen={handleOpenRecent} />
                  ) : null}
                </>
              )}
            </section>
          </main>

          <footer className="mt-auto border-t border-line pt-4 text-xs text-content-muted">
            Phase-1 lexical retrieval (BM25), fully on-device. No account, no cloud, no telemetry —
            measurement is local-only. ContextOS · Session S02-E03.
          </footer>
        </div>

        <ContextDetailDialog
          object={selected?.object ?? null}
          terms={selected?.terms ?? []}
          open={selected !== null}
          onOpenChange={(open) => {
            if (!open) {
              setSelected(null);
            }
          }}
          onObjectMutated={handleObjectMutated}
          onNavigate={handleNavigate}
        />

        <Toast.Root
          key={toast?.id ?? 'no-toast'}
          open={toast !== null}
          onOpenChange={(open) => {
            if (!open) {
              setToast(null);
            }
          }}
          duration={2500}
          className="rounded-md border border-line bg-surface-raised px-4 py-3 text-sm text-content shadow-elevation-2"
        >
          <Toast.Title className="font-medium">{toast?.message}</Toast.Title>
        </Toast.Root>
        <Toast.Viewport className="fixed bottom-4 right-4 z-toast flex w-80 max-w-[90vw] flex-col gap-2 outline-none" />
      </Toast.Provider>
    </Tooltip.Provider>
  );
}
