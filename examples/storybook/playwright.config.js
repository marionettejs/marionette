import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './test',
  outputDir: './dist/test-results',
  reporter: [['list'], ['html', { outputFolder: 'dist/playwright-report', open: 'never' }]],
  use: {
    baseURL: 'http://127.0.0.1:6006',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
  },
  webServer: {
    command: 'node node_modules/vite/bin/vite.js preview --outDir dist/storybook --host 127.0.0.1 --port 6006 --strictPort',
    url: 'http://127.0.0.1:6006',
  },
});
