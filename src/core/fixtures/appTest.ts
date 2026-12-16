import fs from 'node:fs';
import { test as base } from '@playwright/test';
import { findApp } from '@config/apps.config';
import { getAppConfig, testEnv, type AppConfig } from '@core/config/env';
import { apiAuthHeaders } from '@core/auth/apiAuth';
import { ANONYMOUS, DEFAULT_ROLE, roleEnvPrefix, uiAuthProvider } from '@core/auth/authSettings';
import { sessionFile } from '@core/auth/session';

export interface CoreFixtures {
  /** URLs and credentials of the app for the current TEST_ENV. */
  appConfig: AppConfig;
  /**
   * Who the test runs as: 'default', another role from the app's auth.roles, or 'anonymous'
   * (signed out). Selects both the UI session and the API token. Set with test.use({ authRole: 'admin' }).
   */
  authRole: string;
  /** Authorization headers for the app's API as authRole. Pass to API clients. */
  authHeaders: Record<string, string>;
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

    authRole: [DEFAULT_ROLE, { option: true }],

    authHeaders: async ({ authRole, appConfig: _ }, use) => {
      await use(await apiAuthHeaders(appName, authRole));
    },

    // UI tests open the browser with the session the <app>-auth setup project stored for authRole.
    storageState: async ({ storageState, authRole, appConfig: _ }, use, testInfo) => {
      const isUi = !testInfo.project.name.endsWith('-api');
      if (!isUi || uiAuthProvider(appName) === 'none') return use(storageState);
      if (authRole === ANONYMOUS) return use({ cookies: [], origins: [] });

      const file = sessionFile(appName, authRole);
      const prefix = roleEnvPrefix(appName, authRole);
      testInfo.skip(!fs.existsSync(file), `No stored "${authRole}" session for ${appName}: ${prefix}_USERNAME / ${prefix}_PASSWORD not set for TEST_ENV=${testEnv()}, or "${authRole}" missing from auth.roles`);
      await use(file);
    },
  });
}

export { expect } from '@playwright/test';
