import { createAppTest } from '@core/fixtures/appTest';
import { LoginPage } from './ui/pages/LoginPage';
import { DashboardPage } from './ui/pages/DashboardPage';
import { UsersClient } from './api/clients/UsersClient';

interface ExampleFixtures {
  loginPage: LoginPage;
  dashboardPage: DashboardPage;
  usersClient: UsersClient;
}

/** The `test` every spec under tests/example imports. Register new page objects and clients here. */
export const test = createAppTest('example').extend<ExampleFixtures>({
  loginPage: async ({ page }, use) => use(new LoginPage(page)),
  dashboardPage: async ({ page }, use) => use(new DashboardPage(page)),
  usersClient: async ({ request, appConfig }, use) => {
    const auth: Record<string, string> = appConfig.apiToken ? { Authorization: `Bearer ${appConfig.apiToken}` } : {};
    await use(new UsersClient(request, auth));
  },
});

export { expect } from '@playwright/test';
