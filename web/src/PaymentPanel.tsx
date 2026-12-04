import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { money } from './model';
import type { Payment, PaymentMethod } from './management-types';
import type { Wash, WashRepository } from './types';
import { displayDate, errorMessage, Feedback, operationKey, PAYMENT_LABELS } from './management-ui';

export function PaymentPanel({ order, payment, repository, onRefresh }: { order: Wash; payment?: Payment; repository: WashRepository; onRefresh(message?: string): void | Promise<void> }) {
  const [method, setMethod] = useState<PaymentMethod>('dinheiro'); const [saved, setSaved] = useState<Payment>(); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const pending = useRef(false); const key = useRef(operationKey()); const alert = useRef<HTMLDivElement>(null);
  const receipt = payment ?? (saved?.washId === order.id ? saved : undefined);
  async function receive(event: FormEvent) {
    event.preventDefault(); if (pending.current || receipt || order.status !== 'ready') return;
    pending.current = true; setBusy(true); setError('');
    try { const result = await repository.receivePayment(order.id, method, key.current); setSaved(result); await onRefresh(`Recebimento de ${order.plate} registrado.`); }
    catch (failure) { setError(errorMessage(failure)); setTimeout(() => alert.current?.focus(), 0); }
    finally { pending.current = false; setBusy(false); }
  }
  return <section className="mg-panel mg-payment"><h2>Recebimento</h2>{receipt ? <><p className="mg-confirmation">Recebimento registrado</p><dl className="mg-receipt"><div><dt>Valor integral</dt><dd>{money(receipt.amountCents)}</dd></div><div><dt>Forma de pagamento</dt><dd>{PAYMENT_LABELS[receipt.method]}</dd></div><div><dt>Recebido em</dt><dd>{displayDate(receipt.receivedAt)}</dd></div></dl></> : order.status !== 'ready' ? <p className="mg-hint">Conclua a lavagem para registrar o recebimento.</p> : <form onSubmit={receive}><p>Valor integral dos serviços: <strong>{money(order.services.reduce((total, service) => total + service.priceCents, 0))}</strong></p><div className="mg-field"><label htmlFor="payment-method">Forma de pagamento</label><select id="payment-method" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)} disabled={busy}>{Object.entries(PAYMENT_LABELS).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></div><button className="mg-button mg-primary" disabled={busy} type="submit">{busy ? 'Registrando…' : 'Confirmar recebimento'}</button></form>}<div ref={alert} tabIndex={-1}><Feedback error={error} /></div><p className="mg-hint">Registro manual de demonstração. Sem processamento de pagamento ou coleta de dados de cartão.</p></section>;
}
