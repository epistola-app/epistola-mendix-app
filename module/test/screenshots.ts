/**
 * Makes the pictures in docs/images again: mise run screenshots. It walks through the demo and leaves its letters behind, so
 * it needs a test app that has just started. That is what the task does first.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ADMINISTRATOR, APP, chromium, EMPLOYEE, signIn, signOut, speak, type Page } from './browser.ts';

const EPISTOLA = `http://127.0.0.1:${process.env.EPISTOLA_PORT ?? 4181}`;
const OUT = path.join(import.meta.dirname, '..', '..', 'docs', 'images');
const WORK = mkdtempSync(path.join(tmpdir(), 'epistola-screenshots-'));
const CANCELLATION = 'Confirmation of cancellation';
const PROOF = 'Proof of insurance';
mkdirSync(OUT, { recursive: true });

// The small browser for tests cannot show a PDF, and Epistola's form has one next to it. Sharp pictures are a setting of the
// whole browser here: with deviceScaleFactor, the PDF would only get half of its place. Of the height, 87 is for the browser. What
// is left is 16:9, the shape that the Marketplace asks for.
const launch = { channel: 'chromium', args: ['--force-device-scale-factor=2', '--window-size=1440,897'] };
const look = { viewport: null, locale: 'en-GB' };

async function picture(page: Page, name: string): Promise<void> {
  await page.mouse.move(0, 0);
  await page.evaluate('document.activeElement?.blur()');
  await page.waitForTimeout(700); // What fades in or out.
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  console.log(`${name}.png`);
}

/** The letter as somebody designs it, in Epistola. */
async function designer(): Promise<void> {
  const browser = await chromium.launch(launch);
  try {
    const page = await browser.newPage(look);
    await page.goto(EPISTOLA);
    await page.locator('input[name=username]').fill('admin@local');
    await page.locator('input[type=password]').fill('local-dev-admin');
    await page.locator('button[type=submit]').first().click();
    await page.waitForLoadState('networkidle');
    await page.goto(`${EPISTOLA}/tenants/demo/catalogs/demo/insurer-letters/templates/cancellation-confirmation/variants/en-us/editor`);
    await page.getByText('We confirm that policy').waitFor();
    await page.waitForTimeout(2000);
    await page.keyboard.press('Escape'); // It offers a tour.
    await page.getByText('We confirm that policy').scrollIntoViewIfNeeded();
    await picture(page, 'letter-design');
  } finally {
    await browser.close();
  }
}

/** The first page of a PDF as an image for in a page. */
function paper(pdf: Uint8Array, name: string): string {
  const file = path.join(WORK, name);
  writeFileSync(`${file}.pdf`, pdf);
  execFileSync('pdftoppm', ['-png', '-r', '192', '-singlefile', `${file}.pdf`, file]);
  return `data:image/png;base64,${readFileSync(`${file}.png`, 'base64')}`;
}

async function administrator(): Promise<void> {
  const page = await signIn(ADMINISTRATOR, launch, look);
  try {
    await speak(page, 'English');
    await page.getByRole('menuitem', { name: 'Letters' }).last().click();
    await page.getByRole('listitem').filter({ hasText: PROOF }).waitFor();
    await page.getByRole('button', { name: 'Add a letter' }).click();
    await page.getByRole('dialog').getByRole('listitem').filter({ hasText: CANCELLATION }).getByRole('button', { name: 'Choose' }).click();
    await page.getByText('Where the letter gets its data').waitFor();
    await page.getByText('The employee fills in: Reason, Last day of the policy.').waitFor();
    await page.getByRole('button', { name: 'Offer to employees' }).click();
    await page.getByText('Employees can choose it').waitFor();
    await picture(page, 'letter-setup');
    await page.getByRole('button', { name: 'Letters' }).click();
    await page.getByRole('listitem').filter({ hasText: CANCELLATION }).waitFor();
    await picture(page, 'letters');
  } finally {
    await signOut(page);
  }
}

async function employee(): Promise<void> {
  const page = await signIn(EMPLOYEE, launch, look);
  const choose = async (letter: string) => {
    await page.getByRole('button', { name: 'New letter' }).click();
    await page.getByRole('dialog').getByRole('button', { name: letter }).click();
    await page.getByRole('button', { name: 'Submit' }).waitFor();
  };
  const open = async (policy: string) => {
    await page.goto(APP);
    await page.getByText(policy, { exact: true }).click();
    await page.locator('.mx-name-documentLine').first().waitFor();
  };
  const document = (letter: string) => page.locator('.mx-name-documentLine').filter({ hasText: letter }).filter({ hasText: 'Done' }).first();
  try {
    await speak(page, 'English');
    await open('2026-1103');
    await choose(PROOF);
    await page.getByRole('button', { name: 'Submit' }).click();
    await document(PROOF).waitFor();
    await choose(CANCELLATION);
    await page.getByLabel('Reason').fill('You are moving abroad, and the house is sold.');
    await page.getByLabel('Last day of the policy').fill('2027-02-28');
    await page.getByLabel('Last day of the policy').press('Tab');
    await page.waitForTimeout(6000); // The preview follows what somebody types, a little later.
    const preview = (await page.locator('iframe').first().boundingBox())!;
    for (const button of [31, 213]) {
      await page.mouse.click(preview.x + button, preview.y + 28); // Close the list of pages, and fit the page to its place.
      await page.waitForTimeout(700);
    }
    await picture(page, 'letter-form');
    await page.getByRole('button', { name: 'Submit' }).click();
    await document(CANCELLATION).waitFor();
    await picture(page, 'policy');

    const [answer] = await Promise.all([
      page.context().waitForEvent('response', (response) => response.url().includes('/file?')),
      document(CANCELLATION).getByRole('button', { name: 'Open' }).click(),
    ]);
    const letter = paper(await (await page.context().request.get(answer.url())).body(), 'letter');

    await open('2026-0944');
    await choose(PROOF); // And then the phone rings.
    await page.goto(APP);
    await page.getByRole('button', { name: 'Continue' }).first().waitFor();
    await picture(page, 'policies');

    const [epistola, mendix] = await Promise.all(
      ['Epistola', 'Mendix'].map(async (maker) => {
        const made = await fetch(`${APP}/test/${maker}_PolicySchedule?user=en_US,Europe/Amsterdam`);
        return paper(new Uint8Array(await made.arrayBuffer()), maker);
      }),
    );
    const table = await page.context().browser()!.newPage({ deviceScaleFactor: 2 });
    const show = async (name: string, width: number, height: number, content: string) => {
      await table.setViewportSize({ width, height });
      await table.setContent(
        `<style>body { margin: 0; display: flex; align-items: start; gap: 24px; background: #d9e2df } img { display: block; width: 794px }</style>${content}`,
      );
      await picture(table, name);
    };
    await show('letter', 794, 1123, `<img src="${letter}">`);
    await show('comparison', 1612, 520, `<img src="${epistola}"><img src="${mendix}">`);
  } finally {
    await signOut(page);
  }
}

await Promise.all([designer(), administrator().then(employee)]);
