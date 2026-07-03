// Vitest global setup (ADR-0007): extend `expect` with jest-dom matchers for component tests, and
// provide the minimal jsdom shims Radix UI primitives rely on (matchMedia, ResizeObserver, pointer
// capture, scrollIntoView) so component tests exercise real accessible behaviour.
import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

afterEach(() => {
  cleanup();
});

if (typeof window !== 'undefined') {
  if (window.matchMedia === undefined) {
    window.matchMedia = (query: string): MediaQueryList => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    });
  }

  class ResizeObserverStub {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  if (!('ResizeObserver' in window)) {
    (window as unknown as { ResizeObserver: unknown }).ResizeObserver = ResizeObserverStub;
  }

  if (Element.prototype.scrollIntoView === undefined) {
    Element.prototype.scrollIntoView = () => {};
  }
  if (Element.prototype.hasPointerCapture === undefined) {
    Element.prototype.hasPointerCapture = () => false;
  }
  if (Element.prototype.setPointerCapture === undefined) {
    Element.prototype.setPointerCapture = () => {};
  }
  if (Element.prototype.releasePointerCapture === undefined) {
    Element.prototype.releasePointerCapture = () => {};
  }
}
