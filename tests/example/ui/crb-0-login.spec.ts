/**
 * Reference spec showing the conventions generated specs follow.
 * Story CRB-0 and test cases CRB-1/CRB-2 are placeholders: delete this file once real stories exist.
 */
import { test, expect } from '@apps/example/fixtures';
import { jira } from '@core/traceability';

test.describe('CRB-0 Login', () => {
  test.beforeEach(async ({ loginPage }) => {
    await loginPage.open();
  });

  test('[CRB-1] Registered user signs in and lands on the dashboard', jira({ story: 'CRB-0', testCase: 'CRB-1', tags: ['smoke'] }), async ({ loginPage, dashboardPage, appConfig }) => {
    test.skip(!appConfig.username || !appConfig.password, 'EXAMPLE_USERNAME / EXAMPLE_PASSWORD not set');

    await loginPage.login(appConfig.username!, appConfig.password!);

    await expect(dashboardPage.page).toHaveURL(/\/dashboard/);
    await expect(dashboardPage.heading).toBeVisible();
  });

  test('[CRB-2] Wrong password shows an error and stays on login', jira({ story: 'CRB-0', testCase: 'CRB-2' }), async ({ loginPage }) => {
    await loginPage.login('unknown.user', 'wrong-password');

    await expect(loginPage.error).toBeVisible();
    await expect(loginPage.page).toHaveURL(/\/login/);
  });
});
