import { useCallback, useEffect, useState } from 'react';

export type Theme = 'light' | 'dark';

const KEY = 'drvf-theme';
const listeners = new Set<(t: Theme) => void>();

const current = (): Theme => (document.documentElement.classList.contains('dark') ? 'dark' : 'light');

function apply(t: Theme) {
  document.documentElement.classList.toggle('dark', t === 'dark');
  localStorage.setItem(KEY, t);
  listeners.forEach((l) => l(t));
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(current);
  useEffect(() => {
    listeners.add(setTheme);
    return () => void listeners.delete(setTheme);
  }, []);
  const toggle = useCallback(() => apply(current() === 'dark' ? 'light' : 'dark'), []);
  return { theme, setTheme: apply, toggle };
}
