import { GL16, GL8 } from '#/machine/font.ts';
import type { Colour, Rgb } from '#/machine/types.ts';
import { PAL } from '#/machine/video.ts';

/* ── sixteen colours ──
   The machine has no others. A colour that is not one of them is made of two, laid in a
   pattern of one dot in four, two or three; text and thin lines take the nearest one. */
const lin = (v: number) => (v / 255) ** 2.2,
  LIN = PAL.map((k) => k.map(lin)),
  far = (a: readonly number[], b: readonly number[]) =>
    (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
type Mix = [a: Rgb, b: Rgb, n: number];
const SOLID: readonly Mix[] = PAL.map((p) => [p, p, 0]),
  MIXES = new Map<number, Mix>(),
  NEAR = new Map<number, Rgb>();
const key = (k: Rgb) => ((k[0] & 255) << 16) | ((k[1] & 255) << 8) | (k[2] & 255);
function near(k: Colour): Rgb {
  if (typeof k === 'number') return PAL[k & 15];
  const id = key(k);
  let m = NEAR.get(id);
  if (!m) {
    m = PAL.reduce((a, b) => (far(b, k) < far(a, k) ? b : a));
    if (NEAR.size >= 4096) NEAR.clear();
    NEAR.set(id, m);
  }
  return m;
}
function mix(k: Colour): Mix {
  if (typeof k === 'number') return SOLID[k & 15];
  const id = key(k);
  let m = MIXES.get(id);
  if (!m) {
    const w0 = lin(k[0]),
      w1 = lin(k[1]),
      w2 = lin(k[2]);
    let best = Infinity;
    m = SOLID[0];
    for (let a = 0; a < 16; a++) {
      const la = LIN[a];
      for (let b = a; b < 16; b++) {
        const lb = LIN[b],
          ab = 0.035 * far(la, lb);
        for (let n = a === b ? 0 : 1; n < (a === b ? 1 : 4); n++) {
          const t = n * 0.25,
            d0 = la[0] + (lb[0] - la[0]) * t - w0,
            d1 = la[1] + (lb[1] - la[1]) * t - w1,
            d2 = la[2] + (lb[2] - la[2]) * t - w2,
            /* two colours far apart make a pattern that is seen as a pattern */
            d = d0 * d0 + d1 * d1 + d2 * d2 + ab;
          if (d < best) {
            best = d;
            m = [PAL[a], PAL[b], n];
          }
        }
      }
    }
    if (MIXES.size >= 4096) MIXES.clear();
    MIXES.set(id, m);
  }
  return m;
}
/* where, in a square of four dots, the second colour goes first */
const ORDER = [0, 2, 3, 1];

/* ───────────────────────── Desktop ─────────────────────────
   Horizontal unit: one picture dot. Vertical unit: one dot in 200-line modes, two in 400 and 480.
   Glyphs are 8 x 8 units. Widgets register click zones while they draw. */
/* what it draws on: the picture of the machine, or one of its own */
export interface Surface {
  px: Uint8Array;
  W: number;
  H: number;
  /* height of a character, in dots */
  ch: number;
}
export class Gx {
  c: Surface;
  /* dots per vertical unit, size in units, clip box */
  u!: number;
  w!: number;
  h!: number;
  cl!: [x0: number, y0: number, x1: number, y1: number];
  constructor(c: Surface) {
    this.c = c;
    this.fit();
  }
  /* the surface has changed size */
  fit(): void {
    const { c } = this;
    this.u = c.ch / 8;
    this.w = c.W;
    this.h = c.H / this.u;
    this.noclip();
  }
  /* in whole dots, though a window that follows the mouse stands between two of them */
  clip(x: number, y: number, w: number, h: number): void {
    this.cl = [
      Math.max(0, x | 0),
      Math.max(0, y | 0),
      Math.min(this.w, (x + w) | 0),
      Math.min(this.h, (y + h) | 0),
    ];
  }
  noclip(): void {
    this.cl = [0, 0, this.w, this.h];
  }
  /* dith: a second colour, on every other dot */
  rect(x: number, y: number, w: number, h: number, k: Colour, dith?: Colour): void {
    const { px, W } = this.c,
      u = this.u,
      [a, b, c, d] = this.cl,
      x0 = Math.max(a, Math.floor(x)),
      x1 = Math.min(c, Math.floor(x + w)),
      y0 = Math.max(b, Math.floor(y)) * u,
      y1 = Math.min(d, Math.floor(y + h)) * u;
    if (x1 <= x0 || y1 <= y0) return;
    const [q, z, n] = dith === undefined ? mix(k) : [near(k), near(dith), 2];
    if (!n) {
      const r = q[0],
        g = q[1],
        bl = q[2];
      for (let j = y0; j < y1; j++)
        for (let i = x0, o = (j * W + x0) * 4; i < x1; i++, o += 4) {
          px[o] = r;
          px[o + 1] = g;
          px[o + 2] = bl;
        }
      return;
    }
    for (let j = y0; j < y1; j++) {
      const jy = (j & 1) << 1;
      for (let i = x0, o = (j * W + x0) * 4; i < x1; i++, o += 4) {
        const p = ORDER[(i & 1) | jy] < n ? z : q;
        px[o] = p[0];
        px[o + 1] = p[1];
        px[o + 2] = p[2];
      }
    }
  }
  box(x: number, y: number, w: number, h: number, k: Colour): void {
    this.rect(x, y, w, 1, k);
    this.rect(x, y + h - 1, w, 1, k);
    this.rect(x, y, 1, h, k);
    this.rect(x + w - 1, y, 1, h, k);
  }
  dot(x: number, y: number, k: Colour): void {
    this.rect(x, y, 1, 1, k);
  }
  line(x0: number, y0: number, x1: number, y1: number, k: Colour, t = 1): void {
    /* clip to the active clip box before stepping, keeping visible segments gap-free */
    const [a, b, c, d] = this.cl,
      dx = x1 - x0,
      dy = y1 - y0;
    let u0 = 0,
      u1 = 1;
    for (const [p, q] of [
      [-dx, x0 - (a - t)],
      [dx, c + t - x0],
      [-dy, y0 - (b - 1)],
      [dy, d + 1 - y0],
    ]) {
      if (p === 0) {
        if (q < 0) return;
      } else {
        const r = q / p;
        if (p < 0) {
          if (r > u1) return;
          if (r > u0) u0 = r;
        } else {
          if (r < u0) return;
          if (r < u1) u1 = r;
        }
      }
    }
    const sx0 = x0 + u0 * dx,
      sy0 = y0 + u0 * dy,
      sx1 = x0 + u1 * dx,
      sy1 = y0 + u1 * dy,
      n = Math.ceil(Math.max(Math.abs(sx1 - sx0), Math.abs(sy1 - sy0), 1));
    for (let i = 0; i <= n; i++)
      this.rect(
        Math.round(sx0 + ((sx1 - sx0) * i) / n),
        Math.round(sy0 + ((sy1 - sy0) * i) / n),
        t,
        1,
        k,
      );
  }
  text(x: number, y: number, s: string, k: Colour = 0, bg?: Colour): void {
    const { px, W } = this.c,
      u = this.u,
      [a, b, c, d] = this.cl,
      q = near(k),
      G = u === 2 ? GL16 : GL8,
      fb = G.get(63)!;
    if (bg !== undefined) this.rect(x, y, s.length * 8, 8, bg);
    x |= 0;
    y |= 0;
    for (let i = 0; i < s.length; i++) {
      const X = x + i * 8;
      if (X >= c) break;
      if (X + 8 <= a) continue;
      const g = G.get(s.charCodeAt(i)) || fb;
      for (let j = 0; j < 8 * u; j++) {
        const Y = y * u + j;
        if (Y < b * u || Y >= d * u) continue;
        const r = g[j];
        if (!r) continue;
        for (let n = 0; n < 8; n++)
          if ((r >> (7 - n)) & 1 && X + n >= a && X + n < c) {
            const o = (Y * W + X + n) * 4;
            px[o] = q[0];
            px[o + 1] = q[1];
            px[o + 2] = q[2];
          }
      }
    }
  }

  /* another picture at x, y, both made for the same display */
  blit(s: Surface, x: number, y: number): void {
    /* down, even off the left edge, as the frame around it */
    x = Math.floor(x);
    y = Math.floor(y);
    const { px, W } = this.c,
      u = this.u,
      [a, b, c, d] = this.cl,
      x0 = Math.max(a, x),
      x1 = Math.min(c, x + s.W),
      y0 = Math.max(b * u, y * u),
      y1 = Math.min(d * u, y * u + s.H);
    if (x1 <= x0) return;
    for (let j = y0; j < y1; j++) {
      const o = ((j - y * u) * s.W + x0 - x) * 4;
      px.set(s.px.subarray(o, o + (x1 - x0) * 4), (j * W + x0) * 4);
    }
  }
  /* an icon: twelve rows of sixteen letters of ICC, ix dots for each */
  art(icon: string, x: number, y: number, ix = 2): void {
    icon.split(/[|\n]/).forEach((r, j) => {
      for (let q = 0; q < r.length && j < 12; q++) {
        const k = ICC[r[q]];
        if (k) this.rect(x + q * ix, (y + j * 1.4) | 0, ix, 2, k);
      }
    });
  }
  /* a push button, 12 units high */
  knob(x: number, y: number, W: number, s: string, down: boolean): void {
    this.rect(x, y, W, 12, down ? 8 : 7);
    this.rect(x, y, W, 1, down ? 0 : 15);
    this.rect(x, y + 11, W, 1, down ? 15 : 0);
    this.rect(x, y, 1, 12, down ? 0 : 15);
    this.rect(x + W - 1, y, 1, 12, down ? 15 : 0);
    this.text(x + (W - s.length * 8) / 2, y + 2, s, down ? PAPER : INK);
  }
  /* The bar of a list of n lines, per of them in sight, the first one at o. Gives what a click
     at y says that the first line should be, on the arrows and along the track. */
  bar(x: number, y: number, h: number, n: number, per: number, o: number): (my: number) => number {
    const max = Math.max(0, n - per),
      track = h - 20,
      th = Math.max(8, Math.round((track * per) / Math.max(n, per))),
      ty = y + 10 + (max ? Math.round(((track - th) * o) / max) : 0),
      keep = (v: number) => Math.max(0, Math.min(max, v));
    this.rect(x, y, 10, h, 7, 15);
    this.box(x, y, 10, h, INK);
    for (const d of [-1, 1]) {
      const yy = d < 0 ? y : y + h - 10;
      this.rect(x + 1, yy + 1, 8, 8, 15);
      for (let k = 0; k < 3; k++)
        this.rect(x + 4 - k, yy + (d < 0 ? 3 + k : 6 - k), 2 + 2 * k, 1, INK);
      this.rect(x, yy + (d < 0 ? 9 : 0), 10, 1, INK);
    }
    if (max) {
      this.rect(x + 1, ty, 8, th, 15);
      this.box(x, ty, 10, th, INK);
    }
    return (my) =>
      my < y + 10
        ? keep(o - 1)
        : my >= y + h - 10
          ? keep(o + 1)
          : Math.round(keep((max * (my - y - 10 - th / 2)) / Math.max(1, track - th)));
  }
}
export const GREY: Rgb = PAL[7],
  INK: Rgb = PAL[0],
  PAPER: Rgb = PAL[15],
  TITLE: Rgb = PAL[1];
export const ICON = {
  /* 16 x 12, one letter per dot: . clear  # ink  w white  y yellow  c cyan  r red  g green  b blue  s grey */
  files:
    '..yyyyy.........|.yyyyyyyyyyyyy..|.y###########y..|.yyyyyyyyyyyyyy.|.yyyyyyyyyyyyyy.|.yyyyyyyyyyyyyy.|.yyyyyyyyyyyyyy.|.yyyyyyyyyyyyyy.|.yyyyyyyyyyyyyy.|.yyyyyyyyyyyyyy.|................|................',
  notes:
    '..wwwwwwwwwww...|..w#########w...|..wwwwwwwwwww...|..w########ww...|..wwwwwwwwwww...|..w#########w...|..wwwwwwwwwww...|..w######wwww...|..wwwwwwwwwww...|..wwwwwwwwwww...|................|................',
  paint:
    '....wwwwwwww....|..wwrrwwggwww...|.wwwrrwwggwwww..|.wwwwwwwwwwbbw..|.wyywwwwwwwbbw..|.wyywwwwwwwwww..|.wwwwwww###www...|..wwwcc####w....|...wwccww.......|................|................|................',
  calc: '..wwwwwwwwwww...|..w#ggggggg#w...|..w#########w...|..wwwwwwwwwww...|..wssw ssw rrw..|..wwwwwwwwwww...|..wssw ssw rrw..|..wwwwwwwwwww...|..wssw ssw rrw..|..wwwwwwwwwww...|................|................',
  clock:
    '.....wwwwww.....|...ww##ww##ww...|..ww#wwrwww#ww..|..w#wwwrwwww#w..|..w#wwwrwwww#w..|..w#wwwrrrrw#w..|..w#wwwwwwww#w..|..ww#wwwwww#ww..|...ww##ww##ww...|.....wwwwww.....|................|................',
  music:
    '.....ccccccc....|.....ccccccc....|.....c.....c....|.....c.....c....|.....c.....c....|...ccc...ccc....|..cccc..cccc....|..cccc..cccc....|...cc....cc.....|................|................|................',
  tube: '.wwwwwwwwwwwwww.|.w############w.|.w#cc########w..|.w#c#####gg##w..|.w####gggg###w..|.w##gg#######w..|.w###########w..|.wwwwwwwwwwwww..|.wwwwwwwwrwgww..|...wwwwwwwww....|................|................',
  trash:
    '.....sssss......|..sssssssssss...|..s#########s...|...sssssssss....|...s#s#s#s#s....|...s#s#s#s#s....|...s#s#s#s#s....|...s#s#s#s#s....|...s#s#s#s#s....|...sssssssss....|................|................',
  bomb: '.........y.r....|........y.......|.......#........|.....#####......|....#######.....|...##w######....|...#w#######....|...#########....|...#########....|....#######.....|.....#####......|................',
  note: '......bbbb......|....bbbbbbbb....|...bbbwwwwbbb...|...bbbwwwwbbb...|...bbbbbbbbbb...|...bbbwwwwbbb...|...bbbwwwwbbb...|...bbbwwwwbbb...|....bbbbbbbb....|......bbbb......|................|................',
  /* an application without an icon of its own */
  app: 'bbbbbbbbbbbbbbbb|bwwbbbbbbbbbbbbb|bbbbbbbbbbbbbbbb|bwwwwwwwwwwwwwwb|bw####wwwwwwwwwb|bwwwwwwwwwwwwwwb|bw#########wwwwb|bwwwwwwwwwwwwwwb|bw#######wwwwwwb|bbbbbbbbbbbbbbbb|................|................',
  exit: '.bbbbbbbbbbbbbb.|.b############b.|.b#w#########b..|.b##w########b..|.b###w#######b..|.b##w########b..|.b#w##www####b..|.b###########b..|.bbbbbbbbbbbbb..|................|................|................',
};
export const ICC: Record<string, Rgb | undefined> = {
  '#': INK,
  w: [245, 245, 245],
  y: [250, 205, 60],
  c: [70, 210, 225],
  r: [235, 60, 45],
  g: [60, 205, 90],
  b: [60, 100, 240],
  s: [130, 130, 135],
};
/* the pointer while the machine is busy */
export const WAIT = [
  '########',
  '#wwwwww#',
  '.#wwww#.',
  '..#ww#..',
  '...##...',
  '..#..#..',
  '.#.ww.#.',
  '#wwwwww#',
  '########',
  '........',
];
export const PTR = [
  '#.......',
  '##......',
  '#w#.....',
  '#ww#....',
  '#www#...',
  '#wwww#..',
  '#www###.',
  '#w#w#...',
  '##.#w#..',
  '....#...',
];
