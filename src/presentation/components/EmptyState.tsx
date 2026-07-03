import { type ReactElement, type ReactNode } from 'react';

/**
 * A polished empty/cold-start state — never a broken screen or intimidating blank slate
 * (Permanent Runnable Rule; UI_DESIGN_SYSTEM.md: cold-start states are first-class).
 */
export function EmptyState({
  icon,
  title,
  description,
}: {
  readonly icon: ReactNode;
  readonly title: string;
  readonly description: string;
}): ReactElement {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-line px-6 py-10 text-center">
      <div className="text-content-muted" aria-hidden>
        {icon}
      </div>
      <p className="text-base font-semibold text-content">{title}</p>
      <p className="max-w-sm text-sm text-content-secondary">{description}</p>
    </div>
  );
}
