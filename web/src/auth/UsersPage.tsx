import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent, MouseEvent } from 'react';
import { ApiError, authApi, authErrorMessage } from './api';
import { EXISTING_PASSWORD_HELP, PASSWORD_HELP, PASSWORD_MAX_LENGTH, newPasswordError } from './passwordPolicy';
import type { CreateUserInput, Device, ResetPasswordInput, Role, Session, UpdateUserInput, User } from './types';

export interface UsersPageProps { session: Session; onSessionInvalidated?: () => void }
type Editor = { kind: 'create' } | { kind: 'edit'; user: User } | { kind: 'reset'; user: User } | { kind: 'approve'; device: Device } | { kind: 'revoke'; device: Device };
type EditorInput = CreateUserInput | UpdateUserInput | ResetPasswordInput | { adminPassword: string };
const roleNames: Record<Role, string> = { admin: 'Administrador', caixa: 'Caixa', lavador: 'Lavador' };
const deviceNames: Record<Device['status'], string> = { pending: 'Pendente', approved: 'Aprovado', revoked: 'Revogado' };
const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
function displayDate(value: string) { const date = new Date(value); return Number.isNaN(date.getTime()) ? 'Não informado' : dateFormat.format(date); }

function AccountEditor({ editor, currentUserId, onSubmit, onCancel }: { editor: Editor; currentUserId: string; onSubmit: (input: EditorInput) => Promise<void>; onCancel: () => void }) {
  const existing = editor.kind === 'edit' ? editor.user : null;
  const [name, setName] = useState(existing?.name ?? ''); const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>(existing?.role ?? 'caixa'); const [active, setActive] = useState(existing?.active ?? true);
  const [temporaryPassword, setTemporaryPassword] = useState(''); const [adminPassword, setAdminPassword] = useState('');
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const submitting = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null); const errorElement = useRef<HTMLParagraphElement>(null);
  const isSelf = existing?.id === currentUserId;
  const title = editor.kind === 'create' ? 'Novo funcionário' : editor.kind === 'edit' ? 'Editar funcionário' : editor.kind === 'reset' ? `Redefinir senha de ${editor.user.name}` : editor.kind === 'approve' ? 'Aprovar dispositivo' : 'Revogar dispositivo';
  const submitLabel = editor.kind === 'create' ? 'Criar funcionário' : editor.kind === 'edit' ? 'Salvar funcionário' : editor.kind === 'reset' ? 'Redefinir senha' : editor.kind === 'approve' ? 'Confirmar aprovação' : 'Confirmar revogação';
  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => { if (error) errorElement.current?.focus(); }, [error]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (submitting.current) return; setError('');
    if ((editor.kind === 'create' || editor.kind === 'edit') && !name.trim()) { setError('Informe o nome do funcionário.'); return; }
    if (editor.kind === 'create' || editor.kind === 'reset') { const passwordError = newPasswordError(temporaryPassword); if (passwordError) { setError(passwordError); return; } }
    if (!adminPassword) { setError('Confirme sua senha de administrador.'); return; }
    if (isSelf && (role !== 'admin' || !active)) { setError('Você não pode desativar sua própria conta nem alterar seu próprio cargo.'); return; }
    const input: EditorInput = editor.kind === 'create' ? { name: name.trim(), email: email.trim(), role, temporaryPassword, adminPassword } : editor.kind === 'edit' ? { name: name.trim(), role, active, adminPassword } : editor.kind === 'reset' ? { temporaryPassword, adminPassword } : { adminPassword };
    submitting.current = true; setBusy(true);
    try { await onSubmit(input); setTemporaryPassword(''); setAdminPassword(''); }
    catch (failure) { setError(authErrorMessage(failure)); }
    finally { submitting.current = false; setBusy(false); }
  }
  return <form className="auth-panel auth-editor" onSubmit={submit} aria-busy={busy} aria-labelledby="auth-editor-title">
    <h2 id="auth-editor-title" ref={heading} tabIndex={-1}>{title}</h2>
    {error && <p ref={errorElement} tabIndex={-1} className="auth-error" role="alert">{error}</p>}
    {(editor.kind === 'approve' || editor.kind === 'revoke') && <p><strong>{editor.device.name}</strong> · {editor.device.userName}. {editor.kind === 'approve' ? 'A aprovação libera o acesso deste dispositivo com o cargo da conta.' : 'A revogação encerra todas as sessões deste dispositivo.'}</p>}
    {editor.kind === 'reset' && <p>A senha anterior deixará de funcionar, as sessões serão encerradas e a conta precisará trocar a senha no próximo acesso.</p>}
    <div className="auth-form-grid">
      {(editor.kind === 'create' || editor.kind === 'edit') && <>
        <div className="auth-field"><label htmlFor="account-name">Nome do funcionário</label><input id="account-name" required maxLength={120} autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} /></div>
        {editor.kind === 'create' && <div className="auth-field"><label htmlFor="account-email">Email do funcionário</label><input id="account-email" type="email" required maxLength={254} autoComplete="off" value={email} onChange={(event) => setEmail(event.target.value)} /></div>}
        <div className="auth-field"><label htmlFor="account-role">Cargo</label><select id="account-role" value={role} disabled={isSelf} onChange={(event) => setRole(event.target.value as Role)}>{(Object.keys(roleNames) as Role[]).map((value) => <option key={value} value={value}>{roleNames[value]}</option>)}</select></div>
        {editor.kind === 'edit' && <label className="auth-check" htmlFor="account-active"><input id="account-active" type="checkbox" checked={active} disabled={isSelf} onChange={(event) => setActive(event.target.checked)} />Conta ativa</label>}
      </>}
      {(editor.kind === 'create' || editor.kind === 'reset') && <div className="auth-field"><label htmlFor="account-temporary">{editor.kind === 'reset' ? 'Nova senha temporária' : 'Senha temporária'}</label><input id="account-temporary" required type="password" autoComplete="new-password" maxLength={PASSWORD_MAX_LENGTH} aria-describedby="account-temporary-help" value={temporaryPassword} onChange={(event) => setTemporaryPassword(event.target.value)} /><span id="account-temporary-help" className="auth-hint">{PASSWORD_HELP} A troca será obrigatória no primeiro acesso.</span></div>}
      <div className="auth-field"><label htmlFor="account-admin-password">Sua senha de administrador</label><input id="account-admin-password" required type="password" autoComplete="current-password" maxLength={PASSWORD_MAX_LENGTH} aria-describedby="account-admin-password-help" value={adminPassword} onChange={(event) => setAdminPassword(event.target.value)} /><span id="account-admin-password-help" className="auth-hint">{EXISTING_PASSWORD_HELP}</span></div>
    </div>
    {isSelf && <p className="auth-hint">Você pode editar seu nome. Seu cargo e a ativação da sua conta ficam protegidos.</p>}
    {editor.kind === 'edit' && <p className="auth-hint">Alterar cargo ou ativação encerra as sessões anteriores da conta.</p>}
    <div className="auth-actions"><button className={editor.kind === 'revoke' ? 'auth-danger' : 'auth-primary'} disabled={busy} type="submit">{busy ? 'Salvando…' : submitLabel}</button><button className="auth-secondary" disabled={busy} type="button" onClick={() => { setTemporaryPassword(''); setAdminPassword(''); onCancel(); }}>Cancelar edição</button></div>
  </form>;
}

