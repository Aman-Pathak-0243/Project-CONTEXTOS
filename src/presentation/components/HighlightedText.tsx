import { Fragment, type ReactElement } from 'react';
import { highlightSegments } from '../view-models/highlight';

/**
 * Render text with matched query terms highlighted. Highlighting uses a semantic <mark> plus a
 * weight cue (never color alone — WCAG 1.4.1) and is built from plain React text nodes, so it is
 * XSS-safe by construction (no dangerouslySetInnerHTML — SECURITY.md).
 */
export function HighlightedText({
  text,
  terms,
}: {
  readonly text: string;
  readonly terms: ReadonlyArray<string>;
}): ReactElement {
  const segments = highlightSegments(text, terms);
  return (
    <>
      {segments.map((segment, index) =>
        segment.match ? (
          <mark key={index} className="rounded-sm bg-match px-0.5 font-medium text-content">
            {segment.text}
          </mark>
        ) : (
          <Fragment key={index}>{segment.text}</Fragment>
        ),
      )}
    </>
  );
}
