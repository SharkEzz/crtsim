/* npm run app -- icons: makes exe/ICONS.EXE from src/apps/icons.ts, to be dropped on the page.
   The first line says what the application is, the rest is its code and everything it imports. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { build } from 'vite';
import type { App } from '#/os/app.ts';

const root = resolve(import.meta.dirname, '..'),
  names = process.argv.slice(2);
if (!names.length) {
  console.error(
    'npm run app -- <name> [<name>…]: the names of the files of src/apps/, without .ts',
  );
  process.exit(1);
}
/* a path will do too: the application may live somewhere other than src/apps/ */
const fileOf = (n: string) =>
  /[\\/]|\.ts$/.test(n) ? resolve(n) : resolve(root, 'src/apps', n + '.ts');
mkdirSync(resolve(root, 'exe'), { recursive: true });
for (const n of names) {
  const entry = fileOf(n),
    name = basename(entry, '.ts').toLowerCase(),
    out = await build({
      root,
      configFile: false,
      logLevel: 'warn',
      build: { write: false, lib: { entry, formats: ['iife'], name: 'ORISON_APP' } },
    }),
    [first] = [out].flat(),
    chunk = 'output' in first && first.output.find((o) => o.type === 'chunk');
  if (!chunk) throw Error('Nothing to write for ' + n);
  const code = chunk.code.trim(),
    { main, ...about } = new Function(code + '\n;return ORISON_APP')() as App;
  if (typeof main !== 'function') throw Error(n + ' does not export app({ … main() … })');
  /* a single line, even for an icon written over twelve */
  const text = `OX:app ${JSON.stringify(about)}\n${code}\n`,
    file = resolve(root, 'exe', name.toUpperCase() + '.EXE');
  const bytes = Buffer.byteLength(text, 'utf8');
  if (bytes > 400_000) throw Error(`${name}: ${bytes} bytes, the C: disk takes 400,000 per file`);
  writeFileSync(file, text);
  console.log(`exe/${basename(file)}  ${(bytes / 1000).toFixed(1)} KB`);
}
