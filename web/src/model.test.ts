import { describe, expect, it } from 'vitest';
import { normalizePlate, validateDraft, summarize, durationMinutes, permittedViews } from './model';

const services = [{ id: 'simple', name: 'Lavagem simples', priceCents: 4500 }];
const valid = { plate: 'abc-1234', model: 'Hatch fictício', client: '', serviceIds: ['simple'], damageChoice: 'none' as const, damageDescription: '' };

describe('regras da demonstração', () => {
  it('normaliza placas antigas e Mercosul e rejeita placa ou texto inválido', () => {
    expect(normalizePlate(' abc-1d23 ')).toBe('ABC1D23');
    expect(validateDraft(valid, services)).toEqual({});
    expect(validateDraft({ ...valid, plate: '123', model: '', client: 'a'.repeat(81) }, services)).toMatchObject({ plate: expect.any(String), model: expect.any(String), client: expect.any(String) });
    expect(validateDraft({ ...valid, model: 'carro\x1b' }, services).model).toBeTruthy();
  });
  it('exige catálogo, serviço conhecido e escolha explícita do checklist', () => {
    expect(validateDraft({ ...valid, serviceIds: [], damageChoice: '' }, services)).toMatchObject({ serviceIds: expect.any(String), damageChoice: expect.any(String) });
    expect(validateDraft({ ...valid, serviceIds: ['fake'] }, services).serviceIds).toBeTruthy();
    expect(validateDraft(valid, null).serviceIds).toBeTruthy();
    expect(validateDraft({ ...valid, damageChoice: 'described', damageDescription: '' }, services).damageDescription).toBeTruthy();
    expect(validateDraft({ ...valid, damageChoice: 'described', damageDescription: 'Risco fictício na porta' }, services)).toEqual({});
  });
  it('resume operação e duração sem misturar valores financeiros', () => {
    expect(durationMinutes({ startedAt: 1000, completedAt: 181000 })).toBe(3);
    expect(durationMinutes({})).toBeNull();
    expect(summarize([])).toEqual({ waiting: 0, washing: 0, ready: 0, averageMinutes: null });
    expect(summarize([{ status: 'waiting' }, { status: 'washing' }, { status: 'ready', startedAt: 0, completedAt: 120000 }] as never)).toEqual({ waiting: 1, washing: 1, ready: 1, averageMinutes: 2 });
    expect(permittedViews('lavador')).toEqual(['patio']);
    // A gestão e os cadastros são autorizados explicitamente, mantendo o acesso original da operação.
    expect(permittedViews('caixa')).toEqual(['patio', 'new', 'customers', 'vehicles']);
    expect(permittedViews('admin')).toEqual(['patio', 'new', 'dashboard', 'detail', 'revenue', 'finance', 'reports', 'customers', 'vehicles', 'workers', 'services', 'users']);
  });
});
