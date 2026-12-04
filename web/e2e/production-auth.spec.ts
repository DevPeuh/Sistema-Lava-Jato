import { test, expect } from '@playwright/test';

test.use({ trace: 'off' });
test('build de produção exige login mesmo com parâmetro demo', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173/?demo=1');
  await expect(page.getByRole('heading', { name: 'Entrar no lava-jato', exact: true })).toBeVisible();
  await expect(page.getByLabel('Perfil de demonstração')).toHaveCount(0);
  await expect(page.getByText('ABC1D23', { exact: true })).toHaveCount(0);
  expect((await page.request.get('http://127.0.0.1:4173/api/auth/me')).status()).toBe(401);
});
