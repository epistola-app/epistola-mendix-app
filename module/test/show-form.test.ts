/**
 * The pop-up with Epistola's form (ShowForm.js), with a page that plays the app and one that plays Epistola. Needs neither of them,
 * so it also runs where there is no Mendix. pages.test.ts has the real form.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { after, before, describe, it } from 'node:test';
import type { AddressInfo } from 'node:net';
import type { Browser } from 'playwright';
import { chromium, type Page } from './browser.ts';

const ACTION = readFileSync(new URL('../javascriptsource/epistola/actions/ShowForm.js', import.meta.url));
const says = (message: object) => `<script>parent.postMessage(${JSON.stringify(message)}, '*')</script>`;
const OPENED = { source: 'epistola-form', type: 'opened' };
const closed = (outcome: string) => ({ source: 'epistola-form', type: 'closed', outcome });
const POLICIES: Record<string, Record<string, string>> = {
  '/strict': { 'Content-Security-Policy': "frame-src 'self'" },
  '/report': { 'Content-Security-Policy-Report-Only': "frame-src 'self'" },
};
const FORMS: Record<string, string> = {
  '/form': `${says(OPENED)}<button onclick='parent.postMessage(${JSON.stringify(closed('submitted'))}, "*")'>Submit</button>`,
  '/other': `${says({ type: 'closed', outcome: 'submitted' })}<p>Something else</p>`,
  '/silent': '<p>Nothing</p>',
};

describe('the pop-up with the form', () => {
  const servers: Server[] = [];
  let app: string;
  let epistola: string;
  let browser: Browser;

  async function serve(answer: (path: string) => { type?: string; body: string | Buffer; headers?: Record<string, string> }): Promise<string> {
    const server = createServer((request, response) => {
      const { type = 'text/html', body, headers } = answer(request.url!);
      response.writeHead(200, { 'Content-Type': type, ...headers }).end(body);
    });
    servers.push(server);
    await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }

  before(async () => {
    epistola = await serve((path) => ({ body: FORMS[path] ?? '' }));
    app = await serve((path) => {
      if (path === '/ShowForm.js') return { type: 'text/javascript', body: ACTION };
      if (path === '/big.js') return { type: 'text/javascript', body: 'export const Big = null;' };
      return {
        body: `<!doctype html><html lang="${path.includes('nl') ? 'nl-NL' : 'en-US'}"><script type="importmap">{"imports": {"big.js": "/big.js"}}</script>
          <button>New letter</button><script type="module">import { ShowForm } from '/ShowForm.js'; window.show = (address) => { document.querySelector('button').focus(); ShowForm(address, 'A letter').then((outcome) => { window.outcome = outcome; }); };</script>`,
        headers: POLICIES[path] ?? {},
      };
    });
    browser = await chromium.launch();
  });
  after(async () => {
    await browser.close();
    for (const server of servers) server.close();
  });

  /** Opens a form in the app. */
  async function open(form: string, path = '/', options = {}): Promise<Page> {
    const page = await browser.newPage(options);
    page.setDefaultTimeout(5000);
    await page.clock.install();
    await page.goto(app + path);
    await page.waitForFunction('window.show');
    await page.evaluate(`show(${JSON.stringify(epistola + form)})`);
    return page;
  }
  const outcome = async (page: Page) => (await page.waitForFunction('window.outcome')).jsonValue();
  const popups = (page: Page) => page.getByRole('dialog').count();
  const waiting = (page: Page) => page.getByText('Opening the letter…');

  it('goes when Epistola says that the employee is done', async () => {
    const page = await open('/form');
    await waiting(page).waitFor({ state: 'hidden' });
    await page.frameLocator('iframe').getByRole('button', { name: 'Submit' }).click();
    assert.equal(await outcome(page), 'submitted');
    assert.equal(await popups(page), 0);
  });

  it('listens to nobody else', async () => {
    const page = await open('/other');
    await page.frameLocator('iframe').getByText('Something else').waitFor();
    await page.evaluate((message) => window.postMessage(message, '*'), closed('submitted'));
    // Epistola's own words, but of another site in the frame.
    await page.evaluate((message) => {
      const event = new MessageEvent('message', { data: message, origin: 'https://evil.example', source: document.querySelector('iframe')!.contentWindow });
      window.dispatchEvent(event);
    }, closed('submitted'));
    assert.equal(await page.evaluate('window.outcome'), undefined);
    assert.equal(await popups(page), 1);
  });

  it('asks before it throws away what somebody typed', async () => {
    const page = await open('/form');
    await waiting(page).waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    assert.equal(await popups(page), 1);
    await page.getByRole('button', { name: 'Close', exact: true }).focus();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Close the letter' }).click();
    assert.equal(await outcome(page), 'left');
    assert.equal(await popups(page), 0);
  });

  it('offers a page when the form does not say that it is open', async () => {
    const page = await open('/silent');
    await waiting(page).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Open as a page' }).count(), 0);
    await page.clock.runFor(8000);
    await page.getByRole('button', { name: 'Open as a page' }).click();
    assert.equal(await outcome(page), 'silent');
  });

  it('closes at once when there is no form yet', async () => {
    const page = await open('/silent');
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    assert.equal(await outcome(page), 'left');
  });

  it('gives up when the app itself blocks Epistola', async () => {
    const page = await open('/form', '/strict');
    assert.equal(await outcome(page), 'blocked');
    assert.equal(await popups(page), 0);
  });

  it('does not mind a policy that only reports', async () => {
    const page = await open('/form', '/report');
    await waiting(page).waitFor({ state: 'hidden' });
    assert.equal(await popups(page), 1);
    assert.equal(await page.evaluate('window.outcome'), undefined);
  });

  it('gives the focus back', async () => {
    const page = await open('/silent');
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    assert.equal(await outcome(page), 'left');
    assert.equal(await page.evaluate('document.activeElement.textContent'), 'New letter');
  });

  it('leaves a small screen to a page', async () => {
    const page = await open('/form', '/', { viewport: { width: 390, height: 844 } });
    assert.equal(await outcome(page), 'page');
    assert.equal(await popups(page), 0);
  });

  it('speaks the language of the app', async () => {
    const page = await open('/form', '/nl');
    await page.getByRole('heading', { name: 'Brief aanvullen' }).waitFor();
    await page.getByRole('button', { name: 'Sluiten', exact: true }).waitFor();
  });
});
