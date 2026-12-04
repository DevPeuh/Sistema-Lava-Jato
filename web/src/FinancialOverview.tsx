import { defaultDateRange, selectFinancialData } from './finance';
import { money } from './model';
import type { Snapshot } from './types';
import { FinancialCards } from './management-ui';

export function FinancialOverview({ snapshot }: { snapshot: Snapshot }) {
  const data = selectFinancialData(snapshot, defaultDateRange());
  return <section className="management-page mg-overview"><h2>Financeiro de hoje</h2><p className="mg-hint">Dados dos mesmos atendimentos, recebimentos e despesas desta sessão.</p><FinancialCards {...data} /><p className="mg-balance-line">Despesas válidas: <strong>{money(data.expenseCents)}</strong><span>Saldo de caixa: <strong>{money(data.balanceCents)}</strong></span></p><p className="mg-hint">Saldo de caixa é recebido menos despesas pagas no período; não representa lucro.</p></section>;
}
