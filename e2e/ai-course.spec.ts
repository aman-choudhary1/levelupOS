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
  await expect(next.getByRole('heading', { name: 'What Is Machine Learning' })).toBeVisible();
  await page.getByRole('button', { name: 'Job path', exact: true }).click();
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

test('ML reader, local Python, quizzes and portfolio', async ({ page }) => {
  await login(page);
  await page.goto('/ai-course');
  const add = page.getByRole('button', { name: 'Add course', exact: true });
  const path = page.getByRole('button', { name: 'Job Ready', exact: true });
  await expect(add.or(path)).toBeVisible();
  if (await add.isVisible()) await add.click();
  await path.click();
  await expect(page.getByText('From full-stack to AI engineering')).toBeVisible();
  await page.getByTestId('course-next').getByRole('button', { name: 'Open lesson', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Learning Objectives', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Visual lab' }).click();
  await expect(page.getByRole('slider')).toBeVisible();
  await page.getByRole('tab', { name: 'Python' }).click();
  await page.getByLabel('Python code').fill('def precision(tp,fp):\n    return tp/(tp+fp) if tp+fp else 0');
  await page.getByRole('button', { name: 'Run tests' }).click();
  await expect(page.getByText(/All checks passed/)).toBeVisible({ timeout: 12000 });
  await page.getByRole('button', { name: /Save passing solution/ }).click();
  await expect(page.getByText('Saved to Knowledge', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Quiz', exact: true }).click();
  const opts = page.locator('[data-testid=quiz-question]');
  await expect(opts.first()).toBeVisible();
  for (const item of await opts.all()) await item.getByRole('button').first().click();
  await page.getByRole('button', { name: 'Grade quiz' }).click();
  await expect(page.getByText(/correct · .*Saved/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Latest quiz/)).toBeVisible();
  await page.setViewportSize({ width: 380, height: 820 });
  await page.getByRole('button', { name: '← Course' }).click();
  await page.getByRole('button', { name: /Projects · 85/ }).click();
  await page.getByLabel('Search projects').pressSequentially('Personal AI Tutor', { delay: 65 });
  await expect(page.getByRole('button', { name: 'Create project with 5 milestones' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Create project with 5 milestones' }).click();
  await expect(page).toHaveURL(/projects\//);
  await expect(page.getByText('Define user story, baseline and acceptance tests')).toBeVisible();
});

test('Deep Mastery filters, recall and weekly review on mobile', async ({ page }) => {
  await login(page);
  await page.setViewportSize({ width: 380, height: 820 });
  await page.goto('/ai-course');
  const add = page.getByRole('button', { name: 'Add course', exact: true });
  const path = page.getByRole('button', { name: 'Deep Mastery', exact: true });
  await add.or(path).waitFor();
  if (await add.isVisible()) await add.click();
  await path.click();
  await expect(page.getByText('Deep Mastery · 529 lessons')).toBeVisible();
  await page.getByLabel('Search lessons').pressSequentially('what is machine learning', { delay: 45 });
  await page.getByRole('combobox', { name: 'Progress & practice' }).click();
  await page.getByRole('option', { name: 'With quiz' }).click();
  await page.getByTestId('course-lesson').getByRole('button', { name: 'What Is Machine Learning', exact: true }).click();
  await page.getByRole('tab', { name: 'Deep dive' }).click();
  await page.getByLabel('Assignment notes or repository link').fill('Baseline and test split');
  await page.getByRole('button', { name: 'Save assignment' }).click();
  await expect(page.getByText(/Assignment saved ·/)).toBeVisible();
  await page.getByLabel('My recall answer').fill('Check leakage');
  await page.getByRole('button', { name: 'Check my recall' }).click();
  await page.getByRole('button', { name: 'Need more practice' }).click();
  await expect(page.getByText(/Next recall ·/)).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: '← Course' }).click();
  await expect(page.getByLabel('Search lessons')).toHaveValue('what is machine learning');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByLabel('Search lessons')).toHaveValue('');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(380);
  await page.getByRole('button', { name: /Review ·/ }).click();
  await expect(page.getByText(/What Is Machine Learning · Retry recall/)).toBeVisible();
  await page.getByRole('button', { name: /Start weekly quiz/ }).click();
  const items = page.getByTestId('quiz-question');
  await expect(items.first()).toBeVisible();
  for (const item of await items.all()) await item.getByRole('button').first().click();
  await page.getByRole('button', { name: 'Grade quiz' }).click();
  await expect(page.getByText(/correct · .*Saved/)).toBeVisible();
});
