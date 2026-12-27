import { Desk } from '#/desktop/desk.ts';
import type { Computer } from '#/machine/computer.ts';
import { GL16, GL8 } from '#/machine/font.ts';
import type { PixelProgram, Point, Rgb } from '#/machine/types.ts';
import { PAL } from '#/machine/video.ts';
import { G2 } from './draw.ts';
import { GAMES } from './games.ts';

type Point3 = [x: number, y: number, z: number];

/* ───────────────────────── Effects ───────────────────────── */
class Stars implements PixelProgram {
  p: Point3[] = [];
  init(): void {
    this.p = [...Array(260)].map(() => [
      Math.random() * 2 - 1,
      Math.random() * 2 - 1,
      Math.random(),
    ]);
  }
  draw(s: Computer, t: number, dt: number): void {
    const { W, H } = s;
    s.px.fill(0);
    for (const p of this.p) {
      const z0 = p[2];
      p[2] -= dt * 0.32;
      if (p[2] < 0.03) {
        p[0] = Math.random() * 2 - 1;
        p[1] = Math.random() * 2 - 1;
        p[2] = 1;
        continue;
      }
      const f = (z: number): Point => [
        W / 2 + (p[0] / z) * W * 0.32,
        H / 2 + (p[1] / z) * H * 0.42,
      ];
      const a = f(z0),
        b = f(p[2]);
      s.seg(a[0], a[1], b[0], b[1], PAL[15], Math.min(1, 1.15 - p[2]));
      if (p[2] < 0.35) s.dot(b[0] + 1, b[1], PAL[15]);
    }
  }
}
class Fire implements PixelProgram {
  w = 160;
  h = 100;
  /* heat, with three rows of embers below the picture */
  b!: Uint8Array;
  ac = 0;
  init(s: Computer): void {
    this.b = new Uint8Array(this.w * (this.h + 3));
  }
  draw(s: Computer, t: number, dt: number): void {
    const { w, h, b } = this,
      { W, H, px } = s;
    this.ac += dt;
    while (this.ac > 0.022) {
      this.ac -= 0.022;
      for (let x = 0; x < w; x++)
        b[(h + 1) * w + x] = b[(h + 2) * w + x] = Math.random() < 0.52 ? 255 : 70;
      for (let y = 0; y <= h; y++)
        for (let x = 0; x < w; x++) {
          const o = (y + 1) * w,
            l = (x + w - 1) % w,
            r = (x + 1) % w;
          const v =
            (b[o + l] + b[o + x] + b[o + r] + b[Math.min(h + 2, y + 2) * w + x]) * 0.25 - 1.25;
          b[y * w + x] = v > 0 ? v : 0;
        }
    }
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const v = b[(((y * h) / H) | 0) * w + (((x * w) / W) | 0)],
          o = (y * W + x) * 4;
        px[o] = Math.min(255, v * 2.6);
        px[o + 1] = Math.max(0, Math.min(255, (v - 70) * 2.1));
        px[o + 2] = Math.max(0, (v - 170) * 2.6);
        px[o + 3] = 255;
      }
  }
}
class Tunnel implements PixelProgram {
  /* angle and distance of every other dot */
  m!: Float32Array;
  init(s: Computer): void {
    const { W, H } = s,
      n = ((W / 2) | 0) * ((H / 2) | 0);
    this.m = new Float32Array(n * 2);
    for (let y = 0, i = 0; y < ((H / 2) | 0); y++)
      for (let x = 0; x < ((W / 2) | 0); x++, i += 2) {
        const u = ((x * 2) / W - 0.5) * 1.333,
          v = (y * 2) / H - 0.5;
        this.m[i] = Math.atan2(v, u) / 6.2832;
        this.m[i + 1] = Math.hypot(u, v);
      }
  }
  draw(s: Computer, t: number): void {
    const { W, H, px } = s,
      m = this.m,
      w2 = (W / 2) | 0;
    const ox = 0.12 * Math.sin(t * 0.7),
      oy = 0.1 * Math.cos(t * 0.9);
    for (let y = 0, i = 0; y < ((H / 2) | 0); y++)
      for (let x = 0; x < w2; x++, i += 2) {
        const r = m[i + 1] + 0.018,
          z = 0.22 / r + t * 1.3,
          a = m[i] * 12 + Math.sin(t * 0.4 + z * 0.35) * 2;
        const q = (Math.floor(z * 2.2) + Math.floor(a + 100)) & 1,
          f = Math.min(1, r * 2.3);
        const h = z * 0.16 + t * 0.05,
          c0 = f * (q ? 1 : 0.16),
          R = (0.55 + 0.45 * Math.sin(h * 6.28)) * c0 * 255,
          G = (0.45 + 0.45 * Math.sin(h * 6.28 + 2.2)) * c0 * 255,
          B = (0.65 + 0.35 * Math.sin(h * 6.28 + 4)) * c0 * 255;
        for (let j = 0; j < 2; j++) {
          let o = ((y * 2 + j) * W + x * 2) * 4;
          px[o] = px[o + 4] = R;
          px[o + 1] = px[o + 5] = G;
          px[o + 2] = px[o + 6] = B;
          px[o + 3] = px[o + 7] = 255;
        }
      }
  }
}
class Copper implements PixelProgram {
  g!: G2;
  tx =
    '        ORISON-16   ***   ONE BEAM, THREE GUNS, TWO COILS AND A LOT OF GLASS   ***   DRAG A MAGNET ACROSS THIS, THEN PRESS DEGAUSS   ***   TRY THE VHS PRESETS   ***   ';
  init(s: Computer): void {
    this.g = new G2(s);
  }
  draw(s: Computer, t: number): void {
    const { W, H, px } = s,
      C = [
        [1, 0.25, 0.15],
        [1, 0.75, 0.1],
        [0.2, 1, 0.3],
        [0.15, 0.7, 1],
        [0.6, 0.35, 1],
        [1, 0.3, 0.7],
      ],
      L = [];
    for (let y = 0; y < H; y++) L.push([0, 0, 0.1 * (1 - y / H)]);
    for (let i = 0; i < 6; i++) {
      const y0 = (0.42 + 0.3 * Math.sin(t * 1.5 + i * 0.42)) * H,
        hw = H * 0.055;
      for (let k = -hw; k <= hw; k++) {
        const y = Math.round(y0 + k);
        if (y >= 0 && y < H) {
          const v = Math.pow(Math.cos((k / hw) * 1.5708), 0.8);
          L[y] = C[i].map((q) => q * v + Math.pow(v, 8) * 0.45);
        }
      }
    }
    for (let y = 0; y < H; y++) {
      const q = L[y].map((v) => Math.min(255, v * 255));
      for (let x = 0, o = y * W * 4; x < W; x++, o += 4) {
        px[o] = q[0];
        px[o + 1] = q[1];
        px[o + 2] = q[2];
        px[o + 3] = 255;
      }
    }
    const n = t * 88,
      i0 = (n / 16) | 0;
    for (let i = 0; i < 22; i++) {
      const ch = this.tx[(i0 + i) % this.tx.length],
        x = i * 16 - (n % 16);
      if (ch !== ' ') {
        const y = 164 + 13 * Math.sin(t * 2.6 + x * 0.022);
        this.g.text(x + 1.5, y + 1.5, ch, [20, 20, 60], 2);
        this.g.text(x, y, ch, 15, 2);
      }
    }
  }
}
class Code implements PixelProgram {
  /* one falling drop per column: head, speed, length */
  d!: { y: number; v: number; l: number }[];
  /* the glyphs to pick from, and those on screen */
  ch!: number[];
  f!: Uint16Array;
  init(s: Computer): void {
    this.d = [...Array(s.c)].map(() => ({
      y: -Math.random() * s.r * 1.5,
      v: 7 + Math.random() * 17,
      l: 6 + Math.random() * 16,
    }));
    this.ch = [...GL8.keys()].filter(
      (k) => (k > 47 && k < 91) || (k > 0xbf && k < 0xf0) || (k >= 0x2551 && k <= 0x256c),
    );
    this.f = new Uint16Array(s.c * s.r).map(() => this.ch[(Math.random() * this.ch.length) | 0]);
  }
  draw(s: Computer, t: number, dt: number): void {
    const { c, r, ch, W, px } = s,
      G = ch === 8 ? GL8 : GL16;
    px.fill(0);
    for (let i = 0; i < c * r * 0.03; i++)
      this.f[(Math.random() * c * r) | 0] = this.ch[(Math.random() * this.ch.length) | 0];
    this.d.forEach((d, x) => {
      d.y += d.v * dt;
      if (d.y - d.l > r) {
        d.y = -Math.random() * 8;
        d.v = 7 + Math.random() * 17;
      }
      for (let k = 0; k < d.l; k++) {
        const y = Math.floor(d.y) - k;
        if (y < 0 || y >= r) continue;
        const g = G.get(this.f[y * c + x])!,
          b = k ? Math.pow(1 - k / d.l, 0.8) : 1,
          K = k ? [50 * b, 255 * b, 95 * b] : [210, 255, 225];
        for (let j = 0; j < ch; j++)
          for (let n = 0; n < 8; n++)
            if ((g[j] >> (7 - n)) & 1) {
              const o = ((y * ch + j) * W + x * 8 + n) * 4;
              px[o] = K[0];
              px[o + 1] = K[1];
              px[o + 2] = K[2];
            }
      }
    });
  }
}
class Life implements PixelProgram {
  /* age of each cell, 0 is dead */
  a!: Uint8Array;
  g!: G2;
  ac = 0;
  init(s: Computer): void {
    this.a = Uint8Array.from({ length: 4000 }, () => (Math.random() < 0.22 ? 1 : 0));
    this.g = new G2(s);
    this.ac = 0;
  }
  mouse(x: number, y: number, b: number): void {
    if (b) {
      const i = (x / this.g.sx / 4) | 0,
        j = (y / this.g.sy / 4) | 0;
      for (const [p, q] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [-1, 0],
        [1, -1],
      ])
        this.a[((j + q + 50) % 50) * 80 + ((i + p + 80) % 80)] = 1;
    }
  }
  draw(s: Computer, t: number, dt: number): void {
    this.ac += dt;
    if (this.ac > 0.085) {
      this.ac = 0;
      const o = this.a,
        n = new Uint8Array(4000);
      for (let y = 0; y < 50; y++)
        for (let x = 0; x < 80; x++) {
          let k = 0;
          for (let j = -1; j < 2; j++)
            for (let i = -1; i < 2; i++)
              if (i || j) k += o[((y + j + 50) % 50) * 80 + ((x + i + 80) % 80)] ? 1 : 0;
          const v = o[y * 80 + x];
          n[y * 80 + x] = v ? (k === 2 || k === 3 ? Math.min(9, v + 1) : 0) : k === 3 ? 1 : 0;
        }
      this.a = n;
    }
    this.g.clr();
    for (let i = 0; i < 4000; i++)
      if (this.a[i])
        this.g.rect(
          (i % 80) * 4,
          ((i / 80) | 0) * 4,
          3.4,
          3.4,
          this.a[i] < 2 ? 15 : this.a[i] < 5 ? 11 : this.a[i] < 9 ? 9 : 1,
        );
  }
}
class Mandel implements PixelProgram {
  w = 160;
  h = 100;
  /* scale, and the row being worked out */
  z = 1.4;
  y = 0;
  /* the picture being computed, and the last finished one */
  b!: Float32Array;
  o!: Float32Array;
  init(): void {
    this.z = 1.4;
    this.y = 0;
    this.b = new Float32Array(16000);
    this.o = new Float32Array(16000);
  }
  draw(s: Computer, t: number): void {
    const t0 = performance.now(),
      cx = -0.743643887,
      cy = 0.131825904,
      N = 150 + Math.max(0, -Math.log2(this.z)) * 22;
    while (performance.now() - t0 < 7 && this.y < this.h) {
      for (let x = 0; x < this.w; x++) {
        const a = cx + (x / this.w - 0.5) * 2.66 * this.z,
          b = cy + (this.y / this.h - 0.5) * 2 * this.z;
        let u = 0,
          v = 0,
          n = 0,
          uu = 0,
          vv = 0;
        while (uu + vv < 16 && n < N) {
          v = 2 * u * v + b;
          u = uu - vv + a;
          uu = u * u;
          vv = v * v;
          n++;
        }
        this.b[this.y * this.w + x] = n >= N ? 0 : n + 1 - Math.log2(Math.log2(uu + vv + 1e-9) / 2);
      }
      this.y++;
    }
    if (this.y >= this.h) {
      [this.o, this.b] = [this.b, this.o];
      this.y = 0;
      this.z *= 0.9;
      if (this.z < 2e-7) this.z = 1.4;
    }
    const { W, H, px } = s;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const n = this.o[(((y * this.h) / H) | 0) * this.w + (((x * this.w) / W) | 0)],
          o = (y * W + x) * 4;
        if (!n) {
          px[o] = px[o + 1] = px[o + 2] = 0;
        } else {
          const q = Math.sqrt(n) * 0.62 - t * 0.25;
          px[o] = (0.5 + 0.5 * Math.sin(q)) * 255;
          px[o + 1] = (0.5 + 0.5 * Math.sin(q + 1.1)) * 235;
          px[o + 2] = (0.5 + 0.5 * Math.sin(q + 2.4)) * 255;
        }
        px[o + 3] = 255;
      }
  }
}
class Clock implements PixelProgram {
  g!: G2;
  init(s: Computer): void {
    this.g = new G2(s);
  }
  draw(s: Computer, t: number): void {
    const g = this.g,
      d = new Date(),
      p = (n: number) => String(n).padStart(2, '0');
    g.clr();
    g.text(160, 52, `${p(d.getHours())}:${p(d.getMinutes())}`, 15, 7, 1);
    g.text(160, 116, p(d.getSeconds()), 11, 3, 1);
    g.rect(60, 146, (200 * (d.getSeconds() + d.getMilliseconds() / 1000)) / 60, 2, 14);
    g.text(
      160,
      156,
      d
        .toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
        .toUpperCase(),
      7,
      1,
      1,
    );
    s.timers.slice(0, 2).forEach((m, i) => {
      const q = Math.max(0, Math.ceil((m.at - Date.now()) / 1000));
      g.text(160, 172 + i * 10, `${m.n.toUpperCase()} ${(q / 60) | 0}:${p(q % 60)}`, 14, 1, 1);
    });
  }
}
class Demo implements PixelProgram {
  s!: Computer;
  L: string[] = [];
  i = -1;
  /* seconds left for this effect */
  n = 0;
  t = 0;
  p: PixelProgram | null = null;
  /* it started the music, so it stops it */
  mine = false;
  init(s: Computer, re: boolean): void {
    this.s = s;
    if (!re) {
      this.L = [
        'copper',
        'stars',
        'tunnel',
        'cube',
        'fire',
        'plasma',
        'code',
        'mandel',
        'scope',
        'life',
      ];
      this.i = -1;
      this.n = 0;
      const p = s.disk.get('MUSIC/NIGHT.MUS');
      if (p && !s.h.playing()) {
        s.h.music(p, true);
        this.mine = true;
      }
    } else this.p?.init?.(s, false);
  }
  end(): void {
    if (this.mine) this.s.h.music(null);
  }
  key(k: string): boolean {
    if (k === 'ArrowRight') {
      this.n = 0;
      return true;
    }
    return false;
  }
  draw(s: Computer, t: number, dt: number): void {
    this.n -= dt;
    if (this.n <= 0) {
      this.i = (this.i + 1) % this.L.length;
      this.p = PROGS[this.L[this.i]]();
      this.p.init?.(s, false);
      this.t = 0;
      this.n = 13;
    }
    this.t += dt;
    this.p?.draw(s, this.t, dt);
  }
}
export const PROGS: Record<string, () => PixelProgram> = {
  ...GAMES,
  bars: () => {
    let drawnW = 0,
      drawnH = 0,
      drawnPx: Uint8Array | null = null;
    return {
      draw(s) {
        const { W, H, px } = s;
        if (px === drawnPx && W === drawnW && H === drawnH) return;
        drawnPx = px;
        drawnW = W;
        drawnH = H;
        const T = [
            [0.75, 0.75, 0.75],
            [0.75, 0.75, 0],
            [0, 0.75, 0.75],
            [0, 0.75, 0],
            [0.75, 0, 0.75],
            [0.75, 0, 0],
            [0, 0, 0.75],
          ],
          B = [
            [0, 0, 0.75],
            [0, 0, 0],
            [0.75, 0, 0.75],
            [0, 0, 0],
            [0, 0.75, 0.75],
            [0, 0, 0],
            [0.75, 0.75, 0.75],
          ];
        for (let y = 0; y < H; y++)
          for (let x = 0; x < W; x++) {
            const v = y / H,
              u = x / W,
              i = Math.min(6, (u * 7) | 0);
            let c;
            if (v < 0.67) c = T[i];
            else if (v < 0.75) c = B[i];
            else if (v < 0.88) {
              const g = u;
              c = [g, g, g];
            } else
              c =
                u < 0.17
                  ? [0, 0.13, 0.3]
                  : u < 0.34
                    ? [1, 1, 1]
                    : u < 0.5
                      ? [0.2, 0, 0.42]
                      : u < 0.72
                        ? [0, 0, 0]
                        : u < 0.78
                          ? [0.05, 0.05, 0.05]
                          : u < 0.84
                            ? [0.1, 0.1, 0.1]
                            : [0, 0, 0];
            const o = (y * W + x) * 4;
            px[o] = c[0] * 255;
            px[o + 1] = c[1] * 255;
            px[o + 2] = c[2] * 255;
            px[o + 3] = 255;
          }
      },
    };
  },
  white: () => ({
    draw(s) {
      s.px.fill(235);
    },
  }),
  grid: () => ({
    draw(s) {
      const { W, H } = s;
      s.px.fill(0);
      const w = PAL[15],
        sx = W / 16,
        sy = H / 12;
      for (let i = 0; i <= 16; i++) {
        const x = Math.min(W - 1, Math.round(i * sx));
        for (let y = 0; y < H; y++) {
          s.dot(x, y, w, 0.9);
          if (W > 400) s.dot(x + 1, y, w, 0.9);
        }
      }
      for (let i = 0; i <= 12; i++) {
        const y = Math.min(H - 1, Math.round(i * sy));
        for (let x = 0; x < W; x++) s.dot(x, y, w, 0.9);
      }
      for (let a = 0; a < 1400; a++) {
        const t = (a / 1400) * 6.2832;
        s.dot(W / 2 + Math.cos(t) * W * 0.36, H / 2 + Math.sin(t) * H * 0.48, w);
      }
    },
  }),
  stars: () => new Stars(),
  cube: () => ({
    draw(s, t) {
      const { W, H } = s;
      s.px.fill(0);
      const g = (1 + Math.sqrt(5)) / 2,
        rot = (v: Point3, a: number, b: number): Point3 => {
          let [x, y, z] = v;
          [x, z] = [x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)];
          [y, z] = [y * Math.cos(b) - z * Math.sin(b), y * Math.sin(b) + z * Math.cos(b)];
          return [x, y, z];
        };
      const shape = (
        V: Point3[],
        len: number,
        cx: number,
        sc: number,
        k: Rgb,
        a: number,
        b: number,
      ) => {
        const P = V.map((v): Point3 => {
          const r = rot(v, a, b),
            d = 3.4 / (4.6 - r[2]);
          return [
            W * cx + ((r[0] * d * sc * W) / 2.667) * 0.75,
            H / 2 - ((r[1] * d * sc * H) / 2) * 0.75,
            r[2],
          ];
        });
        for (let i = 0; i < V.length; i++)
          for (let j = i + 1; j < V.length; j++) {
            const e = Math.hypot(V[i][0] - V[j][0], V[i][1] - V[j][1], V[i][2] - V[j][2]);
            if (Math.abs(e - len) < 0.02)
              s.seg(
                P[i][0],
                P[i][1],
                P[j][0],
                P[j][1],
                k,
                0.72 + 0.28 * Math.max(-1, Math.min(1, (P[i][2] + P[j][2]) / 2)),
              );
          }
      };
      const C: Point3[] = [];
      for (let i = 0; i < 8; i++)
        C.push([i & 1 ? 0.8 : -0.8, i & 2 ? 0.8 : -0.8, i & 4 ? 0.8 : -0.8]);
      const I: Point3[] = [];
      for (const a of [-1, 1]) for (const b of [-g, g]) I.push([0, a, b], [a, b, 0], [b, 0, a]);
      const n = 1.55 / 2;
      shape(C, 1.6, 0.3, 0.78, PAL[11], t * 0.9, t * 0.55);
      shape(
        I.map(([x, y, z]) => [x * n, y * n, z * n]),
        2 * n,
        0.7,
        0.72,
        PAL[14],
        -t * 0.7,
        t * 0.8,
      );
    },
  }),
  plasma: () => ({
    draw(s, t) {
      const { W, H, px } = s,
        q = W / 320;
      for (let y = 0; y < H; y += 1) {
        const v = y / H;
        for (let x = 0; x < W; x += q * 2) {
          const u = (x / W) * 1.33;
          const a =
            Math.sin(u * 7 + t) +
            Math.sin(v * 9 - t * 1.3) +
            Math.sin((u + v) * 6 + t * 0.7) +
            Math.sin(Math.hypot(u - 0.66, v - 0.5) * 14 - t * 2);
          const c0 = Math.sin(a * 1.6) * 0.5 + 0.5,
            c1 = Math.sin(a * 1.6 + 2.1) * 0.5 + 0.5,
            c2 = Math.sin(a * 1.6 + 4.2) * 0.5 + 0.5;
          for (let k = 0; k < q * 2; k++) {
            const o = (y * W + x + k) * 4;
            px[o] = c0 * 255;
            px[o + 1] = c1 * 230;
            px[o + 2] = c2 * 255;
            px[o + 3] = 255;
          }
        }
      }
    },
  }),
  scope: () => ({
    draw(s, t) {
      const { W, H } = s;
      const wv = s.h.wave();
      if (wv) {
        s.px.fill(0);
        const g = PAL[2];
        for (let i = 1; i < 10; i++) for (let y = 0; y < H; y += 4) s.dot((W * i) / 10, y, g, 0.38);
        for (let i = 1; i < 8; i++) for (let x = 0; x < W; x += 8) s.dot(x, (H * i) / 8, g, 0.38);
        let z = 0;
        for (let i = 1; i < wv.length / 2; i++)
          if (wv[i - 1] < 0 && wv[i] >= 0) {
            z = i;
            break;
          }
        const n = Math.min(460, wv.length - z - 1);
        let p;
        for (let i = 0; i < n; i++) {
          const x = (W * i) / n,
            y = H / 2 - wv[z + i] * H * 1.5;
          if (p) s.seg(p[0], p[1], x, y, PAL[15]);
          p = [x, y];
        }
        return;
      }
      s.px.fill(0);
      const g = PAL[2];
      for (let i = 1; i < 10; i++) for (let y = 0; y < H; y += 4) s.dot((W * i) / 10, y, g, 0.38);
      for (let i = 1; i < 8; i++) for (let x = 0; x < W; x += 8) s.dot(x, (H * i) / 8, g, 0.38);
      let p;
      for (let i = 0; i <= 900; i++) {
        const a = (i / 900) * 6.2832;
        const x =
            W / 2 +
            Math.sin(a * 3 + t * 0.8) *
              W *
              0.3 *
              (1 + 0.12 * Math.sin(a * 40 + t * 3) * Math.sin(t * 0.5)),
          y = H / 2 + Math.sin(a * 2) * H * 0.4;
        if (p) s.seg(p[0], p[1], x, y, PAL[15]);
        p = [x, y];
      }
    },
  }),
  fire: () => new Fire(),
  tunnel: () => new Tunnel(),
  copper: () => new Copper(),
  code: () => new Code(),
  life: () => new Life(),
  mandel: () => new Mandel(),
  clock: () => new Clock(),
  demo: () => new Demo(),
  desk: () => new Desk(),
};
