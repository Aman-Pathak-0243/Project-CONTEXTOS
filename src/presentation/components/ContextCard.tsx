import { Link2 } from 'lucide-react';
import { type ReactElement } from 'react';
import { type ContextObject } from '@domain';
import { HighlightedText } from './HighlightedText';
import { formatDateTime, formatScore } from '../view-models/format';
import { snippet } from '../view-models/highlight';

/**
 * A dense, scannable summary of one Context Object. The whole card is a single button (a large,
 * keyboard-operable target with no nested interactive elements), showing the highlighted title, a
 * match-centred snippet, and provenance/tags/relationship cues (UI_DESIGN_SYSTEM.md).
 */
export function ContextCard({
  object,
  terms = [],
  score,
  onOpen,
}: {
  readonly object: ContextObject;
  readonly terms?: ReadonlyArray<string>;
  readonly score?: number;
  readonly onOpen: () => void;
}): ReactElement {
  const bodySnippet = snippet(object.body, terms);

  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full flex-col gap-1 rounded-md border border-line bg-surface p-3 text-left transition-colors duration-fast ease-standard hover:border-action hover:bg-surface-raised"
    >
      <span className="flex items-baseline justify-between gap-2">
        <span className="text-base font-semibold text-content">
          <HighlightedText text={object.title} terms={terms} />
        </span>
        {score !== undefined ? (
          <span className="shrink-0 font-mono text-xs text-content-muted" aria-hidden>
            {formatScore(score)}
          </span>
        ) : null}
      </span>

      {bodySnippet.length > 0 ? (
        <span className="line-clamp-2 text-sm text-content-secondary">
          <HighlightedText text={bodySnippet} terms={terms} />
        </span>
      ) : null}

      <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-content-muted">
        <span className="font-mono">{object.provenance.source}</span>
        <span>{formatDateTime(object.createdAt)}</span>
        {object.tags.length > 0 ? (
          <span className="flex flex-wrap gap-1">
            {object.tags.map((tag) => (
              <span
                key={tag}
                className="rounded-full bg-selection px-2 py-0.5 text-content-secondary"
              >
                {tag}
              </span>
            ))}
          </span>
        ) : null}
        {object.relationships.length > 0 ? (
          <span className="inline-flex items-center gap-1">
            <Link2 aria-hidden size={12} />
            {object.relationships.length}
          </span>
        ) : null}
      </span>
    </button>
  );
}
