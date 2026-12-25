/* npm run app -- icons : fait exe/ICONS.EXE de src/apps/icons.ts, à déposer sur la page.
   La première ligne dit ce qu'est l'application, le reste est son code et tout ce qu'il importe. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { build } from 'vite';
import type { App } from '#/os/app.ts';

const root = resolve(import.meta.dirname, '..'),
  names = process.argv.slice(2);
if (!names.length) {
  console.error('npm run app -- <nom> [<nom>…] : les noms des fichiers de src/apps/, sans .ts');
  process.exit(1);
}
/* un chemin convient aussi : l'application peut vivre ailleurs que dans src/apps/ */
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
  if (!chunk) throw Error('Rien à écrire pour ' + n);
  const code = chunk.code.trim(),
    { main, ...about } = new Function(code + '\n;return ORISON_APP')() as App;
  if (typeof main !== 'function') throw Error(n + " n'exporte pas app({ … main() … })");
  /* une seule ligne, même pour une icône écrite sur douze */
  const text = `OX:app ${JSON.stringify(about)}\n${code}\n`,
    file = resolve(root, 'exe', name.toUpperCase() + '.EXE');
  if (text.length > 400_000)
    throw Error(`${name} : ${text.length} caractères, le disque A: en accepte 400 000 par fichier`);
  writeFileSync(file, text);
  console.log(`exe/${basename(file)}  ${(text.length / 1000).toFixed(1)} Ko`);
}
