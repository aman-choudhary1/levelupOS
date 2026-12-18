import { expect, test } from '@playwright/test';
import { login } from './helpers';

test.describe.configure({ mode: 'serial' });
const SHOTS = process.env.E2E_SHOTS_DIR;

test('daily tutor prompt and confirmed import', async ({ page, context }) => {
  await login(page);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/exam?tab=tutor&day=18');
  await expect(page.getByRole('heading', { name: 'Your Personal ChatGPT Tutor' })).toBeVisible();
  await page.getByRole('button', { name: 'Start Learning' }).click();
  const field = page.getByRole('textbox', { name: 'Full tutor prompt' });
  await expect(field).toHaveValue(/Round Robin/);
  const prompt = await field.inputValue();
  await page.getByRole('button', { name: 'Copy Full Tutor Prompt' }).click();
  await expect.poll(() => page.evaluate(async () => (await navigator.clipboard.readText()).replace(/\r\n/g, '\n'))).toBe(prompt);
  await expect(page.getByRole('link', { name: 'Open ChatGPT' })).toHaveAttribute('href', 'https://chatgpt.com/');
  const report = JSON.parse(prompt.slice(prompt.lastIndexOf('\n\n{') + 2));
  report.topicsPartiallyCompleted = [report.topicsRemaining.shift()];
  await page.getByRole('button', { name: 'Import Tutor Report' }).click();
  const dialog = page.getByRole('dialog', { name: 'Import Tutor Report' });
  await dialog.getByRole('textbox', { name: 'Tutor report JSON' }).fill(JSON.stringify(report, null, 2));
  await dialog.getByRole('button', { name: 'Preview changes' }).click();
  await expect(dialog.getByText('Proposed updates for Day 18')).toBeVisible();
  await dialog.getByRole('button', { name: 'Confirm import' }).click();
  await expect(page.getByText('Tutor report imported')).toBeVisible();
  await page.getByText('Syllabus coverage audit', { exact: true }).click();
  await expect(page.getByRole('table', { name: 'Syllabus coverage audit' })).toBeVisible();
});

test('60-day plan: structure, sessions, diagnostic, settings, reschedule, subject analytics', async ({ page }) => {
  await login(page);
  await page.goto('/exam?tab=plan');
  await expect(page.getByText(/40 learning · 6 checkpoints · 14 final/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/coverage: 87\/87 technical topics scheduled/)).toBeVisible();

  // Phase filter: 6 checkpoint days with a cumulative test button
  await page.getByRole('button', { name: 'Checkpoints (6)' }).click();
  await expect(page.getByRole('button', { name: /Start cumulative test/ })).toHaveCount(6);
  await page.getByRole('button', { name: 'All 60' }).click();

  // Day 18: sessions broken into concepts/examples/MCQs/mistakes/general with subtopics
  const day18 = page.locator('#plan-day-18');
  await day18.getByRole('button', { name: /plan · \d+ MCQs/ }).click();
  await expect(day18.getByText(/Concepts: CPU Scheduling/)).toBeVisible();
  await expect(day18.getByText(/FCFS · SJF · SRTF/)).toBeVisible();
  await expect(day18.getByText(/Worked examples & numericals: CPU Scheduling/)).toBeVisible();
  await expect(day18.getByText(/MCQ practice \(\d+ questions\)/)).toBeVisible();
  await expect(day18.getByText(/Mistake analysis & notes/)).toBeVisible();
  await expect(day18.getByText('Practice pending', { exact: true })
    .or(day18.getByText('Not started', { exact: true }))
    .or(day18.getByText('Learning', { exact: true })).first()).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/exam-plan.png`, fullPage: false });

  // Budget change re-proportions every day
  await page.getByRole('button', { name: 'Plan settings' }).click();
  await page.getByLabel(/Daily study time/).fill('150');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Plan settings saved')).toBeVisible();
  await expect(page.getByText('Daily budget').locator('..').getByText('2h 30m')).toBeVisible();

  // Reschedule dialog previews the checkpoint strategy
  await page.getByRole('button', { name: /Reschedule/ }).first().click();
  const dlg = page.getByRole('dialog', { name: 'Reschedule missed days' });
  await expect(dlg.getByText(/Plan will end on|No missed days/)).toBeVisible();
  await dlg.getByRole('button', { name: 'Cancel' }).click();

  // Day 1 diagnostic: 50 stratified questions, 60 minutes
  await page.locator('#plan-day-1').getByRole('button', { name: 'Start diagnostic (50 Q)' }).click();
  await expect(page).toHaveURL(/\/exam\/attempt\//);
  await expect(page.getByText('Q 1 / 50')).toBeVisible();
  await page.getByRole('radio').first().click();
  await page.getByRole('button', { name: 'Submit test' }).click();
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await expect(page).toHaveURL(/\/exam\/results\//);

  // Subject analytics on the overview
  await page.goto('/exam?tab=overview');
  await expect(page.getByText('Subject-wise performance')).toBeVisible();
  await expect(page.getByText('Net / Q', { exact: true })).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/exam-subjects.png`, fullPage: true });

  // Topic drawer shows depth, difficulty and the owner-only verification switch
  await page.goto('/exam?tab=syllabus');
  await page.getByRole('button', { name: /Operating System/ }).first().click();
  await page.getByText('CPU Scheduling', { exact: true }).click();
  await expect(page.getByText(/Expected depth:/)).toBeVisible();
  await expect(page.getByText('I checked this topic against the official syllabus')).toBeVisible();
});
