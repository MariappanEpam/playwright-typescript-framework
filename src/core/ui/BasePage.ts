import { test, type Locator, type Page } from '@playwright/test';

/**
 * Base for page objects (src/apps/<app>/ui/pages).
 * Page objects expose locators and user-level actions; assertions stay in the specs.
 * `path` is relative to the app's UI base URL.
 */
export abstract class BasePage {
  abstract readonly path: string;

  constructor(readonly page: Page) {}

  async open(): Promise<void> {
    await test.step(`Open ${this.constructor.name}`, async () => {
      await this.page.goto(this.path);
      await this.waitUntilReady();
    });
  }

  /** Override with a locator that proves the page has rendered. */
  protected async waitUntilReady(): Promise<void> {
    await this.page.waitForLoadState('domcontentloaded');
  }

  protected byTestId(id: string): Locator {
    return this.page.getByTestId(id);
  }
}

/** Base for reusable fragments (header, table, dialog) scoped to a root locator. */
export abstract class BaseComponent {
  constructor(readonly root: Locator) {}

  get page(): Page {
    return this.root.page();
  }
}
