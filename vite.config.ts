import { defineConfig } from 'vitest/config';
import pyodideAssets from 'crypto-lab-hidden-bit/vite-pyodide';
import pythonKit from 'crypto-lab-hidden-bit/vite-python-kit';

export default defineConfig({
  base: '/crypto-lab-hqc-timing/',
  plugins: [
    pyodideAssets(),
    pythonKit({ directory: 'python', fileName: 'hqc-timing-python-kit.zip', prefix: 'hqc-timing-python-kit' }),
  ],
  worker: { format: 'es' },
  test: { include: ['src/**/*.test.ts'] },
});
