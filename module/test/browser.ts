/** Signs in to the test app, as one of the users of module/test-app/letters.scm. */
import { createRequire } from 'node:module';
import type * as playwright from 'playwright';

// The converter has the browser already, for its own tests.
export const { chromium } = createRequire(new URL('../../converter/package.json', import.meta.url))('playwright') as typeof playwright;

export type Page = playwright.Page;
export const APP = process.env.TEST_APP_URL ?? `http://127.0.0.1:${process.env.TEST_APP_PORT ?? 4180}`;
export const ADMINISTRATOR = ['demo_administrator', 'Local-dev-admin-1'] as const;
export const EMPLOYEE = ['demo_employee', 'Local-dev-user-1'] as const;

/** A page in a browser of its own, until signOut. */
export async function signIn(
  [name, password]: readonly [string, string],
  launch: playwright.LaunchOptions = {},
  options: playwright.BrowserContextOptions = {},
): Promise<Page> {
  const browser = await chromium.launch(launch);
  const page = await browser.newPage(options);
  page.setDefaultTimeout(15_000); // Epistola begins within five seconds.
  try {
    await page.goto(APP);
    await page.getByLabel('User name').fill(name);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.getByRole('heading', { name: 'Policies' }).waitFor();
    return page;
  } catch (error) {
    const seen = await page.locator('body').innerText();
    await page.evaluate('window.mx?.session?.logout()').catch(() => {}); // It may have been too late only for us.
    await browser.close(); // An open browser would keep the tests running.
    throw new Error(`${name} could not sign in. Too many people in the app? The page says: ${seen}`, { cause: error });
  }
}

/** Makes room for somebody else, and closes the browser. */
export async function signOut(page: Page): Promise<void> {
  try {
    await page.goto(APP); // A test that stopped halfway may have left it at Epistola.
    await page.waitForFunction('window.mx?.session?.sessionData');
    await Promise.all([
      page.waitForResponse((response) => response.request().postData()?.includes('"logout"') ?? false),
      page.evaluate('void mx.session.logout()'),
    ]);
  } finally {
    await page.context().browser()!.close();
  }
}

/** Mendix remembers the language of a user, and Epistola's form follows it. */
export async function speak(page: Page, language: 'English' | 'Nederlands'): Promise<void> {
  const selector = page.locator('.mx-name-languageSelector1').last();
  if ((await selector.innerText()).includes(language)) return;
  if (process.env.TEST_APP_MENDIX) {
    // New apps of 11.18 are in strict mode, where this widget of Mendix itself cannot save the choice.
    const name = await page.evaluate('mx.session.sessionData.user.attributes.Name.value');
    await fetch(`${APP}/test/speak?${new URLSearchParams({ user: String(name), language: language === 'English' ? 'en_US' : 'nl_NL' })}`);
    await page.reload();
    await selector.getByText(language).waitFor();
    return;
  }
  await selector.click();
  // Mendix loads the page again for that. A button pressed before then does nothing.
  await Promise.all([page.waitForEvent('load'), page.getByText(language).last().click()]);
}
