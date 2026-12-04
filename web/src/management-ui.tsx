import { useRef, useState } from 'react';
import type { Dispatch, FormEvent, ReactNode, SetStateAction } from 'react';
import { dateKey, defaultDateRange, validDateRange } from './finance';
import type { DateRange, ExpenseCategory, PaymentMethod } from './management-types';
import type { Snapshot, WashRepository } from './types';
import './management.css';

export interface ManagementPageProps { snapshot: Snapshot; repository: WashRepository; onRefresh(message?: string): void | Promise<void>; onOpenWash(id: string): void }
export const PAYMENT_LABELS: Record<PaymentMethod, string> = { dinheiro: 'Dinheiro', pix: 'Pix', cartao: 'Cartão' };
export const CATEGORY_LABELS: Record<ExpenseCategory, string> = { insumos: 'Insumos', 'agua-energia': 'Água e energia', manutencao: 'Manutenção', outros: 'Outros' };
const sessionDrafts = new WeakMap<object, Map<string, unknown>>();
export function useSessionDraft<T>(repository: object, key: string, initial: () => T): [T, Dispatch<SetStateAction<T>>] {
  let drafts = sessionDrafts.get(repository);
  if (!drafts) { drafts = new Map(); sessionDrafts.set(repository, drafts); }
  const memory = drafts;
  const [draft, setDraft] = useState<T>(() => memory.has(key) ? memory.get(key) as T : initial());
  const latest = useRef(draft);
  const update: Dispatch<SetStateAction<T>> = (next) => { const value = typeof next === 'function' ? (next as (previous: T) => T)(latest.current) : next; latest.current = value; memory.set(key, value); setDraft(value); };
  return [draft, update];
}
export const operationKey = () => globalThis.crypto?.randomUUID?.() ?? `op-${Date.now()}-${Math.random().toString(36).slice(2)}`;
export const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Não foi possível salvar. Tente novamente.';
export const displayDate = (timestamp: number | string) => {
  const key = typeof timestamp === 'string' ? timestamp : dateKey(timestamp);
  return key.split('-').reverse().join('/');
};
export const moneyInput = (cents: number) => `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, '0')}`;
export function PageHeading({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return <div className="page-heading mg-heading"><div><p className="eyebrow">GESTÃO DO LAVA JATO</p><h1 tabIndex={-1}>{title}</h1><p>{text}</p></div>{action}</div>;
}
export function Feedback({ error, message }: { error?: string; message?: string }) {
  return <>{error && <p className="mg-error" role="alert" tabIndex={-1}>{error}</p>}<p className={message ? 'mg-feedback' : 'sr-only'} role="status" aria-live="polite">{message ?? ''}</p></>;
}
export function Empty({ children }: { children: ReactNode }) { return <p className="mg-empty">{children}</p>; }
export function usePeriod() {
  const [range, setRange] = useState<DateRange>(() => defaultDateRange());
  return { range, periodProps: { range, onApply: setRange } };
}
export function PeriodFilter({ range, onApply }: { range: DateRange; onApply(range: DateRange): void }) {
  const [draft, setDraft] = useState(range);
  const [error, setError] = useState('');
  const start = useRef<HTMLInputElement>(null);
  function apply(event: FormEvent) { event.preventDefault(); if (!validDateRange(draft)) { setError('Revise o período: informe datas válidas e data inicial anterior ou igual à final.'); start.current?.focus(); return; } setError(''); onApply(draft); }
  function preset(days: number) {
    const current = defaultDateRange(); const end = new Date(`${current.to}T12:00:00Z`); end.setUTCDate(end.getUTCDate() - days + 1);
    const next = { from: end.toISOString().slice(0, 10), to: current.to }; setDraft(next); setError(''); onApply(next);
  }
  return <form className="mg-period" onSubmit={apply} noValidate><div className="mg-period-fields"><div className="mg-field"><label htmlFor="period-from">Data inicial</label><input id="period-from" ref={start} type="date" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} aria-invalid={Boolean(error)} aria-describedby={error ? 'period-error' : undefined} /></div><div className="mg-field"><label htmlFor="period-to">Data final</label><input id="period-to" type="date" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} aria-invalid={Boolean(error)} aria-describedby={error ? 'period-error' : undefined} /></div><button className="mg-button mg-secondary" type="submit">Aplicar período</button></div><div className="mg-presets" aria-label="Atalhos de período"><button type="button" className="mg-button mg-quiet" onClick={() => preset(1)}>Hoje</button><button type="button" className="mg-button mg-quiet" onClick={() => preset(7)}>Últimos 7 dias</button><button type="button" className="mg-button mg-quiet" onClick={() => preset(30)}>Últimos 30 dias</button><span>Datas em America/Maceio · limites inclusivos.</span></div>{error && <p id="period-error" role="alert" className="mg-error">{error}</p>}</form>;
}
export function FinancialCards({ billedCents, receivedCents, outstandingCents }: { billedCents: number; receivedCents: number; outstandingCents: number }) {
  const format = (cents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
  return <div className="mg-metrics"><article className="mg-metric" aria-label="Faturamento do período"><span>Faturamento</span><strong>{format(billedCents)}</strong><p>Serviços concluídos no período.</p></article><article className="mg-metric" aria-label="Recebido no período"><span>Recebido</span><strong>{format(receivedCents)}</strong><p>Recebimentos registrados no período.</p></article><article className="mg-metric" aria-label="A receber do período"><span>A receber</span><strong>{format(outstandingCents)}</strong><p>Conclusões do período sem recebimento.</p></article></div>;
}
