import { type ReactElement } from 'react';

/** Skip-to-content link — visually hidden until focused (WCAG 2.4.1). */
export function SkipLink(): ReactElement {
  return (
    <a href="#main-content" className="skip-link">
      Skip to content
    </a>
  );
}
