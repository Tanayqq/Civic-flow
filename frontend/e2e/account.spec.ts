import fs from 'fs';
import { expect, photographAndReview, register, signIn, startAsGuest, test } from './citizen';

test('register, sign out, a wrong password, then sign in again', async ({ page }) => {
  const account = await register(page);
  await page.getByRole('button', { name: 'Sign Out' }).click();
  await expect(page.getByRole('banner').getByRole('button', { name: 'Sign In' })).toBeVisible();
  await page.goto('/login');
  await signIn(page, { ...account, password: 'not the right password' });
  await expect(page.getByRole('alert')).toHaveText(/invalid/i);
  await signIn(page, account);
  await expect(page.getByRole('button', { name: 'Sign Out' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Sign Out' })).toBeVisible();
});

test('a visitor who registers keeps the report they already saved', async ({ page }) => {
  await startAsGuest(page);
  await photographAndReview(page, 'Garbage saved before registering');
  await page.getByRole('button', { name: 'Save complaint draft' }).click();
  await expect(page.getByTestId('saved-draft-notice')).toBeVisible();
  await register(page);
  await page.goto('/reports');
  await expect(page.getByText('Garbage saved before registering')).toBeVisible();
});

test('Kannada stays chosen after a reload', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'ಕನ್ನಡ' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'English' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/[\u0C80-\u0CFF]/);
});

test('download my data, then delete the account for good', async ({ page }) => {
  const account = await register(page);
  await page.goto('/capture');
  await photographAndReview(page, 'Garbage in my exported data');
  await page.getByRole('button', { name: 'Save complaint draft' }).click();
  await expect(page.getByTestId('saved-draft-notice')).toBeVisible();

  await page.goto('/trust');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download my data' }).click();
  const file = fs.readFileSync(await (await download).path(), 'utf8');
  expect(file).toContain('Garbage in my exported data');
  expect(file).not.toMatch(/password_hash|\$2[aby]\$/);

  const remove = page.getByRole('button', { name: 'Delete my data' });
  await expect(remove).toBeDisabled();
  await page.getByRole('checkbox').check();
  await remove.click();
  await expect(page.getByText(/have been deleted/)).toBeVisible();
  await page.goto('/login');
  await signIn(page, account);
  await expect(page.getByText(/invalid/i)).toBeVisible();
  expect((await page.context().request.get('/api/complaints')).status()).toBe(401);
});
