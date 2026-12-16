import { defineConfig, devices, type Project } from '@playwright/test';
import { apps } from './config/apps.config';
import { getAppConfig, loadEnv, testEnv } from './src/core/config/env';
import { uiAuthProvider } from './src/core/auth/authSettings';

loadEnv();

/**
 * Per app: <app>-ui (tests/<app>/ui) and <app>-api (tests/<app>/api).
 * Apps with UI auth also get <app>-auth, which runs tests/<app>/auth.setup.ts first and stores a
 * signed-in session per role; <app>-ui depends on it, so selecting <app>-ui runs it too.
 * Run a subset with --project=<app>-ui, --project=*-api, or APPS=app1,app2.
 */
const selected = process.env.APPS?.split(',').map((a) => a.trim()).filter(Boolean);

const projects: Project[] = apps
  .filter((app) => !selected || selected.includes(app.name))
  .flatMap((app) => {
    const config = getAppConfig(app.name);
    const uiAuth = app.suites.includes('ui') && uiAuthProvider(app.name) !== 'none';
    const browser = { ...devices['Desktop Chrome'], baseURL: config.uiBaseUrl };

    const authSetup: Project[] = uiAuth
      ? [
          {
            name: `${app.name}-auth`,
            testDir: `./tests/${app.name}`,
            testMatch: 'auth.setup.ts',
            // Never record the login: traces, videos and screenshots would contain the password.
            use: { ...browser, trace: 'off', video: 'off', screenshot: 'off' },
          },
        ]
      : [];

    const suites = app.suites.map((suite): Project =>
      suite === 'ui'
        ? {
            name: `${app.name}-ui`,
            testDir: `./tests/${app.name}/ui`,
            dependencies: uiAuth ? [`${app.name}-auth`] : [],
            use: browser,
          }
        : {
            name: `${app.name}-api`,
            testDir: `./tests/${app.name}/api`,
            use: { baseURL: config.apiBaseUrl, extraHTTPHeaders: { Accept: 'application/json' } },
          },
    );
    return [...authSetup, ...suites];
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
