import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  outputDir: 'artifacts/playwright',
  use: { baseURL: 'http://127.0.0.1:1421', channel: 'chrome', trace: 'retain-on-failure' },
  webServer: { command: 'npx vite preview --host 127.0.0.1 --port 1421 --strictPort', url: 'http://127.0.0.1:1421' },
});
