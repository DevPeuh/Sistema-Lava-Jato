import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthGate } from './AuthGate';
import { authApi } from './api';
import type { Session } from './types';

const session: Session = { user: { id: 'u1', name: 'Ana', email: 'ana@example.com', role: 'admin', active: true, mustChangePassword: false }, device: { id: 'd1', userId: 'u1', userName: 'Ana', name: 'Recepção', status: 'approved', createdAt: '2026-10-27T12:00:00Z', lastSeenAt: '2026-10-27T12:00:00Z' }, expiresAt: '2026-11-26T12:00:00Z', rememberMe: true };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
function setup(initial: Session | null = null) {
  let current = initial;
  const fetcher = vi.fn(async (path: string, options?: RequestInit) => {
    if (path.endsWith('/csrf')) return json({ token: 'csrf' });
    if (path.endsWith('/me')) return current ? json(current) : json({}, 401);
    if (path.endsWith('/login')) { current = session; return json(current); }
    if (path.endsWith('/change-password')) { current = { ...(current ?? session), user: { ...session.user, mustChangePassword: false } }; return json(current); }
    if (path.endsWith('/logout')) { current = null; return new Response(null, { status: 204 }); }
    throw new Error(`Unexpected request ${path} ${options?.method}`);
  });
  vi.stubGlobal('fetch', fetcher);
  render(<AuthGate>{(loaded, logout) => <><h1>Sistema de {loaded.user.name}</h1><button onClick={() => void logout()}>Sair do sistema</button></>}</AuthGate>);
  return { fetcher, setCurrent: (next: Session | null) => { current = next; } };
}
beforeEach(() => authApi.clearCsrf()); afterEach(() => vi.unstubAllGlobals());

