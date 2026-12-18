import { expect, test } from '@playwright/test';
import { login } from './helpers';

const SHOTS = process.env.E2E_SHOTS_DIR;

test('AI from Scratch: add the course, continue, tick lessons, switch path, search', async ({ page }) => {
  await login(page);
  await page.goto('/ai-course');
  await expect(page.getByRole('heading', { name: 'AI Engineering from Scratch' })).toBeVisible();
  await page.getByRole('button', { name: 'Add course' }).click();
  await expect(page.getByText('Added 542 lessons')).toBeVisible();

  const next = page.getByTestId('course-next');
  await expect(next.getByRole('heading', { name: 'Dev Environment' })).toBeVisible();
  await expect(page.getByText('0/254')).toBeVisible();
  await next.getByRole('button', { name: 'Mark done' }).click();
  await expect(next.getByRole('heading', { name: 'Git & Collaboration' })).toBeVisible();
  await expect(page.getByText('1/254')).toBeVisible();

  // Tick a lesson in a phase.
  await page.getByRole('button', { name: /Math Foundations/ }).click();
  await page.getByRole('checkbox', { name: 'Done: Linear Algebra Intuition' }).click();
  await expect(page.getByRole('checkbox', { name: 'Done: Linear Algebra Intuition' })).toBeChecked();
  await expect(page.getByText('2/254')).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/ai-course.png`, fullPage: true });

  // Everything path counts all 542 lessons.
  await page.getByRole('button', { name: 'Everything' }).click();
  await expect(page.getByText('2/542').first()).toBeVisible();

  // Search across all phases.
  await page.getByLabel('Search lessons').fill('mcp fundamentals');
  await expect(page.getByTestId('course-lesson').filter({ hasText: 'MCP Fundamentals' })).toBeVisible();
});
