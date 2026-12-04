import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, createAuthApi } from './api';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
afterEach(() => vi.unstubAllGlobals());

describe('cliente de autenticação', () => {
  it('envia cookies e CSRF no login e renova o token após a troca de identidade', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(json({ token: 'csrf-before' })).mockResolvedValueOnce(json({ user: { id: 'u1' } })).mockResolvedValueOnce(json({ token: 'csrf-after' })).mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetcher); const api = createAuthApi();
    await api.login({ email: 'ana@example.com', password: 'senha-de-teste', rememberMe: false, deviceName: 'Recepção' }); await api.logout();
    expect(fetcher.mock.calls.map(([path]) => path)).toEqual(['/api/auth/csrf', '/api/auth/login', '/api/auth/csrf', '/api/auth/logout']);
    expect(fetcher.mock.calls[1][1]).toMatchObject({ method: 'POST', credentials: 'include', cache: 'no-store', headers: { 'X-CSRF-Token': 'csrf-before' } });
    expect(JSON.parse(fetcher.mock.calls[1][1].body)).toMatchObject({ rememberMe: false, deviceName: 'Recepção' });
    expect(fetcher.mock.calls[3][1].headers['X-CSRF-Token']).toBe('csrf-after');
  });
  it('não repete automaticamente mutations rejeitadas nem revela o corpo do erro', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(json({ token: 'csrf' })).mockResolvedValueOnce(json({ message: 'secret-password stacktrace' }, 403));
    vi.stubGlobal('fetch', fetcher); const api = createAuthApi();
    await expect(api.approveDevice('d1', 'password')).rejects.toMatchObject({ status: 403, message: expect.not.stringContaining('secret-password') });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it('normaliza falha de rede e anuncia sessão inválida em 401', async () => {
    const fetcher = vi.fn().mockRejectedValueOnce(new Error('private diagnostic')).mockResolvedValueOnce(json({}, 401));
    vi.stubGlobal('fetch', fetcher); const api = createAuthApi(); const invalidated = vi.fn(); api.subscribeUnauthorized(invalidated);
    await expect(api.me()).rejects.toEqual(expect.objectContaining({ status: 0, message: expect.stringMatching(/conectar/i) }));
    await expect(api.me()).rejects.toBeInstanceOf(ApiError); expect(invalidated).toHaveBeenCalledOnce();
  });
  it('codifica ids, usa PUT na edição e protege redefinição e dispositivos com CSRF', async () => {
    const fetcher = vi.fn().mockImplementation(async (path: string) => path.endsWith('/csrf') ? json({ token: 'csrf' }) : json({ id: 'u1' }));
    vi.stubGlobal('fetch', fetcher); const api = createAuthApi();
    await api.updateUser('id/one', { name: 'Ana', role: 'caixa', active: false, adminPassword: 'private' });
    await api.resetPassword('u1', { temporaryPassword: 'temporary', adminPassword: 'private' });
    await api.revokeDevice('d1', 'private');
    expect(fetcher.mock.calls[1][0]).toBe('/api/admin/users/id%2Fone'); expect(fetcher.mock.calls[1][1].method).toBe('PUT');
    for (const [, options] of fetcher.mock.calls.slice(1)) expect(options.headers['X-CSRF-Token']).toBe('csrf');
  });
});
