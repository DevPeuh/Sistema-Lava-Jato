import { ArrowLeft, CheckCheck, Play } from 'lucide-react';
import { useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { durationMinutes, minuteLabel, money, STATUS_LABELS } from './model';
import type { Profile, Wash, WashRepository, Worker } from './types';

export function WashDetail({ order, workers, profile, repository, onChanged, onBack }: { order: Wash; workers: Worker[]; profile: Profile; repository: WashRepository; onChanged(order: Wash, message: string): void; onBack(): void }) {
  const [worker, setWorker] = useState(order.washerId ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const workerInput = useRef<HTMLSelectElement>(null);
  const canOperate = profile !== 'caixa';
  const duration = durationMinutes(order);
  async function transition(action: 'start' | 'complete', event: MouseEvent<HTMLButtonElement>) {
    // Uma sequência de duplo clique é uma única intenção, mesmo após atualizar a tela.
    if (pending.current || event.detail > 1) return;
    if ((action === 'start' && order.status !== 'waiting') || (action === 'complete' && order.status !== 'washing')) return;
    if (action === 'start' && !worker) { setError('Selecione o lavador responsável antes de iniciar.'); workerInput.current?.focus(); return; }
    pending.current = true; setBusy(true); setError('');
    try {
      const updated = action === 'start' ? await repository.start(order.id, worker) : await repository.complete(order.id);
      onChanged(updated, updated.status === 'washing' ? `Lavagem de ${order.plate} iniciada.` : `Lavagem de ${order.plate} concluída. Veículo pronto.`);
    } catch { setError('Não foi possível atualizar esta lavagem. Tente novamente.'); }
    finally { pending.current = false; setBusy(false); }
  }
  return <>
    <div className="page-heading"><div><p className="eyebrow">ACOMPANHAMENTO</p><h1 tabIndex={-1}>Detalhes da lavagem</h1><p>Uma visão do veículo e do atendimento.</p></div><button className="text-button" onClick={onBack}><ArrowLeft size={18} aria-hidden="true" />Voltar ao pátio</button></div>
    <div className="detail-layout"><section className="detail-panel"><div className="detail-vehicle"><div><p className="order-number">LAVAGEM #{order.id.slice(-3)}</p><h2 className="plate">{order.plate}</h2><p>{order.model}</p></div><span className={`status-chip ${order.status}`}>{order.status === 'ready' ? 'Pronto' : STATUS_LABELS[order.status]}</span></div>
      <dl className="detail-data"><div><dt>Cliente</dt><dd>{order.client || 'Não informado'}</dd></div><div><dt>Entrada</dt><dd>{new Date(order.openedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</dd></div><div><dt>Lavador responsável</dt><dd>{order.washerName ?? workers.find((item) => item.id === order.washerId)?.name ?? 'A definir no início'}</dd></div>{duration !== null && <div><dt>Duração da lavagem</dt><dd>{minuteLabel(duration)}</dd></div>}</dl>
      <section className="detail-section"><h3>Serviços combinados</h3><ul className="detail-services">{order.services.map((service) => <li key={service.id}><span>{service.name}</span>{profile !== 'lavador' && <strong>{money(service.priceCents)}</strong>}</li>)}</ul></section>
      <section className="detail-section"><h3>Checklist de avarias</h3><p>{order.damageChoice === 'none' ? 'Sem avarias aparentes' : order.damageDescription}</p></section>
    </section><aside className="action-panel"><h2>Próxima etapa</h2>
      {order.status === 'ready' ? <><CheckCheck className="ready-icon" size={32} aria-hidden="true" /><h3>Veículo pronto</h3><p>A lavagem foi concluída. Este estado não confirma pagamento ou impressão.</p></> : !canOperate ? <><p>O lavador identifica o responsável e atualiza o atendimento.</p><p className="field-hint">Na demonstração, selecione o perfil Lavador ou Administrador para testar essa ação.</p></> : <>
        <p>{order.status === 'waiting' ? 'Escolha o responsável e inicie o cuidado com este veículo.' : 'Confira o serviço antes de marcar o veículo como pronto.'}</p>
        {order.status === 'waiting' && <div className="field"><label htmlFor="responsible-worker">Lavador responsável</label><select ref={workerInput} id="responsible-worker" value={worker} onChange={(event) => setWorker(event.target.value)} aria-invalid={Boolean(error && !worker)} aria-describedby={error ? 'transition-error' : undefined}><option value="">Selecione um lavador</option>{workers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>}
        {/* Identidades distintas impedem reaproveitar o botão de início como conclusão. */}
        {order.status === 'waiting'
          ? <button key="start" className="primary" disabled={busy} onKeyDown={(event) => { if (event.repeat) event.preventDefault(); }} onClick={(event) => transition('start', event)}><Play size={18} aria-hidden="true" />{busy ? 'Atualizando…' : 'Iniciar lavagem'}</button>
          : <button key="complete" className="primary" disabled={busy} onKeyDown={(event) => { if (event.repeat) event.preventDefault(); }} onClick={(event) => transition('complete', event)}><CheckCheck size={18} aria-hidden="true" />{busy ? 'Atualizando…' : 'Concluir lavagem'}</button>}
      </>}{error && <p id="transition-error" className="field-error" role="alert">{error}</p>}
    </aside></div>
  </>;
}
