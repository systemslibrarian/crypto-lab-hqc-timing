import AxeBuilder from '@axe-core/playwright';
import { auditControlNames, formatControlNameFailures } from './control-names';
import { expect, test, type Page } from '@playwright/test';

async function slider(page: Page, id: string, value: number) {
	await page.locator(`#${id}`).evaluate((node, v) => {
		(node as HTMLInputElement).value = String(v);
		node.dispatchEvent(new Event('input', { bubbles: true }));
	}, value);
}

test('history and defense distinguish individual reports and supported builds', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('.');
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute(
    'content', /zero-signal control does not establish that a real implementation is constant-time/,
  );
  const history = page.getByRole('region', { name: 'Four Leaks, One Scheme' });
  await expect(history).toContainText('different implementations and attack conditions');
  await expect(history).toContainText('Measured BCH decoding time varied with error weight');
  await expect(history.getByRole('link', { name: /Don’t Reject This/ }))
    .toHaveAttribute('href', 'https://doi.org/10.46586/tches.v2022.i3.223-263');
  await expect(history.getByRole('link', { name: /Breaking Optimized HQC/ }))
    .toHaveAttribute('href', 'https://doi.org/10.1007/978-3-032-35398-6_8');
  const defense = page.getByRole('region', { name: 'Closing the Channel' });
  await expect(defense).toContainText('Check the emitted instructions and memory accesses');
  const scan = await new AxeBuilder({ page }).include('[aria-labelledby="timeline-heading"]')
    .include('[aria-labelledby="defenses-heading"]').withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});

test('query-scaling explanation follows z = t·√N/σ', async ({ page }) => {
	await page.goto('.');
	await page.getByText('The math', { exact: true }).click();
	const math = page.locator('.dist-math');
	await expect(math).toContainText('Doubling the per-query noise requires four times as many samples');
	await expect(math).toContainText('Halving the per-query noise requires one-quarter as many');
	await expect(math).not.toContainText('halving the noise floor costs four times');
	await expect(math).toContainText('four times as many independent samples halve the standard error');
	await expect(math).toContainText('cannot establish that a real decoder is constant-time');
	await expect(math).toContainText('ideal midpoint threshold');
	await expect(math).toContainText('about 0.135% error per bit');
	await expect(math).toContainText('Individual runs can still miss bits.');
	await page.getByText('Which parts come from real HQC research?', { exact: true }).click();
	await expect(page.locator('.why-details')).toContainText('The times are synthetic.');
	await expect(page.locator('.hero-metric-card')).toContainText('2020 HQC-128-1');
	await expect(page.locator('.hero-metric-card')).toContainText('5,441 requests');
	await expect(page.locator('.attack-flow').getByRole('link', { name: /Wafo-Tapa et al./ })).toHaveAttribute(
		'href', 'https://doi.org/10.3934/amc.2020126',
	);
	await expect(page.getByRole('link', { name: /Divide and Surrender/ })).toHaveAttribute(
		'href', 'https://www.usenix.org/conference/usenixsecurity24/presentation/schr%C3%B6der',
	);
});

test('no timing signal still allows a majority-class baseline', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('.');
	await page.locator('#ct').check();
	const panel = page.locator('#distinguisher');
	await expect(panel.getByRole('status')).toHaveText('No signal');
	await expect(panel).toContainText('The ideal symmetric prediction is 50% error.');
	await expect(panel).toContainText('matches 27 of 32 bits without any timing measurements');
	await slider(page, 'weight', 10);
	await expect(panel).toContainText('matches 22 of 32 bits without any timing measurements');
	await expect(panel).toContainText('Timing adds no information about which positions are errors.');
	const audit = await new AxeBuilder({ page }).include('#distinguisher').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
	expect(audit.violations).toEqual([]);
});

