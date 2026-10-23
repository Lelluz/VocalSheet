import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser',
  fullyParallel: false,
  workers: 1,
  timeout: 45000,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:5173', channel: process.env.VOCALSHEET_TEST_BROWSER || undefined,
    launchOptions: process.env.VOCALSHEET_TEST_BROWSER_PATH ? { executablePath: process.env.VOCALSHEET_TEST_BROWSER_PATH } : undefined },
  webServer: {
    command: 'npm run dev', url: 'http://127.0.0.1:5173',
    reuseExistingServer: true, timeout: 20000,
  },
});