describe('acesso ao sistema', () => {
  it('carrega sessão do servidor e permite logout sem armazenamento de credenciais', async () => {
    const storage = vi.spyOn(Storage.prototype, 'setItem'); const user = userEvent.setup(); const { fetcher } = setup(session);
    expect(screen.getByRole('status')).toHaveTextContent(/Verificando/); expect(await screen.findByRole('heading', { name: 'Sistema de Ana' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Sair do sistema' })); expect(await screen.findByRole('heading', { name: 'Entrar no lava-jato' })).toBeVisible();
    expect(fetcher.mock.calls.some(([path]) => path.endsWith('/logout'))).toBe(true); expect(storage).not.toHaveBeenCalled(); storage.mockRestore();
  });
  it('envia a opção de 30 dias somente quando marcada e limpa a senha após login', async () => {
    const user = userEvent.setup(); const { fetcher } = setup(); await screen.findByRole('heading', { name: 'Entrar no lava-jato' });
    expect(screen.getByLabelText('Manter conectado por 30 dias')).not.toBeChecked();
    expect(screen.getByLabelText('Senha')).toHaveAttribute('maxlength', '128'); expect(screen.getByLabelText('Senha')).toHaveAccessibleDescription('Máximo de 128 caracteres.');
    await user.type(screen.getByLabelText('Email'), 'ana@example.com'); await user.type(screen.getByLabelText('Senha'), 'password-test'); await user.click(screen.getByLabelText('Manter conectado por 30 dias')); await user.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('heading', { name: 'Sistema de Ana' })).toBeVisible();
    const login = fetcher.mock.calls.find(([path]) => path.endsWith('/login'))!; expect(JSON.parse(String(login[1]?.body))).toMatchObject({ email: 'ana@example.com', password: 'password-test', rememberMe: true });
    expect(screen.queryByLabelText('Senha')).not.toBeInTheDocument();
  });
  it('exige troca com confirmação e 7 caracteres antes de mostrar o sistema', async () => {
    const user = userEvent.setup(); const { fetcher } = setup({ ...session, user: { ...session.user, mustChangePassword: true } });
    await screen.findByRole('heading', { name: 'Troque sua senha para continuar' }); expect(screen.queryByText('Sistema de Ana')).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Senha atual'), 'temporary-test'); await user.type(screen.getByLabelText('Nova senha'), 'curta'); await user.type(screen.getByLabelText('Confirmar nova senha'), 'curta'); await user.click(screen.getByRole('button', { name: 'Salvar nova senha' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/7 caracteres/); expect(fetcher.mock.calls.some(([path]) => path.endsWith('/change-password'))).toBe(false);
    await user.clear(screen.getByLabelText('Nova senha')); await user.type(screen.getByLabelText('Nova senha'), 'New-password-test1!'); await user.clear(screen.getByLabelText('Confirmar nova senha')); await user.type(screen.getByLabelText('Confirmar nova senha'), 'New-password-test1!'); await user.click(screen.getByRole('button', { name: 'Salvar nova senha' }));
    expect(await screen.findByRole('heading', { name: 'Sistema de Ana' })).toBeVisible();
  });
  it('mantém dispositivo pendente bloqueado e consulta aprovação sem login fictício', async () => {
    const user = userEvent.setup(); const { setCurrent } = setup({ ...session, device: { ...session.device, status: 'pending' } });
    await screen.findByRole('heading', { name: 'Aguardando aprovação do dispositivo' }); expect(screen.queryByText('Sistema de Ana')).not.toBeInTheDocument();
    setCurrent(session); await user.click(screen.getByRole('button', { name: 'Atualizar status' })); expect(await screen.findByRole('heading', { name: 'Sistema de Ana' })).toBeVisible();
  });
  it('permite recuperar erro de rede inicial e volta ao login após expiração', async () => {
    const user = userEvent.setup(); const fetcher = vi.fn().mockRejectedValueOnce(new Error('private-password')).mockResolvedValueOnce(json({}, 401)); vi.stubGlobal('fetch', fetcher);
    render(<AuthGate>{() => <h1>Sistema</h1>}</AuthGate>); expect(await screen.findByRole('alert')).toHaveTextContent(/conectar/); expect(screen.getByRole('alert')).not.toHaveTextContent('private-password');
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' })); await waitFor(() => expect(screen.getByRole('heading', { name: 'Entrar no lava-jato' })).toBeVisible());
  });
  it('suporta a verificação inicial em StrictMode e invalidação externa em401', async () => {
    const fetcher = vi.fn(async () => json(session)); vi.stubGlobal('fetch', fetcher);
    render(<StrictMode><AuthGate>{() => <h1>Sistema autenticado</h1>}</AuthGate></StrictMode>);
    expect(await screen.findByRole('heading', { name: 'Sistema autenticado' })).toBeVisible();
    act(() => { authApi.invalidateSession(); }); expect(await screen.findByRole('heading', { name: 'Entrar no lava-jato' })).toBeVisible();
  });
  it('mantém a aprovação pendente depois da troca de senha e valida confirmação', async () => {
    const user = userEvent.setup(); const { fetcher } = setup({ ...session, user: { ...session.user, mustChangePassword: true }, device: { ...session.device, status: 'pending' } });
    await screen.findByRole('heading', { name: 'Troque sua senha para continuar' }); await user.type(screen.getByLabelText('Senha atual'), 'Temporary-password1!'); await user.type(screen.getByLabelText('Nova senha'), 'New-password-test1!'); await user.type(screen.getByLabelText('Confirmar nova senha'), 'different-password'); await user.click(screen.getByRole('button', { name: 'Salvar nova senha' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/não coincidem/); expect(fetcher.mock.calls.some(([path]) => path.endsWith('/change-password'))).toBe(false);
    await user.clear(screen.getByLabelText('Confirmar nova senha')); await user.type(screen.getByLabelText('Confirmar nova senha'), 'New-password-test1!'); await user.click(screen.getByRole('button', { name: 'Salvar nova senha' }));
    expect(await screen.findByRole('heading', { name: 'Aguardando aprovação do dispositivo' })).toBeVisible(); expect(screen.queryByText('Sistema de Ana')).not.toBeInTheDocument();
  });
  it('não libera o sistema para dispositivo revogado', async () => {
    setup({ ...session, device: { ...session.device, status: 'revoked' } }); expect(await screen.findByRole('heading', { name: 'Acesso bloqueado' })).toBeVisible(); expect(screen.queryByText('Sistema de Ana')).not.toBeInTheDocument();
  });
  it('explica os tipos exigidos e impede senha nova de 12 letras sem enviar à API', async () => {
    const user = userEvent.setup(); const { fetcher } = setup({ ...session, user: { ...session.user, mustChangePassword: true } });
    await screen.findByRole('heading', { name: 'Troque sua senha para continuar' }); await user.type(screen.getByLabelText('Senha atual'), 'Temporary-password1!'); await user.type(screen.getByLabelText('Nova senha'), 'abcdefghijkl'); await user.type(screen.getByLabelText('Confirmar nova senha'), 'abcdefghijkl'); await user.click(screen.getByRole('button', { name: 'Salvar nova senha' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/maiúscula.*minúscula.*número.*símbolo/); expect(fetcher.mock.calls.some(([path]) => path.endsWith('/change-password'))).toBe(false);
    expect(screen.getByLabelText('Nova senha')).toHaveAttribute('maxlength', '128'); expect(screen.getByLabelText('Nova senha')).toHaveAccessibleDescription(/7 a 128 caracteres/);
  });
  it('recusa senha acima do limite sem cortar ou enviar o conteúdo', async () => {
    const user = userEvent.setup(); const { fetcher } = setup({ ...session, user: { ...session.user, mustChangePassword: true } });
    await screen.findByRole('heading', { name: 'Troque sua senha para continuar' }); const tooLong = `Aa1!${'x'.repeat(125)}`;
    await user.type(screen.getByLabelText('Senha atual'), 'Temporary-password1!'); fireEvent.change(screen.getByLabelText('Nova senha'), { target: { value: tooLong } }); fireEvent.change(screen.getByLabelText('Confirmar nova senha'), { target: { value: tooLong } }); await user.click(screen.getByRole('button', { name: 'Salvar nova senha' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/no máximo 128 caracteres/); expect(screen.getByLabelText('Nova senha')).toHaveValue(tooLong); expect(fetcher.mock.calls.some(([path]) => path.endsWith('/change-password'))).toBe(false);
  });
});
