import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const SOLUTION = readFileSync(new URL('../python/solutions/mean_sort.py', import.meta.url), 'utf8');
const WORDS = JSON.parse(readFileSync(new URL('../python/fixtures/messages.json', import.meta.url), 'utf8')) as {
  errors: Record<string, string>;
};
const FULL_PLAN = `def recover(oracle) -> bytes:
    oracle.info()
    for i in range(16):
        for _ in range(16):
            oracle.measure(i)
`;

test('Python Challenge recovers support and the constant-time control stays at chance', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('./#challenge');
  await expect(page.locator('#challenge h2').first()).toHaveText('Challenge');
  await expect(page.locator('#further-reading h2')).toHaveText('Further reading');
  await expect(page.locator('main #further-reading')).toHaveCount(0);
  await expect(page.locator('#further-reading li')).toHaveCount(7);
  await expect(page.locator('#further-reading a[href="https://doi.org/10.3934/amc.2020126"]')).toBeVisible();
  await expect(page.locator('#student-python-kit a')).toHaveAttribute('href', 'hqc-timing-python-kit.zip');
  await page.locator('#student-code').fill(SOLUTION);
  await page.locator('#student-trials').fill('10');
  await page.locator('#student-run').click();
  await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete', { timeout: 150_000 });
  expect(Number(await page.locator('#student-wins').textContent())).toBeGreaterThanOrEqual(9);
  await expect(page.locator('#student-stat-explanation')).toContainText('1/1,820');

  await page.locator('#student-exercise').selectOption('hqc-timing-constant-time-control');
  await page.locator('#student-code').fill(SOLUTION);
  await page.locator('#student-trials').fill('10');
  await page.locator('#student-run').click();
  await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete', { timeout: 150_000 });
  expect(Number(await page.locator('#student-wins').textContent())).toBeLessThanOrEqual(1);
  const audit = await new AxeBuilder({ page }).include('#challenge').include('#further-reading').analyze();
  expect(audit.violations).toEqual([]);
});

test('Challenge errors close the run and a later Python run starts clean', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('./#challenge');
  for (const source of [
    'def recover(oracle) -> bytes:\n    raise RuntimeError("student marker")\n',
    'def recover(oracle) -> bytes:\n    return "wrong type"\n',
    'def recover(oracle) -> bytes:\n    while True:\n        pass\n',
  ]) {
    await page.locator('#student-code').fill(source);
    await page.locator('#student-run').click();
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'error', { timeout: 90_000 });
  }
  await page.locator('#student-code').fill(SOLUTION);
  await page.locator('#student-trials').fill('10');
  await page.locator('#student-run').click();
  await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete', { timeout: 150_000 });
  expect(Number(await page.locator('#student-wins').textContent())).toBeGreaterThanOrEqual(9);
  const runId = await page.locator('#student-state').getAttribute('data-run-id');
  await page.locator('#student-code').dispatchEvent('input');
  await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete');
  await page.locator('#student-code').fill(`${SOLUTION}\n# edit\n`);
  await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'retired');
  await page.locator('#student-run').click();
  await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete', { timeout: 150_000 });
  expect(await page.locator('#student-state').getAttribute('data-run-id')).not.toBe(runId);
});

test('Challenge handles runtime failure and keeps the take-home kit available', async ({ page }) => {
  test.setTimeout(120_000);
  await page.route('**/pyodide/**', (route) => route.abort());
  await page.goto('./#challenge');
  await page.locator('#student-code').fill(SOLUTION);
  await page.locator('#student-run').click();
  await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'error', { timeout: 90_000 });
  await expect(page.locator('#student-python-kit a')).toBeVisible();
});

test('the starter runs, prints its samples and only guesses', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('./#challenge');
  // The text asks for a prediction; it does not give the attack away.
  await expect(page.locator('#student-card')).toContainText('How many errors are left after a flip at a secret position');
  await expect(page.locator('#student-code')).toHaveValue(/# TODO/);
  await page.locator('#student-trials').fill('10');
  await page.locator('#student-run').click();
  await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete', { timeout: 150_000 });
  // Ten blind guesses at 1/1,820: two or more wins have probability 0.00001.
  expect(Number(await page.locator('#student-wins').textContent())).toBeLessThanOrEqual(1);
  await expect(page.locator('#student-output')).toContainText('flip at 0: [');
  await expect(page.getByRole('region', { name: 'Printed text of the last game' })).toBeVisible();
  const audit = await new AxeBuilder({ page }).include('#challenge').analyze();
  expect(audit.violations).toEqual([]);
});

test('misuse ends the batch with the words the student sees', async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto('./#challenge');
  const cases: [string, string][] = [
    ['def recover(oracle) -> bytes:\n    oracle.measure(16)\n    return bytes([15, 0])\n', WORDS.errors.measure_input!],
    ['def recover(oracle) -> bytes:\n    try:\n        oracle.measure(True)\n    except BaseException:\n        pass\n    return bytes([15, 0])\n', WORDS.errors.measure_input!],
    [`${FULL_PLAN}    return bytes([1, 0])\n`, WORDS.errors.answer_weight!.replace('{count}', '1')],
    [`${FULL_PLAN}    oracle.measure(0)\n    return bytes([15, 0])\n`, WORDS.errors.shared_over_budget!.replace('{count}', '257')],
    [`${FULL_PLAN}    return bytes([oracle._support])\n`, "The oracle has no method '_support'"],
  ];
  for (const [source, words] of cases) {
    await page.locator('#student-code').fill(source);
    await page.locator('#student-trials').fill('10');
    await page.locator('#student-run').click();
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'error', { timeout: 90_000 });
    await expect(page.locator('#student-state')).toContainText(words);
    await expect(page.locator('#student-wins')).toHaveText('0');
  }
});
