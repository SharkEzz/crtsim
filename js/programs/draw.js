import { GL8 } from '../machine/font.js';
import { PAL } from '../machine/video.js';

/* ───────────────────────── Drawing on the 320 x 200 design grid ───────────────────────── */
export const K = (k) => (Array.isArray(k) ? k : PAL[k & 15]);
export class G2 {
  constructor(c) {
    this.c = c;
    this.sx = c.W / 320;
    this.sy = c.H / 200;
  }
  clr(k = 0) {
    const p = this.c.px;
    if (!k) {
      p.fill(0);
      return;
    }
    this.rect(0, 0, 320, 200, k);
  }
  rect(x, y, w, h, k) {
    const { px, W, H } = this.c,
      [r, g, b] = K(k),
      x0 = Math.max(0, Math.round(x * this.sx)),
      x1 = Math.min(W, Math.round((x + w) * this.sx)),
      y0 = Math.max(0, Math.round(y * this.sy)),
      y1 = Math.min(H, Math.max(y0 + 1, Math.round((y + h) * this.sy)));
    for (let j = y0; j < y1; j++)
      for (let i = x0, o = (j * W + x0) * 4; i < x1; i++, o += 4) {
        px[o] = r;
        px[o + 1] = g;
        px[o + 2] = b;
      }
  }
  line(a, b, c, d, k, m = 1) {
    this.c.seg(a * this.sx, b * this.sy, c * this.sx, d * this.sy, K(k), m);
  }
  disc(x, y, r, k) {
    for (let j = -r; j <= r; j++) {
      const w = Math.sqrt(r * r - j * j);
      this.rect(x - w, y + j, w * 2, 1, k);
    }
  }
  text(x, y, s, k, z = 1, wd = 0) {
    if (wd < 0) x -= s.length * 8 * z;
    else if (wd > 0) x -= s.length * 4 * z;
    for (let i = 0; i < s.length; i++) {
      const g = GL8.get(s.charCodeAt(i)) || GL8.get(63);
      for (let j = 0; j < 8; j++)
        for (let n = 0; n < 8; n++)
          if ((g[j] >> (7 - n)) & 1) this.rect(x + (i * 8 + n) * z, y + j * z, z, z, k);
    }
  }
}
