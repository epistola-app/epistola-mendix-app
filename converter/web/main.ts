import { SUPPORT_EMAIL, SUPPORT_URL, convertApp, incomplete, readApp, releaseVersion, zip, type Bundle, type MendixApp } from '../src/index.ts';

const result = document.querySelector<HTMLElement>('#result')!;

const add = (parent: HTMLElement, tag: string, text = '', className = ''): HTMLElement => {
  const element = document.createElement(tag);
  element.textContent = text;
  element.className = className;
  parent.append(element);
  return element;
};

const bytes = async (file: File) => new Uint8Array(await file.arrayBuffer());

/** The path inside the selected folder, without the name of that folder. */
const relative = (file: File) => file.webkitRelativePath.split('/').slice(1).join('/');

async function read(files: File[]): Promise<{ app: MendixApp; name: string }> {
  const mpr = files.filter((file) => file.name.endsWith('.mpr') && !relative(file).includes('/'))[0];
  if (!mpr) throw new Error('There is no Mendix app file (.mpr) in this folder.');
  const units = new Map<string, Uint8Array>();
  const unitFiles = files.filter((file) => file.name.endsWith('.mxunit') && relative(file).startsWith('mprcontents/'));
  await Promise.all(unitFiles.map(async (file) => units.set(relative(file), await bytes(file))));
  return { app: readApp({ mpr: await bytes(mpr), unit: (path) => units.get(path) }), name: mpr.name.replace(/\.mpr$/, '') };
}

function download(name: string, { catalog, mappings }: Bundle): void {
  const files = Object.fromEntries(mappings.map((mapping) => [`resources/epistola/${mapping.document}.json`, JSON.stringify(mapping, null, 2)]));
  const url = URL.createObjectURL(new Blob([zip({ 'catalog.zip': catalog, ...files })], { type: 'application/zip' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: `${name}-epistola.zip` });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function show(app: MendixApp, name: string, bundle: Bundle): void {
  const { documents } = bundle;
  const ready = documents.filter((d) => !d.issues.some((issue) => issue.severity === 'fix')).length;
  const warning = incomplete(app);
  if (warning) add(result, 'p', warning, 'error');
  if (!documents.length) {
    if (!warning) add(result, 'p', `This Mendix ${app.version} app has no old Document Templates. You do not have to do anything.`);
    return;
  }
  add(result, 'p', `Mendix ${app.version}: ${documents.length} found, ${ready} converted without open points.`);
  add(result, 'button', 'Download the conversion').addEventListener('click', () => download(name, bundle));
  if (documents.some((document) => document.issues.length)) {
    const help = add(result, 'p', 'Need help with the points below? ', 'note');
    Object.assign(add(help, 'a', 'Epistola offers support'), { href: SUPPORT_URL, target: '_blank', rel: 'noopener noreferrer' });
    help.append(': ');
    Object.assign(add(help, 'a', SUPPORT_EMAIL), { href: `mailto:${encodeURIComponent(SUPPORT_EMAIL).replace('%40', '@')}` });
  }
  for (const document of documents) {
    const card = add(result, 'section');
    add(card, 'h2', document.name);
    const list = add(card, 'ul');
    for (const issue of [...document.issues].sort((a, b) => b.severity.localeCompare(a.severity))) {
      const item = add(list, 'li', '', issue.severity);
      add(item, 'b', issue.severity === 'fix' ? 'Fix' : 'Check');
      item.append(`${issue.message} (${issue.subject})`);
    }
    if (!document.issues.length) add(list, 'li', 'Nothing to do.');
  }
}

/** Which choice is the last one. An earlier app that takes longer must not replace its result. */
let latest = 0;

async function start(input: HTMLInputElement): Promise<void> {
  const files = [...(input.files ?? [])];
  if (!files.length) return;
  input.value = ''; // so the same choice can be made again
  const own = ++latest;
  result.replaceChildren();
  add(result, 'p', 'Reading the app…');
  try {
    const { app, name } = await read(files);
    const bundle = await convertApp(app, { key: name, name, version: releaseVersion() });
    if (own !== latest) return;
    result.replaceChildren();
    show(app, name, bundle);
  } catch (error) {
    if (own !== latest) return;
    result.replaceChildren();
    add(result, 'p', error instanceof Error ? error.message : 'The app could not be read.', 'error');
  }
}

for (const input of document.querySelectorAll('input')) input.addEventListener('change', () => void start(input));
