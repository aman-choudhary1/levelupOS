import { expect, test } from '@playwright/test';
import { login } from './helpers';

test('mobile: navigation drawer, dashboard and planner are usable', async ({ page }) => {
  await login(page);
  await expect(page.getByText('Study today')).toBeVisible();
  // no horizontal page overflow
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('link', { name: 'Planner' }).click();
  await expect(page).toHaveURL(/\/planner/);
  await expect(page.getByRole('heading', { name: 'Planner' })).toBeVisible();
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('link', { name: 'CSPDCL Exam' }).click();
  await expect(page.getByText('Exam preparation')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your Personal ChatGPT Tutor' })).toBeVisible();
  await page.getByRole('button', { name: 'Start Learning' }).click();
  await expect(page.getByRole('textbox', { name: 'Full tutor prompt' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});
