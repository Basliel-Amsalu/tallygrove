import {mkdir, copyFile, readdir, readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const root = resolve(import.meta.dirname, '..');
await mkdir(resolve(root, 'dist/src'), {recursive: true});
const files = ['index.html', 'styles.css', 'icon.svg', 'manifest.webmanifest', 'sw.js', ...(await readdir(resolve(root, 'src'))).filter(name => name.endsWith('.js')).map(name => `src/${name}`)];
for (const path of files) await copyFile(resolve(root, path), resolve(root, 'dist', path));
await writeFile(resolve(root, 'dist/.nojekyll'), '');
const sw = await readFile(resolve(root, 'sw.js'), 'utf8');
for (const path of files.filter(p => p !== 'sw.js')) {
  if (!sw.includes(`'./${path}'`)) throw new Error(`Missing offline asset: ${path}`);
}
console.log(`Built ${files.length} explicit public assets. All shell files are listed for offline caching.`);
