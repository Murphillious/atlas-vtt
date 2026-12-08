// Builds a release of ATM into `release/`: the three files Obsidian installs. Everything the plugin
// needs when it runs is inside `main.js`, the frames it brings included.
import { build } from 'esbuild';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'release');
const manifest = JSON.parse(await readFile(join(here, 'manifest.json'), 'utf8'));

await mkdir(out, { recursive: true });
await build({
  absWorkingDir: here,
  entryPoints: ['release.js'],
  outfile: join(out, 'main.js'),
  bundle: true,
  format: 'cjs',
  platform: 'browser',
  target: 'es2021',
  external: ['obsidian'],
  loader: { '.webp': 'binary' },
  banner: { js: `/* Advanced Token Manager ${manifest.version}. Source: see the repository named in the manifest. */` },
  logLevel: 'info',
});
await writeFile(join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
await copyFile(join(here, 'styles.css'), join(out, 'styles.css'));
