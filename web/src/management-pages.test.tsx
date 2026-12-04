import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { createDemoRepository } from './demo-repository';
import { CatalogPage } from './CatalogPage';
import { FinancePage } from './FinancePage';
import { PaymentPanel } from './PaymentPanel';
import { ReportsPage } from './ReportsPage';
import { RevenuePage } from './RevenuePage';
import type { Snapshot, Wash, WashRepository } from './types';

const now = new Date('2026-10-26T15:00:00Z').getTime();
const order: Wash = { id: 'wash-1', plate: 'TST1A23', model: 'Hatch', client: 'Ana', services: [{ id: 'simple', name: 'Simples', priceCents: 4500 }], damageChoice: 'none', damageDescription: '', status: 'ready', openedAt: now - 7200000, startedAt: now - 3600000, completedAt: now, washerId: 'worker-1' };
function fixture() {
  const snapshot: Snapshot = { orders: [{ ...order }], services: [{ id: 'simple', name: 'Simples', priceCents: 4500, active: true }], workers: [{ id: 'worker-1', name: 'João', active: true }], permissionDenied: false, management: { customers: [{ id: 'customer-1', name: 'Ana', phone: '82999990000', active: true }], vehicles: [{ id: 'vehicle-1', plate: 'TST1A23', model: 'Hatch', customerId: 'customer-1', active: true }], payments: [], expenses: [], events: [] } };
  const repository = { load: vi.fn(async () => snapshot), create: vi.fn(), start: vi.fn(), complete: vi.fn(), saveCustomer: vi.fn(async (input) => ({ ...input, id: 'new', active: true })), saveVehicle: vi.fn(async (input) => ({ ...input, id: 'new', active: true })), saveWorker: vi.fn(async (input) => ({ ...input, id: 'new', active: true })), saveService: vi.fn(async (input) => ({ ...input, id: 'new', active: true })), setRegistryActive: vi.fn(async () => {}), receivePayment: vi.fn(async () => ({ id: 'payment-1', washId: order.id, method: 'pix', amountCents: 4500, receivedAt: now })), addExpense: vi.fn(async (input) => ({ ...input, id: 'expense-new', createdAt: now, status: 'active' })), cancelExpense: vi.fn(async () => {}) } as unknown as WashRepository;
  return { snapshot, repository, onRefresh: vi.fn(), onOpenWash: vi.fn() };
}

