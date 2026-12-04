import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';
import { createDemoRepository } from './demo-repository';

beforeEach(() => { localStorage.clear(); document.documentElement.removeAttribute('data-theme'); });

const nav = () => within(screen.getByRole('navigation', { name: 'Navegação principal' }));

describe('integração das áreas de gestão', () => {
  it('não oferece vínculo de veículo com cliente inativo e explica como recuperar', async () => {
    const repository = createDemoRepository();
    const snapshot = await repository.load();
    const customer = snapshot.management.customers[0];
    const vehicle = snapshot.management.vehicles.find(item => item.customerId === customer.id)!;
    await repository.setRegistryActive('customers', customer.id, false);
    const user = userEvent.setup();
    render(<App repository={repository} />);
    await screen.findByText('ABC1D23');
    await user.click(nav().getByRole('button', { name: 'Nova lavagem' }));
    expect(within(screen.getByLabelText('Veículo cadastrado')).queryByRole('option', { name: new RegExp(vehicle.plate) })).not.toBeInTheDocument();
    expect(screen.getByText(/Veículos de clientes inativos/)).toHaveTextContent('reative o cliente ou altere o vínculo em Veículos');
    await user.type(screen.getByLabelText('Placa', { exact: true }), 'TST6F78');
    await user.type(screen.getByLabelText('Modelo', { exact: true }), 'Veículo avulso');
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(screen.getByRole('heading', { name: 'Serviços' })).toBeVisible();
  });

  it('atualiza vínculos editados fora da lavagem e exige conferir os dados novamente', async () => {
    const repository = createDemoRepository();
    const snapshot = await repository.load();
    const customer = snapshot.management.customers[0];
    const vehicle = snapshot.management.vehicles.find(item => item.customerId === customer.id)!;
    const user = userEvent.setup();
    render(<App repository={repository} />);
    await screen.findByText('ABC1D23');
    await user.click(nav().getByRole('button', { name: 'Nova lavagem' }));
    await user.selectOptions(screen.getByLabelText('Veículo cadastrado'), vehicle.id);
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    await user.click(screen.getByLabelText(/Lavagem simples/));
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    await user.click(screen.getByLabelText('Sem avarias aparentes'));
    await user.click(nav().getByRole('button', { name: 'Clientes' }));
    await user.click(screen.getByRole('button', { name: `Editar cliente ${customer.name}` }));
    await user.clear(screen.getByLabelText('Nome do cliente', { exact: true }));
    await user.type(screen.getByLabelText('Nome do cliente', { exact: true }), 'Cliente atualizado F2');
    await user.click(screen.getByRole('button', { name: 'Salvar cliente' }));
    await screen.findByText('Cliente atualizado F2');
    await user.click(nav().getByRole('button', { name: 'Veículos' }));
    await user.click(screen.getByRole('button', { name: `Editar veículo ${vehicle.plate}` }));
    await user.clear(screen.getByLabelText('Modelo do veículo'));
    await user.type(screen.getByLabelText('Modelo do veículo'), 'Modelo atualizado F2');
    await user.click(screen.getByRole('button', { name: 'Salvar veículo' }));
    await screen.findByText('Modelo atualizado F2');
    await user.click(nav().getByRole('button', { name: 'Nova lavagem' }));
    expect(screen.getByRole('heading', { name: 'Veículo e cliente' })).toBeVisible();
    expect(screen.getByLabelText('Nome do cliente (opcional)')).toHaveValue('Cliente atualizado F2');
    expect(screen.getByLabelText('Modelo', { exact: true })).toHaveValue('Modelo atualizado F2');
    expect(screen.getByRole('alert')).toHaveTextContent('cadastro vinculado foi atualizado');
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(screen.getByLabelText('Sem avarias aparentes')).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Confirmar lavagem' }));
    await screen.findByText(`Lavagem criada para ${vehicle.plate}. O veículo está aguardando.`);
    expect((await repository.load()).orders[0]).toMatchObject({ client: 'Cliente atualizado F2', model: 'Modelo atualizado F2' });
  });

  it('mostra grupos completos, troca tema e restringe os menus por perfil de demonstração', async () => {
    const user = userEvent.setup();
    render(<App repository={createDemoRepository()} />);
    await screen.findByText('ABC1D23');
    expect(screen.getByLabelText('Perfil de demonstração')).toHaveValue('admin');
    expect(nav().getByText(/gestão/i)).toBeVisible();
    expect(nav().getByText(/cadastros/i)).toBeVisible();
    for (const name of ['Faturamento', 'Financeiro', 'Relatórios', 'Clientes', 'Veículos', 'Lavadores', 'Serviços']) {
      expect(nav().getByRole('button', { name })).toBeVisible();
    }
    await user.click(screen.getByRole('button', { name: 'Ativar tema escuro' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('lava-jato-theme')).toBe('dark');
    await user.selectOptions(screen.getByLabelText('Perfil de demonstração'), 'lavador');
    expect(nav().queryByRole('button', { name: 'Financeiro' })).not.toBeInTheDocument();
    expect(nav().queryByRole('button', { name: 'Clientes' })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Perfil de demonstração'), 'caixa');
    expect(nav().getByRole('button', { name: 'Clientes' })).toBeVisible();
    expect(nav().getByRole('button', { name: 'Veículos' })).toBeVisible();
    expect(nav().queryByRole('button', { name: 'Serviços' })).not.toBeInTheDocument();
  });

  it('cadastra cliente e veículo e utiliza os mesmos registros em Nova lavagem', async () => {
    const repository = createDemoRepository({ scenario: 'empty' });
    const user = userEvent.setup();
    render(<App repository={repository} />);
    await screen.findByText('Seu pátio está vazio');
    await user.click(nav().getByRole('button', { name: 'Clientes' }));
    await user.click(screen.getByRole('button', { name: 'Novo cliente' }));
    await user.type(screen.getByLabelText('Nome do cliente', { exact: true }), 'Cliente integração F2');
    await user.type(screen.getByLabelText('Telefone do cliente'), '82999990000');
    await user.click(screen.getByRole('button', { name: 'Salvar cliente' }));
    await screen.findByText('Cliente integração F2');
    const customer = (await repository.load()).management.customers.find(item => item.name === 'Cliente integração F2')!;
    await user.click(nav().getByRole('button', { name: 'Veículos' }));
    await user.click(screen.getByRole('button', { name: 'Novo veículo' }));
    await user.type(screen.getByLabelText('Placa do veículo'), 'TST3C45');
    await user.type(screen.getByLabelText('Modelo do veículo'), 'Veículo de integração');
    await user.selectOptions(screen.getByLabelText('Cliente do veículo'), customer.id);
    await user.click(screen.getByRole('button', { name: 'Salvar veículo' }));
    await screen.findByText('TST3C45');
    const vehicle = (await repository.load()).management.vehicles.find(item => item.plate === 'TST3C45')!;
    await user.click(nav().getByRole('button', { name: 'Nova lavagem' }));
    await user.selectOptions(screen.getByLabelText('Cliente cadastrado', { exact: true }), customer.id);
    await user.selectOptions(screen.getByLabelText('Veículo cadastrado', { exact: true }), vehicle.id);
    expect(screen.getByLabelText('Placa', { exact: true })).toHaveValue('TST3C45');
    expect(screen.getByLabelText('Modelo', { exact: true })).toHaveValue('Veículo de integração');
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    await user.click(screen.getByLabelText(/Lavagem simples/));
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    await user.click(screen.getByLabelText('Sem avarias aparentes'));
    await user.click(screen.getByRole('button', { name: 'Confirmar lavagem' }));
    await screen.findByText('TST3C45');
    const order = (await repository.load()).orders[0];
    expect(order.customerId).toBe(customer.id);
    expect(order.vehicleId).toBe(vehicle.id);
    expect(order.client).toBe('Cliente integração F2');
  });

  it('registra recebimento uma vez e reflete despesa e saldo nos mesmos dados', async () => {
    const repository = createDemoRepository({ scenario: 'empty' });
    const order = await repository.create({ plate: 'TST4D56', model: 'Veículo financeiro fictício', client: '', serviceIds: ['simple'], damageChoice: 'none', damageDescription: '' }, 'finance-ui');
    await repository.start(order.id, 'lucas');
    await repository.complete(order.id);
    const user = userEvent.setup();
    render(<App repository={repository} />);
    await screen.findByText('TST4D56');
    await user.click(screen.getByRole('button', { name: 'Ver detalhes de TST4D56' }));
    await user.selectOptions(screen.getByLabelText('Forma de pagamento'), 'pix');
    await user.dblClick(screen.getByRole('button', { name: 'Confirmar recebimento' }));
    expect((await repository.load()).management.payments).toHaveLength(1);
    expect((await repository.load()).management.payments[0].amountCents).toBe(4500);
    await user.click(nav().getByRole('button', { name: 'Financeiro' }));
    await user.type(screen.getByLabelText('Descrição da despesa'), 'Insumos de demonstração');
    await user.selectOptions(screen.getByLabelText('Categoria da despesa'), 'insumos');
    await user.type(screen.getByLabelText('Valor da despesa'), '10,50');
    await user.click(screen.getByRole('button', { name: 'Registrar despesa' }));
    await screen.findByText('Insumos de demonstração');
    expect((await repository.load()).management.expenses[0].amountCents).toBe(1050);
    expect(screen.getAllByText(/R\$\s*34,50/).length).toBeGreaterThan(0);
    await user.click(nav().getByRole('button', { name: 'Faturamento' }));
    expect(screen.getAllByText(/R\$\s*45,00/).length).toBeGreaterThan(0);
  });
});
