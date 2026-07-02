import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  fullyParallel: false,
  use: { baseURL: 'http://localhost:4310' },
  webServer: {
    command: 'npm run start -- -p 4310',
    url: 'http://localhost:4310',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
