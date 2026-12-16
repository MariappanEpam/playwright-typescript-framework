import type { Locator } from '@playwright/test';
import { BasePage } from '@core/ui/BasePage';

export class LoginPage extends BasePage {
  readonly path = '/login';

  readonly username: Locator = this.page.getByLabel('Username');
  readonly password: Locator = this.page.getByLabel('Password');
  readonly signIn: Locator = this.page.getByRole('button', { name: 'Sign in' });
  readonly error: Locator = this.page.getByRole('alert');

  protected override async waitUntilReady(): Promise<void> {
    await this.signIn.waitFor();
  }

  async login(username: string, password: string): Promise<void> {
    await this.username.fill(username);
    await this.password.fill(password);
    await this.signIn.click();
  }
}
