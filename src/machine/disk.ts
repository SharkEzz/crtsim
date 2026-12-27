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
  return stem.slice(0, Math.max(0, LONG - tail.length - ext.length)) + tail + ext;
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
  a?: Record<string, string>;
  l?: string;
  /* saved since the system is on drive C */
  c?: 1;
}
/* The hard disk, drive C: 500 megabytes, in clusters of 8 kilobytes. That is what the drive holds;
   how much the browser agrees to keep is another matter, and put() says when it does not. */
export const ROOM = 499580928;
export const CLUSTER = 8192;
/* seconds that the drive takes for each piece of a file */
export const PIECE = 0.22;
/* the full name of a file, as DOS writes it */
export const win = (p: string) => 'C:\\' + p.replace(/\//g, '\\');
/* the two diskette drives have nothing in them, and there are no others */
export const away = (p: string) => /^[abd-z]:/i.test(p);
const own = (p: string) => p.replace(/^c:/i, '').replace(/\\/g, '/');
/* the files the machine cannot start without, and the attributes built-in files come with:
   R read-only, H hidden, S system */
export const SYSTEM = ['ORISON.SYS', 'COMMAND.COM'];
const BORN: Record<string, string | undefined> = { 'ORISON.SYS': 'RHS', 'COMMAND.COM': 'R' };
/* a DOS pattern as a regular expression: * and ?, and *.* for every name */
const like = (pat: string) =>
  new RegExp(
    '^' +
      (pat === '*.*' ? '*' : pat)
        .toUpperCase()
        .replace(/[\\^$.+|()[\]{}]/g, '\\$&')
        .replace(/\*/g, '.*')
        .replace(/\?/g, '.') +
      '$',
  );
export class Disk {
  /* saved files, built-in files that were deleted, directories, attributes that were changed,
     and the name of the volume */
  f: Record<string, { t: string; m: number }>;
  x: Record<string, 1>;
  d: Set<string>;
  a: Record<string, string>;
  label: string;
  cwd: string;
  /* bumped on every mutation so caches can skip rescanning the disk */
  rev = 0;
  constructor() {
    let s: Saved = {};
    try {
      const raw: unknown = JSON.parse(localStorage.getItem('crt.disk') ?? 'null');
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) s = raw as Saved;
    } catch {}
    const plain = (v: unknown): Record<string, unknown> =>
      v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
    this.f = {};
    for (const [k, v] of Object.entries(plain(s.f)))
      if (v && typeof v === 'object' && typeof (v as { t?: unknown }).t === 'string')
        this.f[k] = {
          t: (v as { t: string }).t,
          m: typeof (v as { m?: unknown }).m === 'number' ? (v as { m: number }).m : Date.now(),
        };
    this.x = {};
    for (const [k, v] of Object.entries(plain(s.x))) if (v) this.x[k] = 1;
    this.a = {};
    for (const [k, v] of Object.entries(plain(s.a))) if (typeof v === 'string') this.a[k] = v;
    this.label = typeof s.l === 'string' ? s.l : 'ORISON';
    this.d = new Set();
    for (const p of this.all()) this.mk(p.slice(0, Math.max(0, p.lastIndexOf('/'))));
    if (Array.isArray(s.d)) for (const d of s.d) if (typeof d === 'string') this.mk(d);
    this.cwd = '';
    if (Object.keys(this.f).length && !s.c) this.fromA();
  }
  /* All of it was once on drive A: what the person wrote that names it must still work. */
  fromA(): void {
    for (const [p, f] of Object.entries(this.f))
      if (/(\.(BAT|BAS|HTML?)|^CONFIG\.SYS)$/.test(p)) f.t = f.t.replace(/\ba:(?=[\\/])/gi, 'C:');
    this.keep();
  }
  keep(): boolean {
    try {
      localStorage.setItem(
        'crt.disk',
        JSON.stringify({ f: this.f, x: this.x, d: [...this.d], a: this.a, l: this.label, c: 1 }),
      );
      return true;
    } catch (e) {
      return false;
    }
  }
  /* attributes of a file, as letters among R, H and S */
  attr(p: string): string {
    return Object.hasOwn(this.a, p)
      ? this.a[p]
      : Object.hasOwn(ROM, p) && !Object.hasOwn(this.f, p)
        ? (BORN[p] ?? '')
        : '';
  }
  setAttr(p: string, a: string): void {
    this.a[p] = a;
    this.rev++;
    this.keep();
  }
  /* files that match a pattern such as *.TXT or BASIC\F*.BAS; a directory gives all of its own */
  glob(pat: string): string[] {
    const p = own(pat),
      i = p.lastIndexOf('/'),
      dir = this.path(p.slice(0, i + 1) || '.'),
      whole = this.path(p);
    if (!/[*?]/.test(p)) {
      if (this.get(whole) !== null) return [whole];
      if (!this.d.has(whole) && whole) return [];
      return this.list(whole)
        .filter((e) => !e.dir)
        .map((e) => e.p);
    }
    const m = like(p.slice(i + 1));
    return this.list(dir)
      .filter((e) => !e.dir && m.test(e.n))
      .map((e) => e.p);
  }
  /* bytes taken, in whole clusters, and bytes left */
  used(): number {
    let n = this.d.size * CLUSTER;
    for (const p of this.all()) n += Math.ceil(this.get(p)!.length / CLUSTER) * CLUSTER;
    return n;
  }
  room(): number {
    return Math.max(0, ROOM - this.used());
  }
  /* A formatted disk holds nothing; with the system, it can still start the machine. */
  format(system: boolean): void {
    this.f = {};
    this.a = {};
    this.x = {};
    for (const p of Object.keys(ROM)) if (!system || !SYSTEM.includes(p)) this.x[p] = 1;
    this.d = new Set();
    this.cwd = '';
    this.rev++;
    this.keep();
  }
  /* puts back every file the machine came with; what the person saved stays */
  restore(): void {
    this.x = {};
    for (const p of Object.keys(ROM)) {
      delete this.a[p];
      if (SYSTEM.includes(p)) delete this.f[p];
      this.mk(p.slice(0, Math.max(0, p.lastIndexOf('/'))));
    }
    this.rev++;
    this.keep();
  }
  path(p: string): string {
    p = own(p).toUpperCase();
    const o = p[0] === '/' ? [] : this.cwd ? this.cwd.split('/') : [];
    for (const s of p.split('/')) {
      if (!s || s === '.') continue;
      if (s === '..') o.pop();
      else o.push(s.replace(/[^A-Z0-9_.\-À-Ý]/g, '_'));
    }
    /* longer names were allowed once: preserve existing directory/file prefixes, shorten only new segments */
    let cur = '';
    for (const s of o) {
      const full = cur ? cur + '/' + s : s;
      cur =
        this.d.has(full) || this.get(full) !== null ? full : cur ? cur + '/' + short(s) : short(s);
    }
    return cur;
  }
  get(p: string): string | null {
    return Object.hasOwn(this.f, p)
      ? this.f[p].t
      : Object.hasOwn(ROM, p) && !Object.hasOwn(this.x, p)
        ? ROM[p]
        : null;
  }
  find(n: string, ext: string[] = []): string | null {
    const p = this.path(n);
    for (const q of [p, ...ext.flatMap((e) => [this.path(n + e), p + e])])
      if (this.get(q) !== null) return q;
    /* a bare name is also looked for where programs and tunes are kept */
    if (!/[\\/]/.test(n))
      for (const d of ['/BASIC/', '/MUSIC/'])
        for (const e of ['', ...ext]) {
          const q = this.path(d + n + e);
          if (this.get(q) !== null) return q;
        }
    return null;
  }
  /* a directory, and those it is in; false if an ancestor is already a file */
  mk(d: string): boolean {
    for (let p = d; p; p = p.slice(0, Math.max(0, p.lastIndexOf('/'))))
      if (this.get(p) !== null) return false;
    for (let p = d; p; p = p.slice(0, Math.max(0, p.lastIndexOf('/')))) this.d.add(p);
    this.rev++;
    return true;
  }
  /* a name for a new file that replaces no other; the same file again keeps its name */
  free(p: string, t: string): string {
    const i = p.lastIndexOf('/') + 1;
    let q = p;
    for (let n = 2; ![null, t].includes(this.get(q)) || this.d.has(q); n++)
      q = p.slice(0, i) + short(p.slice(i), '-' + n);
    return q;
  }
  /* true if p is a valid file path (not a directory and no ancestor is an existing file) */
  canPut(p: string): boolean {
    if (!p || this.d.has(p)) return false;
    for (
      let d = p.slice(0, Math.max(0, p.lastIndexOf('/')));
      d;
      d = d.slice(0, Math.max(0, d.lastIndexOf('/')))
    )
      if (this.get(d) !== null) return false;
    return true;
  }
  /* false when the browser could not keep it (or when canPut(p) is false) */
  put(p: string, t: string): boolean {
    if (!this.canPut(p)) return false;
    if (!this.mk(p.slice(0, Math.max(0, p.lastIndexOf('/'))))) return false;
    this.f[p] = { t, m: Date.now() };
    delete this.x[p];
    this.rev++;
    return this.keep();
  }
  del(p: string): boolean {
    if (this.get(p) === null) return false;
    delete this.f[p];
    delete this.a[p];
    if (Object.hasOwn(ROM, p)) this.x[p] = 1;
    this.rev++;
    this.keep();
    return true;
  }
  move(p: string, q: string): boolean {
    const t = this.get(p);
    if (p === q || t === null || !q || this.d.has(q)) return false;
    const a = this.attr(p);
    if (!this.mk(q.slice(0, Math.max(0, q.lastIndexOf('/'))))) return false;
    this.put(q, t);
    this.del(p);
    if (a) this.a[q] = a;
    this.rev++;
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
