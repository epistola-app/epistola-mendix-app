/**
 * The module in a running Mendix app, against a running Epistola; test-app.sh starts both.
 * Every document is made twice: by the module and by Mendix' own Generate document activity.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, describe, it } from 'node:test';

const APP = process.env.TEST_APP_URL ?? `http://127.0.0.1:${process.env.TEST_APP_PORT ?? 4180}`;
const OUT = path.join(import.meta.dirname, '..', 'build', 'documents');
mkdirSync(OUT, { recursive: true });

interface Run {
  user?: string;
  language?: string;
}
const DUTCH = 'nl_NL,Europe/Amsterdam';
const ENGLISH = 'en_US,Europe/London';
const GERMAN = 'de_DE,Europe/Berlin';
const TOKYO = 'en_US,Asia/Tokyo'; // where it is the next day already

/** While a microflow waits for Epistola, it holds a connection to the database of the app. There are only so many. */
const AT_ONCE = 12;
let running = 0;
const waiting: (() => void)[] = [];

async function run(microflow: string, { user, language }: Run = { user: DUTCH }): Promise<Response> {
  const query = new URLSearchParams({ ...(user ? { user } : {}), ...(language ? { language } : {}) });
  if (running === AT_ONCE) await new Promise<void>((resolve) => waiting.push(resolve));
  else running++;
  try {
    return await fetch(`${APP}/test/${microflow}?${query}`, { signal: AbortSignal.timeout(60_000) });
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

async function print(microflow: string, options?: Run): Promise<string> {
  const response = await run(microflow, options);
  const content = Buffer.from(await response.arrayBuffer());
  assert.equal(response.status, 200, content.toString().slice(0, 500));
  assert.equal(content.subarray(0, 5).toString(), '%PDF-');
  const file = path.join(
    OUT,
    `${[microflow, options?.user, options?.language]
      .filter(Boolean)
      .join('-')
      .replaceAll(/[^\w-]+/g, '_')}.pdf`,
  );
  writeFileSync(file, content);
  return execFileSync('pdftotext', ['-layout', file, '-']).toString().replaceAll(/\s+/g, ' ').trim();
}

async function refusal(microflow: string): Promise<string> {
  const response = await run(microflow);
  assert.equal(response.status, 500);
  return response.text();
}

function inOrder(text: string, ...parts: string[]): void {
  let from = 0;
  for (const part of parts) {
    const at = text.indexOf(part, from);
    assert.notEqual(at, -1, `"${part}" is missing or in the wrong place in: ${text}`);
    from = at + part.length;
  }
}

/**
 * The words of a document, without the order: tables put them on the page in another order. Mendix prints a # for the
 * narrow space in 7:00 PM.
 */
const words = (text: string) =>
  text
    .replaceAll(/#(?=[AP]M)/g, ' ')
    .split(' ')
    .sort();

// Nearly all time goes to waiting: Epistola starts new work every five seconds, and then makes many documents at once.
describe('the module', { concurrency: true }, () => {
  after(() => fetch(`${APP}/test/signOut`)); // Without a licence, Mendix lets only a few sign in at once.

  it('carries its licence and those of its libraries', () => {
    const unzip = (...options: string[]) => execFileSync('unzip', options, { encoding: 'utf8' });
    const file = path.join(import.meta.dirname, '..', 'build', 'package', 'Epistola.mpk');
    const libraries = unzip('-Z1', file).match(/(?<=^vendorlib\/).*\.jar$/gm)!;
    const texts = unzip('-p', file, 'third-party-licenses.txt');
    assert.ok(libraries.length >= 4);
    for (const library of libraries) assert.ok(texts.includes(`= ${library}\n`), library);
    const components = unzip('-p', file, 'licensing.txt');
    for (const library of libraries) assert.ok(components.includes(library.replace(/-\d.*$/, '')), library);
    const widgets = unzip('-Z1', file).match(/(?<=^widgets\/).*\.mpk$/gm)!;
    assert.deepEqual(widgets, ['com.mendix.widget.web.Combobox.mpk'], 'the widgets that licensing.txt names');
    for (const widget of widgets) assert.ok(texts.includes(`= ${widget}: dependencies.txt\n`), widget);
    assert.match(unzip('-p', file, 'README.md'), /support\+mendix@epistola\.app/);
    assert.match(texts, /Jonathan Hedley/, 'the copyright of jsoup');
    assert.match(texts, /EUROPEAN UNION PUBLIC LICENCE v\. 1\.2/, 'the licence of the Epistola client');
    const notice = unzip('-p', file, 'notice.txt');
    for (const text of ['client-java', 'EUPL-1.2', 'https://github.com/epistola-app/epistola-contract']) assert.ok(notice.includes(text), text);
    assert.match(unzip('-p', file, 'license.txt'), /Apache License\s+Version 2\.0/);
    assert.match(unzip('-p', file, 'notice.txt'), /Epistola Nederland B\.V\./);
  });

  describe('the documents', { concurrency: true }, () => {
    it('prints a policy in the language of the user', async () => {
      const dutch = await print('Epistola_PolicySchedule', { user: DUTCH });
      inOrder(dutch, '2027-0042', 'Polisblad', 'Sanne de Vries', '3511 AB', 'Ja', 'Fire', 'Storm', '1.810,50', 'per jaar', 'Pagina 1 van 1');
      const english = await print('Epistola_PolicySchedule', { user: ENGLISH });
      inOrder(english, 'Policy schedule', 'Yes', 'Fire', '350,000.00', 'Storm', '1,810.50', 'per year', 'Page 1 of 1');
    });

    it('keeps the amounts of a row together', async () => {
      const text = await print('Epistola_PolicySchedule', { user: DUTCH });
      assert.match(text, /Fire 350\.000,00 1\.200,00 Storm 125\.000,00 610,50/);
    });

    it('prints another language when the microflow asks for it', async () => {
      inOrder(await print('Epistola_PolicySchedule', { user: DUTCH, language: 'en_US' }), 'Policy schedule', 'per year');
    });

    it('prints the date that the user sees in the app', async () => {
      inOrder(await print('Epistola_PolicySchedule', { user: ENGLISH }), 'Start date 1/4/2027');
      inOrder(await print('Epistola_PolicySchedule', { user: TOKYO }), 'Start date 1/5/2027');
    });

    it('prints a date that is not localized the same for everybody', async () => {
      for (const user of [ENGLISH, TOKYO]) inOrder(await print('Epistola_PolicySchedule', { user }), 'Date of birth 5/1/1984');
    });

    it('works without a user, as in a scheduled event', async () => {
      inOrder(await print('Epistola_PolicySchedule', {}), 'Policy schedule', 'Sanne de Vries');
    });

    it('follows an association from the other side and sorts', async () => {
      inOrder(await print('Epistola_ClaimOverview'), 'Schadeoverzicht', 'S-1002', '1250,75', 'S-1001', '320,00');
    });

    it('prints formatted text', async () => {
      inOrder(await print('Epistola_RenewalLetter'), 'Verlenging van uw polis', 'Sanne de Vries', 'Thank you, Sanne & co.', 'Café cover');
    });

    it('takes an object and a list', async () => {
      inOrder(await print('Epistola_CustomerOverview'), 'Polissen van deze klant', 'Sanne de Vries', '2027-0042');
      inOrder(await print('Epistola_SecondObject'), 'Polissen van deze klant', 'Sanne de Vries', '2027-0042');
    });

    it('prints a document without data', async () => {
      const text = await print('Epistola_EmptyPolicy');
      inOrder(text, 'Polisblad', 'Verzekeringnemer', 'Totale premie');
      assert.doesNotMatch(text, /null|undefined|NaN/);
    });
  });

  describe('the letters', { concurrency: true }, () => {
    it('makes a letter in a process, with the date that the user sees', async () => {
      const text = await print('Letter_Welcome', { user: ENGLISH });
      inOrder(text, 'Welcome', 'Dear Sanne de Vries', 'Your policy 2027-0042 starts on 4 January 2027.');
      inOrder(await print('Letter_Welcome', { user: TOKYO }), 'starts on 5 January 2027.');
    });

    it('makes a letter without a user', async () => {
      inOrder(await print('Letter_Welcome', {}), 'Dear Sanne de Vries');
    });

    it('names what the app does not know', async () => {
      assert.match(await refusal('Letter_Incomplete'), /customer/);
    });

    it('makes no letter without data that it needs, when the app lost it', async () => {
      assert.match(await refusal('Letter_Outdated'), /The app no longer has the data for Adviser\..* check the letter Outdated letter/);
    });

    it('says which letter is missing, or what it is about', async () => {
      assert.match(await refusal('Letter_Unknown'), /There is no letter unknown-letter/);
      assert.match(await refusal('Letter_WrongObject'), /welcome-letter needs an object that it is about/);
    });
  });

  describe('compared with Mendix', { concurrency: true }, () => {
    for (const document of ['PolicySchedule', 'ClaimOverview', 'RenewalLetter', 'CustomerOverview']) {
      for (const user of [DUTCH, ENGLISH, GERMAN, TOKYO]) {
        it(`prints the same words in ${document} for ${user}`, async () => {
          const [own, mendix] = await Promise.all([print(`Epistola_${document}`, { user }), print(`Mendix_${document}`, { user })]);
          // Mendix 11.18 leaves out how many pages there are, which is one here. And on Java 25, which its new apps have, there is
          // a comma between a Dutch date and the time.
          const standard = mendix.replace(/(Page 1 of|Pagina 1 van)(?! \d)/, '$1 1');
          assert.deepEqual(words(own), words(user === DUTCH ? standard.replaceAll(/(\d), (?=\d\d:\d\d)/g, '$1 ') : standard));
        });
      }
    }
  });

  describe('the file', () => {
    it('gets the name of the document, and is saved', async () => {
      const { headers } = await run('Epistola_PolicySchedule');
      assert.equal(headers.get('x-file-name'), 'PolicySchedule.pdf');
      assert.equal(headers.get('x-object-state'), 'NORMAL');
    });

    it('keeps a name that it already has', async () => {
      assert.equal((await run('Epistola_NamedFile')).headers.get('x-file-name'), 'My policy.pdf');
    });
  });

  describe('a mistake', { concurrency: true }, () => {
    const cases = {
      NoObject: 'Document Policy.PolicySchedule needs an object of Policy.Policy.',
      WrongObject: 'Document Policy.PolicySchedule needs an object of Policy.Policy.',
      NoTarget: 'The parameter Target is empty: create a file document first.',
      UnknownDocument: 'There is no mapping for Policy.Unknown.',
      PathAsDocument: 'The parameter Document must be the full name of a Document Template',
    };
    for (const [name, message] of Object.entries(cases)) {
      it(`is explained: ${name}`, async () => {
        const text = await refusal(`Epistola_${name}`);
        assert.ok(text.includes(message), text);
      });
    }
  });
});
