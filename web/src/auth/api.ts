import type { CreateUserInput, Device, LoginInput, ResetPasswordInput, Session, UpdateUserInput, User } from './types';

function errorMessage(status: number): string {
  switch (status) {
    case 0: return 'Não foi possível conectar ao servidor. Confira sua conexão e tente novamente.';
    case 400: return 'Não foi possível concluir. Confira os dados e a senha de confirmação e tente novamente.';
    case 401: return 'Credenciais inválidas ou sessão encerrada. Entre novamente.';
    case 403: return 'Acesso não autorizado. Confira sua permissão e atualize a sessão antes de tentar novamente.';
    case 409: return 'Há um conflito com os dados existentes. Confira o email e as alterações solicitadas.';
    case 429: return 'Muitas tentativas. Aguarde alguns minutos antes de tentar novamente.';
    default: return 'O servidor não conseguiu concluir a solicitação. Tente novamente em instantes.';
  }
}

/** Apenas mensagens locais são exibidas: respostas e diagnósticos podem conter dados sensíveis. */
export class ApiError extends Error {
  readonly status: number;
  constructor(status: number) { super(errorMessage(status)); this.name = 'ApiError'; this.status = status; }
}
export function authErrorMessage(error: unknown): string { return error instanceof ApiError ? error.message : errorMessage(0); }

export function createAuthApi() {
  let csrf: Promise<string> | undefined;
  const unauthorized = new Set<() => void>();
  const sessionChanged = new Set<() => void>();
  function clearCsrf() { csrf = undefined; }
  function invalidateSession() { clearCsrf(); unauthorized.forEach((notify) => notify()); }
  async function request<T>(path: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> {
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (method !== 'GET') {
        headers['Content-Type'] = 'application/json';
        headers['X-CSRF-Token'] = await csrfToken();
      }
      const response = await fetch(`/api${path}`, { method, headers, credentials: 'include', cache: 'no-store', signal, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      if (!response.ok) {
        if (response.status === 400 || response.status === 401 || response.status === 403) clearCsrf();
        if (response.status === 401) invalidateSession();
        throw new ApiError(response.status);
      }
      if (response.status === 204) return undefined as T;
      return await response.json() as T;
    } catch (error) {
      if (error instanceof ApiError || (error instanceof DOMException && error.name === 'AbortError')) throw error;
      throw new ApiError(0);
    }
  }
  function csrfToken(): Promise<string> {
    csrf ??= request<{ token: string }>('/auth/csrf').then(({ token }) => {
      if (!token || typeof token !== 'string') throw new ApiError(0);
      return token;
    }).catch((error: unknown) => { clearCsrf(); throw error; });
    return csrf;
  }
  async function changeIdentity<T>(path: string, body: unknown): Promise<T> {
    try { return await request<T>(path, 'POST', body); } finally { clearCsrf(); }
  }
  const id = encodeURIComponent;
  return {
    clearCsrf,
    invalidateSession,
    refreshSession() { sessionChanged.forEach((notify) => notify()); },
    subscribeUnauthorized(notify: () => void) { unauthorized.add(notify); return () => { unauthorized.delete(notify); }; },
    subscribeSessionChanged(notify: () => void) { sessionChanged.add(notify); return () => { sessionChanged.delete(notify); }; },
    me: (signal?: AbortSignal) => request<Session>('/auth/me', 'GET', undefined, signal),
    login: (input: LoginInput) => changeIdentity<Session>('/auth/login', input),
    logout: () => changeIdentity<void>('/auth/logout', {}),
    changePassword: (input: { currentPassword: string; newPassword: string }) => changeIdentity<Session>('/auth/change-password', input),
    users: (signal?: AbortSignal) => request<User[]>('/admin/users', 'GET', undefined, signal),
    createUser: (input: CreateUserInput) => request<User>('/admin/users', 'POST', input),
    updateUser: (userId: string, input: UpdateUserInput) => request<User>(`/admin/users/${id(userId)}`, 'PUT', input),
    resetPassword: (userId: string, input: ResetPasswordInput) => request<void>(`/admin/users/${id(userId)}/reset-password`, 'POST', input),
    devices: (signal?: AbortSignal) => request<Device[]>('/admin/devices', 'GET', undefined, signal),
    approveDevice: (deviceId: string, adminPassword: string) => request<Device>(`/admin/devices/${id(deviceId)}/approve`, 'POST', { adminPassword }),
    revokeDevice: (deviceId: string, adminPassword: string) => request<Device>(`/admin/devices/${id(deviceId)}/revoke`, 'POST', { adminPassword }),
  };
}
export const authApi = createAuthApi();
