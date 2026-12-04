import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { ApiError, authApi, authErrorMessage } from './api';
import { EXISTING_PASSWORD_HELP, PASSWORD_HELP, PASSWORD_MAX_LENGTH, newPasswordError } from './passwordPolicy';
import type { LoginInput, Session } from './types';

interface AuthGateProps { children: (session: Session, logout: () => Promise<void>) => ReactNode }

function AuthShell({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [title]);
  return <main className="auth-shell"><div className="auth-card"><p className="auth-brand">Gestão do lava-jato</p><h1 ref={heading} tabIndex={-1}>{title}</h1><p className="auth-intro">{text}</p>{children}</div></main>;
}

function ErrorMessage({ message }: { message: string }) {
  const alert = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (message) alert.current?.focus(); }, [message]);
  return message ? <p ref={alert} role="alert" tabIndex={-1} className="auth-error">{message}</p> : null;
}

function LoginForm({ onLogin }: { onLogin: (input: LoginInput) => Promise<void> }) {
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [deviceName, setDeviceName] = useState(''); const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const submitting = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (submitting.current) return;
    setError('');
    if (!email.trim() || !password) { setError('Informe seu email e sua senha.'); return; }
    submitting.current = true; setBusy(true);
    try { await onLogin({ email: email.trim(), password, rememberMe, deviceName: deviceName.trim() || 'Navegador do lava-jato' }); setPassword(''); }
    catch (failure) { setError(authErrorMessage(failure)); }
    finally { submitting.current = false; setBusy(false); }
  }
  return <AuthShell title="Entrar no lava-jato" text="Use a conta fornecida pelo administrador. Um novo dispositivo precisa de aprovação.">
    <form className="auth-form" onSubmit={submit} aria-busy={busy}>
      <ErrorMessage message={error} />
      <div className="auth-field"><label htmlFor="auth-email">Email</label><input id="auth-email" name="email" type="email" autoComplete="username" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} /></div>
      <div className="auth-field"><label htmlFor="auth-password">Senha</label><input id="auth-password" name="password" type="password" autoComplete="current-password" required maxLength={PASSWORD_MAX_LENGTH} aria-describedby="auth-login-password-help" value={password} onChange={(event) => setPassword(event.target.value)} /><span id="auth-login-password-help" className="auth-hint">{EXISTING_PASSWORD_HELP}</span></div>
      <div className="auth-field"><label htmlFor="auth-device">Nome deste dispositivo <span className="auth-hint">(opcional)</span></label><input id="auth-device" name="deviceName" maxLength={100} autoComplete="off" value={deviceName} onChange={(event) => setDeviceName(event.target.value)} placeholder="Ex.: computador da recepção" /></div>
      <label className="auth-check" htmlFor="auth-remember"><input id="auth-remember" type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} />Manter conectado por 30 dias</label>
      <p className="auth-hint">Sem essa opção, o acesso dura até 12 horas e o cookie é encerrado com a sessão do navegador.</p>
      <button className="auth-primary" disabled={busy} type="submit">{busy ? 'Entrando…' : 'Entrar'}</button>
    </form><p className="auth-footnote">Precisa de uma conta ou esqueceu a senha? Procure o administrador.</p>
  </AuthShell>;
}

function ChangePasswordForm({ onChange, onLogout }: { onChange: (currentPassword: string, newPassword: string) => Promise<void>; onLogout: () => Promise<void> }) {
  const [current, setCurrent] = useState(''); const [password, setPassword] = useState(''); const [confirm, setConfirm] = useState('');
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const submitting = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (submitting.current) return;
    setError('');
    const passwordError = newPasswordError(password);
    if (passwordError) { setError(passwordError); document.getElementById('auth-new-password')?.focus(); return; }
    if (password !== confirm) { setError('As senhas não coincidem. Confira a confirmação da nova senha.'); document.getElementById('auth-confirm-password')?.focus(); return; }
    submitting.current = true; setBusy(true);
    try { await onChange(current, password); setCurrent(''); setPassword(''); setConfirm(''); }
    catch (failure) { setError(authErrorMessage(failure)); }
    finally { submitting.current = false; setBusy(false); }
  }
  return <AuthShell title="Troque sua senha para continuar" text="Sua conta usa uma senha temporária. Crie uma senha pessoal para continuar.">
    <form className="auth-form" onSubmit={submit} aria-busy={busy}>
      <ErrorMessage message={error} />
      <div className="auth-field"><label htmlFor="auth-current-password">Senha atual</label><input id="auth-current-password" type="password" autoComplete="current-password" required maxLength={PASSWORD_MAX_LENGTH} aria-describedby="auth-current-password-help" value={current} onChange={(event) => setCurrent(event.target.value)} /><span className="auth-hint" id="auth-current-password-help">{EXISTING_PASSWORD_HELP}</span></div>
      <div className="auth-field"><label htmlFor="auth-new-password">Nova senha</label><input id="auth-new-password" type="password" autoComplete="new-password" required maxLength={PASSWORD_MAX_LENGTH} aria-describedby="auth-password-help" value={password} onChange={(event) => setPassword(event.target.value)} /><span className="auth-hint" id="auth-password-help">{PASSWORD_HELP}</span></div>
      <div className="auth-field"><label htmlFor="auth-confirm-password">Confirmar nova senha</label><input id="auth-confirm-password" type="password" autoComplete="new-password" required maxLength={PASSWORD_MAX_LENGTH} aria-describedby="auth-password-help" value={confirm} onChange={(event) => setConfirm(event.target.value)} /></div>
      <div className="auth-actions"><button className="auth-primary" disabled={busy} type="submit">{busy ? 'Salvando…' : 'Salvar nova senha'}</button><button className="auth-secondary" disabled={busy} type="button" onClick={() => void onLogout()}>Sair</button></div>
    </form>
  </AuthShell>;
}

