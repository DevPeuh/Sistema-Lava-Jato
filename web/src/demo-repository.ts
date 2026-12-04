import { dateKey, validDateRange } from './finance';
import { normalizePlate, validateDraft } from './model';
import type { AuditEvent, Customer, Expense, ManagementSnapshot, Payment, RegistryKind, Vehicle } from './management-types';
import type { Clock, Draft, Scenario, Service, Snapshot, Wash, WashRepository, Worker } from './types';

const SERVICES: Service[] = [
  { id: 'simple', name: 'Lavagem simples', priceCents: 4500, active: true },
  { id: 'complete', name: 'Lavagem completa', priceCents: 7500, active: true },
  { id: 'interior', name: 'Higienização interna', priceCents: 12000, active: true },
  { id: 'wax', name: 'Aplicação de cera', priceCents: 3000, active: true },
];
const WORKERS: Worker[] = [{ id: 'lucas', name: 'Lucas (demo)', active: true }, { id: 'mara', name: 'Mara (demo)', active: true }, { id: 'rui', name: 'Rui (demo)', active: true }];

function seed(now: number): Wash[] {
  const plates = ['ABC1D23', 'DEF4G56', 'GHI7J89', 'JKL2M34', 'NOP5Q67', 'RST8U90', 'VWX3Y45', 'XYZ6A78', 'BCD9E01'];
  const models = ['Onix · branco', 'HB20 · prata', 'Corolla · cinza', 'Argo · vermelho', 'Compass · preto', 'Polo · azul', 'Fit · prata', 'Creta · branco', 'Sandero · cinza'];
  return plates.map((plate, index) => ({
    id: `DEMO-${String(index + 1).padStart(3, '0')}`, plate, model: models[index], client: `Cliente fictício ${index + 1}`,
    customerId: `customer-demo-${index + 1}`, vehicleId: `vehicle-demo-${index + 1}`,
    services: [{ ...SERVICES[index % 3] }], damageChoice: index === 1 ? 'described' : 'none',
    damageDescription: index === 1 ? 'Risco fictício no para-choque traseiro.' : '',
    status: index < 4 ? 'waiting' : index < 7 ? 'washing' : 'ready',
    openedAt: now - (index + 1) * 600_000,
    ...(index >= 4 ? { startedAt: now - 1_800_000, washerId: WORKERS[index % 3].id, washerName: WORKERS[index % 3].name } : {}),
    ...(index >= 7 ? { completedAt: now - 300_000 } : {}),
  }));
}

export function scenarioFromSearch(search: string): Scenario {
  const scenario = new URLSearchParams(search).get('scenario');
  return ['empty', 'error', 'partial', 'loading', 'permission'].includes(scenario ?? '') ? scenario as Scenario : 'normal';
}

const cleanText = (value: string, limit: number, optional = false) => typeof value === 'string' && (optional || value.trim().length > 0) && value.length <= limit && !/[\p{Cc}\p{Cf}]/u.test(value);
const validMoney = (cents: number) => Number.isSafeInteger(cents) && cents > 0 && cents <= 99_999_999;
const validKey = (key: string) => cleanText(key, 200);

