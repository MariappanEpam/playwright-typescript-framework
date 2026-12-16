import { test as base } from '@playwright/test';
import { findApp } from '@config/apps.config';
import { getAppConfig, testEnv, type AppConfig } from '@core/config/env';

export interface CoreFixtures {
  /** URLs and credentials of the app for the current TEST_ENV. */
  appConfig: AppConfig;
}

/**
 * Base `test` for one application. Each app's fixtures.ts extends this with its
 * page objects and API clients. Tests skip (not fail) when the base URL of the
 * suite they belong to is not configured for the current environment.
 */
export function createAppTest(appName: string) {
  const { envPrefix } = findApp(appName);
  return base.extend<CoreFixtures>({
    appConfig: [
      async ({}, use, testInfo) => {
        const config = getAppConfig(appName);
        const suite = testInfo.project.name.endsWith('-api') ? 'API' : 'UI';
        const url = suite === 'API' ? config.apiBaseUrl : config.uiBaseUrl;
        testInfo.skip(!url, `${envPrefix}_${suite}_BASE_URL is not set for TEST_ENV=${testEnv()}`);
        await use(config);
      },
      { auto: true },
    ],
  });
}

export { expect } from '@playwright/test';
