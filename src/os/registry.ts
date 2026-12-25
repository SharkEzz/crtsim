import type { App } from './app.ts';

/* ───────────────────────── The applications there are ─────────────────────────
   found.ts fills this from the files of src/apps/, again each time one changes while the
   development server runs. This module stays the same all along, so nobody holds an old list. */
export const applications = new Map<string, App>();
type Heard = (name: string, app: App | null) => void;
const heard: Heard[] = [];
/* f gets every application there is, then each one that comes, changes or goes (null) */
export function watch(f: Heard): void {
  heard.push(f);
  applications.forEach((a, n) => f(n, a));
}
/* the application that opens a file, going by the end of its name */
export function opener(p: string): string | null {
  for (const [n, a] of applications)
    if (a.kind !== 'command' && a.opens?.some((e) => p.endsWith(e))) return n;
  return null;
}
/* its name for a menu or a title */
export const titled = (n: string, a: App) =>
  (a.kind !== 'command' && a.title) || n[0].toUpperCase() + n.slice(1);
export function install(files: Record<string, App>): void {
  const now = new Map(
    Object.entries(files).map(([p, a]) => [p.replace(/^.*\/|\.ts$/g, '').toLowerCase(), a]),
  );
  for (const n of [...applications.keys()])
    if (!now.has(n)) {
      applications.delete(n);
      for (const f of heard) f(n, null);
    }
  for (const [n, a] of now) {
    if (applications.get(n) === a) continue;
    applications.set(n, a);
    for (const f of heard) f(n, a);
  }
}
