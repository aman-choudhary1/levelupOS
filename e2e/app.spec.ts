import { expect, test } from '@playwright/test';
import { EMAIL, login } from './helpers';

test.describe.configure({ mode: 'serial' });

test('login rejects a wrong password and protects routes', async ({ page }) => {
  await page.goto('/planner');
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel('Email').fill(EMAIL);
  await page.getByLabel(/^Password/).fill('definitely-wrong-1');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Email or password is incorrect')).toBeVisible();
});

test('dashboard shows real data and next actions', async ({ page }) => {
  await login(page);
  await expect(page.getByText('Your next best moves')).toBeVisible();
  await expect(page.getByText('Study today')).toBeVisible();
  await expect(page.getByText('CSPDCL Programmer').first()).toBeVisible();
  await expect(page.getByText('Activity heatmap')).toBeVisible();
});

test('quick add parses natural language and the task appears in the planner', async ({ page }) => {
  await login(page);
  await page.keyboard.press('n');
  await page.getByLabel('What needs doing?').fill('Revise OS deadlocks today !high #study 45m');
  await expect(page.getByText(/Detected: due .* high · #study · 45 min/)).toBeVisible();
  await page.getByRole('button', { name: 'Add task' }).click();
  await expect(page.getByText('Task added')).toBeVisible();
  await page.goto('/planner');
  await expect(page.getByText('Revise OS deadlocks').first()).toBeVisible();
  // complete it
  await page.getByRole('checkbox', { name: 'Complete Revise OS deadlocks' }).check();
  await page.goto('/dashboard');
  await expect(page.getByText('1/1')).toBeVisible();
});

test('exam syllabus: provenance notice, complete a topic, revision scheduled', async ({ page }) => {
  await login(page);
  await page.goto('/exam?tab=syllabus');
  await expect(page.getByText(/not.*a verified official syllabus/i)).toBeVisible();
  await page.getByRole('button', { name: /Data Structures & Algorithms/ }).first().click();
  await page.getByRole('button', { name: 'Advance status of Complexity' }).click(); // → learning
  await page.getByRole('button', { name: 'Advance status of Complexity' }).click(); // → completed
  await expect(page.getByText(/review scheduled for tomorrow/)).toBeVisible();
  await page.goto('/exam?tab=plan');
  await expect(page.getByText('DAY 1', { exact: true })).toBeVisible();
});

test('question bank review unlocks a full mock with server scoring and results', async ({ page }) => {
  await login(page);
  await page.goto('/exam?tab=bank');
  await expect(page.getByText(/A full mock needs 80 \+ 20 reviewed/)).toBeVisible();
  // Review every starter question page by page (25 per page).
  for (let i = 0; i < 8; i++) {
    const drafts = page.getByText(/Drafts waiting for your review: (\d+)/);
    if (!(await drafts.isVisible())) break;
    await page.getByRole('combobox', { name: 'Status' }).click();
    await page.getByRole('option', { name: 'Draft' }).click();
    await page.getByLabel('Select page').check();
    await page.getByRole('button', { name: 'Mark reviewed' }).click();
    await expect(page.getByText(/marked reviewed/)).toBeVisible();
    await page.getByRole('combobox', { name: 'Status' }).click();
    await page.getByRole('option', { name: 'All' }).click();
  }
  await expect(page.getByText('You can generate full mocks.')).toBeVisible();

  await page.goto('/exam?tab=mocks');
  await page.getByRole('button', { name: 'New test' }).click();
  await page.getByRole('button', { name: 'Create & start' }).click();
  await expect(page).toHaveURL(/\/exam\/attempt\//);
  await expect(page.getByRole('timer')).toBeVisible();
  await expect(page.getByText('Q 1 / 100')).toBeVisible();
  // answer three questions with keyboard / clicks
  await page.getByRole('radio').first().click();
  await page.getByRole('button', { name: 'Save & next' }).click();
  await page.keyboard.press('b');
  await page.getByRole('button', { name: 'Save & next' }).click();
  await page.getByRole('button', { name: 'Mark for review' }).click();
  await expect(page.getByText('All answers saved')).toBeVisible();
  await page.getByRole('button', { name: 'Submit test' }).click();
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await expect(page).toHaveURL(/\/exam\/results\//);
  await expect(page.getByText('Net score')).toBeVisible();
  await expect(page.getByText('By section')).toBeVisible();
  await expect(page.getByText(/Skipped \(9[89]\)/)).toBeVisible();
});

test('focus session: start, pause, finish and log', async ({ page }) => {
  await login(page);
  await page.goto('/focus');
  await page.getByRole('button', { name: /Open focus/ }).click();
  await page.getByLabel('What will you work on?').fill('E2E focus block');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByText('Paused').first()).toBeVisible();
  // survives reload
  await page.reload();
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
  await page.getByRole('button', { name: 'Finish & save' }).click();
  await expect(page.getByText(/Saved .* of focus/)).toBeVisible();
});

test('jobs: add application, move stage, see history', async ({ page }) => {
  await login(page);
  await page.goto('/jobs');
  await page.getByRole('button', { name: 'Add application' }).first().click();
  await page.getByLabel('Company').fill('Acme Systems');
  await page.getByLabel('Role').fill('Backend Engineer');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Application added')).toBeVisible();
  await page.getByRole('button', { name: 'Change stage for Acme Systems' }).click();
  await page.getByRole('menuitem', { name: 'Move to Applied' }).click();
  await expect(page.getByText('Moved to Applied')).toBeVisible();
  await page.getByText('Acme Systems').first().click();
  await expect(page.getByText('Timeline')).toBeVisible();
  await expect(page.getByText(/Saved → /)).toBeVisible();
});

test('habits: create from template and check in', async ({ page }) => {
  await login(page);
  await page.goto('/habits');
  await page.getByRole('button', { name: 'Gym workout' }).click();
  await expect(page.getByText('Added "Gym workout"')).toBeVisible();
  const today = page.getByRole('button', { name: /Gym workout on \d{4}-\d{2}-\d{2}: none/ }).last();
  await today.click();
  await expect(page.getByRole('button', { name: /Gym workout on .*: DONE/ }).last()).toBeVisible();
});

test('knowledge base: create a note with markdown and render it', async ({ page }) => {
  await login(page);
  await page.goto('/notes');
  await page.getByRole('button', { name: 'Note', exact: true }).click();
  await page.getByLabel('Title').fill('Normalisation cheatsheet');
  await page.getByRole('textbox', { name: 'Markdown' }).fill('# 3NF\n\nNo **transitive** dependencies.');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { name: '3NF' })).toBeVisible();
});

test('DSA: log a solved attempt schedules a review', async ({ page }) => {
  await login(page);
  await page.goto('/dsa?tab=problems');
  await page.getByText('Two Sum').click();
  await page.getByRole('button', { name: 'Log attempt' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/Solved! First review scheduled/)).toBeVisible();
});

test('analytics and settings export work', async ({ page }) => {
  await login(page);
  await page.goto('/analytics');
  await expect(page.getByText('Study time').first()).toBeVisible();
  await page.goto('/settings?tab=data');
  const res = await page.request.get('/api/v1/backup/export');
  expect(res.status()).toBe(200);
  const json = await res.json();
  expect(json.app).toBe('levelup-os');
  expect(JSON.stringify(json)).not.toContain('passwordHash');
});

test('command palette search navigates', async ({ page }) => {
  await login(page);
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox', { name: 'Search commands' }).fill('habits');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/habits/);
});

test('logout ends the session', async ({ page }) => {
  await login(page);
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login/);
});
