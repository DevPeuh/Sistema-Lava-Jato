import { describe, expect, it } from 'vitest';
import { createDemoRepository } from './demo-repository';
import { permittedViews, validateDraft } from './model';

const draft = { plate: 'abc-1234', model: 'Veículo fictício', client: '', serviceIds: ['simple'], damageChoice: 'none' as const, damageDescription: '' };
const now = Date.parse('2026-10-26T15:00:00-03:00');
const make = () => createDemoRepository({ scenario: 'empty', clock: { now: () => now } });

describe('cadastros ligados à operação', () => {
  it('expõe autorização demonstrativa F2 explicitamente ampliada', () => {
    expect(permittedViews('admin')).toEqual(['patio', 'new', 'dashboard', 'detail', 'revenue', 'finance', 'reports', 'customers', 'vehicles', 'workers', 'services', 'users']);
    expect(permittedViews('caixa')).toEqual(['patio', 'new', 'customers', 'vehicles']);
    expect(permittedViews('lavador')).toEqual(['patio']);
  });
  it('semeia clientes/veículos coerentes e mantém o cenário vazio sem movimentos financeiros', async () => {
    const normal = await createDemoRepository({ clock: { now: () => now } }).load();
    expect(normal.orders).toHaveLength(9);
    for (const order of normal.orders) {
      expect(normal.management.customers.find((customer) => customer.id === order.customerId)?.name).toBe(order.client);
      expect(normal.management.vehicles.find((vehicle) => vehicle.id === order.vehicleId)?.plate).toBe(order.plate);
    }
    expect(normal.management.payments[0].washId).toBe('DEMO-008');
    expect(normal.orders.find((order) => order.id === normal.management.payments[0].washId)?.status).toBe('ready');
    const empty = await make().load();
    expect(empty.orders).toHaveLength(0);
    expect(empty.management.payments).toHaveLength(0);
    expect(empty.management.expenses).toHaveLength(0);
  });
  it('cria, edita e inativa cadastros, preservando registros e isolamento dos snapshots', async () => {
    const repo = make();
    const customer = await repo.saveCustomer({ name: ' Ana demo ', phone: '(82) 90000-0000' });
    expect(customer).toMatchObject({ name: 'Ana demo', active: true });
    const vehicle = await repo.saveVehicle({ plate: 'abc-1234', model: ' Hatch ', customerId: customer.id });
    expect(vehicle).toMatchObject({ plate: 'ABC1234', model: 'Hatch', active: true });
    await expect(repo.saveVehicle({ plate: 'ABC1234', model: 'Outra' })).rejects.toThrow(/placa/i);
    expect((await repo.saveCustomer({ ...customer, name: 'Ana editada', phone: '' })).id).toBe(customer.id);
    expect((await repo.saveVehicle({ ...vehicle, plate: 'abc1d23' })).plate).toBe('ABC1D23');
    await repo.setRegistryActive('customers', customer.id, false);
    await repo.setRegistryActive('vehicles', vehicle.id, false);
    const snapshot = await repo.load();
    expect(snapshot.management.customers.find((entry) => entry.id === customer.id)?.active).toBe(false);
    expect(snapshot.management.vehicles.find((entry) => entry.id === vehicle.id)?.active).toBe(false);
    snapshot.management.customers[0].name = 'Mutação externa';
    expect((await repo.load()).management.customers[0].name).toBe('Ana editada');
    await repo.setRegistryActive('customers', customer.id, true);
    expect((await repo.load()).management.customers[0].active).toBe(true);
  });
  it('exige dados válidos, IDs existentes e vínculo consistente', async () => {
    const repo = make();
    for (const input of [{ name: '', phone: '' }, { name: 'A\x1b', phone: '' }, { id: 'missing', name: 'Ana', phone: '' }, { name: 'A', phone: 'a'.repeat(41) }]) await expect(repo.saveCustomer(input)).rejects.toThrow();
    for (const input of [{ plate: 'bad', model: 'A' }, { plate: 'ABC1234', model: '' }, { plate: 'ABC1234', model: 'A', customerId: 'missing' }, { id: 'missing', plate: 'ABC1234', model: 'A' }]) await expect(repo.saveVehicle(input)).rejects.toThrow();
    const owner = await repo.saveCustomer({ name: 'A', phone: '' });
    const other = await repo.saveCustomer({ name: 'B', phone: '' });
    const vehicle = await repo.saveVehicle({ plate: 'ABC1234', model: 'A', customerId: owner.id });
    await expect(repo.create({ ...draft, customerId: other.id, vehicleId: vehicle.id }, 'mismatch')).rejects.toThrow(/cliente|vínculo/i);
    await expect(repo.create({ ...draft, customerId: 'missing' }, 'missing')).rejects.toThrow();
    await expect(repo.create({ ...draft, vehicleId: vehicle.id, plate: 'DEF1234' }, 'plate')).rejects.toThrow(/veículo|placa/i);
    const order = await repo.create({ ...draft, customerId: owner.id, vehicleId: vehicle.id }, 'linked');
    expect(order).toMatchObject({ customerId: owner.id, vehicleId: vehicle.id, client: 'A', model: 'A' });
    await repo.saveCustomer({ ...owner, name: 'Cliente atualizado' });
    await repo.saveVehicle({ ...vehicle, plate: 'XYZ9A99', model: 'Modelo atualizado' });
    expect((await repo.load()).orders[0]).toMatchObject({ client: 'A', plate: 'ABC1234', model: 'A' });
    await repo.setRegistryActive('customers', owner.id, false);
    await expect(repo.create({ ...draft, customerId: owner.id }, 'inactive-customer')).rejects.toThrow();
    await repo.setRegistryActive('vehicles', vehicle.id, false);
    await expect(repo.create({ ...draft, vehicleId: vehicle.id }, 'inactive-vehicle')).rejects.toThrow();
    await expect(repo.setRegistryActive('workers', 'missing', false)).rejects.toThrow();
  });
  it('congela serviço contratado e nome do lavador, exigindo ativos para operações novas', async () => {
    const repo = make();
    const worker = await repo.saveWorker({ name: ' Paulo ', phone: '82900000000' });
    const service = await repo.saveService({ name: ' Especial ', priceCents: 5555 });
    const order = await repo.create({ ...draft, serviceIds: [service.id] }, 'history');
    await repo.saveService({ ...service, name: 'Novo nome', priceCents: 9999 });
    await repo.start(order.id, worker.id);
    await repo.saveWorker({ ...worker, name: 'Outro nome' });
    await repo.setRegistryActive('workers', worker.id, false);
    await repo.setRegistryActive('services', service.id, false);
    expect((await repo.complete(order.id)).washerName).toBe('Paulo');
    expect((await repo.load()).orders[0].services[0]).toMatchObject({ name: 'Especial', priceCents: 5555 });
    await expect(repo.create({ ...draft, serviceIds: [service.id] }, 'inactive')).rejects.toThrow();
    expect(validateDraft({ ...draft, serviceIds: [service.id] }, [{ ...service, active: false }]).serviceIds).toBeTruthy();
    const next = await repo.create(draft, 'next');
    await expect(repo.start(next.id, worker.id)).rejects.toThrow(/lavador/i);
    await repo.setRegistryActive('workers', worker.id, true);
    await repo.setRegistryActive('services', service.id, true);
    expect((await repo.start(next.id, worker.id)).washerName).toBe('Outro nome');
    expect((await repo.create({ ...draft, serviceIds: [service.id] }, 'current')).services[0].priceCents).toBe(9999);
  });
  it('rejeita nomes, preços, telefones e referências inválidos de serviços/lavadores', async () => {
    const repo = make();
    for (const input of [{ name: '', priceCents: 1 }, { name: 'A', priceCents: 0 }, { name: 'A', priceCents: 1.2 }, { name: 'A', priceCents: 100000000 }, { name: 'A', priceCents: Infinity }, { id: 'missing', name: 'A', priceCents: 1 }]) await expect(repo.saveService(input)).rejects.toThrow();
    for (const input of [{ name: '' }, { name: 'A', phone: 'x'.repeat(41) }, { id: 'missing', name: 'A' }]) await expect(repo.saveWorker(input)).rejects.toThrow();
    const partial = createDemoRepository({ scenario: 'partial' });
    await expect(partial.saveService({ name: 'Novo serviço', priceCents: 100 })).rejects.toThrow(/catálogo/i);
  });
  it('usa só preços do catálogo e isola cadastros entre instâncias', async () => {
    const repo = make();
    const forged = { ...draft, services: [{ id: 'simple', name: 'Preço forjado', priceCents: 1 }], priceCents: 1 };
    expect((await repo.create(forged, 'forged')).services[0].priceCents).toBe(4500);
    await repo.saveService({ id: 'simple', name: 'Novo catálogo', priceCents: 5000 });
    expect((await make().load()).services?.find((service) => service.id === 'simple')?.priceCents).toBe(4500);
    const snapshot = await repo.load();
    snapshot.services![0].priceCents = 1;
    snapshot.workers[0].name = 'Lavador externo';
    expect((await repo.load()).services?.[0].priceCents).toBe(5000);
    expect((await repo.load()).workers[0].name).toBe('Lucas (demo)');
  });
});

