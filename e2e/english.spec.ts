import { expect, test } from '@playwright/test';
import { login } from './helpers';

const SHOTS = process.env.E2E_SHOTS_DIR;
// A fake microphone so recording works headless. Speech-to-text is not available headless, so typed answers are used.
test.use({ launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] }, permissions: ['microphone'] });

const ANSWER =
  'Good morning. Um, my name is Rohan and I am a software developer from Raipur. Basically I completed my B.Tech in computer science. In my final year I built a web app that helps students register for exams. I learned a lot about databases and testing, and I want to use these skills in your team.';

test('English: typed practice is analysed, scored and saved; streak updates', async ({ page }) => {
  await login(page);
  await page.goto('/english');
  await expect(page.getByRole('heading', { name: 'Speak with confidence' })).toBeVisible();
  await expect(page.getByTestId('practice-question')).not.toBeEmpty();

  await page.getByRole('button', { name: 'Type instead' }).click();
  await page.getByRole('textbox', { name: 'Transcript' }).fill(ANSWER);
  await page.getByLabel('Seconds spoken').fill('25');
  await page.getByRole('button', { name: 'Done editing' }).click();
  // Fillers are highlighted, metrics and tips appear.
  await expect(page.locator('mark').filter({ hasText: 'Um' })).toBeVisible();
  await expect(page.getByLabel(/Comfortable interview pace/)).toBeVisible();
  await expect(page.getByText(/fillers|Good pace|slow/).first()).toBeVisible();
  const score = Number(await page.getByTestId('take-score').textContent());
  expect(score).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Save attempt' }).click();
  await expect(page.getByRole('button', { name: 'Saved ✓' })).toBeVisible();
  await expect(page.getByText('1 🔥')).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/english-practice.png`, fullPage: true });

  // AI feedback shows exactly what would be sent (no key configured in tests).
  await page.getByRole('button', { name: 'AI feedback' }).click();
  await expect(page.getByText('Only this text is sent')).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();

  await page.getByRole('tab', { name: 'Progress' }).click();
  await expect(page.getByText('Score & confidence (last 20 answers)')).toBeVisible();
  await expect(page.getByText(/wpm · \d+ fillers/).first()).toBeVisible();
});

test('English: prepare an answer, phrases review, mock interview with the mic', async ({ page }) => {
  await login(page);
  await page.goto('/english?tab=bank');
  const first = page.getByTestId('bank-question').first();
  await first.getByRole('button', { name: 'Prepare answer' }).click();
  await first.getByRole('button', { name: /Insert (STAR|PREP|PPF) template/ }).click();
  await first.getByRole('button', { name: 'Save answer' }).click();
  await expect(page.getByText('Answer saved')).toBeVisible();
  await first.getByLabel('I can answer this confidently').click();
  await expect(first.getByLabel('I can answer this confidently')).toBeChecked();
  await expect(page.getByText(/^1\/\d+ answers ready$/)).toBeVisible();

  await page.getByRole('tab', { name: /Phrases/ }).click();
  const card = page.getByTestId('phrase-card');
  await expect(card).toBeVisible();
  const due = Number((await card.textContent())!.match(/(\d+) due today/)![1]);
  await card.getByRole('button', { name: 'Show answer' }).click();
  await card.getByRole('button', { name: 'Got it' }).click();
  if (due > 1) await expect(card).toContainText(`${due - 1} due today`);

  await page.getByRole('tab', { name: 'Mock interview' }).click();
  await page.getByLabel('Questions').click();
  await page.getByRole('option', { name: '3', exact: true }).click();
  await page.getByRole('button', { name: 'Start mock interview' }).click();
  for (let i = 0; i < 3; i++) {
    await expect(page.getByText(`Question ${i + 1} of 3`)).toBeVisible();
    await page.getByRole('button', { name: "I'm ready — start now" }).click();
    await expect(page.getByRole('button', { name: 'Stop recording' })).toBeVisible();
    await page.waitForTimeout(1500);
    await page.getByRole('button', { name: 'Stop recording' }).click();
    if (i < 2) await page.getByRole('button', { name: 'Next question' }).click();
  }
  await expect(page.getByText('Mock complete')).toBeVisible();
  await expect(page.getByRole('row')).toHaveCount(4);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/english-mock.png`, fullPage: true });
});