test('ideal midpoint explanation distinguishes equal noiseless times from separated times', async ({ page }) => {
	await page.goto('.');
	await page.locator('#ct').check();
	await slider(page, 'noise', 0);
	const panel = page.locator('#distinguisher');
	await expect(panel.getByRole('status')).toHaveText('No signal');
	await expect(panel.getByRole('img')).toHaveAccessibleName('Both classes have the same decode time in the noiseless model.');
	await page.getByText('The math', { exact: true }).click();
	await expect(panel.locator('.dist-math')).toContainText('Both signal and noise are zero');
	await expect(panel.locator('.dist-math')).not.toContainText('gap = 2·t = 16');
	await expect(panel.locator('.dist-stats')).toContainText('No separation');
	await expect(panel.locator('.dist-stats')).toContainText('50.0%');
	await page.locator('#ct').uncheck();
	await expect(panel.getByRole('img')).toHaveAccessibleName('The classes have two distinct decode times in the noiseless model.');
	await page.getByText('The math', { exact: true }).click();
	await expect(panel.locator('.dist-math')).toContainText('the ideal midpoint separates the two exact times');
	await expect(panel.locator('.dist-stats')).toContainText('0.0%');
});

test('a real null alarm stays a qualified alarm in prose, chip and announcement', async ({ page }) => {
	await page.goto('.');
	await page.evaluate(() => { Math.random = () => 174 / 0xffffffff; });
	await slider(page, 'weight', 5);
	await slider(page, 'noise', 3);
	await slider(page, 'trials', 10);
	await page.locator('#ct').check();
	await page.locator('#run').click();
	await expect(page.locator('.recovery-out')).toContainText('z = 4.02');
	await expect(page.locator('.recovery-out')).toContainText('false alarm');
	await expect(page.locator('#lab-results .vs-chip')).toHaveText('Threshold crossed');
	await expect(page.locator('#live-status')).toContainText('false alarm');
	await expect(page.locator('#lab')).not.toContainText('Defense FAILED');
});

test('31 correct bits never renders full recovery; 32 does', async ({ page }) => {
	await page.goto('.');
	await page.evaluate(() => { Math.random = () => 5 / 0xffffffff; });
	await page.locator('[data-preset="borderline"]').click();
	await page.locator('#run').click();
	await expect(page.locator('.recovery-out')).toContainText('31/32');
	await expect(page.locator('#lab-results .vs-chip')).toHaveText('Partial recovery');
	await expect(page.locator('.recovery-out')).not.toContainText('Full toy-key');
	await slider(page, 'noise', 0);
	await page.locator('#run').click();
	await expect(page.locator('.recovery-out')).toContainText('Full toy-key recovery: 32/32');
});

test('statistics copy distinguishes measurement noise and scopes the historical result', async ({ page }) => {
	await page.goto('./');
	await expect(page.getByText(/reduces the standard error of the mean/)).toBeVisible();
	await expect(page.getByText(/Each measurement still has the same noise/)).toBeVisible();
	await expect(page.getByText(/optimized HQC Round 4 implementation.*evaluated on AMD Zen 2/)).toBeVisible();
	await expect(page.getByText(/specific Clang 14 and 15 builds of the August 2025 AVX2-optimized HQC.*finding applies to the evaluated builds/)).toBeVisible();
	await expect(page.getByText(/Later tested compiler versions.*still emitted other secret-dependent branches/)).toBeVisible();
});

test('statistics sliders keep their accessible names as their values change', async ({ page }) => {
	await page.goto('.#statistical-testing');
	const section = page.getByRole('region', { name: 'When a timing test gets it wrong' });
	await expect(section.getByRole('button', { name: 'Run both simulations' })).toBeVisible();
	await expect(section.locator('label output')).toHaveCount(0);
	for (const [name, before, after] of [
		['Effect size δ/σ', '0.35', '0.4'],
		['Samples per group', '100', '110'],
		['Planned tests', '50', '51'],
	]) {
		const control = page.getByRole('slider', { name, exact: true });
		await expect(control).toHaveValue(before);
		await control.press('ArrowRight');
		await expect(control).toHaveValue(after);
		await expect(control).toBeFocused();
	}
});

