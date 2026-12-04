import { Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useMediaQuery } from './useMediaQuery';

type Theme = 'light' | 'dark';
const STORAGE_KEY = 'lava-jato-theme';

function savedPreference(): Theme | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === 'dark' || value === 'light' ? value : null;
  } catch { return null; }
}

export function ThemeToggle() {
  const [preference, setPreference] = useState(savedPreference);
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)');
  const theme: Theme = preference ?? (systemDark ? 'dark' : 'light');
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#101c21' : '#142b32');
  }, [theme]);
  function toggle() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setPreference(next);
    try { localStorage.setItem(STORAGE_KEY, next); } catch { /* A preferência funciona nesta sessão sem armazenamento. */ }
  }
  const label = theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro';
  return <button type="button" className="theme-toggle secondary" aria-label={label} title={label} onClick={toggle}>
    {theme === 'dark' ? <Sun size={20} aria-hidden="true" /> : <Moon size={20} aria-hidden="true" />}
  </button>;
}
