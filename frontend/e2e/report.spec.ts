import { expect, myReports, newAccount, photographAndReview, register, signIn, startAsGuest, test } from './citizen';

test('a visitor reports an issue, files it officially and keeps the reference', async ({ page }) => {
  await startAsGuest(page);
  await photographAndReview(page, 'Garbage piled beside the bus stop');
  await page.getByRole('button', { name: 'Continue to filing options' }).click();

  await expect(page.getByRole('heading', { name: 'Assisted Filing Handoff' })).toBeVisible();
  const filed = page.getByRole('button', { name: "I've filed it" });
  await page.getByLabel(/Choose an official system/).selectOption('SAMPLE-e2e');
  await expect(page.getByLabel('Complaint text')).toHaveValue(/Garbage piled beside the bus stop/);
  await expect(page.getByRole('button', { name: /Copy and open .*SAMPLE/ })).toBeEnabled(); // fully loaded
  await expect(filed).toBeDisabled(); // nothing may be called filed before the official site was opened

  const officialSite = page.waitForEvent('popup');
  await page.getByRole('button', { name: /Copy and open .*SAMPLE/ }).click();
  await officialSite;
  await expect(page.getByText('Nothing has been filed by CivicFlow.')).toBeVisible();
  await expect(page.getByText('Ready to File')).toBeVisible();
  await filed.click();
  await expect(page.getByText(/citizen-reported, not verified by the authority/)).toBeVisible();

  const [{ id, civicflow_id }] = await myReports(page);
  await page.goto('/reports');
  await page.getByRole('link', { name: new RegExp(civicflow_id) }).click();
  await expect(page).toHaveURL(`/complaints/${id}`);
  await page.getByLabel('Official Grievance Reference').fill('SAMPLE-42');
  await page.getByRole('button', { name: 'Save Reference' }).click();
  await expect(page.getByText('Reported by You').nth(1)).toBeVisible();
  await expect(page.getByRole('img', { name: 'Saved complaint photo' })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Official Grievance Reference')).toHaveValue('SAMPLE-42');
  await expect(page.getByText('Verified by Official Channel')).toHaveCount(0);
});

test('an expired session does not lose the report being written', async ({ page }) => {
  const account = await register(page);
  await page.goto('/capture');
  await photographAndReview(page, 'Garbage left after the market');
  await page.context().clearCookies();
  await page.getByRole('button', { name: 'Save complaint draft' }).click();
  await expect(page.getByText(/Your sign-in has expired/)).toBeVisible();
  await page.getByRole('main').getByRole('button', { name: 'Sign In' }).click();
  await signIn(page, account);

  await expect(page.getByLabel('Confirmed Category')).toHaveValue('garbage_dumping');
  await expect(page.getByTestId('description-input')).toHaveValue('Garbage left after the market');
  await page.getByRole('button', { name: 'Save complaint draft' }).click();
  await expect(page.getByTestId('saved-draft-notice')).toBeVisible();
  expect(await myReports(page)).toMatchObject([{ status: 'DRAFT', description: 'Garbage left after the market' }]);
});

test('My Reports asks for sign-in after a session expires, then shows the reports', async ({ page }) => {
  const account = await register(page);
  await page.goto('/capture');
  await photographAndReview(page, 'Garbage seen before signing in again');
  await page.getByRole('button', { name: 'Save complaint draft' }).click();
  await expect(page.getByTestId('saved-draft-notice')).toBeVisible();
  await page.context().clearCookies();
  await page.getByRole('button', { name: 'My Reports' }).click();
  await expect(page.getByRole('alert')).toContainText('Sign in to see your reports');
  await expect(page.getByText(/No reports yet/)).toHaveCount(0);
  await page.getByRole('main').getByRole('link', { name: 'Sign In' }).click();
  await signIn(page, account);
  await expect(page).toHaveURL('/reports');
  await expect(page.getByText('Garbage seen before signing in again')).toBeVisible();
});

test('when the photo upload fails, retrying completes the same report instead of making a second', async ({ page }) => {
  await startAsGuest(page);
  await photographAndReview(page, 'Garbage by the lake gate');
  const init = '**/api/evidence/init';
  await page.route(init, route => route.fulfill({ status: 503, headers: { 'x-test-fault': '1' }, json: { error: { code: 'EVIDENCE_STORAGE_UNAVAILABLE', message: 'down' } } }));
  await page.getByRole('button', { name: 'Save complaint draft' }).click();
  await expect(page.getByText(/photo storage is unavailable/)).toBeVisible();
  await expect(page.getByTestId('saved-draft-notice')).toHaveCount(0);

  await page.unroute(init);
  await page.getByRole('button', { name: /Retry photo save|Save complaint draft/ }).click();
  await expect(page.getByTestId('saved-draft-notice')).toBeVisible();
  const reports = await myReports(page);
  expect(reports).toHaveLength(1);
  expect(reports[0].evidence).toHaveLength(1);
});

test('reports that cannot be loaded are not shown as "no reports"', async ({ page }) => {
  await register(page);
  const list = '**/api/complaints';
  await page.route(list, route => route.fulfill({ status: 500, headers: { 'x-test-fault': '1' }, json: { error: { code: 'INTERNAL_ERROR', message: 'x' } } }));
  await page.goto('/reports');
  await expect(page.getByRole('alert')).toHaveText('Your reports could not be loaded. Please try again.');
  await page.unroute(list);
  await page.getByRole('button', { name: 'Retry loading' }).click();
  await expect(page.getByText(/No reports yet/)).toBeVisible();
});

test('another person cannot open the report, its photo or its filing page', async ({ page, browser, baseURL }) => {
  await startAsGuest(page);
  await photographAndReview(page, 'Garbage near my own house');
  await page.getByRole('button', { name: 'Save complaint draft' }).click();
  await expect(page.getByTestId('saved-draft-notice')).toBeVisible();
  const [mine] = await myReports(page), photo = (mine.evidence[0] as { id: string }).id;

  const stranger = await browser.newContext({ baseURL });
  const headers = { 'X-Requested-With': 'XMLHttpRequest', 'X-Forwarded-For': '10.200.1.1, 1.1.1.1' }, account = newAccount();
  try {
    expect((await stranger.request.post('/api/auth/register', { headers, data: { ...account, consentGiven: true } })).status()).toBe(201);
    for (const path of [`complaints/${mine.id}`, `complaints/${mine.id}/handoff`, `evidence/${photo}/content`])
      expect((await stranger.request.get(`/api/${path}`)).status(), path).toBe(404);
    const theirPage = await stranger.newPage();
    await theirPage.goto(`/complaints/${mine.id}`);
    await expect(theirPage.getByRole('heading', { name: 'Report not found' })).toBeVisible();
    await expect(theirPage.getByText('Garbage near my own house')).toHaveCount(0);
  } finally {
    await stranger.request.delete('/api/me/data', { headers });
    await stranger.close();
  }
});
