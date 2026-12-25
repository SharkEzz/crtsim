import { ROM } from './rom.ts';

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
    this.d = new Set([...(s.d || []), 'BASIC', 'MUSIC']);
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
      else o.push(s.replace(/[^A-Z0-9_.\-À-Ý]/g, '_').slice(0, 20));
    }
    return o.join('/');
  }
  get(p: string): string | null {
    return p in this.f ? this.f[p].t : p in ROM && !this.x[p] ? ROM[p] : null;
  }
  find(n: string, ext: string[] = []): string | null {
    const p = this.path(n);
    for (const q of [p, ...ext.map((e) => p + e)]) if (this.get(q) !== null) return q;
    for (const d of ['BASIC/', 'MUSIC/'])
      for (const e of ['', ...ext]) if (this.get(d + p + e) !== null) return d + p + e;
    return null;
  }
  put(p: string, t: string): boolean {
    const i = p.lastIndexOf('/');
    if (i > 0) this.d.add(p.slice(0, i));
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
