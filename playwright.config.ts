import { defineConfig, devices, type Project } from '@playwright/test';
import { apps } from './config/apps.config';
import { getAppConfig, loadEnv, testEnv } from './src/core/config/env';

loadEnv();

/**
 * One project per app and suite: <app>-ui and <app>-api, testDir tests/<app>/<suite>.
 * Run a subset with --project=<app>-ui, --project=*-api, or APPS=app1,app2.
 */
const selected = process.env.APPS?.split(',').map((a) => a.trim()).filter(Boolean);

const projects: Project[] = apps
  .filter((app) => !selected || selected.includes(app.name))
  .flatMap((app) => {
    const config = getAppConfig(app.name);
    return app.suites.map((suite): Project =>
      suite === 'ui'
        ? {
            name: `${app.name}-ui`,
            testDir: `./tests/${app.name}/ui`,
            use: { ...devices['Desktop Chrome'], baseURL: config.uiBaseUrl },
          }
        : {
            name: `${app.name}-api`,
            testDir: `./tests/${app.name}/api`,
            use: { baseURL: config.apiBaseUrl, extraHTTPHeaders: { Accept: 'application/json' } },
          },
    );
  });

export default defineConfig({
  projects,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 4 : undefined,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  outputDir: './test-results',
  reporter: [
    ['list'],
    ['html', { outputFolder: 'reports/html', open: 'never' }],
    ['junit', { outputFile: 'reports/junit.xml' }],
    ['json', { outputFile: 'reports/results.json' }],
  ],
  metadata: { testEnv: testEnv() },
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },
});
