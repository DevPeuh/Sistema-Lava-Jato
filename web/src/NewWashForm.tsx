import { ArrowLeft, ArrowRight, Check, ClipboardCheck } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { money, normalizePlate, validateDraft } from './model';
import type { Draft, FormErrors, Service, Wash, WashRepository } from './types';
import type { Customer, Vehicle } from './management-types';

const STEPS = ['Veículo e cliente', 'Serviços', 'Checklist e revisão'];

export interface NewWashSession {
  draft: Draft;
  step: number;
  submissionKey: string;
}

export function createNewWashSession(): NewWashSession {
  return {
    draft: { plate: '', model: '', client: '', serviceIds: [], damageChoice: '', damageDescription: '' },
    step: 0,
    submissionKey: crypto.randomUUID(),
  };
}

export function NewWashForm({ services: catalog, customers = [], vehicles = [], repository, session, onSessionChange, onCreated, onBack }: { services: Service[] | null; customers?: Customer[]; vehicles?: Vehicle[]; repository: WashRepository; session: NewWashSession; onSessionChange(session: NewWashSession): void; onCreated(order: Wash): void; onBack(): void }) {
  const services = useMemo(() => catalog?.filter(service => service.active !== false) ?? null, [catalog]);
  const { draft, step, submissionKey: key } = session;
  const setDraft = (nextDraft: Draft) => onSessionChange({ ...session, draft: nextDraft });
  const setStep = (nextStep: number) => onSessionChange({ ...session, step: nextStep });
  const [errors, setErrors] = useState<FormErrors>({});
  const [failure, setFailure] = useState('');
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  useEffect(() => {
    const vehicle = vehicles.find(item => item.id === draft.vehicleId && item.active);
    const ownerChanged = Boolean(vehicle?.customerId && vehicle.customerId !== draft.customerId);
    const customerId = ownerChanged ? vehicle?.customerId : draft.customerId;
    const customer = customers.find(item => item.id === customerId && item.active);
    const next = { ...draft, ...(vehicle ? { plate: vehicle.plate, model: vehicle.model } : {}), ...(customer ? { customerId: customer.id, client: customer.name } : {}) };
    if (next.plate !== draft.plate || next.model !== draft.model || next.client !== draft.client || next.customerId !== draft.customerId) {
      onSessionChange({ ...session, draft: next, step: 0 });
      setFailure('O cadastro vinculado foi atualizado. Confira os dados e avance novamente antes de confirmar.');
      setErrors({});
    }
  }, [customers, vehicles, draft, session, onSessionChange]);
  useEffect(() => {
    const first = Object.keys(errors)[0];
    if (first) document.getElementById(first === 'serviceIds' ? `service-${services?.[0]?.id}` : first === 'damageChoice' ? 'damage-none' : first)?.focus();
  }, [errors, services]);
  function field(name: 'plate' | 'model' | 'client', label: string, maxLength: number, hint?: string) {
    return <div className="field"><label htmlFor={name}>{label}</label><input id={name} value={draft[name]} maxLength={maxLength} autoComplete="off" aria-invalid={Boolean(errors[name])} aria-describedby={errors[name] ? `${name}-error` : hint ? `${name}-hint` : undefined} onChange={(event) => setDraft({ ...draft, [name]: event.target.value, ...(name === 'client' ? { customerId: undefined, vehicleId: undefined } : { vehicleId: undefined }) })} />{hint && <p className="field-hint" id={`${name}-hint`}>{hint}</p>}{errors[name] && <p className="field-error" id={`${name}-error`}>{errors[name]}</p>}</div>;
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    const all = validateDraft(draft, services);
    if (draft.customerId && !customers.some(customer => customer.id === draft.customerId && customer.active)) all.client = 'O cliente foi inativado. Selecione outro cadastro ou informe o nome novamente.';
    if (draft.vehicleId && !vehicles.some(vehicle => vehicle.id === draft.vehicleId && vehicle.active)) all.plate = 'O veículo foi inativado. Selecione outro cadastro ou informe a placa novamente.';
    const linkedVehicle = vehicles.find(vehicle => vehicle.id === draft.vehicleId);
    if (linkedVehicle?.customerId && !customers.some(customer => customer.id === linkedVehicle.customerId && customer.active)) all.plate = 'O cliente deste veículo está inativo. Reative o cliente ou altere o vínculo em Veículos.';
    if (step === 2 && Object.keys(all).length) {
      const nextStep = all.plate || all.model || all.client ? 0 : all.serviceIds ? 1 : 2;
      onSessionChange({ ...session, step: nextStep }); setErrors(all); return;
    }
    const names: (keyof Draft)[] = step === 0 ? ['plate', 'model', 'client'] : step === 1 ? ['serviceIds'] : ['damageChoice', 'damageDescription'];
    const relevant = Object.fromEntries(Object.entries(all).filter(([name]) => names.includes(name as keyof Draft))) as FormErrors;
    setErrors(relevant);
    if (Object.keys(relevant).length) return;
    if (step < 2) { setStep(step + 1); return; }
    submitting.current = true; setSaving(true); setFailure('');
    try { onCreated(await repository.create(draft, key)); }
    catch { setFailure('Não foi possível salvar. Seus dados foram mantidos; tente novamente.'); }
    finally { submitting.current = false; setSaving(false); }
  }
  const selected = services?.filter((service) => draft.serviceIds.includes(service.id)) ?? [];
  return <>
    <div className="page-heading"><div><p className="eyebrow">ABERTURA DE ATENDIMENTO</p><h1 tabIndex={-1}>Nova lavagem</h1><p>Registre o veículo e combine os cuidados.</p></div><button className="text-button" onClick={onBack}><ArrowLeft size={18} aria-hidden="true" />Voltar ao pátio</button></div>
    {!services ? <div className="notice error"><h2>A abertura de lavagens está temporariamente indisponível.</h2><p>O catálogo de serviços não pôde ser carregado. Consulte as lavagens existentes no pátio.</p></div> : <div className="form-layout"><div className="form-panel">
      <ol className="stepper" aria-label="Etapas da nova lavagem">{STEPS.map((name, index) => <li key={name} aria-current={index === step ? 'step' : undefined} className={index <= step ? 'active' : ''}><span className="step-number">{index < step ? <Check size={16} aria-hidden="true" /> : index + 1}</span><span>{name}</span></li>)}</ol>
      <form onSubmit={submit} noValidate aria-busy={saving}>
        <h2>{STEPS[step]}</h2><p className="form-intro">{['Placa e modelo são obrigatórios. Use somente dados fictícios.', 'Escolha os serviços desta lavagem. Os preços são de demonstração.', 'Confira os dados e registre a condição aparente do veículo.'][step]}</p>
        {step === 0 && <div className="form-fields"><div className="field"><label htmlFor="registered-customer">Cliente cadastrado</label><select id="registered-customer" value={draft.customerId ?? ''} onChange={event => { const customer = customers.find(item => item.id === event.target.value); setDraft({ ...draft, customerId: customer?.id, client: customer?.name ?? '', vehicleId: undefined }); }}><option value="">Atendimento sem vínculo de cliente</option>{customers.filter(customer => customer.active).map(customer => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select></div><div className="field"><label htmlFor="registered-vehicle">Veículo cadastrado</label><select id="registered-vehicle" value={draft.vehicleId ?? ''} onChange={event => { const vehicle = vehicles.find(item => item.id === event.target.value); const owner = customers.find(item => item.id === vehicle?.customerId && item.active); setDraft(vehicle ? { ...draft, vehicleId: vehicle.id, plate: vehicle.plate, model: vehicle.model, customerId: owner?.id, client: owner?.name ?? draft.client } : { ...draft, vehicleId: undefined }); }}><option value="">Informar veículo abaixo</option>{vehicles.filter(vehicle => vehicle.active && (!vehicle.customerId || customers.some(customer => customer.id === vehicle.customerId && customer.active)) && (!draft.customerId || !vehicle.customerId || vehicle.customerId === draft.customerId)).map(vehicle => <option key={vehicle.id} value={vehicle.id}>{vehicle.plate} · {vehicle.model}</option>)}</select><p className="field-hint">Use um cadastro ou preencha os dados abaixo.</p>{vehicles.some(vehicle => vehicle.active && vehicle.customerId && !customers.some(customer => customer.id === vehicle.customerId && customer.active)) && <p className="field-hint">Veículos de clientes inativos ficam indisponíveis: reative o cliente ou altere o vínculo em Veículos.</p>}</div>{field('plate', 'Placa', 10, 'Placa antiga ou Mercosul. Ex.: ABC1D23.')}{field('model', 'Modelo', 80, 'Ex.: Onix · branco')}{field('client', 'Nome do cliente (opcional)', 80)}</div>}
        {step === 1 && <fieldset className="service-options" aria-describedby={errors.serviceIds ? 'serviceIds-error' : undefined}><legend className="sr-only">Serviços disponíveis</legend>{services.map((service) => <label className={`service-option ${draft.serviceIds.includes(service.id) ? 'selected' : ''}`} key={service.id}><input id={`service-${service.id}`} type="checkbox" checked={draft.serviceIds.includes(service.id)} onChange={(event) => setDraft({ ...draft, serviceIds: event.target.checked ? [...draft.serviceIds, service.id] : draft.serviceIds.filter((id) => id !== service.id) })} /><span>{service.name}</span><strong>{money(service.priceCents)}</strong></label>)}{errors.serviceIds && <p className="field-error" id="serviceIds-error">{errors.serviceIds}</p>}</fieldset>}
        {step === 2 && <><fieldset className="damage-checklist" aria-describedby={errors.damageChoice ? 'damageChoice-error' : undefined}><legend>Condição aparente do veículo</legend><label className="radio-option"><input id="damage-none" type="radio" name="damageChoice" checked={draft.damageChoice === 'none'} onChange={() => setDraft({ ...draft, damageChoice: 'none' })} />Sem avarias aparentes</label><label className="radio-option"><input id="damage-described" type="radio" name="damageChoice" checked={draft.damageChoice === 'described'} onChange={() => setDraft({ ...draft, damageChoice: 'described' })} />Registrar avarias</label>{errors.damageChoice && <p className="field-error" id="damageChoice-error">{errors.damageChoice}</p>}</fieldset>
          {draft.damageChoice === 'described' && <div className="field"><label htmlFor="damageDescription">Descrição das avarias</label><textarea id="damageDescription" rows={4} maxLength={500} value={draft.damageDescription} aria-invalid={Boolean(errors.damageDescription)} aria-describedby={errors.damageDescription ? 'damageDescription-error' : 'damage-hint'} onChange={(event) => setDraft({ ...draft, damageDescription: event.target.value })} /><p className="field-hint" id="damage-hint">Descreva local e condição, sem fotos ou dados pessoais. Até 500 caracteres.</p>{errors.damageDescription && <p className="field-error" id="damageDescription-error">{errors.damageDescription}</p>}</div>}
          <section className="review" aria-label="Revisão da lavagem"><h3>Confira antes de abrir</h3><dl><div><dt>Placa</dt><dd className="plate small">{normalizePlate(draft.plate)}</dd></div><div><dt>Modelo</dt><dd>{draft.model}</dd></div><div><dt>Cliente</dt><dd>{draft.client || 'Não informado'}</dd></div><div><dt>Serviços</dt><dd>{selected.map((service) => service.name).join(', ')}</dd></div></dl></section>
        </>}
        {failure && <div className="notice error" role="alert">{failure}</div>}
        <div className="form-footer">{step > 0 && <button type="button" className="secondary" disabled={saving} onClick={() => { setStep(step - 1); setErrors({}); setFailure(''); }}><ArrowLeft size={18} aria-hidden="true" />Voltar</button>}<button type="submit" className="primary" disabled={saving}>{saving ? 'Salvando…' : step === 2 ? 'Confirmar lavagem' : 'Continuar'}{step < 2 && <ArrowRight size={18} aria-hidden="true" />}</button></div>
      </form>
    </div><aside className="form-summary"><ClipboardCheck size={24} aria-hidden="true" /><h2>Resumo da lavagem</h2><p className="summary-plate">{draft.plate ? normalizePlate(draft.plate) : 'Veículo a informar'}</p><p>{draft.model || 'Preencha os dados para começar.'}</p><div className="summary-services">{selected.length ? selected.map((service) => <div key={service.id}><span>{service.name}</span><strong>{money(service.priceCents)}</strong></div>) : <p>Nenhum serviço selecionado.</p>}</div><div className="summary-total"><span>Valor dos serviços</span><strong>{money(selected.reduce((total, service) => total + service.priceCents, 0))}</strong></div><p className="field-hint">Valores fictícios. A abertura não registra recebimento.</p></aside></div>}
  </>;
}
