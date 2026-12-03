import { defineConfig } from '@playwright/test';

const baseURL = 'http://localhost:4321/crypto-lab-hqc-timing/';

export default defineConfig({
	testDir: 'checks',
	use: { baseURL, colorScheme: 'dark' },
	webServer: {
		command: 'npm run dev -- --port 4321 --strictPort',
		url: baseURL,
		timeout: 30000,
	},
});