describe('recebimentos e despesas demonstrativas', () => {
  it('recebe só ordem concluída, valor integral e método permitido, sem duplicar operação', async () => {
    const repo = make();
    const order = await repo.create(draft, 'wash');
    await expect(repo.receivePayment(order.id, 'pix', 'pay')).rejects.toThrow(/concluída/i);
    await repo.start(order.id, 'lucas'); await repo.complete(order.id);
    const [first, repeated] = await Promise.all([repo.receivePayment(order.id, 'pix', 'pay'), repo.receivePayment(order.id, 'pix', 'pay')]);
    expect(first).toEqual(repeated);
    expect(first).toMatchObject({ amountCents: 4500, method: 'pix', washId: order.id, receivedAt: now });
    expect((await repo.load()).management.payments).toHaveLength(1);
    expect((await repo.receivePayment(order.id, 'pix', 'new-key')).id).toBe(first.id);
    await expect(repo.receivePayment(order.id, 'dinheiro', 'other-key')).rejects.toThrow(/diferente/i);
    await expect(repo.receivePayment(order.id, 'dinheiro', 'pay')).rejects.toThrow(/operação|diferente/i);
    await expect(repo.receivePayment(order.id, 'other' as never, 'other')).rejects.toThrow(/meio/i);
    await expect(repo.receivePayment(order.id, 'pix', '')).rejects.toThrow();
    const second = await repo.create(draft, 'wash-2'); await repo.start(second.id, 'lucas'); await repo.complete(second.id);
    await expect(repo.receivePayment(second.id, 'pix', 'pay')).rejects.toThrow(/operação/i);
    expect((await repo.receivePayment(second.id, 'dinheiro', 'cash')).method).toBe('dinheiro');
    const third = await repo.create(draft, 'wash-3'); await repo.start(third.id, 'lucas'); await repo.complete(third.id);
    expect((await repo.receivePayment(third.id, 'cartao', 'card')).method).toBe('cartao');
  });
  it('registra despesas pagas, idempotência, cancelamento lógico e eventos de auditoria', async () => {
    const repo = make();
    const input = { description: ' Shampoo demo ', category: 'insumos' as const, amountCents: 12050, paidDate: '2026-10-26' };
    const [first, repeated] = await Promise.all([repo.addExpense(input, 'expense'), repo.addExpense(input, 'expense')]);
    expect(first).toEqual(repeated);
    expect(first).toMatchObject({ description: 'Shampoo demo', status: 'active', createdAt: now });
    await expect(repo.addExpense({ ...input, amountCents: 1 }, 'expense')).rejects.toThrow(/operação/i);
    await expect(repo.cancelExpense(first.id, '')).rejects.toThrow(/motivo/i);
    const cancelled = await repo.cancelExpense(first.id, ' Erro de demonstração ');
    expect(cancelled).toMatchObject({ status: 'cancelled', cancellationReason: 'Erro de demonstração' });
    expect(await repo.cancelExpense(first.id, 'Erro de demonstração')).toEqual(cancelled);
    await expect(repo.cancelExpense(first.id, 'Outro motivo')).rejects.toThrow(/cancelada/i);
    const snapshot = await repo.load();
    expect(snapshot.management.expenses).toHaveLength(1);
    expect(snapshot.management.events.filter((event) => event.targetId === first.id)).toHaveLength(2);
    expect(snapshot.management.events.every((event) => event.at === now && !!event.description)).toBe(true);
  });
  it('rejeita despesa inválida e aplica restrição a toda mutação', async () => {
    const repo = make();
    const input = { description: 'Água demo', category: 'agua-energia' as const, amountCents: 100, paidDate: '2026-10-26' };
    for (const invalid of [{ ...input, amountCents: 0 }, { ...input, amountCents: -1 }, { ...input, amountCents: 1.1 }, { ...input, amountCents: 100000000 }, { ...input, description: '' }, { ...input, paidDate: '2026-02-30' }, { ...input, category: 'fake' as never }]) await expect(repo.addExpense(invalid, 'invalid')).rejects.toThrow();
    await expect(repo.addExpense(input, '')).rejects.toThrow();
    await expect(repo.cancelExpense('missing', 'Razão')).rejects.toThrow();
    const denied = createDemoRepository({ scenario: 'permission' });
    for (const operation of [() => denied.saveCustomer({ name: 'A', phone: '' }), () => denied.saveVehicle({ plate: 'ABC1234', model: 'A' }), () => denied.saveWorker({ name: 'A' }), () => denied.saveService({ name: 'A', priceCents: 1 }), () => denied.setRegistryActive('services', 'simple', false), () => denied.receivePayment('DEMO-008', 'pix', 'pay'), () => denied.addExpense(input, 'exp'), () => denied.cancelExpense('missing', 'Razão')]) await expect(operation()).rejects.toThrow(/acesso/i);
  });
});
