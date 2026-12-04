import type { DateRange } from './management-types';
import type { Snapshot } from './types';

const calendar = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Maceio', year: 'numeric', month: '2-digit', day: '2-digit' });

function calendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return year > 0 && month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1];
}

export function dateKey(timestamp: number): string {
  if (!Number.isFinite(timestamp) || Number.isNaN(new Date(timestamp).getTime())) return '';
  const parts = calendar.formatToParts(timestamp);
  return ['year', 'month', 'day'].map((type) => parts.find((part) => part.type === type)!.value).join('-');
}

export function defaultDateRange(now = Date.now()): DateRange {
  const today = dateKey(now);
  return { from: today, to: today };
}

export function validDateRange(range: DateRange): boolean {
  return calendarDate(range.from) && calendarDate(range.to) && range.from <= range.to;
}

export function inDateRange(timestamp: number | string, range: DateRange): boolean {
  const day = typeof timestamp === 'string' ? timestamp : dateKey(timestamp);
  return validDateRange(range) && calendarDate(day) && day >= range.from && day <= range.to;
}

/** Positive amounts up to R$ 999.999,99. Fractions are parsed as text, never floats. */
export function parseMoneyToCents(text: string): number | null {
  const input = text.trim();
  if (!/^(?:\d+(?:[,.]\d{1,2})?|\d{1,3}(?:\.\d{3})+,\d{1,2})$/.test(input)) return null;
  const normalized = input.includes(',') ? input.replaceAll('.', '').replace(',', '.') : input;
  const [whole, fraction = ''] = normalized.split('.');
  if (whole.replace(/^0+/, '').length > 6) return null;
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents > 0 && cents <= 99_999_999 ? cents : null;
}

export function selectFinancialData(snapshot: Snapshot, range: DateRange) {
  if (!validDateRange(range)) throw new Error('Informe um período válido, com início anterior ou igual ao fim.');
  const completed = snapshot.orders.filter((order) => order.status === 'ready' && order.completedAt !== undefined && inDateRange(order.completedAt, range));
  const payments = snapshot.management.payments.filter((payment) => inDateRange(payment.receivedAt, range));
  const expenses = snapshot.management.expenses.filter((expense) => inDateRange(expense.paidDate, range));
  const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0);
  const washTotal = (order: Snapshot['orders'][number]) => total(order.services.map((service) => service.priceCents));
  const paidWashes = new Set(snapshot.management.payments.map((payment) => payment.washId));
  const billedCents = total(completed.map(washTotal));
  const receivedCents = total(payments.map((payment) => payment.amountCents));
  const expenseCents = total(expenses.filter((expense) => expense.status === 'active').map((expense) => expense.amountCents));
  const outstandingCents = total(completed.filter((order) => !paidWashes.has(order.id)).map(washTotal));
  return { completed, payments, expenses, billedCents, receivedCents, expenseCents, balanceCents: receivedCents - expenseCents, outstandingCents };
}

export function csvDocument(headers: readonly string[], rows: readonly (readonly (string | number)[])[]): string {
  const cell = (value: string | number) => {
    let text = String(value);
    const formula = typeof value === 'string' && /^[\s\uFEFF]*[=+\-@]/.test(text);
    if (formula) text = `'${text}`;
    return formula || /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  if (!headers.length && !rows.length) return '\uFEFF';
  return `\uFEFF${[headers, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')}`;
}
