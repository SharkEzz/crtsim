import type { Computer } from '#/machine/computer.ts';
import { GL16, GL8 } from '#/machine/font.ts';
import type { Colour, Rgb } from '#/machine/types.ts';
import { K } from '#/programs/draw.ts';

/* ───────────────────────── Desktop ─────────────────────────
   Horizontal unit: one picture dot. Vertical unit: one dot in 200-line modes, two in 400 and 480.
   Glyphs are 8 x 8 units. Widgets register click zones while they draw. */
export class Gx {
  c: Computer;
  /* dots per vertical unit, size in units, clip box */
  u: number;
  w: number;
  h: number;
  cl: [x0: number, y0: number, x1: number, y1: number];
  constructor(c: Computer) {
    this.c = c;
    this.u = c.ch / 8;
    this.w = c.W;
    this.h = c.H / this.u;
    this.cl = [0, 0, this.w, this.h];
  }
  clip(x: number, y: number, w: number, h: number): void {
    this.cl = [Math.max(0, x), Math.max(0, y), Math.min(this.w, x + w), Math.min(this.h, y + h)];
  }
  noclip(): void {
    this.cl = [0, 0, this.w, this.h];
  }
  /* dith: a second colour, on every other dot */
  rect(x: number, y: number, w: number, h: number, k: Colour, dith?: Colour): void {
    const { px, W } = this.c,
      u = this.u,
      [a, b, c, d] = this.cl,
      x0 = Math.max(a, x | 0),
      x1 = Math.min(c, (x + w) | 0),
      y0 = Math.max(b, y | 0) * u,
      y1 = Math.min(d, (y + h) | 0) * u,
      q = K(k),
      z = dith === undefined ? q : K(dith);
    for (let j = y0; j < y1; j++)
      for (let i = x0, o = (j * W + x0) * 4; i < x1; i++, o += 4) {
        const p = (i + j) & 1 ? z : q;
        px[o] = p[0];
        px[o + 1] = p[1];
        px[o + 2] = p[2];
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
    const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1));
    for (let i = 0; i <= n; i++)
      this.rect(
        Math.round(x0 + ((x1 - x0) * i) / n),
        Math.round(y0 + ((y1 - y0) * i) / n),
        t,
        1,
        k,
      );
  }
  text(x: number, y: number, s: string, k: Colour = 0, bg?: Colour): void {
    const { px, W } = this.c,
      u = this.u,
      [a, b, c, d] = this.cl,
      q = K(k),
      big = u === 2;
    if (bg !== undefined) this.rect(x, y, s.length * 8, 8, bg);
    x |= 0;
    y |= 0;
    for (let i = 0; i < s.length; i++) {
      const X = x + i * 8;
      if (X >= c) break;
      if (X + 8 <= a) continue;
      const cc = s.charCodeAt(i),
        g = (big ? GL16 : GL8).get(cc) || GL8.get(63)!;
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
}
export const GREY: Rgb = [172, 172, 176],
  INK: Rgb = [0, 0, 0],
  PAPER: Rgb = [204, 204, 200],
  TITLE: Rgb = [26, 62, 200];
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
  mines:
    '.......s........|.....sssss......|....sssssss..r..|..sswwsssss.r...|...swwssssss....|.sssssssssssss..|...sssssssss....|..s.sssssss.s...|.....sssss......|.......s........|................|................',
  music:
    '.....ccccccc....|.....ccccccc....|.....c.....c....|.....c.....c....|.....c.....c....|...ccc...ccc....|..cccc..cccc....|..cccc..cccc....|...cc....cc.....|................|................|................',
  tube: '.wwwwwwwwwwwwww.|.w############w.|.w#cc########w..|.w#c#####gg##w..|.w####gggg###w..|.w##gg#######w..|.w###########w..|.wwwwwwwwwwwww..|.wwwwwwwwrwgww..|...wwwwwwwww....|................|................',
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
