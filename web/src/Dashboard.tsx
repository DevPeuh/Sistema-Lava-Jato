import { CheckCheck, Clock3, Waves } from 'lucide-react';
import { durationMinutes, minuteLabel, STATUS_KEYS, STATUS_LABELS, summarize } from './model';
import type { Snapshot, Wash, Worker } from './types';
import { FinancialOverview } from './FinancialOverview';

export function Dashboard({ orders, workers, snapshot }: { orders: Wash[]; workers: Worker[]; snapshot?: Snapshot }) {
  const summary = summarize(orders);
  const completed = orders.filter((order) => order.status === 'ready');
  return <><div className="page-heading"><div><p className="eyebrow">LEITURA DA SESSÃO</p><h1 tabIndex={-1}>Dashboard operacional</h1><p>Os mesmos atendimentos do pátio, em uma visão resumida.</p></div></div>
    {snapshot && <FinancialOverview snapshot={snapshot} />}
    <div className="metrics dashboard-metrics">{STATUS_KEYS.map((status, index) => {
      const Icon = [Clock3, Waves, CheckCheck][index];
      return <div className={`metric ${status}`} key={status}><span className="metric-icon"><Icon size={23} aria-hidden="true" /></span><div><span className="metric-label">{STATUS_LABELS[status]}</span><strong>{summary[status]}</strong></div></div>;
    })}<div className="metric duration-metric"><Clock3 size={24} aria-hidden="true" /><div><span className="metric-label">Duração média</span><strong>{summary.averageMinutes === null ? '—' : minuteLabel(summary.averageMinutes)}</strong></div></div></div>
    <div className="dashboard-grid"><section className="panel"><h2>Distribuição do pátio</h2><p className="muted">Situação atual das {orders.length} lavagens da sessão.</p><div className="distribution">{STATUS_KEYS.map((status) => <div key={status}><div className="distribution-label"><span>{STATUS_LABELS[status]}</span><strong>{summary[status]}</strong></div><div className="bar-track" aria-hidden="true"><div className={`bar ${status}`} style={{ width: `${orders.length ? summary[status] / orders.length * 100 : 0}%` }} /></div></div>)}</div></section>
      <section className="panel"><h2>Como a duração é calculada</h2><p>Do início registrado pelo lavador até a conclusão do serviço.</p><p className="muted">{completed.length ? `${completed.length} lavagem(ns) concluída(s) nesta sessão. A média considera apenas atendimentos com início e conclusão registrados.` : 'Sem conclusões registradas. A duração média aparecerá após a primeira lavagem concluída.'}</p><p className="demo-caption">Duração é um indicador operacional e independe do recebimento.</p></section></div>
    <section className="panel completed-panel"><h2>Lavagens concluídas</h2>{completed.length ? <div className="table-scroll"><table><thead><tr><th>Veículo</th><th>Responsável</th><th>Duração</th></tr></thead><tbody>{completed.map((order) => <tr key={order.id}><td><strong className="plate small">{order.plate}</strong><span className="table-model">{order.model}</span></td><td>{order.washerName ?? workers.find((worker) => worker.id === order.washerId)?.name ?? 'Não informado'}</td><td>{durationMinutes(order) === null ? 'Não disponível' : minuteLabel(durationMinutes(order)!)}</td></tr>)}</tbody></table></div> : <p className="muted">As lavagens prontas aparecerão aqui.</p>}</section>
  </>;
}