/** In-memory demo only: authorization in a production adapter belongs on the server. */
export function createDemoRepository({ scenario = 'normal', clock = { now: () => Date.now() } }: { scenario?: Scenario; clock?: Clock } = {}): WashRepository {
  const initialNow = clock.now();
  let orders = scenario === 'empty' || scenario === 'permission' ? [] : seed(initialNow);
  const services = scenario === 'partial' ? null : structuredClone(SERVICES);
  const workers = structuredClone(WORKERS);
  const management: ManagementSnapshot = {
    customers: orders.map((order) => ({ id: order.customerId!, name: order.client, phone: '', active: true })),
    vehicles: orders.map((order) => ({ id: order.vehicleId!, plate: order.plate, model: order.model, customerId: order.customerId, active: true })),
    payments: orders.length ? [{ id: 'payment-demo-1', washId: 'DEMO-008', amountCents: 7500, method: 'pix', receivedAt: initialNow - 120_000 }] : [],
    expenses: orders.length ? [{ id: 'expense-demo-1', description: 'Produtos de limpeza fictícios', category: 'insumos', amountCents: 2500, paidDate: dateKey(initialNow), createdAt: initialNow - 600_000, status: 'active' }] : [],
    events: [],
  };
  let firstRead = true;
  let sequence = orders.length;
  let registrySequence = 0;
  let paymentSequence = management.payments.length;
  let expenseSequence = management.expenses.length;
  const submissions = new Map<string, Wash>();
  const paymentOperations = new Map<string, { fingerprint: string; payment: Payment }>();
  const expenseOperations = new Map<string, { fingerprint: string; expense: Expense }>();
  const assertAccess = () => { if (scenario === 'permission') throw new Error('Acesso indisponível na demonstração.'); };
  const find = (id: string) => {
    assertAccess();
    const order = orders.find((item) => item.id === id);
    if (!order) throw new Error('Lavagem não encontrada.');
    return order;
  };
  const audit = (action: string, targetId: string, description: string) => {
    const event: AuditEvent = { id: `event-${management.events.length + 1}`, action, targetId, description, at: clock.now() };
    management.events.push(event);
  };
  const save = <T extends { id: string; active?: boolean }>(items: T[], id: string | undefined, fields: Omit<T, 'id' | 'active'>, prefix: string): T => {
    const existing = id ? items.find((item) => item.id === id) : undefined;
    if (id && !existing) throw new Error('Cadastro não encontrado.');
    if (existing) Object.assign(existing, fields);
    const entry = existing ?? { ...fields, id: `${prefix}-${++registrySequence}`, active: true } as T;
    if (!existing) items.push(entry);
    audit(existing ? 'registry.updated' : 'registry.created', entry.id, 'Cadastro demonstrativo salvo.');
    return structuredClone(entry);
  };
  return {
    async load(): Promise<Snapshot> {
      const first = firstRead;
      firstRead = false;
      if (scenario === 'loading' && first) await new Promise((resolve) => setTimeout(resolve, 1500));
      if (scenario === 'error' && first) throw new Error('Falha fictícia de leitura.');
      return structuredClone({ orders, services, workers, management, permissionDenied: scenario === 'permission' });
    },
    async create(draft: Draft, key: string) {
      assertAccess();
      if (Object.keys(validateDraft(draft, services)).length || !validKey(key)) throw new Error('Revise os dados da lavagem.');
      const repeated = submissions.get(key);
      if (repeated) return structuredClone(repeated);
      const vehicle = draft.vehicleId ? management.vehicles.find((entry) => entry.id === draft.vehicleId && entry.active) : undefined;
      if (draft.vehicleId && (!vehicle || vehicle.plate !== normalizePlate(draft.plate))) throw new Error('Selecione um veículo ativo e confira a placa.');
      if (vehicle?.customerId && draft.customerId && vehicle.customerId !== draft.customerId) throw new Error('O veículo pertence a outro cliente. Revise o vínculo.');
      const customerId = draft.customerId || vehicle?.customerId;
      const customer = customerId ? management.customers.find((entry) => entry.id === customerId && entry.active) : undefined;
      if (customerId && !customer) throw new Error('Selecione um cliente ativo.');
      const order: Wash = {
        id: `DEMO-${String(++sequence).padStart(3, '0')}`, plate: normalizePlate(draft.plate), model: vehicle?.model ?? draft.model.trim(), client: customer?.name ?? draft.client.trim(),
        ...(customer ? { customerId: customer.id } : {}), ...(vehicle ? { vehicleId: vehicle.id } : {}),
        services: services!.filter((service) => draft.serviceIds.includes(service.id)).map((service) => ({ ...service })),
        damageChoice: draft.damageChoice as 'none' | 'described', damageDescription: draft.damageChoice === 'described' ? draft.damageDescription.trim() : '',
        status: 'waiting', openedAt: clock.now(),
      };
      orders = [order, ...orders];
      submissions.set(key, order);
      return structuredClone(order);
    },
    async start(id: string, washerId: string) {
      const order = find(id);
      if (order.status !== 'waiting') throw new Error('Transição inválida: esta lavagem não está aguardando.');
      const worker = workers.find((entry) => entry.id === washerId && entry.active !== false);
      if (!worker) throw new Error('Selecione um lavador válido e ativo.');
      order.status = 'washing'; order.washerId = worker.id; order.washerName = worker.name; order.startedAt = clock.now();
      return structuredClone(order);
    },
    async complete(id: string) {
      const order = find(id);
      if (order.status !== 'washing' || !order.washerId || order.startedAt === undefined) throw new Error('Transição inválida: inicie a lavagem com responsável.');
      order.completedAt = Math.max(clock.now(), order.startedAt); order.status = 'ready';
      return structuredClone(order);
    },
    async saveCustomer(input) {
      assertAccess();
      if (!cleanText(input.name, 80) || !cleanText(input.phone, 40, true)) throw new Error('Informe nome válido e telefone opcional com até 40 caracteres.');
      return save<Customer>(management.customers, input.id, { name: input.name.trim(), phone: input.phone.trim() }, 'customer');
    },
    async saveVehicle(input) {
      assertAccess();
      const plate = normalizePlate(input.plate);
      if (!/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(plate) || !cleanText(input.model, 80)) throw new Error('Informe placa e modelo válidos.');
      if (management.vehicles.some((vehicle) => vehicle.plate === plate && vehicle.id !== input.id)) throw new Error('Esta placa já está cadastrada.');
      if (input.customerId && !management.customers.some((customer) => customer.id === input.customerId)) throw new Error('Cliente não encontrado.');
      return save<Vehicle>(management.vehicles, input.id, { plate, model: input.model.trim(), customerId: input.customerId || undefined }, 'vehicle');
    },
    async saveWorker(input) {
      assertAccess();
      if (!cleanText(input.name, 80) || (input.phone !== undefined && !cleanText(input.phone, 40, true))) throw new Error('Informe nome válido e telefone opcional com até 40 caracteres.');
      return save<Worker>(workers, input.id, { name: input.name.trim(), phone: input.phone?.trim() ?? '' }, 'worker');
    },
    async saveService(input) {
      assertAccess();
      if (!services) throw new Error('Catálogo indisponível.');
      if (!cleanText(input.name, 80) || !validMoney(input.priceCents)) throw new Error('Informe nome válido e preço de R$ 0,01 até R$ 999.999,99.');
      return save<Service>(services, input.id, { name: input.name.trim(), priceCents: input.priceCents }, 'service');
    },
    async setRegistryActive(kind: RegistryKind, id, active) {
      assertAccess();
      const registries = { customers: management.customers, vehicles: management.vehicles, workers, services };
      const entry = registries[kind]?.find((item) => item.id === id);
      if (!entry || typeof active !== 'boolean') throw new Error('Cadastro não encontrado ou situação inválida.');
      entry.active = active;
      audit(active ? 'registry.activated' : 'registry.deactivated', id, active ? 'Cadastro ativado.' : 'Cadastro inativado, com histórico preservado.');
    },
    async receivePayment(washId, method, operationKey) {
      const order = find(washId);
      if (!['dinheiro', 'pix', 'cartao'].includes(method)) throw new Error('Selecione um meio de recebimento válido.');
      if (!validKey(operationKey)) throw new Error('Informe a chave da operação.');
      const fingerprint = JSON.stringify([washId, method]);
      const previous = paymentOperations.get(operationKey);
      if (previous) {
        if (previous.fingerprint !== fingerprint) throw new Error('A chave desta operação já foi usada com dados diferentes.');
        return structuredClone(previous.payment);
      }
      if (order.status !== 'ready') throw new Error('O recebimento exige uma lavagem concluída.');
      const existing = management.payments.find((payment) => payment.washId === washId);
      if (existing && existing.method !== method) throw new Error('Esta lavagem já tem recebimento com meio diferente.');
      const payment: Payment = existing ?? { id: `payment-${++paymentSequence}`, washId, method, amountCents: order.services.reduce((sum, service) => sum + service.priceCents, 0), receivedAt: clock.now() };
      if (!existing) { management.payments.push(payment); audit('payment.received', payment.id, `Recebimento demonstrativo integral da lavagem ${washId}.`); }
      paymentOperations.set(operationKey, { fingerprint, payment });
      return structuredClone(payment);
    },
    async addExpense(input, operationKey) {
      assertAccess();
      if (!validKey(operationKey) || !cleanText(input.description, 160) || !validMoney(input.amountCents) || !['insumos', 'agua-energia', 'manutencao', 'outros'].includes(input.category) || !validDateRange({ from: input.paidDate, to: input.paidDate })) throw new Error('Revise descrição, categoria, data e valor de R$ 0,01 até R$ 999.999,99.');
      const fields = { description: input.description.trim(), category: input.category, amountCents: input.amountCents, paidDate: input.paidDate };
      const fingerprint = JSON.stringify(fields);
      const previous = expenseOperations.get(operationKey);
      if (previous) {
        if (previous.fingerprint !== fingerprint) throw new Error('A chave desta operação já foi usada com dados diferentes.');
        return structuredClone(previous.expense);
      }
      const expense: Expense = { ...fields, id: `expense-${++expenseSequence}`, createdAt: clock.now(), status: 'active' };
      management.expenses.push(expense);
      expenseOperations.set(operationKey, { fingerprint, expense });
      audit('expense.paid', expense.id, `Despesa demonstrativa paga: ${expense.description}.`);
      return structuredClone(expense);
    },
    async cancelExpense(id, reason) {
      assertAccess();
      if (!cleanText(reason, 240)) throw new Error('Informe um motivo válido para cancelar a despesa.');
      const expense = management.expenses.find((entry) => entry.id === id);
      if (!expense) throw new Error('Despesa não encontrada.');
      if (expense.status === 'cancelled') {
        if (expense.cancellationReason !== reason.trim()) throw new Error('Esta despesa já foi cancelada com outro motivo.');
        return structuredClone(expense);
      }
      expense.status = 'cancelled'; expense.cancellationReason = reason.trim();
      audit('expense.cancelled', expense.id, `Despesa cancelada: ${expense.cancellationReason}.`);
      return structuredClone(expense);
    },
  };
}
