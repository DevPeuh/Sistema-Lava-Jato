import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { createDemoRepository } from './demo-repository';
import type { Session } from './auth/types';

vi.mock('./auth', () => ({ UsersPage: () => <h1>Funcionários e dispositivos</h1> }));
const session = (role: Session['user']['role']): Session => ({ user: { id: 'test-user', name: 'Funcionário de teste', email: 'teste@example.invalid', role, active: true, mustChangePassword: false }, device: { id: 'test-device', userId: 'test-user', userName: 'Funcionário de teste', name: 'Recepção de teste', status: 'approved', createdAt: '2026-10-27T12:00:00Z', lastSeenAt: '2026-10-27T12:00:00Z' }, expiresAt: '2026-11-26T12:00:00Z', rememberMe: true });

describe('workspace com sessão real', () => {
  it('usa o cargo recebido, remove o seletor e reserva administração ao administrador', async () => {
    const user = userEvent.setup(); const onLogout = vi.fn(async () => undefined);
    const view = render(<App repository={createDemoRepository()} account={{ session: session('admin'), onLogout }} />);
    await screen.findByText('ABC1D23');
    expect(screen.queryByLabelText('Perfil de demonstração')).not.toBeInTheDocument();
    expect(screen.getByText('Funcionário de teste')).toBeVisible();
    const nav = within(screen.getByRole('navigation', { name: 'Navegação principal' }));
    await user.click(nav.getByRole('button', { name: 'Funcionários e dispositivos' }));
    expect(screen.getByRole('heading', { name: 'Funcionários e dispositivos' })).toBeVisible();
    view.rerender(<App repository={createDemoRepository()} account={{ session: session('lavador'), onLogout }} />);
    await screen.findByRole('heading', { name: 'Pátio' });
    expect(screen.queryByRole('button', { name: 'Funcionários e dispositivos' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Financeiro' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sair da conta' }));
    expect(onLogout).toHaveBeenCalledOnce();
  });
});
