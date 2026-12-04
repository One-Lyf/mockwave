import { useState, type ReactNode } from 'react';
import { getStoredThemeMode, setThemeMode, type ThemeMode } from './theme';

const ORDER: ThemeMode[] = ['system', 'light', 'dark'];
const LABEL: Record<ThemeMode, string> = { system: 'System', light: 'Light', dark: 'Dark' };

const ICON: Record<ThemeMode, ReactNode> = {
  system: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </>
  ),
  light: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
  dark: <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />,
};

/** Header theme control: one icon button that cycles System -> Light -> Dark; the choice persists. */
export default function ThemeToggle() {
  // Read from storage on first render: main.tsx's initTheme() already applied it to <html>
  const [mode, setMode] = useState<ThemeMode>(() => getStoredThemeMode());

  const cycle = () => {
    const next = ORDER[(ORDER.indexOf(mode) + 1) % ORDER.length];
    setThemeMode(next);
    setMode(next);
  };

  return (
    <button
      type="button"
      className="btn theme-toggle qw-theme"
      onClick={cycle}
      title={`Theme: ${LABEL[mode]}`}
      aria-label={`Theme: ${LABEL[mode]}. Click to change.`}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {ICON[mode]}
      </svg>
    </button>
  );
}
