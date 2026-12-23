import { defineConfig, devices } from '@playwright/test';

// Google Chrome on Linux has no AAC encoder (spike 1.8), like the reference Chromebook, so it runs
// the fallback for real. So does Playwright's WebKit, which reports no AAC encoder of its own.
// 10 s each (`?short`).
export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  workers: 1,
  reporter: 'list',
  use: { baseURL: 'http://localhost:4185' },
  projects: [
    { name: 'chrome', use: { ...devices['Desktop Chrome'], channel: 'chrome' } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    command: 'pnpm build && pnpm exec vite preview',
    url: 'http://localhost:4185',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
