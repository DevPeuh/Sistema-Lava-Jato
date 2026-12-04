import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UsersPage } from './UsersPage';
import { authApi } from './api';
import type { Device, Session, User } from './types';

const admin: User = { id: 'admin', name: 'Ana', email: 'ana@example.com', role: 'admin', active: true, mustChangePassword: false };
const employee: User = { id: 'employee', name: 'Bruno', email: 'bruno@example.com', role: 'caixa', active: true, mustChangePassword: true };
const device: Device = { id: 'pending', userId: 'employee', userName: 'Bruno', name: 'Celular do Bruno', status: 'pending', createdAt: '2026-10-27T12:00:00Z', lastSeenAt: '2026-10-27T12:30:00Z' };
const session: Session = { user: admin, device: { ...device, id: 'current', userId: 'admin', userName: 'Ana', name: 'Recepção', status: 'approved' }, expiresAt: '2026-10-28T00:00:00Z', rememberMe: false };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
function setup() {
  const fetcher = vi.fn(async (path: string, options?: RequestInit) => {
    if (path.endsWith('/csrf')) return json({ token: 'csrf' });
    if (path === '/api/admin/users' && (!options?.method || options.method === 'GET')) return json([admin, employee]);
    if (path === '/api/admin/devices') return json([device, session.device]);
    const body = JSON.parse(String(options?.body ?? '{}'));
    if (path === '/api/admin/users') return json({ ...employee, ...body, id: 'new-user', mustChangePassword: true }, 201);
    if (path.endsWith('/reset-password')) return new Response(null, { status: 204 });
    if (path.startsWith('/api/admin/users/')) return json({ ...employee, ...body });
    if (path.endsWith('/approve')) return json({ ...device, status: 'approved' });
    if (path.endsWith('/revoke')) return json({ ...device, status: 'revoked' });
    throw new Error(`Unexpected ${path}`);
  });
  vi.stubGlobal('fetch', fetcher); const invalidated = vi.fn(); render(<UsersPage session={session} onSessionInvalidated={invalidated} />);
  return { fetcher, invalidated };
}
beforeEach(() => authApi.clearCsrf()); afterEach(() => vi.unstubAllGlobals());

