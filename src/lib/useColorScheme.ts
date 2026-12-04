import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';

type ColorScheme = 'light' | 'dark';
const storageKey = 'totask.appearance';
const darkMode = window.matchMedia('(prefers-color-scheme: dark)');

function readPreference(): ColorScheme | null {
  try {
    const value = localStorage.getItem(storageKey);
    return value === 'dark' || value === 'light' ? value : null;
  } catch {
    return null;
  }
}

function subscribeToSystem(notify: () => void) {
  darkMode.addEventListener('change', notify);
  return () => darkMode.removeEventListener('change', notify);
}

export function useColorScheme() {
  const [preference, setPreference] = useState(readPreference);
  const systemDark = useSyncExternalStore(subscribeToSystem, () => darkMode.matches);
  const scheme = preference ?? (systemDark ? 'dark' : 'light');

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = scheme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', scheme === 'dark' ? '#15161c' : '#efeee9');
  }, [scheme]);

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) setPreference(readPreference());
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  function toggleScheme() {
    const next = scheme === 'dark' ? 'light' : 'dark';
    setPreference(next);
    try {
      localStorage.setItem(storageKey, next);
    } catch {
      // Storage may be blocked. Keep the selection for this session.
    }
  }

  return { isDark: scheme === 'dark', toggleScheme };
}
