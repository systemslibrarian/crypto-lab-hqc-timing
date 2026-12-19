import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const SOLUTION = readFileSync(new URL('../python/solutions/mean_sort.py', import.meta.url), 'utf8');

test('Python Challenge recovers support and the constant-time control stays at chance', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('./#challenge');
  await expect(page.locator('#challenge h2').first()).toHaveText('Challenge');
  await expect(page.locator('#lecture-reading h2')).toHaveText('Further reading');
  await expect(page.locator('#lecture-reading li')).toHaveCount(5);
  await expect(page.locator('#student-python-kit a')).toHaveAttribute('href', 'hqc-timing-python-kit.zip');
  await page.locator('#student-code').fill(SOLUTION);
  await page.locator('#student-trials').fill('10');
  await page.locator('#student-run').click();
  await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete', { timeout: 150_000 });
  await expect(page.locator('#student-wins')).toHaveText('10');
  await expect(page.locator('#student-stat-explanation')).toContainText('1/1,820');

  await page.locator('#student-exercise').selectOption('hqc-timing-constant-time-control');
  await page.locator('#student-code').fill(SOLUTION);
  await page.locator('#student-trials').fill('10');
  await page.locator('#student-run').click();
  await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete', { timeout: 150_000 });
  await expect(page.locator('#student-wins')).toHaveText('0');
  const audit = await new AxeBuilder({ page }).include('#challenge').include('#lecture-reading').analyze();
  expect(audit.violations).toEqual([]);
});