test('correction lowers family alarms, and changing settings retires simulation results', async ({ page }) => {
	await page.goto('.#statistical-testing');
	const fixedPlan = page.locator('#stats-plan-scope');
	await expect(page.locator('#statistical-testing details')).not.toHaveAttribute('open');
	await expect(fixedPlan).toBeVisible();
	await expect(fixedPlan).toContainText('sample size and comparisons before inspecting results');
	await expect(fixedPlan).toContainText('Repeated peeking or stopping early needs a separate sequential-testing analysis.');
	await expect(page.locator('[data-stat="family"]')).toHaveText('92.31%');
	await expect(page.getByText('At least one false alarm with independent all-null tests')).toBeVisible();
	await page.getByRole('button', { name: 'Run both simulations' }).click();
	await expect(page.locator('.stats-observed')).toContainText('Simulated with seed 474');
	await page.getByLabel('Use Bonferroni correction').check();
	await expect(page.locator('[data-stat="family"]')).toHaveText('4.88%');
	await expect(page.locator('.stats-predictions')).toContainText('Familywise union bound: ≤ 5.00%. With valid individual tests, this bound holds even when tests are dependent.');
	await expect(page.locator('.stats-observed')).toContainText('previous simulated counts have been cleared');
	await expect(fixedPlan).toBeVisible();
	await slider(page, 'stats-tests', 1);
	await expect(page.locator('[data-stat="family"]')).toHaveText('5.00%');
	const powerWithCorrection = await page.locator('[data-stat="power"]').innerText();
	const oneTest = 'With one test, the family false-alarm probability equals the per-test α.';
	await expect(page.locator('.stats-predictions')).toContainText(oneTest);
	await page.getByLabel('Use Bonferroni correction').uncheck();
	await expect(page.locator('[data-stat="family"]')).toHaveText('5.00%');
	await expect(page.locator('.stats-predictions')).toContainText(oneTest);
	await expect(page.locator('[data-stat="power"]')).toHaveText(powerWithCorrection);
	await page.getByLabel('Use Bonferroni correction').check();
	await slider(page, 'stats-effect', 0);
	await expect(page.locator('.stats-predictions')).toContainText('Rejection rate for one null comparison');
	await page.getByRole('button', { name: 'Run both simulations' }).click();
	await expect(page.locator('.stats-observed')).toContainText('raised a false alarm');
	await page.locator('#stats-samples').focus();
	await page.keyboard.press('ArrowRight');
	await expect(page.locator('.stats-observed')).toContainText('Settings changed');
	await slider(page, 'stats-tests', 100);
	await page.locator('#stats-alpha').selectOption('0.001');
	await expect(page.locator('[data-stat="alpha"]')).toHaveText('0.0010%');
	await expect(page.locator('[data-stat="power"]')).toHaveText('0.0010%');
	await expect(page.locator('.stats-predictions')).toContainText('At zero effect, the model’s rejection probability is the per-test α.');

});

test('near-certain timing predictions remain separate from exact observed counts', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('.#statistical-testing');
	await slider(page, 'stats-effect', 1);
	await expect(page.locator('[data-stat="power"]')).toHaveText('>99.99%');
	await expect(page.locator('[data-stat="missed"]')).toHaveText('<0.01%');
	await page.getByRole('button', { name: 'Run both simulations' }).click();
	await expect(page.locator('.stats-observed')).toContainText('2000/2000 single comparisons');
	await slider(page, 'stats-effect', 0);
	await expect(page.locator('.stats-observed')).toContainText('previous simulated counts have been cleared');
	await expect(page.locator('[data-stat="power"]')).toHaveText('5.00%');
});

test('editing the experiment seed retires counts without replacing live predictions', async ({ page }) => {
	await page.goto('.#statistical-testing');
	const run = page.getByRole('button', { name: 'Run both simulations' });
	const observed = page.locator('.stats-observed');
	const prediction = page.locator('[data-stat="family"]');
	await run.press('Enter');
	await expect(observed).toContainText('Simulated with seed 474');
	await expect(observed).toContainText('Simulation run 1 complete.');
	await expect(observed).toHaveAttribute('role', 'status');
	await expect(page.locator('#statistical-testing')).toContainText('The same settings and seed repeat the same simulated draws.');
	const firstCounts = (await observed.innerText()).split('Simulated with seed')[1];
	await run.press('Enter');
	await expect(observed).toHaveText(`Simulation run 2 complete. Simulated with seed${firstCounts}`);
	await expect(run).toBeFocused();
	const originalPrediction = await prediction.elementHandle();
	await page.getByLabel('Experiment seed').fill('475');
	await expect(observed).toContainText('previous simulated counts have been cleared');
	expect(await originalPrediction!.evaluate(node => node.isConnected)).toBe(true);
	await expect(prediction).toHaveText('92.31%');
	await run.click();
	await expect(observed).toContainText('Simulated with seed 475');
	await page.getByLabel('Use Bonferroni correction').check();
	await expect(prediction).toHaveText('4.88%');
});

