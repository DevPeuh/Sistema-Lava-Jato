import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const evidenceRoot = fileURLToPath(new URL('../../docs/validation/auth-e3/regression-f1/', import.meta.url));

async function capture(page: Page, name: string) {
  await mkdir(evidenceRoot, { recursive: true });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: join(evidenceRoot, name), fullPage: false });
  if (name.startsWith('checklist-')) {
    await page.screenshot({ path: join(evidenceRoot, name.replace('.png', '-full.png')), fullPage: true });
  }
}

async function noOverflow(page: Page) {
  const size = await page.evaluate(() => ({ content: document.documentElement.scrollWidth, viewport: window.innerWidth }));
  expect(size.content).toBeLessThanOrEqual(size.viewport + 1);
}

test('pátio responsivo, acessível e sem erros de execução', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/?demo=1');
  await expect(page.getByText('ABC1D23', { exact: true })).toBeVisible();
  await expect(page.locator('.demo-banner')).toBeVisible();
  await expect(page.locator('.demo-banner')).toContainText('Dados fictícios');
  await noOverflow(page);
  const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(accessibility.violations).toEqual([]);
  await capture(page, `patio-${testInfo.project.name}.png`);
  expect(errors).toEqual([]);
});

test('caixa abre com checklist; lavador inicia e conclui; gestor vê resumo', async ({ page }, testInfo) => {
  await page.goto('/?demo=1&scenario=empty');
  await expect(page.getByText('Seu pátio está vazio')).toBeVisible();
  await page.getByRole('button', { name: 'Nova lavagem', exact: true }).first().click();
  await page.getByLabel('Placa', { exact: true }).fill('TST1A23');
  await page.getByLabel('Modelo', { exact: true }).fill('Veículo fictício com identificação longa para teste de largura');
  await page.getByLabel('Nome do cliente (opcional)', { exact: true }).fill('Cliente de demonstração');
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await page.getByLabel(/Lavagem simples/).check();
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await page.getByLabel('Registrar avarias', { exact: true }).check();
  await page.getByLabel('Descrição das avarias', { exact: true }).fill('Avaria fictícia: risco no para-choque traseiro, registrado somente para teste.');
  await page.getByRole('button', { name: 'Voltar', exact: true }).click();
  await expect(page.getByLabel(/Lavagem simples/)).toBeChecked();
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await expect(page.getByLabel('Descrição das avarias', { exact: true })).toHaveValue(/risco no para-choque/);
  await noOverflow(page);
  await capture(page, `checklist-${testInfo.project.name}.png`);
  const formAccessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(formAccessibility.violations).toEqual([]);
  await page.getByRole('button', { name: 'Confirmar lavagem', exact: true }).dblclick();
  await expect(page.getByRole('button', { name: 'Ver detalhes de TST1A23', exact: true })).toHaveCount(1);
  await expect(page.getByRole('status')).toContainText('Lavagem criada');
  await page.getByLabel('Perfil de demonstração', { exact: true }).selectOption('lavador');
  await expect(page.getByRole('button', { name: 'Nova lavagem', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Iniciar lavagem de TST1A23', exact: true }).click();
  await page.getByLabel('Lavador responsável', { exact: true }).selectOption('lucas');
  await page.getByRole('button', { name: 'Iniciar lavagem', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Concluir lavagem', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Concluir lavagem', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Veículo pronto', exact: true })).toBeVisible();
  await noOverflow(page);
  await page.getByRole('button', { name: 'Voltar ao pátio', exact: true }).click();
  await page.getByLabel('Perfil de demonstração', { exact: true }).selectOption('admin');
  await page.getByRole('button', { name: 'Dashboard', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'Dashboard operacional' })).toBeVisible();
  await noOverflow(page);
  const dashboardAccessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(dashboardAccessibility.violations).toEqual([]);
  await capture(page, `dashboard-${testInfo.project.name}.png`);
});

test('preserva rascunho na navegação e duplo clique não conclui uma lavagem recém-iniciada', async ({ page }, testInfo) => {
  const model = 'M'.repeat(80);
  const client = 'C'.repeat(80);
  await page.goto('/?demo=1&scenario=empty');
  await expect(page.getByText('Seu pátio está vazio')).toBeVisible();
  await page.getByRole('button', { name: 'Nova lavagem', exact: true }).first().click();
  await page.getByLabel('Placa', { exact: true }).fill('TST2B34');
  await page.getByLabel('Modelo', { exact: true }).fill(model);
  await page.getByLabel('Nome do cliente (opcional)', { exact: true }).fill(client);
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await page.getByLabel(/Lavagem simples/).check();
  await page.getByRole('button', { name: 'Pátio', exact: true }).first().click();
  await page.getByRole('button', { name: 'Nova lavagem', exact: true }).first().click();
  await expect(page.getByLabel(/Lavagem simples/)).toBeChecked();
  await page.getByRole('button', { name: 'Voltar', exact: true }).click();
  await expect(page.getByLabel('Modelo', { exact: true })).toHaveValue(model);
  await expect(page.getByLabel('Nome do cliente (opcional)', { exact: true })).toHaveValue(client);
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await page.getByLabel('Sem avarias aparentes', { exact: true }).check();
  await noOverflow(page);
  await page.getByRole('button', { name: 'Confirmar lavagem', exact: true }).click();
  await expect(page.getByText('TST2B34', { exact: true })).toBeVisible();
  await noOverflow(page);
  await capture(page, `long-content-${testInfo.project.name}.png`);
  const longCard = page.getByRole('article').filter({ has: page.getByText('TST2B34', { exact: true }) });
  await longCard.scrollIntoViewIfNeeded();
  await longCard.screenshot({ path: join(evidenceRoot, `long-card-${testInfo.project.name}.png`) });
  const detailsAction = page.getByRole('button', { name: 'Ver detalhes de TST2B34', exact: true });
  await detailsAction.focus();
  expect(await detailsAction.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return hit !== null && element.contains(hit);
  })).toBe(true);
  await page.getByLabel('Perfil de demonstração', { exact: true }).selectOption('lavador');
  await page.getByRole('button', { name: 'Iniciar lavagem de TST2B34', exact: true }).click();
  await expect(page.getByText(/R\$/)).toHaveCount(0);
  await page.getByLabel('Lavador responsável', { exact: true }).selectOption('lucas');
  await page.getByRole('button', { name: 'Iniciar lavagem', exact: true }).dblclick();
  await expect(page.getByRole('button', { name: 'Concluir lavagem', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Veículo pronto', exact: true })).toHaveCount(0);
  await noOverflow(page);
  await page.getByRole('button', { name: 'Concluir lavagem', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Veículo pronto', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Voltar ao pátio', exact: true }).click();
  await page.getByLabel('Perfil de demonstração', { exact: true }).selectOption('admin');
  await page.getByRole('button', { name: 'Dashboard', exact: true }).first().click();
  await noOverflow(page);
});

test('validação, foco por teclado, busca e filtro recuperável', async ({ page }) => {
  await page.goto('/?demo=1');
  await expect(page.getByText('ABC1D23', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Nova lavagem', exact: true }).first().click();
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await expect(page.getByLabel('Placa', { exact: true })).toBeFocused();
  await expect(page.getByText('Informe uma placa válida. Ex.: ABC1D23 ou ABC1234.')).toBeVisible();
  await page.getByLabel('Placa', { exact: true }).press('Tab');
  await expect(page.getByLabel('Modelo', { exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'Pátio', exact: true }).first().click();
  await page.getByLabel('Buscar por placa, modelo ou cliente').fill('SEM-RESULTADO');
  await expect(page.getByText('Nenhuma lavagem encontrada')).toBeVisible();
  await page.getByRole('button', { name: 'Limpar busca e filtros' }).click();
  await expect(page.getByText('ABC1D23', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Filtrar Em lavagem/ }).click();
  await expect(page.getByText('ABC1D23', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: /Filtrar Todos/ }).click();
  await expect(page.getByText('ABC1D23', { exact: true })).toBeVisible();
});

test('estados de loading, vazio, erro com retry, parcial e permissão', async ({ page }, testInfo) => {
  await page.goto('/?demo=1&scenario=loading');
  await expect(page.getByText('Carregando o pátio…')).toBeVisible();
  await capture(page, `loading-${testInfo.project.name}.png`);
  await expect(page.getByText('ABC1D23', { exact: true })).toBeVisible();
  await page.goto('/?demo=1&scenario=empty');
  await expect(page.getByText('Seu pátio está vazio')).toBeVisible();
  await capture(page, `empty-${testInfo.project.name}.png`);
  await page.goto('/?demo=1&scenario=error');
  await expect(page.getByText('Não foi possível carregar o pátio')).toBeVisible();
  await capture(page, `error-${testInfo.project.name}.png`);
  await page.getByRole('button', { name: 'Tentar novamente' }).click();
  await expect(page.getByText('ABC1D23', { exact: true })).toBeVisible();
  await page.goto('/?demo=1&scenario=partial');
  await expect(page.getByText(/Catálogo de serviços indisponível/)).toBeVisible();
  await expect(page.getByText('ABC1D23', { exact: true })).toBeVisible();
  await capture(page, `partial-${testInfo.project.name}.png`);
  await page.goto('/?demo=1&scenario=permission');
  await expect(page.getByRole('heading', { name: 'Acesso indisponível nesta demonstração' })).toBeVisible();
  await expect(page.getByLabel('Placa', { exact: true })).toHaveCount(0);
  await capture(page, `permission-${testInfo.project.name}.png`);
  await page.getByRole('link', { name: 'Voltar à demonstração' }).click();
  await expect(page.getByText('ABC1D23', { exact: true })).toBeVisible();
});

test('reflow a 320 px e preferência de movimento reduzido', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 812 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?demo=1');
  await expect(page.getByText('ABC1D23', { exact: true })).toBeVisible();
  await noOverflow(page);
  await page.getByRole('button', { name: 'Nova lavagem', exact: true }).first().click();
  await expect(page.getByLabel('Placa', { exact: true })).toBeVisible();
  await noOverflow(page);
});
