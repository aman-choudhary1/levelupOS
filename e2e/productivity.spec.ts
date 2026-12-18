import { expect, test } from '@playwright/test';
import { login } from './helpers';

test.describe.configure({ mode: 'serial' });
const SHOTS = process.env.E2E_SHOTS_DIR;

test('Today: plan my day → apply → focus with distraction → shutdown → time audit', async ({ page }) => {
  await login(page);
  await page.goto('/today');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Aman');

  // Plan tomorrow (full day, deterministic regardless of the current time)
  await page.getByRole('button', { name: 'Plan tomorrow' }).click();
  const dialog = page.getByRole('dialog', { name: /Plan tomorrow/ });
  await expect(dialog.getByText(/Day \d+:|Concepts:|Worked examples/).first()).toBeVisible({ timeout: 20_000 });
  await expect(dialog.getByText('Your focus hours').or(dialog.getByText(/Typical focus curve|Learned from/))).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/plan-dialog.png` });
  await dialog.getByRole('button', { name: /^Apply \d+ blocks$/ }).click();
  await expect(page.getByText(/Day planned: \d+ new block/)).toBeVisible();

  // Plan today too (rest of the day) and start focus from a block
  await page.getByRole('button', { name: /Plan my day|Re-plan rest of day/ }).first().click();
  const today = page.getByRole('dialog');
  await expect(today.getByRole('button', { name: /^Apply \d+ blocks$|^Apply 0 blocks$/ })).toBeVisible({ timeout: 20_000 });
  if (await today.getByRole('button', { name: /^Apply [1-9]\d* blocks$/ }).isEnabled().catch(() => false)) {
    await today.getByRole('button', { name: /^Apply \d+ blocks$/ }).click();
    // the timeline must show the new blocks right away
    await expect(page.getByRole('list', { name: /Day timeline/ }).getByRole('listitem').first()).toBeVisible();
  } else {
    await today.getByRole('button', { name: 'Cancel' }).click();
  }
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/today.png`, fullPage: true });

  // Focus page: start a session and log a distraction
  await page.goto('/focus');
  await page.getByRole('button', { name: /Open focus/ }).click();
  await page.getByLabel('What will you work on?').fill('E2E deep work');
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('button', { name: '📱 Phone' }).click();
  await expect(page.getByText(/Logged: Phone/)).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/focus-distraction.png` });
  await page.getByRole('button', { name: 'Finish & save' }).click();

  // Shutdown ritual
  await page.goto('/today');
  await page.getByRole('button', { name: 'Shut down', exact: true }).click();
  const sd = page.getByRole('dialog', { name: /Shut down your day/ });
  await expect(sd.getByText('Focused')).toBeVisible();
  await sd.getByLabel('Tomorrow priority 1').fill('Full mock test');
  await sd.getByLabel('What went well?').fill('Planned and stuck to it');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/shutdown.png` });
  await sd.getByRole('button', { name: 'Shut down day' }).click();
  await expect(page.getByRole('heading', { name: /Day closed/ })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();

  // Time audit reflects the distraction
  await page.goto('/time-audit');
  await expect(page.getByText('What steals your focus')).toBeVisible();
  await expect(page.getByText('📱 Phone').first()).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/time-audit.png`, fullPage: true });
});

test('drag & drop: move and resize blocks in the plan, then reschedule on the Today timeline', async ({ page }) => {
  await login(page);
  await page.goto('/today');
  await page.getByRole('button', { name: 'Plan tomorrow' }).click();
  const dialog = page.getByRole('dialog', { name: /Plan tomorrow/ });
  const blocks = dialog.getByRole('listitem').filter({ hasNotText: 'fixed' });
  await expect(blocks.first()).toBeVisible({ timeout: 20_000 });

  // 1) drag the first movable block down by ~1 hour with the mouse
  const first = blocks.first();
  const before = (await first.getAttribute('aria-label'))!;
  const box = (await first.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 8);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 8 + 35, { steps: 4 });
  await page.mouse.move(box.x + box.width / 2, box.y + 8 + 70, { steps: 4 });
  await page.mouse.up();
  const title = before.split(',')[0];
  const moved = dialog.getByRole('listitem').filter({ hasText: title }).first();
  await expect(moved).not.toHaveAttribute('aria-label', before);

  // 2) keyboard: Alt+ArrowDown makes it 5 minutes longer
  const labelAfterDrag = (await moved.getAttribute('aria-label'))!;
  await moved.focus();
  await page.keyboard.press('Alt+ArrowDown');
  await expect(moved).not.toHaveAttribute('aria-label', labelAfterDrag);

  // 3) send a block to the tray and bring it back with +
  await moved.focus();
  await page.keyboard.press('Delete');
  await expect(dialog.getByText('Not on the timeline')).toBeVisible();
  await dialog.getByRole('button', { name: /^Place .* in the first free slot$/ }).first().click();
  // 4) undo restores the previous arrangement
  await dialog.getByRole('button', { name: 'Undo' }).click();
  await expect(dialog.getByText('Not on the timeline')).toBeVisible();
  await dialog.getByRole('button', { name: /^Place .* in the first free slot$/ }).first().click();
  if (process.env.E2E_SHOTS_DIR) await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/plan-dnd.png` });
  await dialog.getByRole('button', { name: /^Apply \d+ blocks$/ }).click();
  await expect(page.getByText(/Day planned/)).toBeVisible();

  // 5) Today timeline: drag a task block and see it rescheduled
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByLabel('What needs doing?').fill('Drag me task 30m');
  await page.getByRole('button', { name: 'Add task' }).click();
  await expect(page.getByText('Not time-blocked')).toBeVisible();
  await page.getByRole('button', { name: /^Place Drag me task in the first free slot$/ }).click();
  await expect(page.getByText(/^Moved to \d\d:\d\d–\d\d:\d\d$/)).toBeVisible();
  const item = page.getByRole('listitem', { name: /^Drag me task, / });
  const label1 = (await item.getAttribute('aria-label'))!;
  const b2 = (await item.boundingBox())!;
  await page.mouse.move(b2.x + b2.width / 2, b2.y + 6);
  await page.mouse.down();
  await page.mouse.move(b2.x + b2.width / 2, b2.y + 6 - 40, { steps: 5 });
  await page.mouse.up();
  await expect(item).not.toHaveAttribute('aria-label', label1);
  if (process.env.E2E_SHOTS_DIR) await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/today-dnd.png` });
});
