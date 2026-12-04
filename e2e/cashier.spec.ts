import { expect, test } from '@playwright/test';

// US-05 across client + server: a guest orders at table 2, the cashier opens the bill,
// pays by card, and the table is no longer listed as occupied.
test('the cashier sees the bill of an occupied table and closes it after payment', async ({ page }) => {
  const dish = `E2E bill dish ${Date.now()}`;

  await page.goto('/');
  await page.getByLabel('Name').fill(dish);
  await page.getByLabel('Price (VND)').fill('45000');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: dish })).toBeVisible();

  await page.goto('/table/2');
  const line = page.locator('li.card').filter({ hasText: dish }); // the menu card, not the cart line
  await line.getByRole('button', { name: 'Add' }).click();
  await line.getByRole('button', { name: 'Add' }).click();
  await page.getByRole('button', { name: 'Send order' }).click();
  await expect(page.getByText(/Order sent/)).toBeVisible();

  await page.goto('/cashier');
  await page.getByRole('button', { name: 'Table 2', exact: true }).click();
  await expect(page.getByText(`${dish} × 2`)).toBeVisible();
  await expect(page.getByTestId('bill-total')).toHaveText('90.000 ₫');

  await page.getByLabel('Card').check();
  await page.getByRole('button', { name: 'Confirm payment' }).click();
  await expect(page.getByText('Paid by CARD. Table 2 is free.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Table 2', exact: true })).toHaveCount(0);
});
