import { useRef, useState } from 'react';
import type { FormEvent, MouseEvent } from 'react';
import { parseMoneyToCents } from './finance';
import { money } from './model';
import type { RegistryKind } from './management-types';
import { Empty, errorMessage, Feedback, moneyInput, PageHeading, useSessionDraft } from './management-ui';
import type { ManagementPageProps } from './management-ui';

type Editor = { open: boolean; id?: string; name: string; phone: string; plate: string; model: string; customerId: string; price: string };
const blank = (): Editor => ({ open: false, name: '', phone: '', plate: '', model: '', customerId: '', price: '' });
const labels = { customers: { title: 'Clientes', singular: 'cliente', plural: 'clientes', text: 'Pessoas atendidas e seus contatos, no mesmo cadastro da operação.' }, vehicles: { title: 'Veículos', singular: 'veículo', plural: 'veículos', text: 'Placas e modelos ligados aos atendimentos e aos clientes.' }, workers: { title: 'Lavadores', singular: 'lavador', plural: 'lavadores', text: 'Equipe disponível para iniciar novas lavagens e preservar o histórico.' }, services: { title: 'Serviços', singular: 'serviço', plural: 'serviços', text: 'Catálogo e preços para os próximos atendimentos.' } };
export function CatalogPage(props: ManagementPageProps & { kind: RegistryKind }) { return <Catalog key={props.kind} {...props} />; }
function Catalog({ kind, snapshot, repository, onRefresh }: ManagementPageProps & { kind: RegistryKind }) {
  const label = labels[kind]; const [query, setQuery] = useState(''); const [editor, setEditor] = useSessionDraft(repository, `catalog-${kind}`, blank);
  const [error, setError] = useState(''); const [message, setMessage] = useState(''); const [busy, setBusy] = useState(false); const pending = useRef(false);
  const form = useRef<HTMLFormElement>(null); const alert = useRef<HTMLDivElement>(null); const newButton = useRef<HTMLButtonElement>(null);
  const rows = kind === 'customers' ? snapshot.management.customers.map((x) => ({ id: x.id, name: x.name, secondary: x.phone || 'Telefone não informado', active: x.active, phone: x.phone, plate: '', model: '', customerId: '', price: '' }))
    : kind === 'vehicles' ? snapshot.management.vehicles.map((x) => ({ id: x.id, name: x.plate, secondary: x.model, active: x.active, phone: '', plate: x.plate, model: x.model, customerId: x.customerId ?? '', price: '' }))
      : kind === 'workers' ? snapshot.workers.map((x) => ({ id: x.id, name: x.name, secondary: x.phone || 'Telefone não informado', active: x.active !== false, phone: x.phone ?? '', plate: '', model: '', customerId: '', price: '' }))
        : (snapshot.services ?? []).map((x) => ({ id: x.id, name: x.name, secondary: money(x.priceCents), active: x.active !== false, phone: '', plate: '', model: '', customerId: '', price: moneyInput(x.priceCents) }));
  const filtered = rows.filter((row) => `${row.name} ${row.secondary} ${kind === 'vehicles' ? snapshot.management.customers.find((c) => c.id === row.customerId)?.name ?? '' : ''}`.toLocaleLowerCase('pt-BR').includes(query.trim().toLocaleLowerCase('pt-BR')));
  function update(field: keyof Editor, value: string) { setEditor({ ...editor, [field]: value }); }
  function focusField(id: string) { form.current?.querySelector<HTMLInputElement>(`#${id}`)?.focus(); }
  function open(row?: typeof rows[number]) {
    setError(''); setMessage(''); setEditor(row ? { ...row, name: kind === 'vehicles' ? '' : row.name, open: true } : { ...blank(), open: true });
    setTimeout(() => focusField(kind === 'vehicles' ? 'registry-plate' : 'registry-name'), 0);
  }
  async function save(event: FormEvent) {
    event.preventDefault(); if (pending.current) return;
    if (kind !== 'vehicles' && !editor.name.trim()) { setError(`Informe o nome do ${label.singular}.`); focusField('registry-name'); return; }
    if (kind === 'vehicles' && !/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(editor.plate.replace(/[\s-]/g, '').toUpperCase())) { setError('Informe uma placa válida. Ex.: ABC1D23.'); focusField('registry-plate'); return; }
    if (kind === 'vehicles' && !editor.model.trim()) { setError('Informe o modelo do veículo.'); focusField('registry-model'); return; }
    const cents = kind === 'services' ? parseMoneyToCents(editor.price) : null;
    if (kind === 'services' && cents === null) { setError('Informe preço positivo até R$ 999.999,99. Ex.: 45,90.'); focusField('registry-price'); return; }
    pending.current = true; setBusy(true); setError('');
    try {
      const identity = editor.id ? { id: editor.id } : {};
      if (kind === 'customers') await repository.saveCustomer({ ...identity, name: editor.name.trim(), phone: editor.phone.trim() });
      else if (kind === 'vehicles') await repository.saveVehicle({ ...identity, plate: editor.plate, model: editor.model.trim(), ...(editor.customerId ? { customerId: editor.customerId } : {}) });
      else if (kind === 'workers') await repository.saveWorker({ ...identity, name: editor.name.trim(), phone: editor.phone.trim() });
      else await repository.saveService({ ...identity, name: editor.name.trim(), priceCents: cents! });
      const result = `${label.title === 'Veículos' ? 'Veículo' : label.singular[0].toUpperCase() + label.singular.slice(1)} salvo com sucesso.`;
      await onRefresh(result); setEditor(blank()); setMessage(result); setTimeout(() => newButton.current?.focus(), 0);
    } catch (failure) { setError(errorMessage(failure)); setTimeout(() => alert.current?.focus(), 0); }
    finally { pending.current = false; setBusy(false); }
  }
  async function toggle(row: typeof rows[number], event: MouseEvent<HTMLButtonElement>) {
    if (pending.current || event.detail > 1) return; pending.current = true; setBusy(true); setError('');
    try { await repository.setRegistryActive(kind, row.id, !row.active); const result = `${row.name}: cadastro ${row.active ? 'inativado' : 'ativado'}.`; await onRefresh(result); setMessage(result); }
    catch (failure) { setError(errorMessage(failure)); setTimeout(() => alert.current?.focus(), 0); }
    finally { pending.current = false; setBusy(false); }
  }
  return <div className="management-page"><PageHeading title={label.title} text={label.text} action={<button ref={newButton} className="mg-button mg-primary" onClick={() => { if (editor.open) focusField(kind === 'vehicles' ? 'registry-plate' : 'registry-name'); else open(); }}>Novo {label.singular}</button>} /><div ref={alert} tabIndex={-1}><Feedback error={error} message={message} /></div>
    {editor.open && <form className="mg-panel mg-editor" ref={form} onSubmit={save} noValidate><h2>{editor.id ? 'Editar' : 'Novo'} {label.singular}</h2><div className="mg-form-grid">
      {kind === 'vehicles' ? <><div className="mg-field"><label htmlFor="registry-plate">Placa do veículo</label><input id="registry-plate" value={editor.plate} onChange={(e) => update('plate', e.target.value)} maxLength={12} autoComplete="off" /></div><div className="mg-field"><label htmlFor="registry-model">Modelo do veículo</label><input id="registry-model" value={editor.model} onChange={(e) => update('model', e.target.value)} maxLength={80} /></div><div className="mg-field"><label htmlFor="registry-customer">Cliente do veículo</label><select id="registry-customer" value={editor.customerId} onChange={(e) => update('customerId', e.target.value)}><option value="">Sem cliente vinculado</option>{snapshot.management.customers.filter((c) => c.active || c.id === editor.customerId).map((c) => <option key={c.id} value={c.id}>{c.name}{!c.active ? ' (inativo)' : ''}</option>)}</select></div></> : <><div className="mg-field"><label htmlFor="registry-name">Nome do {label.singular}</label><input id="registry-name" value={editor.name} onChange={(e) => update('name', e.target.value)} maxLength={80} autoComplete="off" /></div>{kind === 'services' ? <div className="mg-field"><label htmlFor="registry-price">Preço do serviço</label><input id="registry-price" inputMode="decimal" value={editor.price} onChange={(e) => update('price', e.target.value)} aria-describedby="registry-price-help" /><span id="registry-price-help" className="mg-hint">Em reais. Ex.: 45,90. Máximo R$ 999.999,99.</span></div> : <div className="mg-field"><label htmlFor="registry-phone">Telefone do {label.singular}</label><input id="registry-phone" type="tel" value={editor.phone} onChange={(e) => update('phone', e.target.value)} maxLength={30} /><span className="mg-hint">Opcional.</span></div>}</>}
    </div>{kind === 'services' && <p className="mg-hint">A alteração vale para novas lavagens. Atendimentos existentes mantêm o valor contratado.</p>}<div className="mg-actions"><button className="mg-button mg-primary" disabled={busy} type="submit">{busy ? 'Salvando…' : `Salvar ${label.singular}`}</button><button type="button" className="mg-button mg-secondary" disabled={busy} onClick={() => { setEditor(blank()); setError(''); newButton.current?.focus(); }}>Descartar edição</button></div><p className="mg-hint">Rascunho preservado nesta sessão ao mudar de área.</p></form>}
    <section className="mg-panel"><div className="mg-list-heading"><h2>{label.title} da sessão <span className="mg-count">{rows.length}</span></h2><div className="mg-field mg-search"><label htmlFor="registry-search">Buscar {label.plural}</label><input id="registry-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={kind === 'vehicles' ? 'Placa, modelo ou cliente' : 'Nome ou contato'} /></div></div>{kind === 'services' && snapshot.services === null ? <div><p role="alert" className="mg-error">Catálogo indisponível. Tente carregar novamente.</p><button className="mg-button mg-secondary" onClick={() => onRefresh()}>Tentar novamente</button></div> : filtered.length ? <div className="mg-table-scroll"><table className="mg-table"><thead><tr><th>{kind === 'vehicles' ? 'Veículo' : 'Nome'}</th><th>{kind === 'services' ? 'Preço' : kind === 'vehicles' ? 'Cliente' : 'Contato'}</th><th>Situação</th><th>Ações</th></tr></thead><tbody>{filtered.map((row) => <tr key={row.id}><td data-label={kind === 'vehicles' ? 'Veículo' : 'Nome'}><strong>{row.name}</strong>{kind === 'vehicles' && <span className="mg-subtext">{row.secondary}</span>}</td><td data-label={kind === 'services' ? 'Preço' : kind === 'vehicles' ? 'Cliente' : 'Contato'}>{kind === 'vehicles' ? snapshot.management.customers.find((c) => c.id === row.customerId)?.name ?? 'Sem vínculo' : row.secondary}</td><td data-label="Situação"><span className={`mg-badge ${row.active ? 'is-active' : ''}`}>{row.active ? 'Ativo' : 'Inativo'}</span></td><td data-label="Ações"><div className="mg-actions"><button className="mg-button mg-quiet" disabled={busy} aria-label={`Editar ${label.singular} ${row.name}`} onClick={() => { if (editor.open) { setMessage('Conclua ou descarte a edição atual antes de abrir um cadastro.'); focusField(kind === 'vehicles' ? 'registry-plate' : 'registry-name'); return; } open(row); }}>Editar</button><button key={`${row.id}-${row.active ? 'deactivate' : 'activate'}`} className="mg-button mg-quiet" disabled={busy} aria-label={`${row.active ? 'Inativar' : 'Ativar'} ${label.singular} ${row.name}`} onKeyDown={(event) => { if (event.repeat) event.preventDefault(); }} onClick={(event) => toggle(row, event)}>{row.active ? 'Inativar' : 'Ativar'}</button></div></td></tr>)}</tbody></table></div> : <Empty>{rows.length ? 'Nenhum resultado para esta busca. Tente outro termo.' : `Nenhum ${label.singular} cadastrado. Use o botão Novo ${label.singular} para começar.`}</Empty>}</section>
  </div>;
}
