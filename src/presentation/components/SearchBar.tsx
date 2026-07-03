import { Search } from 'lucide-react';
import { type ReactElement } from 'react';

/**
 * Keyboard-first retrieval entry — the primary retrieval accelerator (UI_DESIGN_SYSTEM.md).
 * Local search has no network, so results update as you type with no spinner.
 */
export function SearchBar({
  value,
  onChange,
}: {
  readonly value: string;
  readonly onChange: (value: string) => void;
}): ReactElement {
  return (
    <div role="search" className="relative">
      <label htmlFor="context-search" className="sr-only">
        Search your context
      </label>
      <Search
        aria-hidden
        size={18}
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-content-muted"
      />
      <input
        id="context-search"
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Search your context…"
        autoComplete="off"
        className="w-full rounded-md border border-line bg-surface py-2 pl-10 pr-3 text-base text-content placeholder:text-content-muted"
      />
    </div>
  );
}
