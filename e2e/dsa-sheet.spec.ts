import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import ExcelJS from 'exceljs';
import { expect, test } from '@playwright/test';
import { login } from './helpers';

const SHOTS = process.env.E2E_SHOTS_DIR;

async function makeSheet(): Promise<string> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('DSA');
  ws.addRow(['Pattern', 'Question', 'Link 1', 'Link 2', 'Link 3']);
  ws.addRow(['', '1. Pattern: Two Pointers']);
  ws.addRow(['Done', 'Pair with Target Sum (easy)', 'https://leetcode.com/problems/two-sum-ii-input-array-is-sorted/description/']);
  ws.addRow(['Done', 'Rearrange 0 and 1', 'https://www.geeksforgeeks.org/problems/segregate-0s-and-1s5106/1']);
  ws.addRow([
    'Done',
    'Remove Duplicates (easy)',
    'https://leetcode.com/problems/remove-duplicates-from-sorted-list/',
    'https://leetcode.com/problems/remove-duplicates-from-sorted-array/description/',
    'https://leetcode.com/problems/remove-duplicates-from-sorted-array-ii/',
  ]);
  ws.addRow(['', 'Squaring a Sorted Array (easy)', 'https://leetcode.com/problems/squares-of-a-sorted-array/']);
  ws.addRow(['', '2. Pattern: Fast & Slow Pointers']);
  // A linked cell, as Excel stores it when the text is not the URL itself.
  ws.addRow(['', 'LinkedList Cycle (easy)', { text: 'LeetCode', hyperlink: 'https://leetcode.com/problems/linked-list-cycle/' }]);
  ws.addRow(['', 'Happy Number (medium)', 'https://leetcode.com/problems/happy-number/']);
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dsa-sheet-')), 'my-dsa-sheet.xlsx');
  await wb.xlsx.writeFile(file);
  return file;
}

test('DSA: import an Excel sheet and track it', async ({ page }) => {
  const file = await makeSheet();
  await login(page);
  await page.goto('/dsa');
  await page.getByRole('button', { name: 'Import sheet' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Import your DSA sheet' });
  await dialog.getByTestId('sheet-file').setInputFiles(file);
  await expect(dialog.getByText('6 questions', { exact: true })).toBeVisible();
  await expect(dialog.getByText('2 patterns')).toBeVisible();
  await expect(dialog.getByText('3 marked done')).toBeVisible();
  await expect(dialog.getByText(/6 new/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Import 6 questions' }).click();

  await expect(page.getByTestId('sheet-progress')).toContainText('3');
  await expect(page.getByTestId('sheet-progress')).toContainText('/ 6 solved');
  await expect(page.getByTestId('sheet-section')).toHaveCount(2);
  await expect(page.getByText('Next up in your sheet')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Squaring a Sorted Array' })).toBeVisible();

  // Section of the next problem is open; tick it done from the list.
  await page.getByRole('checkbox', { name: 'Done: Squaring a Sorted Array' }).check();
  await expect(page.getByTestId('sheet-progress')).toContainText('4');
  await expect(page.getByText('1 solved this week')).toBeVisible();

  // Second section: the linked "LeetCode" cell became the problem link.
  await page.getByRole('button', { name: /Fast & Slow Pointers/ }).click();
  const row = page.getByTestId('sheet-row').filter({ hasText: 'LinkedList Cycle' });
  await expect(row.getByRole('link', { name: 'LeetCode' }).first()).toHaveAttribute('href', 'https://leetcode.com/problems/linked-list-cycle/');

  // Three links on one problem; drawer shows sheet section.
  await page.getByRole('button', { name: /Two Pointers/ }).click();
  await page.getByText('Remove Duplicates', { exact: true }).click();
  await expect(page.getByRole('link', { name: /Link 3/ })).toBeVisible();
  await expect(page.getByText('Sheet: Two Pointers')).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/dsa-drawer.png` });
  await page.getByRole('button', { name: 'Close' }).click();

  // Filters
  await page.getByRole('button', { name: 'To do' }).click();
  await expect(page.getByTestId('sheet-row')).toHaveCount(2);
  await page.getByRole('button', { name: 'All', exact: true }).click();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/dsa-sheet.png`, fullPage: true });

  // Re-import is safe: nothing new, progress kept.
  await page.getByRole('button', { name: 'Re-import sheet' }).click();
  await dialog.getByTestId('sheet-file').setInputFiles(file);
  await expect(dialog.getByText(/0 new · 0 updated · 6 unchanged/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByTestId('sheet-progress')).toContainText('4');
});
