import { defineConfig } from '@playwright/test';

// A real update of the real Windows app, with real installers (README.md here). Only
// .github/workflows/update-test.yml runs it, on a computer that's thrown away afterwards.
export default defineConfig({
  testDir: '.',
  testMatch: '*.update.ts',
  forbidOnly: true,
  // An update that works the second time is a fault.
  retries: 0,
  workers: 1,
  reporter: [['github'], ['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  outputDir: 'test-results',
  timeout: 600_000,
});
