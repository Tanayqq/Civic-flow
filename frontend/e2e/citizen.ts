import { test as base, expect, type Page } from '@playwright/test';
import { randomBytes, randomUUID } from 'crypto';

export { expect };

/** Every test gets its own visitor: a separate browser profile and network address, no internet, and its data deleted afterwards. */
export const test = base.extend<{ page: Page }>({
  page: async ({ page, baseURL }, use) => {
    const [a, b, c] = randomBytes(3), serverErrors: string[] = [], crashes: string[] = [];
    // On the whole visit, so a tab opened for an official site cannot reach the internet either.
    await page.context().route('**/*', route => {
      const url = route.request().url();
      if (!url.startsWith(baseURL!) && !/^(blob|data):/.test(url)) return route.abort();
      return route.continue({ headers: { ...route.request().headers(), 'x-forwarded-for': `10.${a}.${b}.${c}, 1.1.1.1` } });
    });
    page.on('pageerror', error => crashes.push(error.message));
    page.on('response', response => { if (response.status() >= 500 && !response.headers()['x-test-fault']) serverErrors.push(`${response.status()} ${response.url()}`); });
    await use(page);
    await page.context().request.delete('/api/me/data', { headers: { 'X-Requested-With': 'XMLHttpRequest' } });
    expect({ serverErrors, crashes }).toEqual({ serverErrors: [], crashes: [] });
  },
});

export const newAccount = () => ({ name: 'Asha Sample', email: `e2e-${randomUUID()}@example.com`, password: randomBytes(12).toString('hex') });

export async function register(page: Page, account = newAccount()) {
  await page.goto('/register');
  await page.getByPlaceholder('e.g. Ramesh Kumar').fill(account.name);
  await page.getByPlaceholder('citizen@bengaluru.in').fill(account.email);
  await page.getByPlaceholder(/Minimum 15 characters/).fill(account.password);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Register Account' }).click();
  await expect(page.getByRole('button', { name: 'Sign Out' })).toBeVisible();
  return account;
}

export async function signIn(page: Page, { email, password }: { email: string; password: string }) {
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(password);
  await page.getByRole('main').getByRole('button', { name: 'Sign In' }).click();
}

export async function startAsGuest(page: Page) {
  await page.goto('/capture');
  const go = page.getByRole('button', { name: 'Continue without an account' });
  await expect(go).toBeDisabled();
  await page.getByRole('checkbox').check();
  await go.click();
}

/** From the open camera to the review screen, with a category and description chosen. */
export async function photographAndReview(page: Page, description: string) {
  await expect(page.getByText(/High Accuracy/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Capture Photo' }).click();
  await page.getByLabel(/Issue Description/).fill(description);
  await page.getByRole('button', { name: 'Proceed to Review' }).click();
  await expect(page.getByRole('heading', { name: 'Review & Verification' })).toBeVisible();
  await page.getByLabel('Confirmed Category').selectOption('garbage_dumping');
  await expect(page.getByRole('button', { name: 'Save complaint draft' })).toBeEnabled();
}

export const myReports = async (page: Page) =>
  (await (await page.context().request.get('/api/complaints')).json()).data.complaints as { id: string; status: string; description: string; civicflow_id: string; evidence: unknown[] }[];
