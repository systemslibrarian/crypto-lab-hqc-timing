import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function openWithBenignResults(page: Page): Promise<void> {
	await page.route('**/src/engine.ts', async route => {
		const original = new URL(route.request().url());
		original.searchParams.set('engine-helpers', '1');
		const fixture = `
			export * from ${JSON.stringify(original.href)};
			export function timingAttack(secret, params, queries) {
				window.fixtureRuns = (window.fixtureRuns || 0) + 1;
				return {
					recovered: new Uint8Array(secret.length),
					perPosition: Array.from(secret, (bit, position) =>
						({ position, meanTime: 25, guessedBit: 0, correct: bit === 0 })),
					bitsCorrect: secret.length - secret.reduce((sum, bit) => sum + bit, 0),
					accuracy: 1 - secret.reduce((sum, bit) => sum + bit, 0) / secret.length,
					totalQueries: queries * secret.length,
					threshold: 25, observedGap: 0, observedZ: 0,
				};
			}
		`;
		await route.fulfill({ contentType: 'application/javascript', body: fixture });
	});
	await page.goto('.');
	await expect(page.locator('#lab-results .recovery-out')).toHaveCount(1);
}

test('an input edit immediately retires the previous timing result', async ({ page }) => {
	await openWithBenignResults(page);
	await page.locator('#weight').focus();
	await page.keyboard.press('ArrowRight');
	await expect(page.locator('#lab-results .recovery-out')).toHaveCount(0);
	await expect(page.locator('#lab-results')).toContainText('Settings changed');
	await expect(page.locator('#weight')).toBeFocused();

	await page.locator('#run').click();
	await expect(page.locator('#lab-results .recovery-out')).toHaveCount(1);
	await expect(page.locator('#lab-results')).not.toContainText('Settings changed');
});

test('editing during a queued run leaves the workbench ready for an explicit rerun', async ({ page }) => {
	await openWithBenignResults(page);
	const calls = await page.evaluate(() => Reflect.get(globalThis, 'fixtureRuns'));
	await page.locator('#run').evaluate(button => {
		(button as HTMLButtonElement).click();
		const noise = document.querySelector<HTMLInputElement>('#noise')!;
		noise.value = '4';
		noise.dispatchEvent(new Event('input', { bubbles: true }));
	});
	await expect(page.locator('#lab-results')).toContainText('Settings changed');
	await expect(page.locator('#run')).toBeEnabled();
	expect(await page.evaluate(() => Reflect.get(globalThis, 'fixtureRuns'))).toBe(calls);

	await page.locator('#ct').check();
	await expect(page.locator('#distinguisher')).toContainText('No signal');
	await expect(page.locator('#lab-results .recovery-out')).toHaveCount(0);
	const scan = await new AxeBuilder({ page }).include('#lab-controls').include('#lab-results')
		.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
	expect(scan.violations).toEqual([]);
});

test('a new secret draws once, keeps the lock, and does not strand either comparison result', async ({ page }) => {
	await openWithBenignResults(page);
	await page.locator('#seed-lock').click();
	await page.evaluate(() => {
		let calls = 0;
		Math.random = () => {
			Reflect.set(globalThis, 'fixtureSeedDraws', ++calls);
			return 0.625;
		};
	});
	await page.locator('#reroll').click();
	await expect(page.locator('#lab-results .recovery-out')).toHaveCount(1);
	await expect(page.locator('#seed-lock')).toHaveAttribute('aria-pressed', 'true');
	const seed = await page.locator('#seed-value').textContent();
	await page.locator('#compare').check();
	await expect(page.locator('#lab-results .recovery-out')).toHaveCount(2);
	await expect(page.locator('#seed-value')).toHaveText(seed!);
	expect(await page.evaluate(() => Reflect.get(globalThis, 'fixtureSeedDraws'))).toBe(1);
	await page.locator('#trials').press('ArrowLeft');
	await expect(page.locator('#lab-results .recovery-out')).toHaveCount(0);
});
