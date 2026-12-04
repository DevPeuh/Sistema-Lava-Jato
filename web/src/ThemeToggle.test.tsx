import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeToggle } from './ThemeToggle';

function systemTheme(dark: boolean) {
  let listener: ((event: MediaQueryListEvent) => void) | undefined;
  const media = { matches: dark, media: '(prefers-color-scheme: dark)', addEventListener: vi.fn((_type, next) => { listener = next; }), removeEventListener: vi.fn() };
  vi.stubGlobal('matchMedia', vi.fn(() => media));
  return (matches: boolean) => { media.matches = matches; act(() => listener?.({ matches } as MediaQueryListEvent)); };
}

describe('preferência de tema', () => {
  beforeEach(() => { localStorage.clear(); delete document.documentElement.dataset.theme; document.documentElement.style.removeProperty('color-scheme'); });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('acompanha o sistema até uma escolha manual e salva somente a preferência visual', async () => {
    const changeSystem = systemTheme(true);
    const user = userEvent.setup();
    render(<ThemeToggle />);
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(screen.getByRole('button', { name: 'Ativar tema claro' })).toBeVisible();
    expect(localStorage.length).toBe(0);
    changeSystem(false);
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    await user.click(screen.getByRole('button', { name: 'Ativar tema escuro' }));
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(localStorage.getItem('lava-jato-theme')).toBe('dark');
    expect(localStorage.length).toBe(1);
    changeSystem(true);
    changeSystem(false);
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  });

  it('restaura a preferência salva mesmo com sistema diferente', () => {
    localStorage.setItem('lava-jato-theme', 'light');
    systemTheme(true);
    render(<ThemeToggle />);
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    expect(screen.getByRole('button', { name: 'Ativar tema escuro' })).toBeVisible();
  });

  it('continua alternando quando a leitura e gravação do armazenamento falham', async () => {
    systemTheme(false);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('Bloqueado', 'SecurityError'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Bloqueado', 'SecurityError'); });
    const user = userEvent.setup();
    render(<ThemeToggle />);
    await user.click(screen.getByRole('button', { name: 'Ativar tema escuro' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    await user.click(screen.getByRole('button', { name: 'Ativar tema claro' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
  });
});
