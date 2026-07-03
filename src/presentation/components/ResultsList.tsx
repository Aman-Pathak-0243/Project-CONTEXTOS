import { SearchX } from 'lucide-react';
import { type ReactElement } from 'react';
import { type RetrievalMatch } from '@application';
import { ContextCard } from './ContextCard';
import { EmptyState } from './EmptyState';

/** The ranked results of a keyword search. Opening a result is what makes a retrieval meaningful. */
export function ResultsList({
  matches,
  onOpen,
}: {
  readonly matches: ReadonlyArray<RetrievalMatch>;
  readonly onOpen: (match: RetrievalMatch, rank: number) => void;
}): ReactElement {
  if (matches.length === 0) {
    return (
      <EmptyState
        icon={<SearchX size={28} />}
        title="No matches yet"
        description="Nothing in your context matches those keywords. Try different words, or capture this knowledge so it is there next time."
      />
    );
  }

  return (
    <ul className="flex flex-col gap-2" aria-label="Search results">
      {matches.map((match, index) => (
        <li key={match.object.id}>
          <ContextCard
            object={match.object}
            terms={match.matchedTerms}
            score={match.score}
            onOpen={() => onOpen(match, index)}
          />
        </li>
      ))}
    </ul>
  );
}
