import { X } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { type ContextObject, type Tag } from '@domain';
import { type TagCount } from '@application';
import { useServices } from '../services-context';
import { ContextCard } from './ContextCard';

/**
 * Browse the corpus by tag (ADR-0012): the tag catalogue (most used first) as toggleable filter
 * chips, and — while a tag is active — the objects carrying it, most recent first. Browsing and
 * opening from here records NO metric event (repository listing, not ranked retrieval; the
 * open-counting question is TD-0020). `dataVersion` re-fetches after captures and in-dialog
 * mutations so tag counts and the filtered list follow edits without re-querying search (TD-0018
 * is about the instrumented results list, which this deliberately is not).
 */
export function TagBrowseSection({
  activeTag,
  onSelectTag,
  onOpen,
  dataVersion,
}: {
  readonly activeTag: Tag | null;
  /** Toggle: selecting the active tag again (or the clear button) passes null. */
  readonly onSelectTag: (tag: Tag | null) => void;
  readonly onOpen: (object: ContextObject) => void;
  readonly dataVersion: number;
}): ReactElement | null {
  const { listTags, listContextsByTag } = useServices();
  const [tags, setTags] = useState<ReadonlyArray<TagCount> | null>(null);
  const [tagsFailed, setTagsFailed] = useState(false);
  const [tagged, setTagged] = useState<ReadonlyArray<ContextObject> | null>(null);
  const [taggedFailed, setTaggedFailed] = useState(false);

  // Load the catalogue; previous chips stay visible while a refetch is in flight.
  useEffect(() => {
    let cancelled = false;
    setTagsFailed(false);
    void (async () => {
      try {
        const catalogue = await listTags.execute();
        if (!cancelled) {
          setTags(catalogue);
        }
      } catch {
        if (!cancelled) {
          setTags((previous) => previous ?? []);
          setTagsFailed(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [listTags, dataVersion]);

  // Resolve the active tag's objects; cleared when no tag is active.
  useEffect(() => {
    if (activeTag === null) {
      setTagged(null);
      setTaggedFailed(false);
      return;
    }
    let cancelled = false;
    setTaggedFailed(false);
    void (async () => {
      try {
        const objects = await listContextsByTag.execute({ tag: activeTag });
        if (!cancelled) {
          setTagged(objects);
        }
      } catch {
        if (!cancelled) {
          setTagged((previous) => previous ?? []);
          setTaggedFailed(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [listContextsByTag, activeTag, dataVersion]);

  return (
    <section aria-labelledby="tag-browse-heading" className="flex flex-col gap-2">
      <h3 id="tag-browse-heading" className="text-sm font-semibold text-content">
        Browse by tag
      </h3>

      {tags === null ? (
        <p className="text-sm text-content-muted">Loading tags…</p>
      ) : tagsFailed && tags.length === 0 ? (
        <p role="status" className="text-sm text-content-muted">
          Couldn’t load tags — try reloading.
        </p>
      ) : tags.length === 0 ? (
        <p className="text-sm italic text-content-muted">
          No tags yet. Add comma-separated tags when capturing to browse by topic here.
        </p>
      ) : (
        <ul aria-label="Tags" className="flex flex-wrap gap-1.5">
          {tags.map(({ tag, count }) => (
            <li key={tag}>
              <button
                type="button"
                aria-pressed={tag === activeTag}
                aria-label={`Browse tag “${tag}” — ${count} ${count === 1 ? 'object' : 'objects'}`}
                onClick={() => onSelectTag(tag === activeTag ? null : tag)}
                // Active state uses the selection/content pair (AA-safe at 12px in both themes —
                // the action fill fails 4.5:1 for small text in dark mode) plus an action border,
                // bold weight, and aria-pressed, so colour is never the only state signal.
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors duration-fast ease-standard ${
                  tag === activeTag
                    ? 'border-action bg-selection font-semibold text-content'
                    : 'border-line bg-surface text-content-secondary hover:border-action hover:text-content'
                }`}
              >
                {tag}
                <span aria-hidden className="font-mono">
                  {count}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {activeTag !== null ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <p role="status" className="text-xs text-content-muted">
              {tagged === null
                ? `Browsing tag “${activeTag}”…`
                : taggedFailed && tagged.length === 0
                  ? `Couldn’t load objects tagged “${activeTag}” — try again.`
                  : `Browsing tag “${activeTag}” — ${tagged.length} ${
                      tagged.length === 1 ? 'object' : 'objects'
                    }.`}
            </p>
            <button
              type="button"
              onClick={() => onSelectTag(null)}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-content-secondary hover:bg-surface-raised hover:text-content"
            >
              <X aria-hidden size={12} />
              Clear tag filter
            </button>
          </div>

          {tagged !== null && tagged.length > 0 ? (
            <ul aria-label="Tagged context objects" className="flex flex-col gap-2">
              {tagged.map((object) => (
                <li key={object.id}>
                  <ContextCard object={object} onOpen={() => onOpen(object)} />
                </li>
              ))}
            </ul>
          ) : tagged !== null && !taggedFailed ? (
            <p className="text-sm italic text-content-muted">No objects carry this tag anymore.</p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
