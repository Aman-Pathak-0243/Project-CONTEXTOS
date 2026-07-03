import { Sparkles } from 'lucide-react';
import { type ReactElement } from 'react';
import { type ContextObject } from '@domain';
import { ContextCard } from './ContextCard';
import { EmptyState } from './EmptyState';

/** The default view before searching: most-recent captures, so the app is never a blank slate. */
export function RecentList({
  objects,
  onOpen,
}: {
  readonly objects: ReadonlyArray<ContextObject>;
  readonly onOpen: (object: ContextObject) => void;
}): ReactElement {
  if (objects.length === 0) {
    return (
      <EmptyState
        icon={<Sparkles size={28} />}
        title="Capture your first piece of context"
        description="Add something worth remembering on the left — a decision, a snippet, a link with the reason it matters. Then search for it here and watch your first meaningful retrieval land."
      />
    );
  }

  return (
    <ul className="flex flex-col gap-2" aria-label="Recent context">
      {objects.map((object) => (
        <li key={object.id}>
          <ContextCard object={object} onOpen={() => onOpen(object)} />
        </li>
      ))}
    </ul>
  );
}
