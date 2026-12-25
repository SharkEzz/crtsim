import { ROM } from './rom.ts';

/* what to say when put() or move() returns false: the file is there, but only in memory */
export const FULL = 'Disk full: lost when the page closes';

/* names have 20 characters at most; the extension is not what gets cut */
const LONG = 20;
const split = (s: string): [stem: string, ext: string] => {
  const i = s.search(/\.[^.]{1,7}$/);
  return i > 0 ? [s.slice(0, i), s.slice(i)] : [s, ''];
};
const short = (s: string, tail = '') => {
  const [stem, ext] = split(s);
  return stem.slice(0, LONG - tail.length - ext.length) + tail + ext;
};

export interface Entry {
  n: string;
  p: string;
  dir?: boolean;
  s?: number;
  m?: number | undefined;
}
interface Saved {
  f?: Record<string, { t: string; m: number }>;
  x?: Record<string, 1>;
  d?: string[];
}
export class Disk {
  /* saved files, built-in files that were deleted, directories */
  f: Record<string, { t: string; m: number }>;
  x: Record<string, 1>;
  d: Set<string>;
  cwd: string;
  constructor() {
    let s: Saved = {};
    try {
      s = JSON.parse(localStorage.getItem('crt.disk') ?? 'null') || {};
    } catch {}
    this.f = s.f || {};
    this.x = s.x || {};
    this.d = new Set(['BASIC', 'MUSIC']);
    for (const d of s.d || []) this.mk(d);
    this.cwd = '';
  }
  keep(): boolean {
    try {
      localStorage.setItem('crt.disk', JSON.stringify({ f: this.f, x: this.x, d: [...this.d] }));
      return true;
    } catch (e) {
      return false;
    }
  }
  path(p: string): string {
    p = p.replace(/^a:/i, '').replace(/\\/g, '/').toUpperCase();
    const o = p[0] === '/' ? [] : this.cwd ? this.cwd.split('/') : [];
    for (const s of p.split('/')) {
      if (!s || s === '.') continue;
      if (s === '..') o.pop();
      else o.push(s.replace(/[^A-Z0-9_.\-À-Ý]/g, '_'));
    }
    /* longer names were allowed once: those files keep theirs */
    const p0 = o.join('/');
    return this.get(p0) !== null ? p0 : o.map((s) => short(s)).join('/');
  }
  get(p: string): string | null {
    return p in this.f ? this.f[p].t : p in ROM && !this.x[p] ? ROM[p] : null;
  }
  find(n: string, ext: string[] = []): string | null {
    const p = this.path(n);
    for (const q of [p, ...ext.flatMap((e) => [this.path(n + e), p + e])])
      if (this.get(q) !== null) return q;
    for (const d of ['BASIC/', 'MUSIC/'])
      for (const e of ['', ...ext]) if (this.get(d + p + e) !== null) return d + p + e;
    return null;
  }
  /* a directory, and those it is in */
  mk(d: string): void {
    for (let p = d; p; p = p.slice(0, Math.max(0, p.lastIndexOf('/')))) this.d.add(p);
  }
  /* a name for a new file that replaces no other; the same file again keeps its name */
  free(p: string, t: string): string {
    const i = p.lastIndexOf('/') + 1;
    let q = p;
    for (let n = 2; ![null, t].includes(this.get(q)); n++)
      q = p.slice(0, i) + short(p.slice(i), '-' + n);
    return q;
  }
  /* false when the browser could not keep it */
  put(p: string, t: string): boolean {
    this.mk(p.slice(0, Math.max(0, p.lastIndexOf('/'))));
    this.f[p] = { t, m: Date.now() };
    delete this.x[p];
    return this.keep();
  }
  del(p: string): boolean {
    if (this.get(p) === null) return false;
    delete this.f[p];
    if (p in ROM) this.x[p] = 1;
    this.keep();
    return true;
  }
  move(p: string, q: string): boolean {
    this.put(q, this.get(p)!);
    this.del(p);
    /* asked last: there may be room again without the old one */
    return this.keep();
  }
  all(): string[] {
    return [
      ...new Set([...Object.keys(ROM).filter((k) => !this.x[k]), ...Object.keys(this.f)]),
    ].sort();
  }
  list(dir = this.cwd): Entry[] {
    const b = dir ? dir + '/' : '',
      D: Entry[] = [...this.d]
        .filter((d) => d.startsWith(b) && d !== dir && !d.slice(b.length).includes('/'))
        .sort()
        .map((d) => ({ n: d.slice(b.length), dir: true, p: d }));
    return D.concat(
      this.all()
        .filter((p) => p.startsWith(b) && !p.slice(b.length).includes('/'))
        .map((p) => ({ n: p.slice(b.length), p, s: this.get(p)!.length, m: this.f[p]?.m })),
    );
  }
}
