/**
 * The pages of the test app, in a browser: an administrator adds a letter, and an employee makes it. One file and two people,
 * because without a licence Mendix lets only a few sign in at once, and module.test.ts needs four.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { after, before, describe, it } from 'node:test';
import { ADMINISTRATOR, APP, EMPLOYEE, signIn, signOut, speak, type Page } from './browser.ts';

const LETTER = 'Confirmation of cancellation';
const COPY = 'Second welcome';
const CUSTOMER = 'Tess van Leeuwen';
const POPUP = process.env.TEST_APP_POPUP === 'true'; // Where employees complete a letter: in the app, or on a page of Epistola.

/** What an administrator of Epistola does under Settings, Applications, Form embedding addresses. */
function allow(origin: string): void {
  const change = `update applications set allowed_embed_origins = '{${origin}}' where tenant_key = 'demo'`;
  const database = `${process.env.TEST_APP_NAME ?? 'epistola-mendix-test'}_postgres_1`;
  execFileSync('podman', ['exec', database, 'psql', '-q', '-U', 'epistola', '-d', 'epistola', '-c', change]);
}

describe('the pages', () => {
  let administrator: Page;
  let employee: Page;
  before(async () => {
    administrator = await signIn(ADMINISTRATOR);
    employee = await signIn(EMPLOYEE);
    await speak(employee, 'English');
  });
  after(() => Promise.all([administrator, employee].filter(Boolean).map(signOut)));

  /** The text of the PDF that a button opens in a new tab. */
  async function read(press: () => Promise<void>): Promise<string> {
    const [answer, tab] = await Promise.all([
      employee.context().waitForEvent('response', (response) => response.url().includes('/file?')),
      employee.context().waitForEvent('page'),
      press(),
    ]);
    const pdf = await employee.context().request.get(answer.url());
    await tab.close();
    return execFileSync('pdftotext', ['-layout', '-', '-'], { input: await pdf.body() })
      .toString()
      .replaceAll(/\s+/g, ' ');
  }

  describe('letters', () => {
    before(async () => {
      await administrator.getByRole('menuitem', { name: 'Letters' }).last().click();
      await administrator.getByRole('listitem').filter({ hasText: 'Welcome letter' }).waitFor();
      for (const letter of [LETTER, COPY]) await remove(letter); // Of a test that stopped halfway, or of somebody who tried the app.
    });

    const details = () => administrator.getByRole('dialog', { name: 'About this letter' });
    after(() => remove(LETTER));

    async function remove(name: string): Promise<void> {
      const letter = administrator.getByRole('listitem').filter({ hasText: name });
      for (let left = await letter.count(); left > 0; left--) {
        await letter.first().getByRole('button', { name: 'Delete' }).click();
        await administrator.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
        await letter.nth(left - 1).waitFor({ state: 'detached' });
      }
    }

    /** Epistola's form, wherever it is. */
    const form = () => (POPUP ? employee.frameLocator('dialog.epistola-form iframe') : employee);

    /** Goes away from a form without an answer. */
    async function leave(): Promise<void> {
      if (!POPUP) return void (await employee.goBack());
      await employee.getByText('Opening the letter…').last().waitFor({ state: 'hidden' });
      await employee.getByRole('button', { name: 'Close', exact: true }).click();
      await employee.getByRole('button', { name: 'Close the letter' }).click();
    }

    /** Chooses the letter for a policy, and waits for the form of Epistola. */
    async function start(newLetter = 'New letter'): Promise<void> {
      await employee.getByRole('button', { name: newLetter }).click();
      await employee.getByRole('button', { name: LETTER }).dblclick(); // Once too often, as people do. It starts one letter.
      await form().getByLabel('Reason').waitFor();
    }

    const document = (letter: string, status = '') => employee.locator('.mx-name-documentLine').filter({ hasText: letter }).filter({ hasText: status });

    async function documents(): Promise<string[]> {
      const [names, statuses] = await Promise.all(['Name', 'Status'].map((part) => employee.locator(`.mx-name-document${part}`).allInnerTexts()));
      return names!.map((name, i) => `${name}: ${statuses![i]}`).sort();
    }

    const open = (letter: string) => read(() => document(letter).getByRole('button', { name: 'Open' }).click());

    it('belong to the administrator', async () => {
      assert.equal(await employee.getByRole('menuitem', { name: 'Letters' }).count(), 0);
    });

    it('link themselves to the data of the app', async () => {
      await administrator.getByRole('button', { name: 'Add a letter' }).click();
      await administrator.getByRole('dialog').getByRole('listitem').filter({ hasText: LETTER }).getByRole('button', { name: 'Choose' }).click();
      await administrator.getByText('The employee fills in: Reason, Last day of the policy.').waitFor();
      await administrator.getByText('Not offered yet').waitFor();
      for (const link of [/Policy number\s*Policy number/, /Coverages\s*Coverage \(list\)/, /Customer › Full name\s*Customer › Full name/])
        await administrator.getByRole('listitem').filter({ hasText: link }).waitFor();
    });

    it('can be linked by hand', async () => {
      const field = administrator.getByRole('listitem').filter({ hasText: 'Last day of the policy' });
      await field.getByRole('combobox').click();
      const startDate = administrator.getByRole('option', { name: 'Start date', exact: true });
      await startDate.waitFor();
      // Only dates: a letter cannot show a name as its last day.
      const dates = ['Customer › Birth date', 'Replaces › Customer › Birth date', 'Replaces › Start date', 'Start date'];
      assert.deepEqual((await administrator.getByRole('option').allInnerTexts()).sort(), dates);
      await startDate.click();
      await administrator.getByText('The employee fills in: Reason.').waitFor();
    });

    it('have a name of their own in microflows', async () => {
      const key = () => administrator.locator('.mx-name-keyText').innerText();
      assert.equal(await key(), 'cancellation-confirmation');
      await administrator.getByRole('button', { name: 'Change' }).click();
      const name = details().getByLabel('Name in microflows');
      for (const [wrong, problem] of [
        ['welcome-letter', 'Another letter has this name already'],
        ['Policy.Schedule', 'Leave out the dot'],
        ['', 'Give the letter a name for microflows'],
      ] as const) {
        await name.fill(wrong);
        await name.press('Tab'); // Mendix takes the old message away, and the button moves.
        await details().getByRole('button', { name: 'Save' }).click();
        await details().getByText(problem).waitFor();
      }
      await details().getByRole('button', { name: 'Cancel' }).click();
      await details().waitFor({ state: 'detached' });
      assert.equal(await key(), 'cancellation-confirmation');
    });

    it('can have the same template twice', async () => {
      await administrator.getByRole('button', { name: 'Letters' }).click();
      await administrator.getByRole('button', { name: 'Add a letter' }).click();
      await administrator.getByRole('dialog').getByRole('listitem').filter({ hasText: 'Welcome letter' }).getByRole('button', { name: 'Choose' }).click();
      await administrator.getByText('welcome-letter-2', { exact: true }).waitFor();
      await administrator.getByRole('button', { name: 'Change' }).click();
      await details().getByLabel('Name', { exact: true }).fill(COPY);
      await details().getByRole('button', { name: 'Save' }).click();
      await administrator.getByRole('heading', { name: COPY }).waitFor();
      await administrator.getByRole('button', { name: 'Letters' }).click();
      await administrator.getByRole('listitem').filter({ hasText: COPY }).waitFor();
      await remove(COPY);
      await administrator.getByRole('listitem').filter({ hasText: LETTER }).getByRole('button', { name: 'Edit' }).click();
      // What was chosen before, was saved at once.
      await administrator.getByText('The employee fills in: Reason.').waitFor();
    });

    it('wait until the administrator offers them', async () => {
      await employee.getByRole('button', { name: 'New policy' }).click();
      const policy = employee.getByRole('dialog', { name: 'New policy' });
      await policy.getByLabel('Policyholder').fill('');
      await policy.getByRole('button', { name: 'Create policy' }).click();
      await policy.getByText('Enter a name.').waitFor();
      await policy.getByLabel('Policyholder').fill(CUSTOMER);
      await policy.getByLabel('Starts on').fill('1/4/2027');
      await policy.getByLabel('Starts on').press('Tab');
      await policy.getByRole('button', { name: 'Create policy' }).click();
      await employee.getByRole('heading', { level: 1, name: 'Policy 2027-' }).waitFor();
      await employee.getByRole('button', { name: 'New letter' }).click();
      await employee.getByText('Choose a letter.').waitFor();
      assert.equal(await employee.getByRole('button', { name: LETTER }).count(), 0);
      await employee.getByRole('dialog').getByText('×').click();

      await administrator.getByRole('button', { name: 'Offer to employees' }).click();
      await administrator.getByText('Employees can choose it').waitFor();
      await administrator.getByRole('button', { name: 'Letters' }).click();
      await administrator.getByRole('listitem').filter({ hasText: LETTER }).filter({ hasText: 'Employees can choose it' }).waitFor();
    });

    it('come with a new policy', async () => {
      assert.deepEqual(await documents(), ['Welcome letter: Done']);
      assert.match(await open('Welcome letter'), new RegExp(`Dear ${CUSTOMER}, Your policy 2027-\\d+ starts on 4 January 2027`));
    });

    it('ask the employee for the rest, and come back to the policy', async () => {
      const policy = await employee.getByRole('heading', { level: 1 }).innerText();
      await start();
      assert.equal(await form().getByLabel('Full name').inputValue(), CUSTOMER);
      assert.equal(await form().getByLabel('Last day of the policy').inputValue(), '2027-01-04');
      await form().getByLabel('Reason').fill('You moved abroad');
      await form().getByRole('button', { name: 'Submit' }).click();
      await document(LETTER, 'Done').waitFor();
      assert.equal(await employee.getByRole('heading', { level: 1 }).innerText(), policy);
      const text = await open(LETTER);
      for (const part of [`Dear ${CUSTOMER}`, policy.toLowerCase(), 'Reason: You moved abroad', 'Buildings € 350,000 € 244.30', 'Liability'])
        assert.ok(text.includes(part), `${part} in ${text}`);
    });

    it('can wait, and can be cancelled', async () => {
      await start();
      await leave();
      await document(LETTER, 'To be completed').waitFor();
      const policy = await employee.getByRole('heading', { level: 1 }).innerText();
      await employee.getByRole('button', { name: 'Policies' }).click();
      const waiting = employee.locator('.mx-name-waitingLine').filter({ hasText: `${CUSTOMER}, ${policy.toLowerCase()}` });
      await waiting.getByRole('button', { name: 'Continue' }).waitFor();
      await employee.goBack();
      await document(LETTER).getByRole('button', { name: 'Continue' }).click();
      await form().getByLabel('Reason').waitFor();
      await form().getByRole('button', { name: 'Cancel' }).click();
      await document(LETTER, 'Cancelled').waitFor();
      assert.deepEqual(await documents(), [`${LETTER}: Cancelled`, `${LETTER}: Done`, 'Welcome letter: Done']);
    });

    it('open the form in the language of the employee', async () => {
      await speak(employee, 'Nederlands');
      await start('Nieuwe brief');
      await form().getByRole('button', { name: 'Verzenden' }).waitFor();
      await form().getByRole('button', { name: 'Annuleren' }).click();
      await employee.getByRole('button', { name: 'Nieuwe brief' }).waitFor();
      await speak(employee, 'English');
    });

    it('open as a page when the pop-up stays empty, and are up to date when that is too late', { skip: !POPUP }, async () => {
      const link = '**/forms/*?authCode=*';
      let request = '';
      await employee.route(link, (route) => {
        request = new URL(route.request().url()).pathname.split('/').at(-1)!;
        return route.fulfill({ contentType: 'text/html', body: '' });
      });
      const asPage = employee.getByRole('button', { name: 'Open as a page' });
      await employee.getByRole('button', { name: 'New letter' }).click();
      await employee.getByRole('button', { name: LETTER }).click();
      await employee.getByText('Opening the letter…').last().waitFor();
      assert.equal(await asPage.count(), 0); // Not before it takes long.
      await asPage.waitFor();
      await employee.unroute(link);
      await asPage.click();
      await employee.getByLabel('Reason').waitFor(); // With a fresh link: the first one may have been used.
      await employee.goBack();

      const line = document(LETTER, 'To be completed');
      await line.first().waitFor();
      const [before, cancelled] = [await line.count(), await document(LETTER, 'Cancelled').count()];
      await employee.route(link, (route) => route.fulfill({ contentType: 'text/html', body: '' }));
      await line.first().getByRole('button', { name: 'Continue' }).click();
      await asPage.waitFor();
      await employee.unroute(link);
      const headers = { Authorization: `ApiKey ${process.env.EPISTOLA_IMPORT_KEY}` };
      const gone = await fetch(`${process.env.EPISTOLA_URL}/api/tenants/demo/documents/jobs/${request}`, { method: 'DELETE', headers });
      assert.ok(gone.ok, `${gone.status} ${await gone.text()}`);
      await asPage.click();
      await employee.getByText('This letter could not be opened.').waitFor();
      await employee.getByRole('dialog').getByRole('button', { name: 'OK' }).click();
      await document(LETTER, 'Cancelled').nth(cancelled).waitFor();
      assert.equal(await line.count(), before - 1);
    });

    it('open as a page until Epistola allows a pop-up, and the administrator reads why', { skip: !POPUP }, async () => {
      const notice = administrator.getByText('Letters do not open in a pop-up yet');
      const visitLetters = async () => {
        await administrator.goto(APP);
        await administrator.getByRole('menuitem', { name: 'Letters' }).last().click();
        await administrator.getByRole('listitem').filter({ hasText: 'Welcome letter' }).waitFor();
      };
      allow('');
      try {
        await visitLetters();
        await notice.waitFor();
        await administrator.getByText(`In Epistola, add ${APP} to the form embedding addresses`).waitFor();
        await employee.getByRole('button', { name: 'New letter' }).click();
        await employee.getByRole('button', { name: LETTER }).click();
        await employee.getByLabel('Reason').waitFor(); // Of the page itself, not of a frame.
        await employee.getByRole('button', { name: 'Cancel' }).click();
        await employee.getByRole('button', { name: 'New letter' }).waitFor();
      } finally {
        allow(APP);
      }
      await visitLetters();
      await administrator.waitForLoadState('networkidle');
      assert.equal(await notice.count(), 0);
    });
  });

  describe('the comparison', () => {
    const press = (button: string) => read(() => employee.getByRole('button', { name: button }).first().click());

    before(() => employee.getByRole('menuitem', { name: 'Old templates' }).last().click());
    after(() => speak(employee, 'English')); // Mendix remembers it.

    it('prints what the user typed, with Epistola and with Mendix', async () => {
      await employee.getByLabel('Policyholder').fill('Robin Jansen');
      for (const button of ['With Epistola', 'With Mendix itself']) {
        const text = await press(button);
        assert.match(text, /Policy schedule/, button);
        assert.match(text, /Robin Jansen/, button);
      }
      // The policy keeps what was typed, and somebody may want to show it.
      await employee.getByLabel('Policyholder').fill('Sanne de Vries');
      await press('With Epistola');
    });

    it('follows the language that the user chooses', async () => {
      await speak(employee, 'Nederlands');
      for (const button of ['Met Epistola', 'Met Mendix zelf']) assert.match(await press(button), /Polisblad/, button);
    });
  });
});
