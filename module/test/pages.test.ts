/**
 * The pages of the test app, in a browser: an administrator adds a letter, and an employee makes it. One file and two people,
 * because without a licence Mendix lets only a few sign in at once, and module.test.ts needs four.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { after, before, describe, it } from 'node:test';
import { ADMINISTRATOR, EMPLOYEE, signIn, signOut, speak, type Page } from './browser.ts';

const LETTER = 'Confirmation of cancellation';
const COPY = 'Second welcome';

describe('the pages', () => {
  let administrator: Page;
  let employee: Page;
  before(async () => {
    administrator = await signIn(ADMINISTRATOR);
    employee = await signIn(EMPLOYEE);
    await speak(employee, 'English, United States');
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

    /** Chooses the letter for a new policy, and waits for the form of Epistola. */
    async function start(): Promise<void> {
      await employee.getByRole('button', { name: 'New letter' }).click();
      await employee.getByRole('button', { name: LETTER }).dblclick(); // Once too often, as people do. It starts one letter.
      await employee.getByLabel('Reason').waitFor();
    }

    const documents = async () => (await employee.locator('.mx-name-documentName').allInnerTexts()).sort();

    const open = (letter: string) => read(() => employee.getByRole('listitem').filter({ hasText: letter }).getByRole('button', { name: 'Open' }).click());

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
      await remove(COPY);
      await administrator.getByRole('listitem').filter({ hasText: LETTER }).getByRole('button', { name: 'Edit' }).click();
      // What was chosen before, was saved at once.
      await administrator.getByText('The employee fills in: Reason.').waitFor();
    });

    it('wait until the administrator offers them', async () => {
      await employee.getByRole('button', { name: 'New policy' }).click();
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
      assert.match(await open('Welcome letter'), /Dear Sanne de Vries, Your policy 2027-\d+ starts on/);
    });

    it('ask the employee for the rest, and come back to the policy', async () => {
      const policy = await employee.getByRole('heading', { name: 'Policy' }).innerText();
      await start();
      assert.equal(await employee.getByLabel('Full name').inputValue(), 'Sanne de Vries');
      assert.match(await employee.getByLabel('Last day of the policy').inputValue(), /^2027-01-0[45]$/);
      await employee.getByLabel('Reason').fill('You moved abroad');
      await employee.getByRole('button', { name: 'Submit' }).click();
      await employee.getByText(`${LETTER}: Done`).waitFor();
      assert.equal(await employee.getByRole('heading', { name: 'Policy' }).innerText(), policy);
      const text = await open(LETTER);
      for (const part of ['Dear Sanne de Vries', policy.toLowerCase(), 'Reason: You moved abroad', '- Fire', '- Storm'])
        assert.ok(text.includes(part), `${part} in ${text}`);
    });

    it('can wait, and can be cancelled', async () => {
      await start();
      await employee.goBack();
      await employee.getByText(`${LETTER}: To be completed`).waitFor();
      await employee.getByRole('button', { name: 'Continue' }).click();
      await employee.getByLabel('Reason').waitFor();
      await employee.getByRole('button', { name: 'Cancel' }).click();
      await employee.getByText(`${LETTER}: Cancelled`).waitFor();
      assert.deepEqual(await documents(), [`${LETTER}: Cancelled`, `${LETTER}: Done`, 'Welcome letter: Done']);
    });

    it('open the form in the language of the employee', async () => {
      await speak(employee, 'Dutch, Netherlands');
      await start();
      await employee.getByRole('button', { name: 'Verzenden' }).waitFor();
      await employee.getByRole('button', { name: 'Annuleren' }).click();
      await employee.getByRole('button', { name: 'New letter' }).waitFor();
      await speak(employee, 'English, United States');
    });
  });

  describe('the comparison', () => {
    const press = (button: string) => read(() => employee.getByRole('button', { name: button }).first().click());

    before(() => employee.getByRole('menuitem', { name: 'Compare with Mendix' }).last().click());

    it('prints what the user typed, with Epistola and with Mendix', async () => {
      await employee.getByLabel('Policyholder').fill('Robin Jansen');
      for (const button of ['With Epistola', 'With Mendix itself']) {
        const text = await press(button);
        assert.match(text, /Policy schedule/, button);
        assert.match(text, /Robin Jansen/, button);
      }
    });

    it('follows the language that the user chooses', async () => {
      await speak(employee, 'Dutch, Netherlands');
      for (const button of ['With Epistola', 'With Mendix itself']) assert.match(await press(button), /Polisblad/, button);
    });
  });
});
