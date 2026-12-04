import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Navigation } from './Navigation';

function viewport(mobile: boolean) {
  let listener: ((event: MediaQueryListEvent) => void) | undefined;
  const media = { matches: mobile, media: '(max-width: 700px)', addEventListener: vi.fn((_type, next) => { listener = next; }), removeEventListener: vi.fn() };
  vi.stubGlobal('matchMedia', vi.fn(() => media));
  return (matches: boolean) => { media.matches = matches; act(() => listener?.({ matches } as MediaQueryListEvent)); };
}

describe('navegação por perfil e dispositivo', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('exibe os três grupos e todos os destinos para administrador no desktop', () => {
    render(<Navigation view="detail" profile="admin" onNavigate={vi.fn()} />);
    const navigation = within(screen.getByRole('navigation', { name: 'Navegação principal' }));
    for (const label of ['Operação', 'Gestão', 'Cadastros']) expect(navigation.getByRole('heading', { name: label })).toBeVisible();
    expect(navigation.getAllByRole('button')).toHaveLength(10);
    for (const label of ['Pátio', 'Nova lavagem', 'Dashboard', 'Faturamento', 'Financeiro', 'Relatórios', 'Clientes', 'Veículos', 'Lavadores', 'Serviços']) expect(navigation.getByRole('button', { name: label })).toBeVisible();
    expect(navigation.getByRole('button', { name: 'Pátio' })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('button', { name: 'Abrir menu' })).not.toBeInTheDocument();
  });

  it('mostra apenas os destinos autorizados a caixa e lavador', () => {
    const { rerender } = render(<Navigation view="patio" profile="caixa" onNavigate={vi.fn()} />);
    expect(screen.getAllByRole('button').map((item) => item.textContent)).toEqual(['Pátio', 'Nova lavagem', 'Clientes', 'Veículos']);
    expect(screen.queryByRole('heading', { name: 'Gestão' })).not.toBeInTheDocument();
    rerender(<Navigation view="patio" profile="lavador" onNavigate={vi.fn()} />);
    expect(screen.getAllByRole('button').map((item) => item.textContent)).toEqual(['Pátio']);
    expect(screen.queryByRole('heading', { name: 'Cadastros' })).not.toBeInTheDocument();
  });

  it('abre menu móvel com grupos, contém foco e restaura acionador ao fechar com Escape', async () => {
    viewport(true);
    const user = userEvent.setup();
    render(<div><Navigation view="patio" profile="admin" onNavigate={vi.fn()} /><main><button>Conteúdo</button></main></div>);
    const trigger = screen.getByRole('button', { name: 'Abrir menu' });
    expect(screen.queryByRole('button', { name: 'Faturamento' })).not.toBeInTheDocument();
    await user.click(trigger);
    const dialog = screen.getByRole('dialog', { name: 'Menu de navegação' });
    const close = within(dialog).getByRole('button', { name: 'Fechar menu' });
    expect(close).toHaveFocus();
    expect(screen.getByText('Conteúdo').closest('[inert]')).not.toBeNull();
    expect(screen.getAllByRole('button', { name: 'Pátio' })).toHaveLength(1);
    await user.tab({ shift: true });
    expect(within(dialog).getByRole('button', { name: 'Serviços' })).toHaveFocus();
    await user.tab();
    expect(close).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(screen.getByText('Conteúdo').closest('[inert]')).toBeNull();
  });

  it('navega e fecha menu; ao redimensionar volta à navegação desktop sem conteúdo inerte', async () => {
    const resize = viewport(true);
    const onNavigate = vi.fn();
    const user = userEvent.setup();
    render(<Navigation view="patio" profile="admin" onNavigate={onNavigate} />);
    await user.click(screen.getByRole('button', { name: 'Abrir menu' }));
    await user.click(screen.getByRole('button', { name: 'Clientes' }));
    expect(onNavigate).toHaveBeenCalledWith('customers');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Abrir menu' }));
    resize(false);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Abrir menu' })).not.toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Navegação principal' })).toBeVisible();
    expect(document.querySelector('[inert]')).toBeNull();
  });
});
