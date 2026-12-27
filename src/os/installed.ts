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
const caches = new WeakMap<Host, Map<string, App | null>>();
const pair = (v: unknown): [number, number] | null => {
  if (!Array.isArray(v) || v.length < 2) return null;
  const a = Number(v[0]),
    b = Number(v[1]);
  return Number.isFinite(a) && Number.isFinite(b) && a > 0 && b > 0
    ? [Math.max(4, Math.min(120, Math.round(a))), Math.max(2, Math.min(80, Math.round(b)))]
    : null;
};
function about(text: string, h: Host): App | null {
  let read = caches.get(h);
  if (!read) caches.set(h, (read = new Map()));
  let a = read.get(text);
  if (a !== undefined) return a;
  a = null;
  const i = text.indexOf('\n');
  if (i > HEAD.length)
    try {
      const m = JSON.parse(text.slice(HEAD.length, i)) as Record<string, unknown>,
        kind = m?.kind;
      if (kind === 'command' || kind === 'text' || kind === 'pixels' || kind === 'window') {
        const size = kind === 'window' ? pair(m.size) : null;
        if (kind !== 'window' || size) {
          const min = kind === 'window' ? pair(m.min) : null,
            opens = Array.isArray(m.opens)
              ? m.opens.filter(
                  (e): e is string => typeof e === 'string' && /^\.[A-Z0-9_\-À-Ý]{1,8}$/i.test(e),
                )
              : undefined,
            base: Record<string, unknown> = {
              kind,
              help: String(m.help ?? ''),
              main: (os: never, args: string[]) => {
                const real = h.evaluate(text.slice(i + 1)) as App | undefined;
                if (typeof real?.main !== 'function') throw Error('cannot start');
                return real.main(os, args);
              },
            };
          if (typeof m.title === 'string') base.title = m.title;
          if (typeof m.group === 'string') base.group = m.group;
          if (typeof m.icon === 'string') base.icon = m.icon;
          if (typeof m.ctrl === 'string') base.ctrl = m.ctrl;
          if (typeof m.mouse === 'boolean') base.mouse = m.mouse;
          if (typeof m.wheel === 'boolean') base.wheel = m.wheel;
          if (typeof m.fkeys === 'boolean') base.fkeys = m.fkeys;
          if (typeof m.dials === 'boolean') base.dials = m.dials;
          if (typeof m.many === 'boolean') base.many = m.many;
          if (Array.isArray(m.alias))
            base.alias = m.alias.filter((e): e is string => typeof e === 'string' && !!e);
          if (opens?.length) base.opens = opens;
          if (size) base.size = size;
          if (min) base.min = min;
          a = base as unknown as App;
        }
      }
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
    const n = stem(p),
      a = n && /^(?!TRASH\/).*\.(COM|EXE)$/.test(p) ? appIn(D, p, h) : null;
    if (a) all.set(n, a);
  }
  return all;
}