export function AuthGate({ children }: AuthGateProps) {
  const [session, setSession] = useState<Session | null>(null); const [initial, setInitial] = useState(true);
  const [checking, setChecking] = useState(false); const [error, setError] = useState('');
  const mounted = useRef(true); const generation = useRef(0);
  const refreshing = useRef<{ signal: AbortSignal; controller: AbortController | null } | null>(null); const loggingOut = useRef(false);
  const refresh = useCallback(async (signal?: AbortSignal) => {
    if (refreshing.current && !refreshing.current.signal.aborted) return;
    const controller = signal ? null : new AbortController(); const requestSignal = signal ?? controller!.signal;
    const attempt = { signal: requestSignal, controller }; refreshing.current = attempt;
    setChecking(true); setError(''); const requestGeneration = generation.current;
    try {
      const next = await authApi.me(requestSignal);
      if (mounted.current && !requestSignal.aborted && requestGeneration === generation.current) setSession(next);
    } catch (failure) {
      if (mounted.current && !requestSignal.aborted && requestGeneration === generation.current) {
        if (failure instanceof ApiError && failure.status === 401) setSession(null);
        else setError(authErrorMessage(failure));
      }
    } finally { if (refreshing.current === attempt) refreshing.current = null; if (mounted.current && !requestSignal.aborted) { setInitial(false); setChecking(false); } }
  }, []);
  useEffect(() => {
    mounted.current = true; const controller = new AbortController();
    const unsubscribe = authApi.subscribeUnauthorized(() => { generation.current += 1; setSession(null); setInitial(false); setChecking(false); setError(''); });
    const unsubscribeRefresh = authApi.subscribeSessionChanged(() => { void refresh(controller.signal); });
    void refresh(controller.signal);
    return () => { mounted.current = false; controller.abort(); refreshing.current?.controller?.abort(); unsubscribe(); unsubscribeRefresh(); };
  }, [refresh]);
  useEffect(() => {
    if (!session) return;
    let cancelled = false; let timer: ReturnType<typeof setTimeout>; const controller = new AbortController();
    async function poll() {
      if (cancelled) return;
      if (document.visibilityState !== 'hidden') await refresh(controller.signal);
      if (!cancelled) timer = setTimeout(() => void poll(), 60_000);
    }
    timer = setTimeout(() => void poll(), 60_000);
    return () => { cancelled = true; clearTimeout(timer); controller.abort(); };
  }, [session?.user.id, refresh]);
  const logout = useCallback(async () => {
    if (loggingOut.current) return;
    loggingOut.current = true; setError(''); setChecking(true);
    try { await authApi.logout(); generation.current += 1; if (mounted.current) setSession(null); }
    catch (failure) { if (mounted.current && !(failure instanceof ApiError && failure.status === 401)) setError(authErrorMessage(failure)); }
    finally { loggingOut.current = false; if (mounted.current) setChecking(false); }
  }, []);
  if (initial) return <AuthShell title="Verificando seu acesso" text="Consultando sua sessão no servidor."><p role="status" aria-busy="true">Verificando sessão…</p></AuthShell>;
  if (!session && error) return <AuthShell title="Não foi possível verificar seu acesso" text="O acesso precisa ser confirmado pelo servidor."><ErrorMessage message={error} /><button className="auth-primary" disabled={checking} onClick={() => void refresh()}>Tentar novamente</button></AuthShell>;
  if (!session) return <LoginForm onLogin={async (input) => { const next = await authApi.login(input); generation.current += 1; if (mounted.current) { setError(''); setSession(next); } }} />;
  if (session.user.mustChangePassword) return <><ChangePasswordForm onChange={async (currentPassword, newPassword) => { const next = await authApi.changePassword({ currentPassword, newPassword }); generation.current += 1; if (mounted.current) setSession(next); }} onLogout={logout} /><ErrorMessage message={error} /></>;
  if (!session.user.active || session.device.status !== 'approved') return <AuthShell title={session.device.status === 'pending' ? 'Aguardando aprovação do dispositivo' : 'Acesso bloqueado'} text={session.device.status === 'pending' ? 'Sua conta foi autenticada. Peça ao administrador para aprovar este dispositivo antes de acessar o sistema.' : 'Sua conta ou este dispositivo está bloqueado. Procure o administrador.'}>
    <dl className="auth-session-details"><div><dt>Conta</dt><dd>{session.user.name}</dd></div><div><dt>Dispositivo</dt><dd>{session.device.name}</dd></div><div><dt>Situação</dt><dd>{session.device.status === 'pending' ? 'Pendente de aprovação' : 'Bloqueado'}</dd></div></dl>
    <ErrorMessage message={error} /><div className="auth-actions"><button className="auth-primary" disabled={checking} onClick={() => void refresh()}>{checking ? 'Atualizando…' : 'Atualizar status'}</button><button className="auth-secondary" disabled={checking} onClick={() => void logout()}>Sair</button></div>
  </AuthShell>;
  return <>{error && <div className="auth-connection"><ErrorMessage message={error} /><button className="auth-secondary" disabled={checking} onClick={() => void refresh()}>Atualizar sessão</button></div>}{children(session, logout)}</>;
}
