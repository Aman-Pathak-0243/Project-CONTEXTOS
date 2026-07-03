import { X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import {
  RELATIONSHIP_KINDS,
  type ContextObject,
  type Relationship,
  type RelationshipKind,
} from '@domain';
import { type RetrievalMatch } from '@application';
import { useServices } from '../services-context';
import { FIELD_CLASS, LABEL_CLASS } from './form-styles';

const PICKER_DEBOUNCE_MS = 150;

// 'supersedes' is withheld until its lifecycle semantics ship (LinkContexts refuses it; TD-0019).
const LINKABLE_KINDS = RELATIONSHIP_KINDS.filter((kind) => kind !== 'supersedes');

function kindLabel(kind: RelationshipKind): string {
  return kind.replace(/-/g, ' ');
}

/**
 * The graph surface of a Context Object: its outgoing links resolved to real objects (click-through
 * navigation), plus the picker that creates new links. Dangling edges (targets deleted after
 * linking) are skipped, matching the repository's behaviour. Picker lookups and link navigation
 * are deliberately NOT metric events — a meaningful retrieval requires an intentional query acted
 * upon (PDR-0005); linking is maintenance that makes future retrievals richer.
 *
 * Render with `key={object.id}` so navigating to another object remounts the panel (fresh loading
 * state) while same-object mutations keep previous targets visible during the refetch.
 */
export function RelatedContextsSection({
  object,
  onNavigate,
  onMutated,
}: {
  readonly object: ContextObject;
  readonly onNavigate: (target: ContextObject) => void;
  readonly onMutated: (updated: ContextObject, notice: string) => void;
}): ReactElement {
  const { listRelatedContexts, findLinkTargets, linkContexts, unlinkContexts, listBacklinks } =
    useServices();
  const [targets, setTargets] = useState<ReadonlyArray<ContextObject> | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [backlinks, setBacklinks] = useState<ReadonlyArray<ContextObject> | null>(null);
  const [backlinksFailed, setBacklinksFailed] = useState(false);
  const [pickerText, setPickerText] = useState('');
  const [pickerKind, setPickerKind] = useState<RelationshipKind>('relates-to');
  const [suggestions, setSuggestions] = useState<ReadonlyArray<RetrievalMatch>>([]);
  const [searched, setSearched] = useState(false);
  const [searchFailed, setSearchFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const searchRef = useRef<HTMLInputElement | null>(null);

  // Resolve outgoing edges to live objects. Previous targets are kept while a refetch is in
  // flight so link/unlink updates do not blank the list.
  useEffect(() => {
    let cancelled = false;
    setLoadFailed(false);
    void (async () => {
      try {
        const related = await listRelatedContexts.execute({ id: object.id });
        if (!cancelled) {
          setTargets(related);
        }
      } catch {
        if (!cancelled) {
          setTargets((previous) => previous ?? []);
          setLoadFailed(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [listRelatedContexts, object]);

  // Resolve incoming edges — "what links here" (ADR-0012). Read-only: the edges belong to their
  // source objects, so there is no unlink control here; navigation walks to the source. Viewing
  // backlinks is not a metric event (TD-0020 keeps the counting question with PDR-0005).
  useEffect(() => {
    let cancelled = false;
    setBacklinksFailed(false);
    void (async () => {
      try {
        const sources = await listBacklinks.execute({ id: object.id });
        if (!cancelled) {
          setBacklinks(sources);
        }
      } catch {
        if (!cancelled) {
          setBacklinks((previous) => previous ?? []);
          setBacklinksFailed(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [listBacklinks, object]);

  useEffect(() => {
    const text = pickerText.trim();
    setSearched(false);
    setSearchFailed(false);
    if (text.length === 0) {
      setSuggestions([]);
      return;
    }

    let cancelled = false;
    const excludeIds = [object.id, ...object.relationships.map((rel) => rel.targetId)];
    const handle = setTimeout(() => {
      void (async () => {
        try {
          const matches = await findLinkTargets.execute({ text, excludeIds });
          if (!cancelled) {
            setSuggestions(matches);
            setSearched(true);
          }
        } catch {
          // A failed search is not "no matches" — say so, or the user concludes the object is gone.
          if (!cancelled) {
            setSuggestions([]);
            setSearched(true);
            setSearchFailed(true);
          }
        }
      })();
    }, PICKER_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [pickerText, object, findLinkTargets]);

  const handleLink = async (target: ContextObject): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const result = await linkContexts.execute({
        sourceId: object.id,
        targetId: target.id,
        kind: pickerKind,
      });
      if (result.ok) {
        setPickerText('');
        setSuggestions([]);
        onMutated(result.value, `Linked to “${target.title}”`);
      } else {
        setError(result.error.message);
      }
    } catch {
      setError('Could not save — your local storage may be full or unavailable. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleUnlink = async (rel: Relationship, targetTitle: string): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const result = await unlinkContexts.execute({
        sourceId: object.id,
        targetId: rel.targetId,
        kind: rel.kind,
      });
      if (result.ok) {
        // The clicked button is about to unmount — keep keyboard focus inside the panel.
        searchRef.current?.focus();
        onMutated(result.value, `Removed link to “${targetTitle}”`);
      } else {
        setError(result.error.message);
      }
    } catch {
      setError('Could not save — your local storage may be full or unavailable. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const byId = new Map((targets ?? []).map((target) => [target.id, target] as const));
  const rows = object.relationships.flatMap((rel) => {
    const target = byId.get(rel.targetId);
    return target === undefined ? [] : [{ rel, target }];
  });

  return (
    <div className="mt-4">
      <p className="text-xs uppercase tracking-wide text-content-muted">Linked context</p>

      {targets === null ? (
        <p className="mt-1 text-sm text-content-muted">Loading linked objects…</p>
      ) : loadFailed && rows.length === 0 ? (
        <p role="status" className="mt-1 text-sm text-content-muted">
          Couldn’t load linked objects. Close and reopen this view to retry.
        </p>
      ) : rows.length === 0 ? (
        <p className="mt-1 text-sm italic text-content-muted">
          No links yet. Link related knowledge so future retrievals surface it together.
        </p>
      ) : (
        <ul aria-label="Linked context objects" className="mt-1 flex flex-col gap-1">
          {rows.map(({ rel, target }) => (
            <li key={`${rel.kind}:${rel.targetId}`} className="flex items-center gap-2">
              <span className="shrink-0 rounded-full bg-selection px-2 py-0.5 text-xs text-content-secondary">
                {kindLabel(rel.kind)}
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => onNavigate(target)}
                className="min-w-0 flex-1 truncate rounded-md px-1 py-0.5 text-left text-sm text-content underline-offset-2 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
              >
                {target.title}
              </button>
              <button
                type="button"
                disabled={busy}
                aria-label={`Remove ${kindLabel(rel.kind)} link to “${target.title}”`}
                onClick={() => void handleUnlink(rel, target.title)}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-content-secondary hover:bg-surface hover:text-content disabled:cursor-not-allowed disabled:opacity-50"
              >
                <X aria-hidden size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <form
        aria-label="Add link"
        className="mt-3 flex flex-col gap-2"
        onSubmit={(event) => event.preventDefault()}
      >
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
          <div>
            <label htmlFor="link-search" className={LABEL_CLASS}>
              Link to
            </label>
            <input
              id="link-search"
              ref={searchRef}
              value={pickerText}
              onChange={(event) => setPickerText(event.target.value)}
              placeholder="Search your context…"
              className={FIELD_CLASS}
            />
          </div>
          <div>
            <label htmlFor="link-kind" className={LABEL_CLASS}>
              Relationship
            </label>
            <select
              id="link-kind"
              value={pickerKind}
              onChange={(event) => setPickerKind(event.target.value as RelationshipKind)}
              className={FIELD_CLASS}
            >
              {LINKABLE_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {kindLabel(kind)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {searched && pickerText.trim().length > 0 ? (
          <p role="status" className="text-sm text-content-muted">
            {searchFailed
              ? 'Couldn’t search your context — try again.'
              : suggestions.length === 0
                ? 'No linkable objects match.'
                : `${suggestions.length} linkable ${
                    suggestions.length === 1 ? 'object matches' : 'objects match'
                  }.`}
          </p>
        ) : null}

        {suggestions.length > 0 ? (
          <ul aria-label="Link suggestions" className="flex flex-col gap-1">
            {suggestions.map((match) => (
              <li key={match.object.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleLink(match.object)}
                  className="w-full rounded-md border border-line bg-surface px-3 py-2 text-left text-sm text-content hover:bg-surface-raised disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {match.object.title}
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        {error !== null ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
      </form>

      <p className="mt-4 text-xs uppercase tracking-wide text-content-muted">Linked from</p>

      {backlinks === null ? (
        <p className="mt-1 text-sm text-content-muted">Loading incoming links…</p>
      ) : backlinksFailed && backlinks.length === 0 ? (
        <p role="status" className="mt-1 text-sm text-content-muted">
          Couldn’t load incoming links. Close and reopen this view to retry.
        </p>
      ) : backlinks.length === 0 ? (
        <p className="mt-1 text-sm italic text-content-muted">
          Nothing links here yet. Links you create on other objects will show up here.
        </p>
      ) : (
        <ul aria-label="Objects linking here" className="mt-1 flex flex-col gap-1">
          {backlinks.map((source) => (
            <li key={source.id} className="flex items-center gap-2">
              <span className="flex shrink-0 gap-1">
                {source.relationships
                  .filter((rel) => rel.targetId === object.id)
                  .map((rel) => (
                    <span
                      key={rel.kind}
                      className="rounded-full bg-selection px-2 py-0.5 text-xs text-content-secondary"
                    >
                      {kindLabel(rel.kind)}
                    </span>
                  ))}
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => onNavigate(source)}
                className="min-w-0 flex-1 truncate rounded-md px-1 py-0.5 text-left text-sm text-content underline-offset-2 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
              >
                {source.title}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
