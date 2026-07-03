import * as Tooltip from '@radix-ui/react-tooltip';
import { Moon, Sun } from 'lucide-react';
import { type ReactElement } from 'react';
import { useTheme } from '../hooks/use-theme';

/** Light/dark theme toggle. Radix Tooltip supplies the accessible hover/focus label. */
export function ThemeToggle(): ReactElement {
  const { theme, toggleTheme } = useTheme();
  const label = theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';

  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={label}
          className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-line bg-surface text-content-secondary transition-colors duration-fast ease-standard hover:bg-surface-raised hover:text-content"
        >
          {theme === 'dark' ? <Sun aria-hidden size={18} /> : <Moon aria-hidden size={18} />}
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          sideOffset={6}
          className="z-dropdown rounded-md bg-surface-raised px-2 py-1 text-xs text-content shadow-elevation-2"
        >
          {label}
          <Tooltip.Arrow className="fill-[color:var(--color-surface-raised)]" />
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
