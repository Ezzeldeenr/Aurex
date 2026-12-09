import { useEffect, useState } from 'react';

export type AppTheme = 'dark' | 'light';
const THEME_LS_KEY = 'aurex_theme_v1';

export function getAppTheme(): AppTheme {
  try {
    return localStorage.getItem(THEME_LS_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function applyThemeToDocument(theme: AppTheme): void {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('theme-light', theme === 'light');
}

export function setAppTheme(theme: AppTheme): void {
  try {
    localStorage.setItem(THEME_LS_KEY, theme);
  } catch {
    // ignore
  }
  applyThemeToDocument(theme);
  window.dispatchEvent(new CustomEvent('aurex-theme-changed', { detail: theme }));
}

export function toggleAppTheme(): AppTheme {
  const next: AppTheme = getAppTheme() === 'dark' ? 'light' : 'dark';
  setAppTheme(next);
  return next;
}

export function useAppTheme() {
  const [theme, setThemeState] = useState<AppTheme>(() => getAppTheme());

  useEffect(() => {
    applyThemeToDocument(theme);
    const handler = (e: Event) => {
      setThemeState((e as CustomEvent<AppTheme>).detail || getAppTheme());
    };
    window.addEventListener('aurex-theme-changed', handler);
    return () => window.removeEventListener('aurex-theme-changed', handler);
  }, [theme]);

  return { theme, isLight: theme === 'light', toggleTheme: toggleAppTheme, setTheme: setAppTheme };
}
