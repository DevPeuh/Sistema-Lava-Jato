import { CarFront, CircleAlert, RotateCcw, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Dashboard } from './Dashboard';
import { createNewWashSession, NewWashForm } from './NewWashForm';
import { Patio } from './Patio';
import { WashDetail } from './WashDetail';
import { Navigation } from './Navigation';
import { ThemeToggle } from './ThemeToggle';
import { CatalogPage } from './CatalogPage';
import { FinancePage } from './FinancePage';
import { RevenuePage } from './RevenuePage';
import { ReportsPage } from './ReportsPage';
import { PaymentPanel } from './PaymentPanel';
import type { RegistryKind } from './management-types';
import { permittedViews } from './model';
import { UsersPage } from './auth';
import type { Session } from './auth/types';
import type { Profile, Snapshot, View, Wash, WashRepository } from './types';

const REGISTRIES: View[] = ['customers', 'vehicles', 'workers', 'services'];

export function App({ repository, account }: { repository: WashRepository; account?: { session: Session; onLogout(): Promise<void> } }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [demoProfile, setProfile] = useState<Profile>('admin');
  const profile = account?.session.user.role ?? demoProfile;
  const [signingOut, setSigningOut] = useState(false);
  const [view, setView] = useState<View>('patio');
  const [selected, setSelected] = useState('');
  const [message, setMessage] = useState('');
  const [newWashSession, setNewWashSession] = useState(createNewWashSession);
  useEffect(() => {
    let active = true;
    setLoading(true); setFailed(false);
    repository.load().then((data) => { if (active) setSnapshot(data); }).catch(() => { if (active) setFailed(true); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [repository, attempt]);
  useEffect(() => { document.querySelector<HTMLElement>('main h1')?.focus(); }, [view, loading]);
  useEffect(() => { if (view !== 'detail' && !permittedViews(profile).includes(view)) setView('patio'); }, [profile, view]);
  function navigate(next: View) { setView(next); setMessage(''); }
  function changeProfile(next: Profile) {
    setProfile(next);
    if (view !== 'detail' && !permittedViews(next).includes(view)) setView('patio');
    setMessage('');
  }
  function update(order: Wash, announcement: string) {
    setSnapshot((previous) => previous ? { ...previous, orders: previous.orders.map((item) => item.id === order.id ? order : item) } : previous);
    setMessage(announcement);
  }
  async function refresh(announcement?: string) {
    setSnapshot(await repository.load());
    if (announcement) setMessage(announcement);
  }
  function openWash(id: string) { setSelected(id); navigate('detail'); }
  async function logout() { if (!account || signingOut) return; setSigningOut(true); try { await account.onLogout(); } finally { setSigningOut(false); } }
  const order = snapshot?.orders.find((item) => item.id === selected);
  const access = snapshot && !snapshot.permissionDenied;
  return <div className="app-shell"><a className="skip-link" href="#main">Pular para o conteúdo</a>
    <Navigation view={view} profile={profile} onNavigate={navigate} authenticated={Boolean(account)} />
    <div className="workspace"><header className="topbar"><div className="workspace-name"><CarFront size={18} aria-hidden="true" /><span>Gestão do lava-jato</span></div><div className="profile-controls">{account ? <><div className="account-identity"><strong>{account.session.user.name}</strong><span>{({ admin: 'Administrador', caixa: 'Caixa', lavador: 'Lavador' })[profile]}</span></div><button className="secondary account-logout" aria-label="Sair da conta" disabled={signingOut} onClick={() => void logout()}>{signingOut ? 'Saindo…' : 'Sair'}</button></> : <><span className="demo-badge">Demonstração</span><div className="profile-field"><label htmlFor="demo-profile">Perfil de demonstração</label><select id="demo-profile" value={profile} onChange={(event) => changeProfile(event.target.value as Profile)}><option value="caixa">Caixa</option><option value="lavador">Lavador</option><option value="admin">Administrador</option></select></div></>}<ThemeToggle /></div></header>
      <div className="demo-banner"><RotateCcw size={15} aria-hidden="true" /><span>{account ? 'Sua conta e seus acessos são salvos no servidor. Pátio, lavagens e financeiro ainda usam dados fictícios, reiniciados ao recarregar.' : 'Dados fictícios reiniciam ao recarregar. Perfis apenas demonstram a interface; não há autenticação real.'}</span></div>
      <main id="main" tabIndex={-1} aria-busy={loading}>
        <div className={`live-message ${message ? 'visible' : ''}`} role="status" aria-live="polite" aria-atomic="true">{message}</div>
        {loading ? <div className="loading-state"><span className="loading-indicator" aria-hidden="true" /><h1>Carregando o pátio…</h1><p>Preparando os atendimentos da demonstração.</p><div className="skeleton-row" aria-hidden="true"><span /><span /><span /></div></div>
          : failed ? <section className="empty-state error-state"><CircleAlert size={36} aria-hidden="true" /><h1 tabIndex={-1}>Não foi possível carregar o pátio</h1><p>Ocorreu uma falha de leitura na demonstração. Tente novamente.</p><button className="primary" onClick={() => setAttempt(attempt + 1)}>Tentar novamente</button></section>
            : snapshot?.permissionDenied ? <section className="empty-state"><ShieldCheck size={38} aria-hidden="true" /><h1 tabIndex={-1}>Acesso indisponível nesta demonstração</h1><p>Este cenário representa um perfil ou dispositivo sem acesso. Nenhum formulário está disponível aqui.</p><a className="button primary" href="./?demo=1">Voltar à demonstração</a></section>
              : access && <>{snapshot.services === null && <div className="notice warning"><CircleAlert size={19} aria-hidden="true" /><p>Catálogo de serviços indisponível. O pátio continua disponível.</p></div>}
                {view === 'patio' && <Patio orders={snapshot.orders} profile={profile} onNew={() => navigate('new')} onDetail={openWash} />}
                {view === 'new' && permittedViews(profile).includes('new') && <NewWashForm services={snapshot.services} customers={snapshot.management.customers} vehicles={snapshot.management.vehicles} repository={repository} session={newWashSession} onSessionChange={setNewWashSession} onBack={() => navigate('patio')} onCreated={(created) => { setSnapshot((previous) => previous ? { ...previous, orders: [created, ...previous.orders.filter((item) => item.id !== created.id)] } : previous); setNewWashSession(createNewWashSession()); setView('patio'); setMessage(`Lavagem criada para ${created.plate}. O veículo está aguardando.`); }} />}
                {view === 'dashboard' && profile === 'admin' && <Dashboard orders={snapshot.orders} workers={snapshot.workers} snapshot={snapshot} />}
                {permittedViews(profile).includes(view) && REGISTRIES.includes(view) && <CatalogPage key={view} kind={view as RegistryKind} snapshot={snapshot} repository={repository} onRefresh={refresh} onOpenWash={openWash} />}
                {view === 'revenue' && profile === 'admin' && <RevenuePage snapshot={snapshot} repository={repository} onRefresh={refresh} onOpenWash={openWash} />}
                {view === 'finance' && profile === 'admin' && <FinancePage snapshot={snapshot} repository={repository} onRefresh={refresh} onOpenWash={openWash} />}
                {view === 'reports' && profile === 'admin' && <ReportsPage snapshot={snapshot} repository={repository} onRefresh={refresh} onOpenWash={openWash} />}
                {view === 'users' && profile === 'admin' && account && <UsersPage session={account.session} />}
                {view === 'detail' && order && <><WashDetail key={order.id} order={order} workers={snapshot.workers.filter(worker => worker.active !== false || worker.id === order.washerId)} profile={profile} repository={repository} onChanged={update} onBack={() => navigate('patio')} />{order.status === 'ready' && profile !== 'lavador' && <div className="management-page"><PaymentPanel key={order.id} order={order} payment={snapshot.management.payments.find(payment => payment.washId === order.id)} repository={repository} onRefresh={refresh} /></div>}</>}
              </>}
      </main>
    </div>
  </div>;
}
