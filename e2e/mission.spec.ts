import { expect, test } from '@playwright/test';
import { login } from './helpers';

const SHOTS = process.env.E2E_SHOTS_DIR;

test('Mission control shows readiness scores, ranked actions and the Now panel', async ({ page, baseURL }) => {
  await login(page);
  await page.goto('/readiness');
  await expect(page.getByRole('heading', { name: 'Am I ready?' })).toBeVisible();
  await expect(page.getByText('CSPDCL exam readiness')).toBeVisible();
  await expect(page.getByText('Interview readiness')).toBeVisible();
  await expect(page.getByText('Topic mastery')).toBeVisible();
  await expect(page.getByText('Communication')).toBeVisible();
  await expect(page.getByTestId('next-actions').getByRole('link').first()).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/mission-control.png`, fullPage: true });

  await page.getByRole('button', { name: 'What should I do now' }).click();
  const panel = page.getByTestId('now-panel');
  await expect(panel.getByText(/No plan for today yet|Free slot|Now ·|Starts in/)).toBeVisible();
  await panel.getByRole('button', { name: 'Open mission control' }).click();
  await expect(page).toHaveURL(/\/readiness$/);

  // The installable-app manifest is served.
  const m = await page.request.get(`${baseURL}/manifest.webmanifest`);
  expect(m.ok()).toBeTruthy();
  expect((await m.json()).short_name).toBe('LevelUp');
});

test('Mistake review: reveal the answer and grade it', async ({ page, baseURL }) => {
  await login(page);
  const csrf = (await page.context().cookies()).find((c) => c.name === 'lu_csrf')?.value ?? '';
  const res = await page.request.post('/api/v1/mistakes', {
    headers: { Origin: baseURL!, 'X-CSRF-Token': csrf },
    data: { title: 'Which normal form removes transitive dependencies?', correctAnswer: '3NF', note: 'Mixed up 2NF and 3NF' },
  });
  expect(res.ok(), await res.text()).toBeTruthy();

  await page.goto('/revisions?tab=mistakes');
  await expect(page.getByText('Mistake review')).toBeVisible();
  // Mistakes logged today become due tomorrow — practise all open ones now.
  await page.getByRole('button', { name: 'Practise all open mistakes' }).click();
  const Q = 'Which normal form removes transitive dependencies?';
  const card = page.getByTestId('mistake-card');
  await expect(card).toBeVisible();
  // Other tests may have logged older mistakes first; grade them until ours is on top.
  for (let i = 0; i < 30 && !(await card.getByText(Q).isVisible()); i++) {
    await card.getByRole('button', { name: /Reveal answer/ }).click();
    await card.getByRole('button', { name: 'Good' }).click();
    await page.waitForTimeout(300);
  }
  await expect(card.getByText(Q)).toBeVisible();
  await card.getByRole('button', { name: /Reveal answer/ }).click();
  await expect(card.getByText('3NF', { exact: true })).toBeVisible();
  await card.getByRole('button', { name: 'Good' }).click();
  await expect(page.getByText(Q)).toHaveCount(0);
});
