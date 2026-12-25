import type { Disk } from '#/machine/disk.ts';
import type { Host } from '#/machine/types.ts';
import type { App } from './app.ts';
import { applications } from './registry.ts';

/* ───────────────────────── Applications on the disk ─────────────────────────
   Those made by tools/app.ts and dropped on the page. The first line of the file says what the
   application is, in JSON; the rest is its code, which only runs when it is launched. It runs in
   the page, with all that the page can do: nothing here stands in its way. */
const HEAD = 'OX:app ';
export const isApp = (text: string) => text.startsWith(HEAD);
const read = new Map<string, App | null>();
function about(text: string, h: Host): App | null {
  let a = read.get(text);
  if (a !== undefined) return a;
  a = null;
  const i = text.indexOf('\n');
  try {
    const m = JSON.parse(text.slice(HEAD.length, i)) as App,
      sized = m.kind !== 'window' || (m.size?.[0] > 0 && m.size[1] > 0);
    if (['command', 'text', 'pixels', 'window'].includes(m.kind) && sized)
      a = {
        ...m,
        help: String(m.help ?? ''),
        main: (os: never, args: string[]) => {
          const real = h.evaluate(text.slice(i + 1)) as App | undefined;
          if (typeof real?.main !== 'function') throw Error('cannot start');
          return real.main(os, args);
        },
      } as App;
  } catch {}
  /* a file that is written again and again must not fill the memory */
  if (read.size > 60) read.clear();
  read.set(text, a);
  return a;
}
/* the name an application goes by: that of its file */
export const stem = (p: string) => p.replace(/^.*\/|\.[^.]*$/g, '').toLowerCase();
/* the application in this file, or null */
export function appIn(D: Disk, p: string, h: Host): App | null {
  const t = D.get(p);
  return t !== null && isApp(t) ? about(t, h) : null;
}
/* every application there is a file for, those of the disk in place of those of src/apps/; what
   is in the trash no longer counts */
export function catalogue(D: Disk, h: Host, here: (name: string) => boolean): Map<string, App> {
  const all = new Map<string, App>();
  for (const [n, a] of applications) if (here(n)) all.set(n, a);
  for (const p of Object.keys(D.f)) {
    const a = /^(?!TRASH\/).*\.(COM|EXE)$/.test(p) && appIn(D, p, h);
    if (a) all.set(stem(p), a);
  }
  return all;
}
