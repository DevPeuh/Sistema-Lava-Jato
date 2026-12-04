import { describe, expect, it, vi } from 'vitest';
import { createDemoRepository, scenarioFromSearch } from './demo-repository';

const draft = { plate: 'abc-1234', model: 'Veículo fictício', client: '', serviceIds: ['simple'], damageChoice: 'none' as const, damageDescription: '' };

describe('porta do repositório em memória', () => {
  it('cria uma única ordem por confirmação na sessão e preserva centavos', async () => {
    const repository = createDemoRepository({ scenario: 'empty', clock: { now: () => 1000 } });
    const initial = await repository.load();
    expect(initial.orders).toHaveLength(0);
    const [first, repeated] = await Promise.all([repository.create(draft, 'session-1'), repository.create(draft, 'session-1')]);
    expect(first.id).toBe(repeated.id);
    expect(first.plate).toBe('ABC1234');
    expect(first.services[0].priceCents).toBe(4500);
    const loaded = await repository.load();
    expect(loaded.orders).toHaveLength(1);
    loaded.orders.length = 0;
    expect((await repository.load()).orders).toHaveLength(1);
    await expect(repository.create({ ...draft, model: '' }, 'session-2')).rejects.toThrow();
  });
  it('exige responsável válido, protege transições e registra instantes pelo relógio', async () => {
    let instant = 1000;
    const repository = createDemoRepository({ scenario: 'empty', clock: { now: () => instant } });
    const order = await repository.create(draft, 'one');
    await expect(repository.complete(order.id)).rejects.toThrow(/transição/i);
    await expect(repository.start(order.id, '')).rejects.toThrow(/lavador/i);
    await expect(repository.start('missing', 'lucas')).rejects.toThrow();
    const started = await repository.start(order.id, 'lucas');
    expect(started.startedAt).toBe(1000);
    expect(started.washerId).toBe('lucas');
    await expect(repository.start(order.id, 'lucas')).rejects.toThrow(/transição/i);
    instant = 121000;
    expect((await repository.complete(order.id)).completedAt).toBe(121000);
    await expect(repository.complete(order.id)).rejects.toThrow(/transição/i);
  });
  it('exercita estados de leitura e mantém o pátio quando falta catálogo', async () => {
    const normal = await createDemoRepository().load();
    expect(normal.orders.length).toBeGreaterThanOrEqual(8);
    const error = createDemoRepository({ scenario: 'error' });
    await expect(error.load()).rejects.toThrow();
    expect((await error.load()).orders.length).toBeGreaterThan(0);
    const partial = createDemoRepository({ scenario: 'partial' });
    expect((await partial.load()).services).toBeNull();
    await expect(partial.create(draft, 'one')).rejects.toThrow();
    const permission = createDemoRepository({ scenario: 'permission' });
    expect((await permission.load()).permissionDenied).toBe(true);
    await expect(permission.create(draft, 'one')).rejects.toThrow();
    expect(scenarioFromSearch('?scenario=empty')).toBe('empty');
    expect(scenarioFromSearch('?scenario=other')).toBe('normal');
  });
  it('torna carregamento observável antes de resolver', async () => {
    vi.useFakeTimers();
    try {
      const load = createDemoRepository({ scenario: 'loading' }).load();
      await vi.advanceTimersByTimeAsync(1600);
      expect((await load).orders.length).toBeGreaterThan(0);
    } finally { vi.useRealTimers(); }
  });
});
