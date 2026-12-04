import { test, expect, type Page, type BrowserContext } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFile, mkdir, writeFile, chmod } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

test.use({ trace: 'off', video: 'off' });
const evidence = fileURLToPath(new URL('../../docs/validation/auth-e3/', import.meta.url));
const envPath = fileURLToPath(new URL('../../.local/e2e.env', import.meta.url));
const adminStatePath = fileURLToPath(new URL('../../.local/e2e-admin-state.json', import.meta.url));
async function secrets() {
  const text = await readFile(envPath, 'utf8');
  return Object.fromEntries(text.split('\n').filter(line => line.includes('=')).map(line => { const split = line.indexOf('='); return [line.slice(0, split), line.slice(split + 1)]; }));
}
async function capture(page: Page, name: string) {
  await mkdir(evidence, { recursive: true });
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: join(evidence, name) });
}
async function accessible(page: Page) {
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
}
async function login(page: Page, email: string, password: string, remember = true, device = 'Navegador de teste') {
  await expect(page.getByRole('heading', { name: 'Entrar no lava-jato' })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByLabel(/Nome deste dispositivo/).fill(device);
  await page.getByLabel('Manter conectado por 30 dias', { exact: true }).setChecked(remember);
  const response = page.waitForResponse(response => response.url().endsWith('/api/auth/login') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  return await response;
}
async function changePassword(page: Page, current: string, next: string) {
  await expect(page.getByRole('heading', { name: 'Troque sua senha para continuar' })).toBeVisible();
  await page.getByLabel('Senha atual', { exact: true }).fill(current);
  await page.getByLabel('Nova senha', { exact: true }).fill(next);
  await page.getByLabel('Confirmar nova senha', { exact: true }).fill(next);
  await page.getByRole('button', { name: 'Salvar nova senha', exact: true }).click();
}
async function adminLogin(page: Page, config: Record<string, string>, device: string) {
  try { const saved = JSON.parse(await readFile(adminStatePath, 'utf8')); await page.context().addCookies(saved.cookies); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /^(Pátio|Entrar no lava-jato)$/ })).toBeVisible();
  if (await page.getByRole('heading', { name: 'Pátio', exact: true }).count()) return;
  const response = await login(page, config.Bootstrap__Email, config.LAVA_E2E_ADMIN_PASSWORD, true, device);
  if (response.status() === 401) {
    await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeEnabled();
    const first = await login(page, config.Bootstrap__Email, config.Bootstrap__Password, true, device);
    expect(first.status()).toBe(200);
    await changePassword(page, config.Bootstrap__Password, config.LAVA_E2E_ADMIN_PASSWORD);
  } else expect(response.status()).toBe(200);
}
async function navigateAdmin(page: Page) {
  if (page.viewportSize()!.width <= 700) await page.getByRole('button', { name: 'Abrir menu', exact: true }).click();
  await page.getByRole('navigation', { name: 'Navegação principal', exact: true }).getByRole('button', { name: 'Funcionários e dispositivos', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Funcionários e dispositivos' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Novo funcionário', exact: true })).toBeEnabled();
}

test('login real tem campos acessíveis, sem acesso anônimo e layout até320px', async ({ page }, info) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Entrar no lava-jato' })).toBeVisible();
  await expect(page.getByLabel('Manter conectado por 30 dias')).not.toBeChecked();
  expect((await page.request.get('/api/auth/me')).status()).toBe(401);
  expect((await page.request.get('/api/admin/users')).status()).toBe(401);
  expect((await page.request.post('/api/auth/login', { data: {} })).status()).toBe(400);
  await accessible(page); await capture(page, `login-light-${info.project.name}.png`);
  await page.emulateMedia({ colorScheme: 'dark' }); await page.reload();
  await expect(page.getByRole('heading', { name: 'Entrar no lava-jato' })).toBeVisible();
  await accessible(page); await capture(page, `login-dark-${info.project.name}.png`);
  await page.setViewportSize({ width: 320, height: 812 }); await accessible(page);
});

