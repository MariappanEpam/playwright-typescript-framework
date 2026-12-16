import type { Locator } from '@playwright/test';
import { BasePage } from '@core/ui/BasePage';

export class DashboardPage extends BasePage {
  readonly path = '/dashboard';

  readonly heading: Locator = this.page.getByRole('heading', { level: 1 });
  readonly userMenu: Locator = this.page.getByRole('button', { name: /account/i });

  protected override async waitUntilReady(): Promise<void> {
    await this.heading.waitFor();
  }
}
