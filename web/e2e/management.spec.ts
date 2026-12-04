import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const evidence = fileURLToPath(new URL('../../docs/validation/auth-e3/regression-f2/', import.meta.url));
async function navigate(page: Page, name: string) {
  if (page.viewportSize()!.width <= 700) {
    await expect(page.getByRole('button', { name: 'Abrir menu', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Abrir menu', exact: true }).click();
  }
  await page.getByRole('navigation', { name: 'Navegação principal', exact: true }).getByRole('button', { name, exact: true }).click();
}
async function capture(page: Page, name: string) {
  await mkdir(evidence, { recursive: true });
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: join(evidence, name) });
}
async function reflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
}
async function axe(page: Page) {
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations).toEqual([]);
}

test('cadastros alimentam a operação, recebimento, saldo e CSV filtrado', async ({ page }, info) => {
  await page.goto('/?demo=1&scenario=empty');
  await expect(page.getByText('Seu pátio está vazio')).toBeVisible();
  await navigate(page, 'Clientes');
  await page.getByRole('button', { name: 'Novo cliente', exact: true }).click();
  await page.getByLabel('Nome do cliente', { exact: true }).fill('Cliente E2E F2');
  await page.getByLabel('Telefone do cliente', { exact: true }).fill('82999990000');
  await navigate(page, 'Serviços');
  await navigate(page, 'Clientes');
  await expect(page.getByLabel('Nome do cliente', { exact: true })).toHaveValue('Cliente E2E F2');
  await page.getByRole('button', { name: 'Salvar cliente', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Editar cliente Cliente E2E F2', exact: true })).toBeVisible();
  await navigate(page, 'Veículos');
  await page.getByRole('button', { name: 'Novo veículo', exact: true }).click();
  await page.getByLabel('Placa do veículo').fill('TST5E67');
  await page.getByLabel('Modelo do veículo').fill('Veículo fictício F2');
  await page.getByLabel('Cliente do veículo').selectOption({ label: 'Cliente E2E F2' });
  await page.getByRole('button', { name: 'Salvar veículo', exact: true }).click();
  await expect(page.getByText('TST5E67', { exact: true })).toBeVisible();
  await navigate(page, 'Serviços');
  await page.getByRole('button', { name: 'Novo serviço', exact: true }).click();
  await page.getByLabel('Nome do serviço').fill('Cuidado F2');
  await page.getByLabel('Preço do serviço').fill('60,50');
  await page.getByRole('button', { name: 'Salvar serviço', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Editar serviço Cuidado F2', exact: true })).toBeVisible();
  await navigate(page, 'Lavadores');
  await page.getByRole('button', { name: 'Novo lavador', exact: true }).click();
  await page.getByLabel('Nome do lavador').fill('Lavador F2');
  await page.getByRole('button', { name: 'Salvar lavador', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Editar lavador Lavador F2', exact: true })).toBeVisible();
  await navigate(page, 'Nova lavagem');
  await page.getByLabel('Cliente cadastrado', { exact: true }).selectOption({ label: 'Cliente E2E F2' });
  await page.getByLabel('Veículo cadastrado', { exact: true }).selectOption({ label: 'TST5E67 · Veículo fictício F2' });
  await expect(page.getByLabel('Placa', { exact: true })).toHaveValue('TST5E67');
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await page.getByLabel(/Cuidado F2/).check();
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await page.getByLabel('Sem avarias aparentes', { exact: true }).check();
  await page.getByRole('button', { name: 'Confirmar lavagem', exact: true }).click();
  await expect(page.getByText('TST5E67', { exact: true })).toBeVisible();
  await navigate(page, 'Serviços');
  await page.getByRole('button', { name: 'Editar serviço Cuidado F2', exact: true }).click();
  await page.getByLabel('Preço do serviço').fill('99,90');
  await page.getByRole('button', { name: 'Salvar serviço', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Editar serviço Cuidado F2', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Inativar serviço Cuidado F2', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Ativar serviço Cuidado F2', exact: true })).toBeVisible();
  await page.getByLabel('Perfil de demonstração').selectOption('lavador');
  await page.getByRole('button', { name: 'Iniciar lavagem de TST5E67', exact: true }).click();
  await page.getByLabel('Lavador responsável').selectOption({ label: 'Lavador F2' });
  await expect(page.getByText(/R\$/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Iniciar lavagem', exact: true }).click();
  await page.getByRole('button', { name: 'Concluir lavagem', exact: true }).click();
  await page.getByLabel('Perfil de demonstração').selectOption('caixa');
  await expect(page.getByRole('heading', { name: 'Recebimento', exact: true })).toBeVisible();
  await page.getByLabel('Forma de pagamento', { exact: true }).selectOption('pix');
  await page.getByRole('button', { name: 'Confirmar recebimento', exact: true }).dblclick();
  await expect(page.getByText('Recebimento registrado', { exact: true })).toBeVisible();
  await expect(page.locator('.mg-receipt')).toContainText(/60,50/);
  await page.getByLabel('Perfil de demonstração').selectOption('admin');
  await navigate(page, 'Financeiro');
  await page.getByLabel('Descrição da despesa').fill('Insumos F2');
  await page.getByLabel('Valor da despesa').fill('10,50');
  await page.getByRole('button', { name: 'Registrar despesa', exact: true }).dblclick();
  await expect(page.getByRole('button', { name: 'Cancelar despesa Insumos F2', exact: true })).toHaveCount(1);
  await expect(page.locator('.mg-metric').filter({ hasText: 'Saldo de caixa do período' })).toContainText(/50,00/);
  await capture(page, `finance-flow-${info.project.name}.png`);
  await page.getByRole('button', { name: 'Cancelar despesa Insumos F2', exact: true }).click();
  await page.getByRole('button', { name: 'Confirmar cancelamento', exact: true }).click();
  await expect(page.getByLabel('Motivo do cancelamento')).toBeFocused();
  await page.getByLabel('Motivo do cancelamento').fill('Lançamento fictício em duplicidade');
  await page.getByRole('button', { name: 'Confirmar cancelamento', exact: true }).click();
  await expect(page.getByText('Motivo: Lançamento fictício em duplicidade', { exact: true })).toBeVisible();
  await expect(page.locator('.mg-metric').filter({ hasText: 'Saldo de caixa do período' })).toContainText(/60,50/);
  await navigate(page, 'Faturamento');
  await expect(page.getByRole('article', { name: 'Faturamento do período', exact: true })).toContainText(/60,50/);
  await expect(page.getByRole('article', { name: 'A receber do período', exact: true })).toContainText(/0,00/);
  await navigate(page, 'Relatórios');
  await page.getByLabel('Tipo de relatório').selectOption('payments');
  await expect(page.locator('.mg-table tbody tr')).toHaveCount(1);
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar CSV', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^recebimentos-.*\.csv$/);
  const contents = await readFile((await download.path())!, 'utf8');
  expect(contents).toContain('TST5E67'); expect(contents).toContain('60,50'); expect(contents).not.toContain('99,90');
  await page.getByLabel('Data inicial', { exact: true }).fill('2020-01-02');
  await page.getByLabel('Data final', { exact: true }).fill('2020-01-01');
  await page.getByRole('button', { name: 'Aplicar período', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Revise o período');
  await expect(page.getByLabel('Data inicial', { exact: true })).toBeFocused();
  await page.getByLabel('Data inicial', { exact: true }).fill('2020-01-01');
  await page.getByRole('button', { name: 'Aplicar período', exact: true }).click();
  await expect(page.getByText(/Nenhum registro neste período/)).toBeVisible();
  await reflow(page);
});

test('menu agrupado, teclado, tema persistente e restrições por perfil', async ({ page }, info) => {
  await page.goto('/?demo=1');
  await expect(page.getByText('ABC1D23', { exact: true })).toBeVisible();
  const menu = page.getByRole('button', { name: 'Abrir menu', exact: true });
  if (await menu.count()) {
    await menu.click();
    const dialog = page.getByRole('dialog', { name: 'Menu de navegação' });
    await expect(dialog).toBeVisible();
    await expect(page.getByRole('button', { name: 'Fechar menu', exact: true })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(dialog.getByRole('button', { name: 'Serviços', exact: true })).toBeFocused();
    await capture(page, `menu-${info.project.name}.png`);
    await axe(page);
    await page.keyboard.press('Escape');
    await expect(menu).toBeFocused();
    await menu.click();
  }
  const nav = page.getByRole('navigation', { name: 'Navegação principal', exact: true });
  await expect(nav.getByRole('heading', { name: 'Gestão', exact: true })).toBeVisible();
  await expect(nav.getByRole('heading', { name: 'Cadastros', exact: true })).toBeVisible();
  await nav.getByRole('button', { name: 'Faturamento', exact: true }).click();
  const toggle = page.getByRole('button', { name: 'Ativar tema escuro', exact: true });
  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await capture(page, `revenue-dark-${info.project.name}.png`);
  await axe(page); await reflow(page);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('button', { name: 'Ativar tema claro', exact: true })).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['lava-jato-theme']);
  await page.getByLabel('Perfil de demonstração').selectOption('lavador');
  if (await menu.count()) await menu.click();
  await expect(page.getByRole('button', { name: 'Financeiro', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Clientes', exact: true })).toHaveCount(0);
  if (await page.getByRole('button', { name: 'Fechar menu', exact: true }).count()) await page.keyboard.press('Escape');
  await page.getByLabel('Perfil de demonstração').selectOption('caixa');
  if (await menu.count()) await menu.click();
  await expect(page.getByRole('button', { name: 'Clientes', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Serviços', exact: true })).toHaveCount(0);
});

test('áreas em claro e escuro, conteúdo real, acessibilidade e reflow a 320px', async ({ page }, info) => {
  await page.goto('/?demo=1');
  await expect(page.getByText('ABC1D23', { exact: true })).toBeVisible();
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await page.getByRole('button', { name: 'Ativar tema escuro', exact: true }).click();
    for (const name of ['Dashboard', 'Faturamento', 'Financeiro', 'Relatórios', 'Clientes', 'Veículos', 'Lavadores', 'Serviços']) {
      await navigate(page, name);
      await expect(page.getByRole('heading', { level: 1 })).toContainText(name === 'Dashboard' ? 'Dashboard operacional' : name);
      await axe(page); await reflow(page);
      await capture(page, `${name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')}-${theme}-${info.project.name}.png`);
    }
  }
  await page.setViewportSize({ width: 320, height: 812 });
  await navigate(page, 'Clientes');
  await page.getByRole('button', { name: 'Novo cliente', exact: true }).click();
  await page.getByLabel('Nome do cliente', { exact: true }).fill('C'.repeat(80));
  await reflow(page); await axe(page);
  await capture(page, `registry-320-${info.project.name}.png`);
});