describe('cadastros funcionais', () => {
  it('um duplo clique inativa uma vez; reativar exige outra ação explícita', async () => {
    const repository = createDemoRepository({ scenario: 'empty' });
    const customer = await repository.saveCustomer({ name: 'Cliente do teste', phone: '' });
    const initialSnapshot = await repository.load();
    function ConnectedCatalog() {
      const [snapshot, setSnapshot] = useState(initialSnapshot);
      return <CatalogPage kind="customers" snapshot={snapshot} repository={repository} onOpenWash={() => {}} onRefresh={async () => { setSnapshot(await repository.load()); }} />;
    }
    const user = userEvent.setup(); render(<ConnectedCatalog />);
    await user.dblClick(screen.getByRole('button', { name: 'Inativar cliente Cliente do teste' }));
    let snapshot = await repository.load();
    expect(snapshot.management.customers.find((item) => item.id === customer.id)?.active).toBe(false);
    expect(snapshot.management.events.filter((event) => event.targetId === customer.id && event.action === 'registry.deactivated')).toHaveLength(1);
    expect(snapshot.management.events.filter((event) => event.targetId === customer.id && event.action === 'registry.activated')).toHaveLength(0);
    const activate = screen.getByRole('button', { name: 'Ativar cliente Cliente do teste' });
    fireEvent.click(activate, { detail: 2 });
    expect((await repository.load()).management.customers.find((item) => item.id === customer.id)?.active).toBe(false);
    expect(fireEvent.keyDown(activate, { key: 'Enter', repeat: true })).toBe(false);
    await user.click(activate);
    snapshot = await repository.load();
    expect(snapshot.management.customers.find((item) => item.id === customer.id)?.active).toBe(true);
    expect(snapshot.management.events.filter((event) => event.targetId === customer.id && event.action === 'registry.activated')).toHaveLength(1);
  });
  it('cadastra cliente, edita registro e altera situação', async () => {
    const props = fixture(); const user = userEvent.setup(); render(<CatalogPage {...props} kind="customers" />);
    await user.click(screen.getByRole('button', { name: 'Novo cliente' })); await user.type(screen.getByLabelText('Nome do cliente'), 'Beatriz'); await user.type(screen.getByLabelText('Telefone do cliente'), '82988880000'); await user.click(screen.getByRole('button', { name: 'Salvar cliente' }));
    expect(props.repository.saveCustomer).toHaveBeenCalledWith({ name: 'Beatriz', phone: '82988880000' });
    await user.click(screen.getByRole('button', { name: 'Editar cliente Ana' })); expect(screen.getByLabelText('Nome do cliente')).toHaveValue('Ana'); await user.clear(screen.getByLabelText('Nome do cliente')); await user.type(screen.getByLabelText('Nome do cliente'), 'Ana Maria'); await user.click(screen.getByRole('button', { name: 'Salvar cliente' }));
    expect(props.repository.saveCustomer).toHaveBeenLastCalledWith({ id: 'customer-1', name: 'Ana Maria', phone: '82999990000' }); await user.click(screen.getByRole('button', { name: 'Inativar cliente Ana' })); expect(props.repository.setRegistryActive).toHaveBeenCalledWith('customers', 'customer-1', false);
  });
  it('preserva rascunho em memória ao desmontar e voltar', async () => {
    const props = fixture(); const user = userEvent.setup(); const page = render(<CatalogPage {...props} kind="vehicles" />); await user.click(screen.getByRole('button', { name: 'Novo veículo' })); await user.type(screen.getByLabelText('Placa do veículo'), 'abc1d23'); await user.type(screen.getByLabelText('Modelo do veículo'), 'Meu modelo'); page.unmount(); render(<CatalogPage {...props} kind="vehicles" />);
    expect(screen.getByLabelText('Placa do veículo')).toHaveValue('abc1d23'); expect(screen.getByLabelText('Modelo do veículo')).toHaveValue('Meu modelo'); await user.selectOptions(screen.getByLabelText('Cliente do veículo'), 'customer-1'); await user.click(screen.getByRole('button', { name: 'Salvar veículo' })); expect(props.repository.saveVehicle).toHaveBeenCalledWith({ plate: 'abc1d23', model: 'Meu modelo', customerId: 'customer-1' });
  });
  it('valida preço e converte centavos exatos', async () => {
    const props = fixture(); const user = userEvent.setup(); render(<CatalogPage {...props} kind="services" />); await user.click(screen.getByRole('button', { name: 'Novo serviço' })); await user.type(screen.getByLabelText('Nome do serviço'), 'Cera'); await user.type(screen.getByLabelText('Preço do serviço'), '1e3'); await user.click(screen.getByRole('button', { name: 'Salvar serviço' })); expect(props.repository.saveService).not.toHaveBeenCalled(); expect(screen.getByLabelText('Preço do serviço')).toHaveFocus(); await user.clear(screen.getByLabelText('Preço do serviço')); await user.type(screen.getByLabelText('Preço do serviço'), '35,99'); await user.click(screen.getByRole('button', { name: 'Salvar serviço' })); expect(props.repository.saveService).toHaveBeenCalledWith({ name: 'Cera', priceCents: 3599 });
  });
  it('busca registros e mostra erro sem perder campos', async () => {
    const props = fixture(); vi.mocked(props.repository.saveWorker).mockRejectedValueOnce(new Error('Nome já existe.')); const user = userEvent.setup(); render(<CatalogPage {...props} kind="workers" />); await user.type(screen.getByLabelText('Buscar lavadores'), 'ninguém'); expect(screen.getByText(/Nenhum resultado/)).toBeVisible(); await user.click(screen.getByRole('button', { name: 'Novo lavador' })); await user.type(screen.getByLabelText('Nome do lavador'), 'João'); await user.click(screen.getByRole('button', { name: 'Salvar lavador' })); expect(await screen.findByRole('alert')).toHaveTextContent('Nome já existe.'); expect(screen.getByLabelText('Nome do lavador')).toHaveValue('João');
  });
});