for (const theme of ['dark', 'light']) {
	test(`statistics exercise is accessible and fits at 320px in ${theme}`, async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 850 });
		await page.goto('.#statistical-testing');
		await page.evaluate(t => document.documentElement.setAttribute('data-theme', t), theme);
		await page.locator('#statistical-testing summary').click();
		await page.getByRole('button', { name: 'Run both simulations' }).click();
		const violations = (await new AxeBuilder({ page }).include('#statistical-testing').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations;
		expect(violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) }))).toEqual([]);
		// axe's `label` rule accepts a bare `placeholder` as an accessible name, so a
		// deleted label can leave this gate green. See `control-names.ts`.
		expect(formatControlNameFailures(await auditControlNames(page)), 'form controls named only by placeholder/title').toEqual([]);
		expect(await page.locator('#statistical-testing').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
	});
}

test('Bonferroni shows the configured rate divided by the planned tests', async ({ page }) => {
	await page.goto('.#statistical-testing');
	await page.getByLabel('Use Bonferroni correction').check();
	await page.locator('#stats-alpha').selectOption('0.001');
	await slider(page, 'stats-tests', 3);
	const predictions = page.locator('.stats-predictions');
	await expect(predictions).toContainText('per-test α = 0.10% ÷ 3');
	await expect(predictions).toContainText('Approximate cutoff: 3.588');
	await expect(page.locator('[data-stat="alpha"]')).toHaveText('0.03%');
	await page.getByLabel('Use Bonferroni correction').uncheck();
	await expect(predictions).toContainText('per-test α = 0.10%');
	await expect(predictions).not.toContainText('÷ 3');
});


test('historical scope stays explicit at the controls and defenses', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('.');
  const lab = page.getByRole('region', { name: 'Timing Oracle Lab' });
  await expect(lab).toContainText('the simulator can still make mistakes');
  await expect(lab.getByRole('checkbox', { name: /Constant-time defense/ }))
    .toHaveAccessibleName(/remove the model’s weight-dependent timing term/);

  const defense = page.getByRole('region', { name: 'Closing the Channel' });
  await expect(defense).toContainText('full decapsulation path in the compiled build');
  await expect(defense).toContainText('including decoding and re-encryption');
  await expect(defense).not.toContainText('production HQC uses constant-time decoders');
  // The scope note left the old footer card for the end of Closing the Channel (shared page layout).
  await expect(defense).toContainText('omits real HQC ciphertext construction, BCH decoding, and the published blockwise recovery procedure');
  await expect(defense).not.toContainText('attack structure mirrors');
  const audit = await new AxeBuilder({ page })
    .include('#lab-controls').include('[aria-labelledby="defenses-heading"]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(audit.violations).toEqual([]);
});

test('copying the classroom seed reports the copied value or a manual fallback', async ({ page }) => {
  await page.addInitScript(() => {
    let writes = 0;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          document.documentElement.dataset.clipboardSeed = value;
          if (++writes === 3) throw new DOMException('Clipboard denied', 'NotAllowedError');
        },
      },
    });
  });
  await page.setViewportSize({ width: 320, height: 850 });
  await page.goto('.');
  const controls = page.getByRole('group', { name: 'Run reproducibility' });
  const seed = (await controls.locator('#seed-value').textContent())!;
  expect(seed).toMatch(/^0x[0-9a-f]{8}$/);
  const copy = controls.getByRole('button', { name: 'Copy seed to clipboard' });
  const status = controls.getByRole('status');
  await expect(status).toHaveAttribute('aria-atomic', 'true');

  await copy.press('Enter');
  await expect(status).toHaveText(`Copied seed ${seed}.`);
  await copy.press('Enter');
  await expect(status).toHaveText(`Copied seed ${seed}.`);
  await expect(page.locator('html')).toHaveAttribute('data-clipboard-seed', seed);
  await expect(copy).toBeFocused();
  await expect(copy.locator('.seed-button-text')).toHaveText('Copy');

  await copy.press('Enter');
  await expect(status).toHaveText('Clipboard unavailable. Select and copy the displayed seed.');
  await expect(copy).toBeFocused();
  await expect(controls.locator('#seed-value')).toHaveText(seed);
  const { violations } = await new AxeBuilder({ page }).include('.seed-row')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(violations).toEqual([]);
});
