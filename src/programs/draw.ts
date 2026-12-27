import type { Computer } from '#/machine/computer.ts';
import { GL8 } from '#/machine/font.ts';
import type { Colour, Rgb } from '#/machine/types.ts';
import { PAL } from '#/machine/video.ts';

/* ───────────────────────── Drawing on the 320 x 200 design grid ───────────────────────── */
export const K = (k: Colour): Rgb => (typeof k === 'number' ? PAL[k & 15] : k);
export class G2 {
  c: Computer;
  constructor(c: Computer) {
    this.c = c;
  }
  /* dots of the picture for one of the grid */
  get sx(): number {
    return this.c.W / 320;
  }
  get sy(): number {
    return this.c.H / 200;
  }
  clr(k = 0): void {
    const p = this.c.px;
    if (!k) {
      p.fill(0);
      return;
    }
    this.rect(0, 0, 320, 200, k);
  }
  rect(x: number, y: number, w: number, h: number, k: Colour): void {
    if (w <= 0 || h <= 0) return;
    const { px, W, H } = this.c,
      [r, g, b] = K(k),
      x0 = Math.max(0, Math.round(x * this.sx)),
      x1 = Math.min(W, Math.round((x + w) * this.sx)),
      ry0 = Math.round(y * this.sy),
      ry1 = Math.max(ry0 + 1, Math.round((y + h) * this.sy)),
      y0 = Math.max(0, ry0),
      y1 = Math.min(H, ry1);
    for (let j = y0; j < y1; j++)
      for (let i = x0, o = (j * W + x0) * 4; i < x1; i++, o += 4) {
        px[o] = r;
        px[o + 1] = g;
        px[o + 2] = b;
      }
  }
  line(a: number, b: number, c: number, d: number, k: Colour, m = 1): void {
    this.c.seg(a * this.sx, b * this.sy, c * this.sx, d * this.sy, K(k), m);
  }
  disc(x: number, y: number, r: number, k: Colour): void {
    r = Math.min(400, r);
    for (let j = -r; j <= r; j++) {
      const w = Math.sqrt(r * r - j * j);
      this.rect(x - w, y + j, w * 2, 1, k);
    }
  }
  /* z: scale; wd: -1 right-aligned, 1 centred */
  text(x: number, y: number, s: string, k: Colour, z = 1, wd = 0): void {
    if (wd < 0) x -= s.length * 8 * z;
    else if (wd > 0) x -= s.length * 4 * z;
    for (let i = 0; i < s.length; i++) {
      const g = GL8.get(s.charCodeAt(i)) || GL8.get(63)!;
      for (let j = 0; j < 8; j++)
        for (let n = 0; n < 8; n++)
          if ((g[j] >> (7 - n)) & 1) this.rect(x + (i * 8 + n) * z, y + j * z, z, z, k);
    }
  }
}
