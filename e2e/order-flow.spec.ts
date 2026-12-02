import { expect, test } from '@playwright/test';

// Main ROMS flow across client + server: manager adds a dish (US-01),
// a guest orders it from table 1 (US-02), the kitchen sees it (US-03).
test('a new dish can be ordered by a guest and shows up in the kitchen', async ({ page }) => {
  const dish = `E2E dish ${Date.now()}`;

  await page.goto('/');
  await page.getByLabel('Name').fill(dish);
  await page.getByLabel('Price (VND)').fill('45000');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: dish })).toContainText('45.000');

  await page.goto('/table/1');
  await expect(page.getByRole('heading', { name: 'Table 1' })).toBeVisible();
  await page.getByRole('listitem').filter({ hasText: dish }).getByRole('button', { name: 'Add' }).click();
  await page.getByRole('button', { name: 'Send order' }).click();
  await expect(page.getByText('Order sent (1 item).')).toBeVisible();

  await page.goto('/table/1/orders');
  await expect(page.getByText(dish)).toBeVisible();

  await page.goto('/kitchen');
  const ticket = page.getByRole('listitem').filter({ hasText: dish });
  await expect(ticket).toContainText('Table 1');
  await expect(ticket).toContainText('× 1');
  await expect(ticket.getByRole('button', { name: 'Start' })).toBeVisible();
});
