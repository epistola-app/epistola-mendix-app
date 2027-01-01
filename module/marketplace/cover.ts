/** Makes docs/images/cover.jpg of cover.html: mise run screenshots. */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from '../test/browser.ts';

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 600, height: 420 }, deviceScaleFactor: 2 });
  await page.goto(pathToFileURL(path.join(import.meta.dirname, 'cover.html')).href);
  await page.evaluate('document.fonts.ready');
  await page.screenshot({ path: path.join(import.meta.dirname, '..', '..', 'docs', 'images', 'cover.jpg'), quality: 90 });
} finally {
  await browser.close();
}
