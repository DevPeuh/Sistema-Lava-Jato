import type { Draft, FormErrors, Profile, Service, Wash, View } from './types';

export const STATUS_LABELS = { waiting: 'Aguardando', washing: 'Em lavagem', ready: 'Prontos' } as const;
export const STATUS_KEYS = ['waiting', 'washing', 'ready'] as const;
export const money = (cents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
export const normalizePlate = (plate: string) => plate.replace(/[\s-]/g, '').toUpperCase();
const cleanText = (text: string, limit: number) => text.trim().length > 0 && text.length <= limit && !/[\p{Cc}\p{Cf}]/u.test(text);

export function validateDraft(draft: Draft, services: Service[] | null): FormErrors {
  const errors: FormErrors = {};
  if (!/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(normalizePlate(draft.plate))) errors.plate = 'Informe uma placa válida. Ex.: ABC1D23 ou ABC1234.';
  if (!cleanText(draft.model, 80)) errors.model = 'Informe o modelo com até 80 caracteres, sem controles.';
  if (draft.client && !cleanText(draft.client, 80)) errors.client = 'Use até 80 caracteres no nome, sem controles.';
  if (!services || draft.serviceIds.length === 0 || draft.serviceIds.some((id) => !services.some((service) => service.id === id && service.active !== false))
    || new Set(draft.serviceIds).size !== draft.serviceIds.length) errors.serviceIds = 'Selecione ao menos um serviço disponível.';
  if (draft.damageChoice !== 'none' && draft.damageChoice !== 'described') errors.damageChoice = 'Escolha uma opção para o checklist.';
  if (draft.damageChoice === 'described' && !cleanText(draft.damageDescription, 500)) errors.damageDescription = 'Descreva as avarias com até 500 caracteres, sem controles.';
  return errors;
}

export function durationMinutes(order: { startedAt?: number; completedAt?: number }): number | null {
  if (order.startedAt === undefined || order.completedAt === undefined) return null;
  return Math.max(0, Math.floor((order.completedAt - order.startedAt) / 60_000));
}

export function summarize(orders: Wash[]) {
  const counts = { waiting: 0, washing: 0, ready: 0 };
  const durations: number[] = [];
  for (const order of orders) {
    counts[order.status] += 1;
    const minutes = durationMinutes(order);
    if (order.status === 'ready' && minutes !== null) durations.push(minutes);
  }
  return { ...counts, averageMinutes: durations.length ? Math.round(durations.reduce((sum, item) => sum + item, 0) / durations.length) : null };
}

export function permittedViews(profile: Profile): View[] {
  if (profile === 'admin') return ['patio', 'new', 'dashboard', 'detail', 'revenue', 'finance', 'reports', 'customers', 'vehicles', 'workers', 'services', 'users'];
  if (profile === 'caixa') return ['patio', 'new', 'customers', 'vehicles'];
  return ['patio'];
}

export const minuteLabel = (minutes: number) => minutes === 0 ? 'Menos de 1 min' : `${minutes} min`;
