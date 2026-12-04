import { Banknote, CarFront, ChartNoAxesCombined, CircleDollarSign, ClipboardList, LayoutDashboard, Menu, Plus, ShieldCheck, Sparkles, Users, Waves, Wrench, X } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { permittedViews } from './model';
import type { Profile, View } from './types';
import { useMediaQuery } from './useMediaQuery';

const GROUPS = [
  { label: 'Operação', items: [
    { view: 'patio', label: 'Pátio', icon: LayoutDashboard },
    { view: 'new', label: 'Nova lavagem', icon: Plus },
    { view: 'dashboard', label: 'Dashboard', icon: ChartNoAxesCombined },
  ] },
  { label: 'Gestão', items: [
    { view: 'revenue', label: 'Faturamento', icon: CircleDollarSign },
    { view: 'finance', label: 'Financeiro', icon: Banknote },
    { view: 'reports', label: 'Relatórios', icon: ClipboardList },
  ] },
  { label: 'Cadastros', items: [
    { view: 'customers', label: 'Clientes', icon: Users },
    { view: 'vehicles', label: 'Veículos', icon: CarFront },
    { view: 'workers', label: 'Lavadores', icon: Sparkles },
    { view: 'services', label: 'Serviços', icon: Wrench },
  ] },
  { label: 'Administração', items: [
    { view: 'users', label: 'Funcionários e dispositivos', icon: ShieldCheck },
  ] },
] as const;

interface NavigationProps { view: View; profile: Profile; onNavigate: (view: View) => void; authenticated?: boolean }

function Brand() {
  return <div className="brand"><span className="brand-icon"><Waves size={25} aria-hidden="true" /></span><div><strong>Lava-jato</strong><span>GESTÃO E OPERAÇÃO</span></div></div>;
}

export function Navigation({ view, profile, onNavigate, authenticated = false }: NavigationProps) {
  const mobile = useMediaQuery('(max-width: 700px)');
  const [opened, setOpened] = useState(false);
  const dialog = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const selectedView = view === 'detail' ? 'patio' : view;
  const groups = GROUPS.map((group) => ({ ...group, items: group.items.filter((item) => (item.view !== 'users' || authenticated) && permittedViews(profile).includes(item.view as View)) })).filter((group) => group.items.length);
  const isOpen = mobile && opened;

  useEffect(() => { if (!mobile) setOpened(false); }, [mobile]);
  useLayoutEffect(() => {
    if (!isOpen || !dialog.current) return;
    const panel = dialog.current;
    const backdrop = panel.parentElement;
    const background = Array.from(document.body.children).filter((node): node is HTMLElement => node instanceof HTMLElement && node !== backdrop && !['SCRIPT', 'STYLE'].includes(node.tagName));
    const previous = background.map((element) => ({ element, inert: element.inert || element.hasAttribute('inert'), hidden: element.getAttribute('aria-hidden') }));
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusable = () => Array.from(panel.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
    focusable()[0]?.focus();
    for (const { element } of previous) { element.inert = true; element.setAttribute('inert', ''); element.setAttribute('aria-hidden', 'true'); }
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') { event.preventDefault(); setOpened(false); return; }
      if (event.key !== 'Tab') return;
      const items = focusable();
      const first = items[0]; const last = items.at(-1);
      if (event.shiftKey && (document.activeElement === first || !panel.contains(document.activeElement))) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !panel.contains(document.activeElement))) { event.preventDefault(); first?.focus(); }
    }
    function containFocus(event: FocusEvent) { if (!panel.contains(event.target as Node)) focusable()[0]?.focus(); }
    document.addEventListener('keydown', handleKey);
    document.addEventListener('focusin', containFocus);
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.removeEventListener('focusin', containFocus);
      for (const { element, inert, hidden } of previous) {
        element.inert = inert;
        if (!inert) element.removeAttribute('inert');
        if (hidden === null) element.removeAttribute('aria-hidden'); else element.setAttribute('aria-hidden', hidden);
      }
      document.body.style.overflow = previousOverflow;
      if (trigger.current?.isConnected) trigger.current.focus();
    };
  }, [isOpen]);

  function navigate(next: View) { setOpened(false); onNavigate(next); }
  const groupNavigation = <nav aria-label="Navegação principal">{groups.map((group) => <section className="nav-group" key={group.label}>
    <h2 className="nav-caption">{group.label}</h2>
    {group.items.map((item) => <button type="button" key={item.view} className={`nav-item ${selectedView === item.view ? 'active' : ''}`} aria-current={selectedView === item.view ? 'page' : undefined} onClick={() => navigate(item.view as View)}><item.icon size={20} aria-hidden="true" /><span>{item.label}</span></button>)}
  </section>)}</nav>;

  if (!mobile) return <aside className="sidebar desktop-navigation"><Brand />{groupNavigation}<div className="sidebar-note"><ShieldCheck size={22} aria-hidden="true" /><strong>{authenticated ? 'Acesso autenticado' : 'Ambiente de demonstração'}</strong><p>{authenticated ? 'Contas e acessos persistentes. Operação em demonstração.' : 'Explore a gestão com dados fictícios.'}</p></div></aside>;
  return <>
    <nav className="mobile-navigation" aria-label="Atalhos de operação" hidden={isOpen}>
      {groups[0]?.items.filter((item) => ['patio', 'new', 'dashboard'].includes(item.view)).map((item) => <button type="button" key={item.view} className={`mobile-shortcut ${selectedView === item.view ? 'active' : ''}`} aria-current={selectedView === item.view ? 'page' : undefined} onClick={() => navigate(item.view as View)}><item.icon size={20} aria-hidden="true" /><span>{item.label}</span></button>)}
      <button type="button" className={`mobile-shortcut mobile-menu-button ${!['patio', 'new', 'dashboard'].includes(selectedView) ? 'active' : ''}`} ref={trigger} aria-label="Abrir menu" aria-haspopup="dialog" aria-controls={isOpen ? menuId : undefined} aria-expanded={isOpen} onClick={() => setOpened(true)}><Menu size={21} aria-hidden="true" /><span>Menu</span></button>
    </nav>
    {isOpen && createPortal(<div className="navigation-backdrop" onClick={(event) => { if (event.target === event.currentTarget) setOpened(false); }}>
      <section id={menuId} className="navigation-drawer" role="dialog" aria-modal="true" aria-label="Menu de navegação" ref={dialog}>
        <div className="drawer-heading"><Brand /><button type="button" className="drawer-close" aria-label="Fechar menu" onClick={() => setOpened(false)}><X size={23} aria-hidden="true" /></button></div>
        {groupNavigation}
        <p className="drawer-demo-note">{authenticated ? 'Acesso autenticado · operação demonstrativa' : 'Ambiente de demonstração · dados fictícios'}</p>
      </section>
    </div>, document.body)}
  </>;
}
