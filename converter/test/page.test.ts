import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright';
import { SUPPORT_EMAIL, SUPPORT_URL, convertApp, releaseVersion } from '../src/index.ts';
import { readAppFile } from '../src/mendix/node.ts';
import { buildDemoApp } from './demo-app.ts';

const NOW = new Date('2027-01-05T09:30:00Z');
const root = path.resolve(import.meta.dirname, '..');
const folder = mkdtempSync(path.join(tmpdir(), 'epistola-page-'));
const single = buildDemoApp(path.join(folder, 'single', 'Demo.mpr'));
const split = buildDemoApp(path.join(folder, 'split', 'Demo.mpr'), { split: true });
let browser: Browser;
let page: Page;
const requests: string[] = [];
const errors: string[] = [];

before(async () => {
  execFileSync(process.execPath, [path.join(root, 'scripts/build-page.ts')]);
  browser = await chromium.launch();
  page = await browser.newPage();
  page.setDefaultTimeout(5_000);
  await page.clock.setFixedTime(NOW); // The version of the catalog is the time.
  page.on('request', (request) => requests.push(request.url()));
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  await page.goto(pathToFileURL(path.join(root, 'dist/convert.html')).href);
});
after(async () => {
  await browser.close();
  rmSync(folder, { recursive: true });
});

describe('the page', () => {
  it('converts an app file in the browser, the same as on the command line', async () => {
    await page.setInputFiles('#file', single);
    await page.getByText('Mendix 10.24.0: 4 found, 3 converted').waitFor();
    assert.equal(await page.locator('section').count(), 4);
    assert.equal(await page.getByRole('link', { name: 'Epistola offers support' }).getAttribute('href'), SUPPORT_URL);
    assert.equal(await page.getByRole('link', { name: SUPPORT_EMAIL }).getAttribute('href'), 'mailto:support%2Bmendix@epistola.app'); // A + can become a space.
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download' }).click()]);
    const file = path.join(folder, 'result.zip');
    await download.saveAs(file);
    assert.match(execFileSync('unzip', ['-l', file], { encoding: 'utf8' }), /resources\/epistola\/Policy\.PolicySchedule\.json/);
    const { catalog } = await convertApp(readAppFile(single), { key: 'Demo', name: 'Demo', version: releaseVersion(NOW) });
    assert.deepEqual(execFileSync('unzip', ['-p', file, 'catalog.zip']), Buffer.from(catalog));
  });

  it('converts an app folder with split files', async () => {
    await page.setInputFiles('#folder', path.dirname(split));
    await page.getByText('Mendix 11.12.0: 4 found, 3 converted').waitFor();
  });

  it('explains that an app with split files needs its folder', async () => {
    await page.setInputFiles('#file', split);
    await page.getByText('Select the whole app folder').waitFor();
  });

  it('shows the last choice, also when an earlier one takes longer', async () => {
    await page.evaluate(() => {
      const read = File.prototype.arrayBuffer;
      File.prototype.arrayBuffer = async function () {
        if (this.webkitRelativePath) await new Promise((resolve) => setTimeout(resolve, 1_000));
        return read.call(this);
      };
    });
    await page.setInputFiles('#folder', path.dirname(split));
    await page.setInputFiles('#file', single);
    await page.getByText('Mendix 10.24.0: 4 found').waitFor();
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    assert.equal(await page.getByText('Mendix 11.12.0').count(), 0);
    assert.equal(await page.getByText('Mendix 10.24.0: 4 found').count(), 1);
  });

  it('sends nothing, and cannot', async () => {
    assert.equal(errors.length, 0, errors.join('\n'));
    const outcome = await page.evaluate(() =>
      fetch('https://example.com').then(
        () => 'sent',
        () => 'blocked',
      ),
    );
    assert.equal(outcome, 'blocked');
    const outside = requests.filter((url) => !/^(file|blob):/.test(url) && url !== 'https://example.com/');
    assert.deepEqual(outside, []);
    assert.ok(
      errors.some((message) => message.includes('Content Security Policy')),
      'the browser blocked it by policy',
    );
  });
});
