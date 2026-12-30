/** Builds the converter as one HTML file that works without a server and cannot send anything. */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const root = path.resolve(import.meta.dirname, '..');
const read = (file: string) => readFileSync(path.join(root, 'web', file), 'utf8');
const hash = (content: string) => createHash('sha256').update(content).digest('base64');

const { outputFiles } = await build({
  entryPoints: [path.join(root, 'web/main.ts')],
  bundle: true,
  format: 'esm',
  minify: true,
  target: 'es2023',
  write: false,
});
const script = outputFiles[0]!.text.replaceAll('</script', '<\\/script');
const style = read('page.css');
const page = read('page.html')
  .replace('%SCRIPT_HASH%', hash(script))
  .replace('%STYLE_HASH%', hash(style))
  .replace('<!-- STYLE -->', `<style>${style}</style>`)
  .replace('<!-- SCRIPT -->', () => `<script type="module">${script}</script>`);

const out = path.join(root, 'dist', 'convert.html');
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, page);
console.log(`${out} (${Math.round(page.length / 1024)} KB)`);
