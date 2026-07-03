import type { Config } from 'tailwindcss';

// Tailwind consumes the design tokens defined as CSS variables in src/presentation/styles/tokens.css
// (ADR-0006 / UI_DESIGN_SYSTEM.md). Components use these token-backed utilities and NEVER raw
// hex/px literals. Colors resolve through CSS variables so the light/dark theme swaps with no rebuild
// and no component re-render (the runtime theme is driven by :root[data-theme="dark"]).
const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: ['selector', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        bg: 'var(--color-bg)',
        surface: {
          DEFAULT: 'var(--color-surface)',
          raised: 'var(--color-surface-raised)',
        },
        content: {
          DEFAULT: 'var(--color-text-primary)',
          secondary: 'var(--color-text-secondary)',
          muted: 'var(--color-text-muted)',
        },
        line: 'var(--color-border)',
        action: {
          DEFAULT: 'var(--color-action)',
          foreground: 'var(--color-action-foreground)',
          hover: 'var(--color-action-hover)',
        },
        focus: 'var(--color-focus-ring)',
        selection: 'var(--color-selection)',
        match: 'var(--color-search-match)',
        success: 'var(--color-success)',
        warning: 'var(--color-warning)',
        danger: 'var(--color-danger)',
        info: 'var(--color-info)',
        overlay: 'var(--color-overlay)',
      },
      fontFamily: {
        sans: 'var(--font-sans)',
        mono: 'var(--font-mono)',
      },
      borderRadius: {
        none: 'var(--radius-none)',
        sm: 'var(--radius-sm)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-lg)',
        xl: 'var(--radius-xl)',
        full: 'var(--radius-full)',
      },
      boxShadow: {
        'elevation-1': 'var(--elevation-1)',
        'elevation-2': 'var(--elevation-2)',
        'elevation-3': 'var(--elevation-3)',
      },
      transitionTimingFunction: {
        standard: 'var(--ease-standard)',
        emphasized: 'var(--ease-emphasized)',
      },
      transitionDuration: {
        instant: '75ms',
        fast: '120ms',
        base: '180ms',
        slow: '240ms',
      },
      zIndex: {
        base: '0',
        sticky: '100',
        dropdown: '200',
        overlay: '300',
        modal: '400',
        toast: '500',
      },
    },
  },
  plugins: [],
};

export default config;
