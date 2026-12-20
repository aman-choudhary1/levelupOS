import { test, expect } from '@playwright/test';
import { login } from './helpers';

test('save a goal, analyse a role, record a recall and check in', async ({ page }) => {
  await login(page);
  await page.goto('/growth');
  await page.getByLabel('Current learning goal').fill('Database indexes');
  await page.getByLabel('Target role', { exact: true }).fill('Backend engineer');
  await page.getByRole('button', { name: 'Save direction' }).click();
  await expect(page.getByText(/Direction saved/)).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Current learning goal')).toHaveValue('Database indexes');
  await page.getByRole('tab', { name: 'Job match' }).click();
  await page.getByLabel('Job description').fill('We use PostgreSQL and Redis');
  await page.getByRole('button', { name: 'redis', exact: true }).click();
  await page.getByLabel('Your answer or link').fill('Cache with a TTL and invalidate on writes.');
  await page.getByRole('combobox', { name: 'How did you do?' }).click();
  await page.getByRole('option', { name: 'Needed a hint' }).click();
  await page.getByRole('button', { name: 'Save attempt and schedule recall' }).click();
  await expect(page.getByText(/redis · 1 attempt/)).toBeVisible();
  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByRole('button', { name: 'Open Today' }).click();
  await page.getByLabel('One outcome for today').fill('Test cache expiry');
  await page.getByLabel('Available minutes').fill('30');
  await page.getByRole('button', { name: /Preview my day/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('record a focus outcome and review the week', async ({ page }) => {
  await login(page);
  await page.goto('/focus?goal=Testing');
  await expect(page.getByLabel('What will you work on?')).toHaveValue('Testing');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'Quiet mode' }).click();
  await page.getByRole('combobox', { name: /Outcome before/ }).click();
  await page.getByRole('option', { name: 'Achieved' }).click();
  await page.getByLabel(/Thoughts, distractions/).fill('Next, test caching');
  await page.getByRole('button', { name: 'Finish & save' }).click();
  await expect(page.getByLabel('What will you work on?')).toBeVisible();
  await page.goto('/growth');
  await page.getByRole('tab',{name:'Weekly review'}).click();
  await expect(page.getByText(/Next, test caching/)).toBeVisible();
});
