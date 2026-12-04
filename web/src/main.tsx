import { createRoot } from 'react-dom/client';
import { useMemo } from 'react';
import { App } from './App';
import { createDemoRepository, scenarioFromSearch } from './demo-repository';
import './styles.css';
import './account-shell.css';
import { AuthGate } from './auth';
import type { Session } from './auth/types';

function Workspace({ session, logout }: { session: Session; logout(): Promise<void> }) {
  const repository = useMemo(() => createDemoRepository(), [session.user.id]);
  return <App key={session.user.id} repository={repository} account={{ session, onLogout: logout }} />;
}

const demo = import.meta.env.DEV && new URLSearchParams(window.location.search).get('demo') === '1';
const demoRepository = demo ? createDemoRepository({ scenario: scenarioFromSearch(window.location.search) }) : null;
createRoot(document.getElementById('root')!).render(demoRepository ? <App repository={demoRepository} /> : <AuthGate>{(session, logout) => <Workspace session={session} logout={logout} />}</AuthGate>);