export function UsersPage({ session, onSessionInvalidated }: UsersPageProps) {
  const allowed = session.user.role === 'admin' && session.user.active && !session.user.mustChangePassword && session.device.status === 'approved';
  const [users, setUsers] = useState<User[]>([]); const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [message, setMessage] = useState('');
  const [restricted, setRestricted] = useState(false); const [editor, setEditor] = useState<Editor | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null); const mounted = useRef(true); const callback = useRef(onSessionInvalidated);
  const alert = useRef<HTMLParagraphElement>(null); const mutationPending = useRef(false);
  useEffect(() => { callback.current = onSessionInvalidated; }, [onSessionInvalidated]);
  useEffect(() => { if (error) alert.current?.focus(); }, [error]);
  useEffect(() => { if (!editor) opener.current?.focus(); }, [editor]);
  const handleFailure = useCallback((failure: unknown) => {
    if (failure instanceof ApiError && (failure.status === 401 || failure.status === 403)) {
      setRestricted(true); setUsers([]); setDevices([]); setEditor(null);
      if (failure.status === 401) callback.current?.(); else authApi.refreshSession();
    }
    setError(authErrorMessage(failure));
  }, []);
  const load = useCallback(async (signal?: AbortSignal) => {
    if (!allowed) { setLoading(false); return; }
    setLoading(true); setError('');
    try {
      const [nextUsers, nextDevices] = await Promise.all([authApi.users(signal), authApi.devices(signal)]);
      if (mounted.current && !signal?.aborted) { setUsers(nextUsers); setDevices(nextDevices); setRestricted(false); }
    } catch (failure) { if (mounted.current && !signal?.aborted) handleFailure(failure); }
    finally { if (mounted.current && !signal?.aborted) setLoading(false); }
  }, [allowed, handleFailure]);
  useEffect(() => {
    mounted.current = true; const controller = new AbortController(); setUsers([]); setDevices([]); setEditor(null); setMessage(''); void load(controller.signal);
    return () => { mounted.current = false; controller.abort(); };
  }, [load, session.user.id]);
  function open(next: Editor, event: MouseEvent<HTMLButtonElement>) {
    if (editor) { document.getElementById('auth-editor-title')?.focus(); return; }
    opener.current = event.currentTarget; setMessage(''); setError(''); setEditor(next);
  }
  async function save(input: EditorInput) {
    if (!editor || mutationPending.current) return;
    mutationPending.current = true; setError(''); setMessage('');
    try {
      if (editor.kind === 'create') {
        const created = await authApi.createUser(input as CreateUserInput);
        if (!mounted.current) return;
        setUsers((previous) => [...previous, created]); setMessage('Funcionário criado. A troca da senha temporária será obrigatória no primeiro acesso.');
      } else if (editor.kind === 'edit') {
        const changed = await authApi.updateUser(editor.user.id, input as UpdateUserInput);
        if (!mounted.current) return;
        setUsers((previous) => previous.map((item) => item.id === changed.id ? changed : item)); setMessage('Funcionário atualizado. Alterações de cargo ou ativação encerram as sessões anteriores.');
      } else if (editor.kind === 'reset') {
        await authApi.resetPassword(editor.user.id, input as ResetPasswordInput);
        if (!mounted.current) return;
        setUsers((previous) => previous.map((item) => item.id === editor.user.id ? { ...item, mustChangePassword: true } : item)); setMessage('Senha redefinida. A conta deverá trocar a senha no próximo acesso.');
        if (editor.user.id === session.user.id) { authApi.invalidateSession(); callback.current?.(); }
      } else {
        const changed = editor.kind === 'approve' ? await authApi.approveDevice(editor.device.id, input.adminPassword) : await authApi.revokeDevice(editor.device.id, input.adminPassword);
        if (!mounted.current) return;
        setDevices((previous) => previous.map((item) => item.id === changed.id ? changed : item)); setMessage(editor.kind === 'approve' ? 'Dispositivo aprovado.' : 'Dispositivo revogado. As sessões deste dispositivo foram encerradas.');
        if (editor.kind === 'revoke' && editor.device.id === session.device.id) { authApi.invalidateSession(); callback.current?.(); }
      }
      setEditor(null);
    } catch (failure) {
      if (mounted.current && failure instanceof ApiError && (failure.status === 401 || failure.status === 403)) handleFailure(failure);
      throw failure;
    } finally { mutationPending.current = false; }
  }
  return <div className="auth-admin">
    <div className="auth-page-heading"><div><h1 tabIndex={-1}>Funcionários e dispositivos</h1><p>Contas de acesso, cargos e autorização dos navegadores da equipe.</p></div>{allowed && !restricted && <button className="auth-primary" disabled={loading} onClick={(event) => open({ kind: 'create' }, event)}>Novo funcionário</button>}</div>
    {!allowed ? <p className="auth-panel">Somente administradores com senha pessoal e dispositivo aprovado podem gerenciar contas.</p> : <>
      {error && <p ref={alert} tabIndex={-1} className="auth-error" role="alert">{error}</p>}{message && <p className="auth-success" role="status">{message}</p>}
      {loading && <p role="status" aria-busy="true">Carregando funcionários e dispositivos…</p>}
      <div className="auth-actions"><button className="auth-secondary" disabled={loading || !!editor} onClick={() => { authApi.refreshSession(); void load(); }}>{error ? 'Tentar novamente' : 'Atualizar lista'}</button></div>
      {editor && !restricted && <AccountEditor key={editor.kind + ('user' in editor ? editor.user.id : 'device' in editor ? editor.device.id : '')} editor={editor} currentUserId={session.user.id} onSubmit={save} onCancel={() => { setEditor(null); setError(''); }} />}
      {!restricted && <>
        <section className="auth-panel" aria-labelledby="auth-users-heading"><div className="auth-section-heading"><h2 id="auth-users-heading">Funcionários <span className="auth-count">{users.length}</span></h2><p>Administrador, caixa e lavador recebem os acessos definidos pelo servidor.</p></div>
          {!loading && !users.length ? <p>Nenhum funcionário encontrado. Use Novo funcionário para criar uma conta.</p> : <ul className="auth-record-list">{users.map((account) => <li key={account.id} className="auth-record"><div className="auth-record-summary"><div><h3>{account.name}</h3><p>{account.email}</p></div><div className="auth-badges"><span className="auth-badge">{roleNames[account.role]}</span><span className={`auth-badge ${account.active ? 'auth-approved' : 'auth-revoked'}`}>{account.active ? 'Ativo' : 'Inativo'}</span>{account.mustChangePassword && <span className="auth-badge auth-pending">Troca de senha obrigatória</span>}</div></div><div className="auth-actions"><button className="auth-secondary" disabled={!!editor || loading} aria-label={`Editar funcionário ${account.name}`} onClick={(event) => open({ kind: 'edit', user: account }, event)}>Editar</button><button className="auth-secondary" disabled={!!editor || loading} aria-label={`Redefinir senha de ${account.name}`} onClick={(event) => open({ kind: 'reset', user: account }, event)}>Redefinir senha</button></div></li>)}</ul>}
        </section>
        <section className="auth-panel" aria-labelledby="auth-devices-heading"><div className="auth-section-heading"><h2 id="auth-devices-heading">Dispositivos <span className="auth-count">{devices.length}</span></h2><p>Aprove somente navegadores reconhecidos. Revogar encerra suas sessões.</p></div>
          {!loading && !devices.length ? <p>Nenhum dispositivo cadastrado.</p> : <ul className="auth-record-list">{[...devices].sort((left, right) => Number(right.status === 'pending') - Number(left.status === 'pending')).map((device) => <li key={device.id} className="auth-record"><div className="auth-record-summary"><div><h3>{device.name}</h3><p>{device.userName}{device.id === session.device.id ? ' · Este dispositivo' : ''}</p></div><span className={`auth-badge auth-${device.status}`}>{deviceNames[device.status]}</span></div><dl className="auth-device-details"><div><dt>Primeiro acesso</dt><dd>{displayDate(device.createdAt)}</dd></div><div><dt>Última atividade</dt><dd>{displayDate(device.lastSeenAt)}</dd></div></dl><div className="auth-actions">{device.status === 'pending' && <button className="auth-primary" disabled={!!editor || loading} aria-label={`Aprovar dispositivo ${device.name} de ${device.userName}`} onClick={(event) => open({ kind: 'approve', device }, event)}>Aprovar</button>}{device.status !== 'revoked' && <button className="auth-secondary" disabled={!!editor || loading} aria-label={`Revogar dispositivo ${device.name} de ${device.userName}`} onClick={(event) => open({ kind: 'revoke', device }, event)}>Revogar</button>}</div></li>)}</ul>}
        </section>
      </>}
    </>}
  </div>;
}
