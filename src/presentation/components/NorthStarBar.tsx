import { type ReactElement } from 'react';
import { type NorthStarSnapshot } from '@application';
import { formatPercent } from '../view-models/format';

function Stat({
  label,
  value,
  emphasis = false,
}: {
  readonly label: string;
  readonly value: string;
  readonly emphasis?: boolean;
}): ReactElement {
  return (
    <div role="group" aria-label={label} className="flex flex-col">
      <span
        className={
          emphasis
            ? 'text-2xl font-bold tabular-nums text-action'
            : 'text-lg font-semibold tabular-nums text-content'
        }
      >
        {value}
      </span>
      <span aria-hidden className="text-xs text-content-secondary">
        {label}
      </span>
    </div>
  );
}

/**
 * Makes the value the user is creating visible: the North Star (meaningful retrievals) plus its
 * leading indicators, computed locally (PDR-0002/PDR-0005). Honestly small at first — the C4
 * cold-start — but real and non-zero once the user captures and retrieves.
 */
export function NorthStarBar({
  snapshot,
}: {
  readonly snapshot: NorthStarSnapshot | null;
}): ReactElement {
  const s = snapshot;
  return (
    <section
      aria-label="North Star metrics"
      className="flex flex-wrap items-center gap-x-8 gap-y-3 rounded-lg border border-line bg-surface px-4 py-3 shadow-elevation-1"
    >
      <Stat
        label="Meaningful retrievals"
        value={s ? String(s.meaningfulRetrievals) : '—'}
        emphasis
      />
      <Stat label="Captured" value={s ? String(s.capturedCount) : '—'} />
      <Stat label="Retrieval success" value={s ? formatPercent(s.retrievalSuccessRate) : '—'} />
      <Stat label="Capture reuse" value={s ? formatPercent(s.captureReuseRate) : '—'} />
    </section>
  );
}
