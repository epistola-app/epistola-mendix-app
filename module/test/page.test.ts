/** The home page of the test app, in a browser: what somebody sees who tries the module by hand. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { after, before, describe, it } from 'node:test';
import type * as playwright from 'playwright';

// The converter has the browser already, for its own tests.
const { chromium } = createRequire(new URL('../../converter/package.json', import.meta.url))('playwright') as typeof playwright;

const APP = process.env.TEST_APP_URL ?? 'http://127.0.0.1:4180';

describe('the home page', () => {
  let browser: playwright.Browser;
  let page: playwright.Page;
  before(async () => {
    browser = await chromium.launch();
    page = await browser.newPage();
    await page.goto(APP);
  });
  after(() => browser.close());

  /** Presses the button for the policy schedule and reads the PDF that opens in a new tab. */
  async function press(button: string): Promise<string> {
    const [answer, tab] = await Promise.all([
      page.context().waitForEvent('response', (response) => response.url().includes('/file?')),
      page.context().waitForEvent('page'),
      page.getByRole('button', { name: button }).first().click(),
    ]);
    const pdf = await page.context().request.get(answer.url());
    await tab.close();
    return execFileSync('pdftotext', ['-layout', '-', '-'], { input: await pdf.body() }).toString();
  }

  it('prints what the user typed, with Epistola and with Mendix', async () => {
    await page.getByLabel('Policyholder').fill('Robin Jansen');
    for (const button of ['With Epistola', 'With Mendix itself']) {
      const text = await press(button);
      assert.match(text, /Policy schedule/, button);
      assert.match(text, /Robin Jansen/, button);
    }
  });

  it('follows the language that the user chooses', async () => {
    await page.getByText('English, United States').click();
    // Mendix loads the page again for that. A button pressed before then does nothing.
    await Promise.all([page.waitForEvent('load'), page.getByText('Dutch, Netherlands').click()]);
    for (const button of ['With Epistola', 'With Mendix itself']) assert.match(await press(button), /Polisblad/, button);
  });
});