test('administrador cria conta/cargo, aprova navegador e sessão persiste até sair ou revogar', async ({ page, browser }, info) => {
  test.setTimeout(90_000);
  const config = await secrets();
  await adminLogin(page, config, `Admin QA ${info.project.name}`);
  await expect(page.getByRole('heading', { name: 'Pátio', exact: true })).toBeVisible();
  const adminState = await page.context().storageState();
  // Somente credenciais do ambiente QA isolado, arquivo privado ignorado pelo Git; nunca arquivar em evidências.
  await writeFile(adminStatePath, JSON.stringify(adminState), { mode: 0o600 });
  await chmod(adminStatePath, 0o600);
  await navigateAdmin(page);
  const suffix = `${Date.now()}-${info.project.name}`;
  const name = `Equipe QA ${suffix}`; const email = `equipe-${suffix}@example.invalid`; const deviceName = `Celular QA ${suffix}`;
  await page.getByRole('button', { name: 'Novo funcionário', exact: true }).click();
  await page.getByLabel('Nome do funcionário', { exact: true }).fill(name);
  await page.getByLabel('Email do funcionário', { exact: true }).fill(email);
  await page.getByLabel('Cargo', { exact: true }).selectOption('caixa');
  await page.getByLabel('Senha temporária', { exact: true }).fill(config.LAVA_E2E_STAFF_PASSWORD);
  await page.getByLabel('Sua senha de administrador', { exact: true }).fill(config.LAVA_E2E_ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Criar funcionário', exact: true }).click();
  await expect(page.getByRole('button', { name: `Editar funcionário ${name}`, exact: true })).toBeVisible();
  await expect(page.getByLabel('Perfil de demonstração')).toHaveCount(0);
  await accessible(page); await capture(page, `admin-accounts-${info.project.name}.png`);

  let staffContext: BrowserContext = await browser.newContext({ baseURL: 'http://127.0.0.1:5173', viewport: page.viewportSize(), isMobile: info.project.name === 'mobile', hasTouch: info.project.name === 'mobile' });
  let staff = await staffContext.newPage(); await staff.goto('/');
  expect((await login(staff, email, config.LAVA_E2E_STAFF_PASSWORD, true, deviceName)).status()).toBe(200);
  await changePassword(staff, config.LAVA_E2E_STAFF_PASSWORD, config.LAVA_E2E_STAFF_NEW_PASSWORD);
  await expect(staff.getByRole('heading', { name: 'Aguardando aprovação do dispositivo' })).toBeVisible();
  expect((await staff.request.get('/api/admin/users')).status()).toBe(403);
  await accessible(staff); await capture(staff, `pending-${info.project.name}.png`);
  await page.getByRole('button', { name: 'Atualizar lista', exact: true }).click();
  await page.getByRole('button', { name: `Aprovar dispositivo ${deviceName} de ${name}`, exact: true }).click();
  await page.getByLabel('Sua senha de administrador', { exact: true }).fill(config.LAVA_E2E_ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Confirmar aprovação', exact: true }).click();
  await expect(page.getByText('Dispositivo aprovado.', { exact: true })).toBeVisible();
  await staff.getByRole('button', { name: 'Atualizar status', exact: true }).click();
  await expect(staff.getByRole('heading', { name: 'Pátio', exact: true })).toBeVisible();
  await expect(staff.getByLabel('Perfil de demonstração')).toHaveCount(0);
  const me = await (await staff.request.get('/api/auth/me')).json();
  expect(me.user.role).toBe('caixa'); expect(me.rememberMe).toBe(true);
  const cookies = await staffContext.cookies();
  const cookie = cookies.find(cookie => cookie.httpOnly && Math.abs(cookie.expires - Date.parse(me.expiresAt) / 1000) < 5);
  expect(cookie).toBeDefined(); expect(cookie!.sameSite).toBe('Strict'); expect(cookie!.expires).toBeGreaterThan(Date.now() / 1000 + 29 * 86400);
  expect(await staff.evaluate(() => Object.keys(localStorage))).not.toContain('token');
  const remembered = await staffContext.storageState(); await staffContext.close();
  staffContext = await browser.newContext({ baseURL: 'http://127.0.0.1:5173', viewport: page.viewportSize(), storageState: remembered });
  staff = await staffContext.newPage(); await staff.goto('/');
  await expect(staff.getByRole('heading', { name: 'Pátio', exact: true })).toBeVisible();
  await staff.getByRole('button', { name: 'Sair da conta', exact: true }).click();
  await expect(staff.getByRole('heading', { name: 'Entrar no lava-jato' })).toBeVisible();
  expect((await staff.request.get('/api/auth/me')).status()).toBe(401);
  const replay = await browser.newContext({ baseURL: 'http://127.0.0.1:5173', storageState: remembered });
  expect((await replay.request.get('/api/auth/me')).status()).toBe(401); await replay.close();
  expect((await login(staff, email, config.LAVA_E2E_STAFF_NEW_PASSWORD, false, deviceName)).status()).toBe(200);
  await expect(staff.getByRole('heading', { name: 'Pátio', exact: true })).toBeVisible();
  expect((await staffContext.cookies()).find(item => item.name === cookie!.name)?.expires).toBe(-1);
  await page.getByRole('button', { name: `Editar funcionário ${name}`, exact: true }).click();
  await page.getByLabel('Cargo', { exact: true }).selectOption('lavador');
  await page.getByLabel('Sua senha de administrador', { exact: true }).fill(config.LAVA_E2E_ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Salvar funcionário', exact: true }).click();
  await expect(page.getByText(/Funcionário atualizado/).first()).toBeVisible();
  expect((await staff.request.get('/api/auth/me')).status()).toBe(401);
  await staff.reload(); expect((await login(staff, email, config.LAVA_E2E_STAFF_NEW_PASSWORD, true, deviceName)).status()).toBe(200);
  await expect(staff.getByRole('heading', { name: 'Pátio', exact: true })).toBeVisible();
  expect((await (await staff.request.get('/api/auth/me')).json()).user.role).toBe('lavador');
  await expect(staff.getByRole('button', { name: 'Financeiro', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: `Revogar dispositivo ${deviceName} de ${name}`, exact: true }).click();
  await page.getByLabel('Sua senha de administrador', { exact: true }).fill(config.LAVA_E2E_ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Confirmar revogação', exact: true }).click();
  await expect(page.getByText(/Dispositivo revogado/).first()).toBeVisible();
  expect((await staff.request.get('/api/auth/me')).status()).toBe(401); await staffContext.close();
});
