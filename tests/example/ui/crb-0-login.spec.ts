/**
 * Reference spec showing the conventions generated specs follow.
 * Story CRB-0 and test cases CRB-1/CRB-2/CRB-5 are placeholders: delete this file once real stories exist.
 */
import { test, expect } from '@apps/example/fixtures';
import { trace } from '@core/traceability';

// Most UI tests: start signed in with the session stored by tests/example/auth.setup.ts.
test.describe('CRB-0 Dashboard (signed in)', () => {
  test('[CRB-5] Signed-in user opens the dashboard without logging in again', trace({ story: 'CRB-0', testCase: 'CRB-5', tags: ['smoke'] }), async ({ dashboardPage }) => {
    await dashboardPage.open();

    await expect(dashboardPage.page).toHaveURL(/\/dashboard/);
    await expect(dashboardPage.heading).toBeVisible();
  });
});

// Tests of the login itself start signed out.
test.describe('CRB-0 Login (signed out)', () => {
  test.use({ authRole: 'anonymous' });

  test.beforeEach(async ({ loginPage }) => {
    await loginPage.open();
  });

  test('[CRB-1] Registered user signs in and lands on the dashboard', trace({ story: 'CRB-0', testCase: 'CRB-1' }), async ({ loginPage, dashboardPage, appConfig }) => {
    test.skip(!appConfig.username || !appConfig.password, 'EXAMPLE_USERNAME / EXAMPLE_PASSWORD not set');

    await loginPage.login(appConfig.username!, appConfig.password!);

    await expect(dashboardPage.page).toHaveURL(/\/dashboard/);
    await expect(dashboardPage.heading).toBeVisible();
  });

  test('[CRB-2] Wrong password shows an error and stays on login', trace({ story: 'CRB-0', testCase: 'CRB-2' }), async ({ loginPage }) => {
    await loginPage.login('unknown.user', 'wrong-password');

    await expect(loginPage.error).toBeVisible();
    await expect(loginPage.page).toHaveURL(/\/login/);
  });
});