describe('funcionários e dispositivos', () => {
  it('cria conta com cargo e senha temporária, exige confirmação e limpa os segredos', async () => {
    const user = userEvent.setup(); const { fetcher } = setup(); await screen.findByRole('heading', { name: 'Bruno' });
    await user.click(screen.getByRole('button', { name: 'Novo funcionário' })); await user.type(screen.getByLabelText('Nome do funcionário'), 'Carla'); await user.type(screen.getByLabelText('Email do funcionário'), 'carla@example.com'); await user.selectOptions(screen.getByLabelText('Cargo'), 'lavador'); await user.type(screen.getByLabelText('Senha temporária'), 'Temporary-password1!');
    await user.click(screen.getByRole('button', { name: 'Criar funcionário' })); expect(fetcher.mock.calls.filter(([path, options]) => path === '/api/admin/users' && options?.method === 'POST')).toHaveLength(0);
    await user.type(screen.getByLabelText('Sua senha de administrador'), 'admin-password'); await user.click(screen.getByRole('button', { name: 'Criar funcionário' }));
    expect(await screen.findByRole('status')).toHaveTextContent(/criado/); expect(screen.queryByLabelText('Sua senha de administrador')).not.toBeInTheDocument(); expect(await screen.findByRole('heading', { name: 'Carla' })).toBeVisible();
    const request = fetcher.mock.calls.find(([path, options]) => path === '/api/admin/users' && options?.method === 'POST')!; expect(JSON.parse(String(request[1]?.body))).toEqual({ name: 'Carla', email: 'carla@example.com', role: 'lavador', temporaryPassword: 'Temporary-password1!', adminPassword: 'admin-password' });
  });
  it('edita ativação e cargo de terceiros e impede autodesativação/rebaixamento', async () => {
    const user = userEvent.setup(); const { fetcher } = setup(); await screen.findByRole('heading', { name: 'Bruno' });
    await user.click(screen.getByRole('button', { name: 'Editar funcionário Ana' })); expect(screen.getByLabelText('Cargo')).toBeDisabled(); expect(screen.getByLabelText('Conta ativa')).toBeDisabled(); await user.click(screen.getByRole('button', { name: 'Cancelar edição' }));
    await user.click(screen.getByRole('button', { name: 'Editar funcionário Bruno' })); await user.selectOptions(screen.getByLabelText('Cargo'), 'lavador'); await user.click(screen.getByLabelText('Conta ativa')); await user.type(screen.getByLabelText('Sua senha de administrador'), 'admin-password'); await user.click(screen.getByRole('button', { name: 'Salvar funcionário' }));
    await waitFor(() => expect(fetcher.mock.calls.some(([path, options]) => path.endsWith('/employee') && options?.method === 'PUT')).toBe(true));
    const request = fetcher.mock.calls.find(([path, options]) => path.endsWith('/employee') && options?.method === 'PUT')!; expect(JSON.parse(String(request[1]?.body))).toMatchObject({ role: 'lavador', active: false });
  });
  it('aprova dispositivo somente após confirmação explícita da senha', async () => {
    const user = userEvent.setup(); const { fetcher } = setup(); await screen.findByRole('heading', { name: 'Celular do Bruno' });
    await user.click(screen.getByRole('button', { name: 'Aprovar dispositivo Celular do Bruno de Bruno' })); expect(screen.getByRole('heading', { name: 'Aprovar dispositivo' })).toBeVisible();
    await user.type(screen.getByLabelText('Sua senha de administrador'), 'admin-password'); await user.click(screen.getByRole('button', { name: 'Confirmar aprovação' }));
    expect(await screen.findByRole('status')).toHaveTextContent(/aprovado/); const request = fetcher.mock.calls.find(([path]) => path.endsWith('/pending/approve'))!; expect(JSON.parse(String(request[1]?.body))).toEqual({ adminPassword: 'admin-password' });
    const item = screen.getByRole('heading', { name: 'Celular do Bruno' }).closest('li')!; expect(within(item).getByText('Aprovado')).toBeVisible();
  });
  it('redefine senha temporária e informa a exigência de nova troca', async () => {
    const user = userEvent.setup(); const { fetcher } = setup(); await screen.findByRole('heading', { name: 'Bruno' }); await user.click(screen.getByRole('button', { name: 'Redefinir senha de Bruno' }));
    await user.type(screen.getByLabelText('Nova senha temporária'), 'New-temporary-password1!'); await user.type(screen.getByLabelText('Sua senha de administrador'), 'admin-password'); await user.click(screen.getByRole('button', { name: 'Redefinir senha' })); expect(await screen.findByRole('status')).toHaveTextContent(/próximo acesso/);
    expect(fetcher.mock.calls.some(([path]) => path.endsWith('/employee/reset-password'))).toBe(true); expect(screen.queryByLabelText('Nova senha temporária')).not.toBeInTheDocument();
  });
  it('não busca dados nem renderiza controles administrativos para caixa', () => {
    const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher); render(<UsersPage session={{ ...session, user: employee }} />); expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Funcionários e dispositivos'); expect(screen.getByText(/Somente administradores/)).toBeVisible(); expect(fetcher).not.toHaveBeenCalled(); expect(screen.queryByRole('button', { name: 'Novo funcionário' })).not.toBeInTheDocument();
  });
  it('invalida a sessão em401 sem exibir corpos sensíveis', async () => {
    const fetcher = vi.fn().mockResolvedValue(json({ message: 'private-secret' }, 401)); vi.stubGlobal('fetch', fetcher); const invalidated = vi.fn(); render(<UsersPage session={session} onSessionInvalidated={invalidated} />);
    expect(await screen.findByRole('alert')).not.toHaveTextContent('private-secret'); expect(invalidated).toHaveBeenCalled(); expect(screen.queryByRole('button', { name: 'Novo funcionário' })).not.toBeInTheDocument();
  });
  it('recupera erro de rede ao recarregar a lista', async () => {
    const user = userEvent.setup(); const fetcher = vi.fn(async (path: string) => path.endsWith('/users') ? json([admin]) : json([device]));
    fetcher.mockRejectedValueOnce(new Error('diagnostic-secret')).mockRejectedValueOnce(new Error('diagnostic-secret')); vi.stubGlobal('fetch', fetcher); render(<UsersPage session={session} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/conectar/); await user.click(screen.getByRole('button', { name: 'Tentar novamente' })); expect(await screen.findByRole('heading', { name: 'Ana' })).toBeVisible(); expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
  it('bloqueia dados administrativos em403 sem forçar logout', async () => {
    const fetcher = vi.fn().mockResolvedValue(json({}, 403)); vi.stubGlobal('fetch', fetcher); const invalidated = vi.fn(); render(<UsersPage session={session} onSessionInvalidated={invalidated} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/Acesso não autorizado/); expect(invalidated).not.toHaveBeenCalled(); expect(screen.queryByRole('button', { name: 'Novo funcionário' })).not.toBeInTheDocument();
  });
  it('revoga o dispositivo atual e encerra a sessão local após confirmação', async () => {
    const user = userEvent.setup(); const { fetcher, invalidated } = setup(); await screen.findByRole('heading', { name: 'Recepção' }); await user.click(screen.getByRole('button', { name: 'Revogar dispositivo Recepção de Ana' }));
    await user.type(screen.getByLabelText('Sua senha de administrador'), 'admin-password'); await user.click(screen.getByRole('button', { name: 'Confirmar revogação' })); await waitFor(() => expect(invalidated).toHaveBeenCalledOnce()); expect(fetcher.mock.calls.some(([path]) => path.endsWith('/current/revoke'))).toBe(true);
  });
  it('exibe os limites da senha temporária e rejeita composição insuficiente antes da API', async () => {
    const user = userEvent.setup(); const { fetcher } = setup(); await screen.findByRole('heading', { name: 'Bruno' }); await user.click(screen.getByRole('button', { name: 'Redefinir senha de Bruno' }));
    await user.type(screen.getByLabelText('Nova senha temporária'), 'abcdefghijkl'); await user.type(screen.getByLabelText('Sua senha de administrador'), 'admin-password'); await user.click(screen.getByRole('button', { name: 'Redefinir senha' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/maiúscula.*minúscula.*número.*símbolo/); expect(fetcher.mock.calls.some(([path]) => path.endsWith('/reset-password'))).toBe(false);
    expect(screen.getByLabelText('Nova senha temporária')).toHaveAttribute('maxlength', '128'); expect(screen.getByLabelText('Nova senha temporária')).toHaveAccessibleDescription(/7 a 128 caracteres/);
  });
});
