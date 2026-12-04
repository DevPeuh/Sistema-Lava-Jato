import { ArrowRight, CarFront, CheckCheck, Clock3, Search, Waves } from 'lucide-react';
import { useState } from 'react';
import { STATUS_KEYS, STATUS_LABELS, summarize } from './model';
import type { Profile, Status, Wash } from './types';

export function Patio({ orders, profile, onNew, onDetail }: { orders: Wash[]; profile: Profile; onNew(): void; onDetail(id: string): void }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Status | 'all'>('all');
  const summary = summarize(orders);
  const query = search.trim().toLocaleLowerCase('pt-BR').replace(/-/g, '');
  const visible = orders.filter((order) => (filter === 'all' || order.status === filter)
    && `${order.plate} ${order.model} ${order.client}`.toLocaleLowerCase('pt-BR').includes(query));
  return <>
    <div className="page-heading"><div><p className="eyebrow">VISÃO DA OPERAÇÃO</p><h1 tabIndex={-1}>Pátio</h1><p>Organize a fila e acompanhe cada lavagem.</p></div>
      {profile !== 'lavador' && <button className="primary" onClick={onNew}><CarFront size={19} aria-hidden="true" />Nova lavagem</button>}
    </div>
    <div className="metrics" aria-label="Resumo do pátio">
      {STATUS_KEYS.map((status, index) => {
        const Icon = [Clock3, Waves, CheckCheck][index];
        return <div className={`metric ${status}`} key={status}><span className="metric-icon"><Icon aria-hidden="true" size={22} /></span><div><span className="metric-label">{STATUS_LABELS[status]}</span><strong>{summary[status]}</strong></div><span className="metric-note">{['Na fila para começar', 'Cuidado em andamento', 'Lavagem concluída'][index]}</span></div>;
      })}
    </div>
    <section className="patio-tools" aria-label="Busca e filtros"><div className="search-field"><Search size={19} aria-hidden="true" /><label className="sr-only" htmlFor="patio-search">Buscar por placa, modelo ou cliente</label><input id="patio-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar placa, modelo ou cliente" /></div>
      <div className="filters" aria-label="Filtrar por situação">{(['all', ...STATUS_KEYS] as const).map((status) => <button key={status} aria-label={`Filtrar ${status === 'all' ? 'Todos' : STATUS_LABELS[status]}`} aria-pressed={filter === status} onClick={() => setFilter(status)}>{status === 'all' ? 'Todos' : STATUS_LABELS[status]}</button>)}</div>
    </section>
    {orders.length === 0 ? <div className="empty-state"><CarFront size={38} aria-hidden="true" /><h2>Seu pátio está vazio</h2><p>{profile === 'lavador' ? 'As lavagens abertas pelo caixa aparecerão aqui.' : 'Abra a primeira lavagem desta demonstração para começar.'}</p>{profile !== 'lavador' && <button className="primary" onClick={onNew}>Nova lavagem</button>}</div>
      : visible.length === 0 ? <div className="empty-state"><Search size={32} aria-hidden="true" /><h2>Nenhuma lavagem encontrada</h2><p>Tente outra placa, modelo ou situação.</p><button className="secondary" onClick={() => { setSearch(''); setFilter('all'); }}>Limpar busca e filtros</button></div>
        : <div className="board">{STATUS_KEYS.filter((status) => filter === 'all' || status === filter).map((status) => <section key={status} className={`kanban-column ${status}`} aria-label={`Lavagens: ${STATUS_LABELS[status]}`}>
          <div className="column-heading"><h2><span className="status-dot" />{STATUS_LABELS[status]}</h2><span className="count">{visible.filter((order) => order.status === status).length}</span></div>
          <div className="cards">{visible.filter((order) => order.status === status).map((order) => <article className="wash-card" key={order.id}>
            <div className="card-top"><span className={`status-chip ${status}`}>{status === 'ready' ? 'Pronto' : STATUS_LABELS[status]}</span><span className="order-number">#{order.id.slice(-3)}</span></div>
            <h3 className="plate">{order.plate}</h3><p className="model-name">{order.model}</p><p className="client-name">{order.client || 'Cliente não informado'}</p>
            <div className="service-tags">{order.services.map((service) => <span key={service.id}>{service.name}</span>)}</div>
            <p className="entry-time"><Clock3 size={14} aria-hidden="true" />Entrada às {new Date(order.openedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p>
            <div className="card-actions"><button className="details-button" aria-label={`Ver detalhes de ${order.plate}`} onClick={() => onDetail(order.id)}>Ver detalhes<ArrowRight size={16} aria-hidden="true" /></button>
              {profile !== 'caixa' && status !== 'ready' && <button className="primary compact" aria-label={`${status === 'waiting' ? 'Iniciar' : 'Concluir'} lavagem de ${order.plate}`} onClick={() => onDetail(order.id)}>{status === 'waiting' ? 'Iniciar lavagem' : 'Concluir lavagem'}</button>}
            </div>
          </article>)}</div>
          {!visible.some((order) => order.status === status) && <p className="column-empty">Nenhum veículo nesta etapa.</p>}
        </section>)}</div>}
    <p className="footnote">Dados fictícios. “Prontos” indica lavagem concluída; não confirma pagamento ou impressão.</p>
  </>;
}
