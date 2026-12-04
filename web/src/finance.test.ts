import { describe, expect, it } from 'vitest';
import { csvDocument, dateKey, defaultDateRange, inDateRange, parseMoneyToCents, selectFinancialData, validDateRange } from './finance';
import { createDemoRepository } from './demo-repository';

describe('datas de calendário no fuso America/Maceio', () => {
  it('usa a data local mesmo no limite UTC e o dia da demonstração por padrão', () => {
    const instant = Date.parse('2026-10-27T02:59:59Z');
    expect(dateKey(instant)).toBe('2026-10-26');
    expect(defaultDateRange(instant)).toEqual({ from: '2026-10-26', to: '2026-10-26' });
    expect(dateKey(Number.NaN)).toBe('');
    expect(defaultDateRange().from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it('rejeita dias inexistentes, formatos diferentes e período invertido', () => {
    for (const range of [{ from: '2026-02-29', to: '2026-03-01' }, { from: '2026-10-27', to: '2026-10-26' }, { from: '26/10/2026', to: '2026-10-26' }, { from: '2026-04-31', to: '2026-05-01' }, { from: '0000-01-01', to: '2026-10-26' }]) expect(validDateRange(range)).toBe(false);
    expect(validDateRange({ from: '2024-02-29', to: '2024-02-29' })).toBe(true);
  });
  it('inclui as duas extremidades por calendário, sem deslocar despesas', () => {
    const range = { from: '2026-10-26', to: '2026-10-26' };
    expect(inDateRange(Date.parse('2026-10-26T03:00:00Z'), range)).toBe(true);
    expect(inDateRange(Date.parse('2026-10-27T02:59:59.999Z'), range)).toBe(true);
    expect(inDateRange(Date.parse('2026-10-27T03:00:00Z'), range)).toBe(false);
    expect(inDateRange('2026-10-26', range)).toBe(true);
    expect(inDateRange('2026-02-30', range)).toBe(false);
    expect(inDateRange(Number.NaN, range)).toBe(false);
    expect(inDateRange(0, { from: '', to: '' })).toBe(false);
  });
});

describe('valores monetários em centavos', () => {
  it.each([['1', 100], ['0,01', 1], ['12,30', 1230], ['12.30', 1230], ['1.234,56', 123456], ['999.999,99', 99999999], [' 45,00 ', 4500]])('converte %s textualmente', (text, cents) => expect(parseMoneyToCents(text)).toBe(cents));
  it.each(['', '0', '0,00', '-1', '+1', '1e3', 'Infinity', 'NaN', '1,999', '1.234', '1,234.56', '1 00', 'R$ 1,00', '1.000.000,00', '1000000', '12,', '.50'])('rejeita valor inválido %s', (text) => expect(parseMoneyToCents(text)).toBeNull());
});

describe('seletor financeiro e exportação CSV', () => {
  it('deriva faturado, recebido, despesas válidas e pendente do histórico completo', async () => {
    const now = Date.parse('2026-10-26T15:00:00-03:00');
    const repository = createDemoRepository({ clock: { now: () => now } });
    const snapshot = await repository.load();
    const range = defaultDateRange(now);
    const financial = selectFinancialData(snapshot, range);
    expect(financial.completed).toHaveLength(2);
    expect(financial.payments).toHaveLength(1);
    expect(financial.billedCents).toBe(19500);
    expect(financial.receivedCents).toBe(7500);
    expect(financial.expenseCents).toBeGreaterThan(0);
    expect(financial.balanceCents).toBe(financial.receivedCents - financial.expenseCents);
    expect(financial.outstandingCents).toBe(12000);
    const existing = snapshot.management.expenses[0];
    await repository.cancelExpense(existing.id, 'Lançamento fictício duplicado');
    const updated = selectFinancialData(await repository.load(), range);
    expect(updated.expenses.find((expense) => expense.id === existing.id)?.status).toBe('cancelled');
    expect(updated.expenseCents).toBe(0);
    const laterPayment = { ...snapshot.management.payments[0], washId: 'DEMO-009', id: 'outside', receivedAt: now + 86_400_000, amountCents: 12000 };
    snapshot.management.payments.push(laterPayment);
    expect(selectFinancialData(snapshot, range).outstandingCents).toBe(0);
    expect(selectFinancialData(snapshot, { from: '2026-10-27', to: '2026-10-27' }).completed).toHaveLength(0);
    expect(() => selectFinancialData(snapshot, { from: '', to: '' })).toThrow(/período/i);
  });
  it('produz arquivo BOM, escapa aspas e quebras, e neutraliza fórmulas em todo campo textual', () => {
    expect(csvDocument(['Nome', '=SUM(1)'], [['Ana, "Silva"\nDemo', 123], [' =1+1', '+cmd'], ['-cmd', '@cmd'], ['\t=1', '\r=2']])).toBe('\uFEFFNome,"\'=SUM(1)"\r\n"Ana, ""Silva""\nDemo",123\r\n"\' =1+1","\'+cmd"\r\n"\'-cmd","\'@cmd"\r\n"\'\t=1","\'\r=2"');
    expect(csvDocument([], [])).toBe('\uFEFF');
  });
});
