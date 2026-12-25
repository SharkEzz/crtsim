import { META } from '#/config/settings.ts';
import { Basic } from '#/machine/basic.ts';
import { Buf } from '#/machine/buffer.ts';
import type { Entry } from '#/machine/disk.ts';
import type { Colour, Point, Rgb } from '#/machine/types.ts';
import { TRASH } from './desk.ts';
import type { Desk } from './desk.ts';
import type { Gx } from './gfx.ts';
import { INK, TITLE } from './gfx.ts';

const DIM: Rgb = [102, 102, 107];

/* what runs inside a window */
export interface App {
  draw(g: Gx, w: Win): void;
  text?(s: string): void;
  key?(k: string): boolean;
  /* Ctrl+S */
  save?(): void;
  close?(): void;
}
export interface Win {
  id: AppId;
  t: string;
  app: App;
  x: number;
  y: number;
  w: number;
  h: number;
  /* when it opened and where the pointer was; the smallest size of one that can be sized */
  born: number;
  from: [x: number, y: number];
  min?: [w: number, h: number];
}
export type AppId =
  'files' | 'notes' | 'paint' | 'calc' | 'clock' | 'mines' | 'music' | 'tube' | 'about';

class Files implements App {
  D: Desk;
  /* directory shown, first line shown, entry picked */
  d: string;
  o = 0;
  sel = '';
  constructor(D: Desk, d = '') {
    this.D = D;
    this.d = d;
    if (d) D.c.disk.mk(d);
  }
  list(): Entry[] {
    /* the way up comes first, except at the root */
    const up: Entry = { n: '..', p: this.d.split('/').slice(0, -1).join('/'), dir: true };
    return [...(this.d ? [up] : []), ...this.D.c.disk.list(this.d)];
  }
  go(e: Entry): void {
    if (!e.dir) return this.D.file(e.p);
    this.d = e.p;
    this.o = 0;
    this.sel = '';
  }
  picked(): Entry | undefined {
    return this.list().find((e) => e.n === this.sel);
  }
  bin(): void {
    const e = this.picked();
    if (!e || e.dir) return this.D.say('Pick a file first');
    this.D.bin(e.p);
    this.sel = '';
  }
  draw(g: Gx, w: Win): void {
    const { D } = this,
      L = this.list(),
      n = Math.max(2, ((w.h - 13 - 17) / 8) | 0),
      rw = w.w - 20,
      cols = (rw / 8) | 0,
      trash = this.d === TRASH;
    this.o = Math.max(0, Math.min(this.o, L.length - n));
    w.t = trash ? 'Trash' : this.d ? this.d.slice(this.d.lastIndexOf('/') + 1) : 'Disk A';
    g.text(w.x + 6, w.y + 2, ('A:\\' + this.d.replace(/\//g, '\\')).slice(0, cols - 13), DIM);
    g.text(w.x + rw - 13 * 8, w.y + 2, `${D.c.disk.room()} free`.padStart(14), DIM);
    g.rect(w.x + 1, w.y + 11, w.w - 2, 1, INK);
    L.slice(this.o, this.o + n).forEach((e, i) => {
      const y = w.y + 13 + i * 8,
        on = this.sel === e.n;
      if (on) g.rect(w.x + 4, y, rw - 2, 8, TITLE);
      g.text(
        w.x + 8,
        y,
        (e.dir ? '[' + e.n + ']' : e.n).slice(0, cols - 9),
        on ? [255, 255, 255] : e.dir ? TITLE : INK,
      );
      if (!e.dir) g.text(w.x + rw - 7 * 8, y, String(e.s).padStart(6), on ? [255, 255, 255] : DIM);
      D.zone(w, w.x + 4, y, rw - 2, 8, () => {
        this.sel = e.n;
        if (D.twice('file ' + e.p + e.n)) this.go(e);
      });
    });
    D.scroll(g, w, w.x + w.w - 13, w.y + 12, n * 8 + 2, L.length, n, this.o, (o) => (this.o = o));
    g.rect(w.x + 1, w.y + w.h - 17, w.w - 2, 1, INK);
    D.btn(g, w, w.x + 6, w.y + w.h - 14, 'Open', () => {
      const e = this.picked();
      if (e) this.go(e);
    });
    D.btn(g, w, w.x + 52, w.y + w.h - 14, trash ? 'Delete' : 'Trash', () => this.bin());
    if (trash) D.btn(g, w, w.x + 114, w.y + w.h - 14, 'Empty', () => D.empty());
    else g.text(w.x + 108, w.y + w.h - 12, `${L.length} items`.slice(0, cols - 15), DIM);
  }
  key(k: string): boolean {
    const L = this.list(),
      i = L.findIndex((e) => e.n === this.sel);
    if (k === 'ArrowDown' || k === 'ArrowUp') {
      const j = Math.max(0, Math.min(L.length - 1, i + (k === 'ArrowDown' ? 1 : i < 0 ? 0 : -1)));
      this.sel = L[j]?.n ?? '';
      /* keeps the line picked in sight; draw() bounds it */
      if (j < this.o) this.o = j;
      else this.o = Math.max(this.o, j - 3);
    } else if (k === 'Enter' && i >= 0) this.go(L[i]);
    else if (k === 'Delete' || k === 'Backspace') this.bin();
    else return false;
    return true;
  }
}
class Notes implements App {
  D: Desk;
  p: string;
  b: Buf;
  title: string;
  constructor(D: Desk, p?: string) {
    this.D = D;
    this.p = p || 'NOTES.TXT';
    this.b = new Buf(D.c.disk.get(this.p) ?? '', 34);
    this.title = this.p.slice(this.p.lastIndexOf('/') + 1);
  }
  draw(g: Gx, w: Win): void {
    const { D } = this;
    const h = 13,
      b = this.b,
      t = b.view(h),
      /* long lines slide to keep the cursor in sight */
      sx = Math.max(0, b.x - 34);
    w.t = (this.title || 'Notes') + (b.mod ? ' *' : '');
    for (let i = 0; i < h; i++)
      g.text(w.x + 8, w.y + 3 + i * 8, (b.l[t + i] ?? '').slice(sx, sx + 34), INK);
    if (D.top === w && D.t % 0.8 < 0.5)
      g.rect(w.x + 8 + (b.x - sx) * 8, w.y + 3 + (b.y - t) * 8, 2, 8, [200, 40, 30]);
    D.btn(g, w, w.x + 8, w.y + w.h - 13, 'Save', () => {
      this.save();
      D.c.h.disk(2);
    });
    g.text(
      w.x + 64,
      w.y + w.h - 11,
      `${b.t.split(/\s+/).filter(Boolean).length} words, saves on close`,
      [90, 90, 95],
    );
    D.zone(w, w.x + 8, w.y + 3, w.w - 16, h * 8, (x, y) => {
      b.y = Math.min(b.l.length - 1, t + (((y - w.y - 3) / 8) | 0));
      b.x = Math.min(b.l[b.y].length, sx + Math.round((x - w.x - 8) / 8));
    });
  }
  text(q: string): void {
    this.b.ins(q);
  }
  key(k: string): boolean {
    return this.b.key(k, 13);
  }
  save(): void {
    this.b.mod = !this.D.c.disk.put(this.p, this.b.t);
    if (this.b.mod) this.D.say('Disk full');
  }
  close(): void {
    if (this.b.mod) this.save();
  }
}
class Paint implements App {
  D: Desk;
  p: string;
  W = 128;
  H = 100;
  a = new Uint8Array(12800);
  /* colour, brush size, last point of the stroke */
  k = 14;
  z = 2;
  l: Point | null = null;
  /* drawn on since the last save */
  mod = false;
  constructor(D: Desk, p?: string) {
    this.D = D;
    this.p = p || 'PAINT.PIC';
    const t = D.c.disk.get(this.p);
    if (t) {
      let i = 0;
      for (const m of t.matchAll(/([0-9a-f])(\d*)[ \n]/g)) {
        const n = +m[2] || 1;
        this.a.fill(parseInt(m[1], 16), i, (i += n));
      }
    }
  }
  draw(g: Gx, w: Win): void {
    const { D } = this;
    const x0 = w.x + 4,
      y0 = w.y + 4;
    for (let y = 0; y < this.H; y++) {
      for (let x = 0; x < this.W;) {
        let n = 1;
        const v = this.a[y * this.W + x];
        while (x + n < this.W && this.a[y * this.W + x + n] === v) n++;
        g.rect(x0 + x * 2, y0 + y, n * 2, 1, v);
        x += n;
      }
    }
    g.box(x0 - 1, y0 - 1, this.W * 2 + 2, this.H + 2, INK);
    for (let i = 0; i < 16; i++) {
      const x = x0 + i * 13,
        y = y0 + this.H + 4;
      g.rect(x, y, 12, 8, i);
      g.box(x - 1, y - 1, 14, 10, this.k === i ? [220, 40, 30] : INK);
      D.zone(w, x, y, 12, 8, () => (this.k = i));
    }
    [1, 2, 5].forEach((z, i) => {
      D.btn(g, w, x0 + this.W * 2 + 6, y0 + i * 14, String(z), () => (this.z = z), this.z === z);
    });
    D.btn(g, w, x0 + this.W * 2 + 4, y0 + 46, 'New ', () => {
      this.a.fill(0);
      /* closing an empty sheet must not erase the saved picture */
      this.mod = false;
    });
    D.btn(g, w, x0 + this.W * 2 + 4, y0 + 62, 'Save', () => this.save());
    D.zone(
      w,
      x0,
      y0,
      this.W * 2,
      this.H,
      (x, y, dn) => {
        const X = ((x - x0) / 2) | 0,
          Y = (y - y0) | 0;
        const L = dn || !this.l ? [X, Y] : this.l,
          n = Math.max(1, Math.abs(X - L[0]), Math.abs(Y - L[1]));
        for (let i = 0; i <= n; i++) {
          const a = L[0] + ((X - L[0]) * i) / n,
            b = L[1] + ((Y - L[1]) * i) / n,
            r = this.z >> 1;
          for (let q = -r; q <= r; q++)
            for (let p = -r; p <= r; p++) {
              const u = Math.round(a + p),
                v = Math.round(b + q);
              if (u >= 0 && v >= 0 && u < this.W && v < this.H) this.a[v * this.W + u] = this.k;
            }
        }
        this.l = [X, Y];
        this.mod = true;
      },
      true,
    );
  }
  store(): void {
    let o = '',
      n = 1;
    for (let i = 1; i <= 12800; i++) {
      if (i < 12800 && this.a[i] === this.a[i - 1]) n++;
      else {
        o += this.a[i - 1].toString(16) + (n > 1 ? n : '') + (i % 40 ? ' ' : '\n');
        n = 1;
      }
    }
    this.mod = !this.D.c.disk.put(this.p, o + ' ');
    if (this.mod) this.D.say('Disk full');
  }
  save(): void {
    this.store();
    this.D.c.h.disk(3);
    if (!this.mod) this.D.say('Saved ' + this.p);
  }
  close(): void {
    if (this.mod) this.store();
  }
}
class Calculator implements App {
  D: Desk;
  /* what is typed, and the result */
  e = '';
  r = '';
  constructor(D: Desk) {
    this.D = D;
  }
  draw(g: Gx, w: Win): void {
    const { D } = this;
    g.rect(w.x + 8, w.y + 4, w.w - 16, 20, [20, 34, 24]);
    g.text(w.x + 12, w.y + 5, this.e.slice(-17).padStart(17), [90, 190, 110]);
    g.text(w.x + 12, w.y + 15, this.r.slice(0, 17).padStart(17), [140, 255, 150]);
    ['7 8 9 /', '4 5 6 *', '1 2 3 -', '0 . ^ +', 'C ( ) ='].forEach((r, j) =>
      r
        .split(' ')
        .forEach((b, i) =>
          D.btn(g, w, w.x + 10 + i * 36, w.y + 30 + j * 15, b, () => this.hit(b), false, 30),
        ),
    );
  }
  hit(b: string): void {
    if (b === 'C') {
      this.e = '';
      this.r = '';
    } else if (b === '=') {
      try {
        const q = new Basic(this.D.c);
        this.r = q.fmt(q.eval(this.e || '0'));
      } catch (e) {
        this.r = 'Error';
      }
    } else {
      if (this.r && this.r !== 'Error' && '+-*/^'.includes(b)) this.e = this.r;
      else if (this.r) this.e = '';
      this.r = '';
      this.e += b;
    }
  }
  text(q: string): void {
    for (const c of q) this.hit(c === ',' ? '.' : c.toLowerCase() === 'c' ? 'C' : c);
  }
  key(k: string): boolean {
    if (k === 'Enter') this.hit('=');
    else if (k === 'Backspace') this.e = this.e.slice(0, -1);
    else return false;
    return true;
  }
}
class Clock implements App {
  draw(g: Gx, w: Win): void {
    const d = new Date(),
      cx = w.x + w.w / 2,
      cy = w.y + 42,
      ax = (g.w / 320) * 1.2,
      R = 36;
    g.rect(cx - R * ax - 4, cy - R - 2, R * ax * 2 + 8, R * 2 + 4, [210, 210, 206]);
    for (let i = 0; i < 60; i++) {
      const a = i * 0.10472,
        r = i % 5 ? R - 1 : R - 5;
      g.line(
        cx + Math.sin(a) * r * ax,
        cy - Math.cos(a) * r,
        cx + Math.sin(a) * R * ax,
        cy - Math.cos(a) * R,
        INK,
        i % 5 ? 1 : 2,
      );
    }
    const H = (a: number, l: number, k: Colour, t: number) =>
      g.line(cx, cy, cx + Math.sin(a) * l * ax, cy - Math.cos(a) * l, k, t);
    const m = d.getMinutes() + d.getSeconds() / 60;
    H(((d.getHours() % 12) + m / 60) * 0.5236, 19, INK, 3);
    H(m * 0.10472, 29, INK, 2);
    H(d.getSeconds() * 0.10472, 31, [215, 40, 30], 1);
    g.text(cx - 40, w.y + w.h - 10, d.toTimeString().slice(0, 8).padStart(9), INK);
  }
}
/* ten mines, none on the squares in ok */
function lay(ok: Set<number>): Uint8Array {
  const a = new Uint8Array(81);
  let n = 10;
  while (n) {
    const j = (Math.random() * 81) | 0;
    if (!a[j] && !ok.has(j)) {
      a[j] = 1;
      n--;
    }
  }
  return a;
}
class Mines implements App {
  D: Desk;
  /* mines (laid at the first click), open squares, flags */
  a: Uint8Array | null = null;
  o = new Uint8Array(81);
  f = new Uint8Array(81);
  /* 0 playing, 1 lost, 2 won; the next click plants a flag */
  st = 0;
  fl = false;
  constructor(D: Desk) {
    this.D = D;
  }
  reset(): void {
    this.a = null;
    this.o = new Uint8Array(81);
    this.f = new Uint8Array(81);
    this.st = 0;
    this.fl = false;
  }
  draw(g: Gx, w: Win): void {
    const { D } = this;
    const x0 = w.x + 8,
      y0 = w.y + 16,
      N = (i: number) => {
        const r: number[] = [],
          x = i % 9,
          y = (i / 9) | 0;
        for (let q = -1; q < 2; q++)
          for (let p = -1; p < 2; p++)
            if ((p || q) && x + p >= 0 && x + p < 9 && y + q >= 0 && y + q < 9)
              r.push((y + q) * 9 + x + p);
        return r;
      };
    const left = 10 - this.f.reduce((a, b) => a + b, 0);
    g.text(
      w.x + 8,
      w.y + 4,
      this.st === 2 ? 'Cleared!' : this.st === 1 ? 'Bang.' : String(left) + ' left',
      INK,
    );
    D.btn(g, w, w.x + w.w - 88, w.y + 2, 'Flag', () => (this.fl = !this.fl), this.fl);
    D.btn(g, w, w.x + w.w - 42, w.y + 2, 'New', () => this.reset());
    /* by number of neighbours; 0 is never written */
    const C: Rgb[] = [
      INK,
      [30, 60, 220],
      [20, 130, 40],
      [210, 30, 30],
      [20, 20, 120],
      [120, 30, 20],
      [20, 120, 130],
      INK,
      INK,
    ];
    for (let i = 0; i < 81; i++) {
      const x = x0 + (i % 9) * 16,
        y = y0 + ((i / 9) | 0) * 10;
      if (this.o[i]) {
        g.rect(x, y, 16, 10, [205, 205, 200]);
        g.box(x, y, 16, 10, [170, 170, 168]);
        if (this.a?.[i]) g.text(x + 4, y + 1, '*', [200, 20, 20]);
        else {
          const n = N(i).filter((j) => this.a?.[j]).length;
          if (n) g.text(x + 4, y + 1, String(n), C[n]);
        }
      } else {
        g.rect(x, y, 16, 10, [150, 152, 160]);
        g.rect(x, y, 15, 1, [240, 240, 240]);
        g.rect(x, y, 1, 9, [240, 240, 240]);
        g.rect(x + 15, y, 1, 10, [70, 70, 75]);
        g.rect(x, y + 9, 16, 1, [70, 70, 75]);
        if (this.f[i]) g.text(x + 4, y + 1, '!', [210, 20, 20]);
      }
      D.zone(w, x, y, 16, 10, (_x, _y, _down, rt) => {
        if (this.st || this.o[i]) return;
        if (rt || this.fl) {
          this.f[i] ^= 1;
          return;
        }
        if (this.f[i]) return;
        const a = (this.a ??= lay(new Set([i, ...N(i)])));
        if (a[i]) {
          a.forEach((m, j) => {
            if (m) this.o[j] = 1;
          });
          this.st = 1;
          D.c.h.tone(160, 0.5, 'noise');
          return;
        }
        const q = [i];
        while (q.length) {
          const j = q.pop()!;
          if (this.o[j] || this.f[j]) continue;
          this.o[j] = 1;
          const nb = N(j);
          if (!nb.some((z) => a[z])) q.push(...nb);
        }
        D.c.h.tone(700, 0.03);
        if (this.o.reduce((p, b) => p + b, 0) === 71) {
          this.st = 2;
          D.c.h.music('t200 l16 o5 c e g > c e c8', false);
        }
      });
    }
  }
}
class Music implements App {
  D: Desk;
  constructor(D: Desk) {
    this.D = D;
  }
  draw(g: Gx, w: Win): void {
    const { D } = this;
    const pl = D.c.h.player(),
      L = D.c.disk.all().filter((p) => p.endsWith('.MUS')),
      wv = D.c.h.wave();
    g.rect(w.x + 6, w.y + 4, w.w - 12, 32, [12, 20, 30]);
    const mid = w.y + 20;
    if (wv && pl.on) {
      for (let i = 0; i < w.w - 16; i++)
        g.rect(w.x + 8 + i, mid - Math.max(-14, Math.min(14, wv[i] * 70)), 1, 1, [90, 240, 160]);
    } else g.rect(w.x + 8, mid, w.w - 16, 1, [40, 110, 80]);
    ['A', 'B', 'C', 'D'].forEach((c, i) => {
      g.rect(w.x + 8 + i * 56, w.y + 39, 48, 3, [120, 120, 122]);
      g.rect(w.x + 8 + i * 56, w.y + 39, 48 * Math.min(1, pl.lv[c]), 3, [210, 60, 40]);
    });
    L.slice(0, 5).forEach((p, i) => {
      const y = w.y + 46 + i * 9,
        hv = D.over(w.x + 6, y, w.w - 12, 9);
      if (hv) g.rect(w.x + 6, y, w.w - 12, 9, TITLE);
      g.text(w.x + 10, y, p.slice(p.lastIndexOf('/') + 1), hv ? [255, 255, 255] : INK);
      D.zone(w, w.x + 6, y, w.w - 12, 9, () => D.play(p));
    });
    D.btn(g, w, w.x + 8, w.y + w.h - 14, 'Stop', () => D.c.h.music(null));
    if (pl.on) g.text(w.x + 64, w.y + w.h - 12, pl.on.title.slice(0, 21), [90, 90, 95]);
  }
}
const SLIDERS = [
  'bright',
  'contrast',
  'spot',
  'halo',
  'curveX',
  'noise',
  'hum',
  'purity',
  'vhold',
  'ambient',
] as const;
class Monitor implements App {
  D: Desk;
  constructor(D: Desk) {
    this.D = D;
  }
  draw(g: Gx, w: Win): void {
    const { D } = this;
    const H = D.c.h,
      n = Object.keys(H.presets()),
      { preset: cur, edited, load } = H.stats(),
      i = n.indexOf(cur);
    D.btn(g, w, w.x + 6, w.y + 3, '<', () =>
      D.later(() => H.preset(n[(i - 1 + n.length) % n.length])),
    );
    D.btn(g, w, w.x + 28, w.y + 3, '>', () => D.later(() => H.preset(n[(i + 1) % n.length])));
    g.text(w.x + 54, w.y + 5, (cur + (edited ? ' (edited)' : '')).slice(0, 28), INK);
    SLIDERS.forEach((id, j) => {
      const m = META[id],
        y = w.y + 19 + j * 9,
        x = w.x + 124,
        W = w.w - 134,
        f = (Number(H.get(id)) - m.min) / (m.max - m.min);
      g.text(w.x + 6, y, m.label.slice(0, 14), INK);
      g.rect(x, y + 3, W, 2, [90, 90, 95]);
      g.rect(x + f * (W - 6), y, 6, 8, TITLE);
      D.zone(
        w,
        x - 4,
        y,
        W + 8,
        9,
        (X) => H.set(id, m.min + Math.max(0, Math.min(1, (X - x - 3) / (W - 6))) * (m.max - m.min)),
        true,
      );
    });
    D.btn(g, w, w.x + 6, w.y + w.h - 14, 'Degauss', () => H.degauss());
    D.btn(g, w, w.x + 80, w.y + w.h - 14, 'Reset', () => D.later(() => H.preset(cur)));
    g.text(w.x + 140, w.y + w.h - 12, load.padStart(16), [90, 90, 95]);
  }
}
class About implements App {
  D: Desk;
  constructor(D: Desk) {
    this.D = D;
  }
  draw(g: Gx, w: Win): void {
    const { D } = this;
    [
      'Orison Desk 3.0',
      '',
      `${g.w} x ${D.c.H} dots`,
      `${D.c.disk.all().length} files on disk A`,
      '',
      'Everything you see here is',
      'drawn by one moving beam.',
    ].forEach((l, i) => g.text(w.x + 10, w.y + 5 + i * 9, l, i ? [70, 70, 75] : INK));
  }
}
/* title, size in characters, and how to open one, on a file for some */
export const APPS: Record<
  AppId,
  { t: string; w: number; h: number; min?: [w: number, h: number]; open(D: Desk, p?: string): App }
> = {
  files: { t: 'Disk A', w: 34, h: 15, min: [26, 8], open: (D, p) => new Files(D, p) },
  notes: { t: 'Notes', w: 36, h: 16, open: (D, p) => new Notes(D, p) },
  paint: { t: 'Paint', w: 39, h: 17, open: (D, p) => new Paint(D, p) },
  calc: { t: 'Calculator', w: 20, h: 14, open: (D) => new Calculator(D) },
  clock: { t: 'Clock', w: 18, h: 13, open: () => new Clock() },
  mines: { t: 'Mines', w: 20, h: 15, open: (D) => new Mines(D) },
  music: { t: 'Music', w: 30, h: 14, open: (D) => new Music(D) },
  tube: { t: 'Monitor', w: 36, h: 17, open: (D) => new Monitor(D) },
  about: { t: 'About', w: 32, h: 9, open: (D) => new About(D) },
};