describe('gestão financeira', () => {
  it('recebe valor integral uma vez mesmo com duplo clique', async () => {
    const props = fixture(); const user = userEvent.setup(); render(<PaymentPanel order={order} repository={props.repository} onRefresh={props.onRefresh} />); await user.selectOptions(screen.getByLabelText('Forma de pagamento'), 'pix'); await user.dblClick(screen.getByRole('button', { name: 'Confirmar recebimento' })); expect(props.repository.receivePayment).toHaveBeenCalledTimes(1); expect(props.repository.receivePayment).toHaveBeenCalledWith('wash-1', 'pix', expect.any(String)); expect(props.onRefresh).toHaveBeenCalled();
  });
  it('impede recebimento antes de concluir e mostra recebimento existente', () => {
    const props = fixture(); const page = render(<PaymentPanel order={{ ...order, status: 'washing' }} repository={props.repository} onRefresh={props.onRefresh} />); expect(screen.queryByRole('button', { name: 'Confirmar recebimento' })).not.toBeInTheDocument(); page.rerender(<PaymentPanel order={order} payment={{ id: 'p', washId: order.id, amountCents: 4500, method: 'pix', receivedAt: now }} repository={props.repository} onRefresh={props.onRefresh} />); expect(screen.getByText('Recebimento registrado')).toBeVisible(); expect(screen.getByText('Pix')).toBeVisible();
  });
  it('registra despesa em centavos e exige motivo do cancelamento', async () => {
    const props = fixture(); props.snapshot.management.expenses = [{ id: 'expense-1', description: 'Sabão', category: 'insumos', amountCents: 1200, paidDate: '2026-10-26', createdAt: now, status: 'active' }]; const user = userEvent.setup(); const page = render(<FinancePage {...props} />);
    fireEvent.change(screen.getByLabelText('Data inicial'), { target: { value: '2026-10-26' } }); fireEvent.change(screen.getByLabelText('Data final'), { target: { value: '2026-10-26' } }); await user.click(screen.getByRole('button', { name: 'Aplicar período' })); await user.type(screen.getByLabelText('Descrição da despesa'), 'Pano'); await user.type(screen.getByLabelText('Valor da despesa'), '15,90'); fireEvent.change(screen.getByLabelText('Data da despesa'), { target: { value: '2026-10-26' } }); await user.click(screen.getByRole('button', { name: 'Registrar despesa' })); expect(props.repository.addExpense).toHaveBeenCalledWith({ description: 'Pano', category: 'insumos', amountCents: 1590, paidDate: '2026-10-26' }, expect.any(String));
    await user.click(screen.getByRole('button', { name: 'Cancelar despesa Sabão' })); await user.click(screen.getByRole('button', { name: 'Confirmar cancelamento' })); expect(props.repository.cancelExpense).not.toHaveBeenCalled(); expect(screen.getByLabelText('Motivo do cancelamento')).toHaveFocus(); await user.type(screen.getByLabelText('Motivo do cancelamento'), 'Lançamento duplicado'); await user.click(screen.getByRole('button', { name: 'Confirmar cancelamento' })); expect(props.repository.cancelExpense).toHaveBeenCalledWith('expense-1', 'Lançamento duplicado');
    props.snapshot.management.expenses[0] = { ...props.snapshot.management.expenses[0], status: 'cancelled', cancellationReason: 'Lançamento duplicado' }; page.rerender(<FinancePage {...props} />);
    expect(screen.getByText('Cancelada')).toBeVisible(); expect(screen.getByText('Motivo: Lançamento duplicado')).toBeVisible(); expect(screen.queryByRole('button', { name: 'Cancelar despesa Sabão' })).not.toBeInTheDocument();
  });
  it('valida período e distingue faturado de recebido', async () => {
    const props = fixture(); const user = userEvent.setup(); render(<RevenuePage {...props} />); fireEvent.change(screen.getByLabelText('Data inicial'), { target: { value: '2026-10-27' } }); fireEvent.change(screen.getByLabelText('Data final'), { target: { value: '2026-10-26' } }); await user.click(screen.getByRole('button', { name: 'Aplicar período' })); expect(screen.getByRole('alert')).toHaveTextContent(/período|datas/i); expect(screen.getByLabelText('Data inicial')).toHaveFocus(); fireEvent.change(screen.getByLabelText('Data inicial'), { target: { value: '2026-10-26' } }); await user.click(screen.getByRole('button', { name: 'Aplicar período' })); expect(within(screen.getByLabelText('Faturamento do período')).getByText(/45,00/)).toBeVisible(); expect(within(screen.getByLabelText('Recebido no período')).getByText(/0,00/)).toBeVisible(); expect(within(screen.getByLabelText('A receber do período')).getByText(/45,00/)).toBeVisible();
  });
  it('exporta conteúdo filtrado em Blob CSV protegendo fórmulas', async () => {
    const props = fixture(); props.snapshot.orders[0].client = '=IMPORT("x")'; props.snapshot.orders.push({ ...order, id: 'old', plate: 'OLD1A23', openedAt: new Date('2026-10-25T15:00:00Z').getTime() });
    const user = userEvent.setup(); const createObjectURL = vi.fn<(blob: Blob) => string>(() => 'blob:test'); Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL }); Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() }); const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {}); render(<ReportsPage {...props} />);
    fireEvent.change(screen.getByLabelText('Data inicial'), { target: { value: '2026-10-26' } }); fireEvent.change(screen.getByLabelText('Data final'), { target: { value: '2026-10-26' } }); await user.click(screen.getByRole('button', { name: 'Aplicar período' })); await user.click(screen.getByRole('button', { name: 'Exportar CSV' }));
    expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob)); expect(click).toHaveBeenCalled(); expect(screen.getByRole('status')).toHaveTextContent(/CSV/);
    const csv = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsText(createObjectURL.mock.calls[0][0]); });
    expect(csv).toContain('TST1A23'); expect(csv).not.toContain('OLD1A23'); expect(csv).toContain("\"'=IMPORT(\"\"x\"\")\""); click.mockRestore();
  });
});
