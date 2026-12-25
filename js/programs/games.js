import { G2 } from './draw.js';

const HS = {
  get(k) {
    try {
      return +localStorage.getItem('crt.hi.' + k) || 0;
    } catch (e) {
      return 0;
    }
  },
  set(k, v) {
    try {
      if (v > HS.get(k)) localStorage.setItem('crt.hi.' + k, v);
    } catch (e) {}
  },
};
/* a base for arcade games: score, lives, restart */
const game = (name, o) => () => ({
  k: {},
  ...o,
  hi: HS.get(name),
  init(c, re) {
    this.c = c;
    this.g = new G2(c);
    if (!re) {
      this.over = true;
      this.first = true;
      this.score = 0;
      this.reset();
    }
  },
  key(k) {
    if (k === 'Escape' || k === 'Break') {
      this.c.quit();
      return;
    }
    if (this.over) {
      if (k === 'Enter') {
        this.over = this.first = false;
        this.score = 0;
        this.reset();
        this.c.h.tone(660, 0.08);
      }
      return;
    }
    this.k[k] = 0.16;
    this.press?.(k);
  },
  text(s) {
    if (this.over) {
      if (s.includes(' ')) this.key('Enter');
      return;
    }
    for (const q of s)
      this.key(
        {
          w: 'ArrowUp',
          s: 'ArrowDown',
          a: 'ArrowLeft',
          d: 'ArrowRight',
          z: 'ArrowUp',
          q: 'ArrowLeft',
          ' ': 'Fire',
        }[q.toLowerCase()] || q,
      );
  },
  mouse(x, y, b) {
    this.mx = x / this.g.sx;
    this.my = y / this.g.sy;
    if (b && !this.mb) {
      if (this.over) this.key('Enter');
      else this.press?.('Fire');
    }
    this.mb = b;
  },
  end_() {
    this.over = true;
    HS.set(name, this.score);
    this.hi = HS.get(name);
    this.c.h.music('t150 l16 o4 g f+ f e8 r c4', false);
  },
  draw(c, t, dt) {
    const g = this.g;
    for (const k in this.k) if ((this.k[k] -= dt) <= 0) delete this.k[k];
    if (!this.over) this.step(Math.min(dt, 0.05));
    g.clr();
    this.paint(g, t);
    g.text(4, 2, 'SCORE ' + this.score, 15);
    g.text(316, 2, 'BEST ' + this.hi, 7, 1, -1);
    if (this.over) {
      g.rect(70, 72, 180, 56, 0);
      g.rect(70, 72, 180, 1, 15);
      g.rect(70, 127, 180, 1, 15);
      g.text(160, 80, this.first ? name.toUpperCase() : 'GAME OVER', 14, 2, 1);
      g.text(160, 102, this.info, 7, 1, 1);
      if (t % 1 < 0.7) g.text(160, 114, 'ENTER OR CLICK', 11, 1, 1);
    }
  },
});
export const GAMES = {
  snake: game('snake', {
    info: 'ARROWS STEER',
    reset() {
      this.s = [
        [12, 11],
        [11, 11],
        [10, 11],
      ];
      this.d = [1, 0];
      this.q = [];
      this.ac = 0;
      this.food();
    },
    food() {
      do this.f = [(1 + Math.random() * 38) | 0, (2 + Math.random() * 21) | 0];
      while (this.s.some((p) => p[0] === this.f[0] && p[1] === this.f[1]));
    },
    press(k) {
      const v = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[k];
      if (v) {
        const l = this.q.at(-1) || this.d;
        if (l[0] !== -v[0] || l[1] !== -v[1]) if (this.q.length < 3) this.q.push(v);
      }
    },
    step(dt) {
      this.ac += dt;
      const sp = Math.max(0.055, 0.13 - this.s.length * 0.0012);
      while (this.ac > sp) {
        this.ac -= sp;
        if (this.q.length) this.d = this.q.shift();
        const h = [this.s[0][0] + this.d[0], this.s[0][1] + this.d[1]];
        if (
          h[0] < 0 ||
          h[0] > 39 ||
          h[1] < 1 ||
          h[1] > 24 ||
          this.s.slice(0, -1).some((p) => p[0] === h[0] && p[1] === h[1])
        )
          return this.end_();
        this.s.unshift(h);
        if (h[0] === this.f[0] && h[1] === this.f[1]) {
          this.score += 10;
          this.c.h.tone(880, 0.05);
          this.food();
        } else this.s.pop();
      }
    },
    paint(g, t) {
      g.rect(0, 12, 320, 1, 8);
      this.s.forEach((p, i) =>
        g.rect(p[0] * 8 + 0.5, p[1] * 8 + 4.5 - 4, 7, 7, i ? (i % 2 ? 10 : 2) : 15),
      );
      if (t % 0.4 < 0.3) g.disc(this.f[0] * 8 + 4, this.f[1] * 8 + 4, 3, 12);
    },
  }),
  bricks: game('bricks', {
    info: 'MOUSE OR ARROWS',
    reset() {
      this.lv = 1;
      this.li = 3;
      this.x = 160;
      this.wall();
      this.serve();
    },
    wall() {
      this.b = [];
      for (let r = 0; r < 6; r++)
        for (let i = 0; i < 14; i++)
          this.b.push({ x: 6 + i * 22, y: 28 + r * 9, k: [12, 6, 14, 10, 11, 13][r] });
    },
    serve() {
      this.st = true;
      this.p = [this.x, 178];
      const a = (Math.random() - 0.5) * 0.9;
      this.sp = 118 + this.lv * 14;
      this.v = [Math.sin(a) * this.sp, -Math.cos(a) * this.sp];
    },
    press(k) {
      if (k === 'Fire' || k === 'ArrowUp') this.st = false;
    },
    step(dt) {
      if (this.mx !== undefined && this.mx !== this.lm) {
        this.x = this.mx;
        this.lm = this.mx;
      }
      if (this.k.ArrowLeft) this.x -= 230 * dt;
      if (this.k.ArrowRight) this.x += 230 * dt;
      this.x = Math.max(22, Math.min(298, this.x));
      if (this.st) {
        this.p = [this.x, 178];
        return;
      }
      const H = this.c.h;
      for (let n = 0; n < 3; n++) {
        const p = this.p,
          v = this.v;
        p[0] += (v[0] * dt) / 3;
        p[1] += (v[1] * dt) / 3;
        if (p[0] < 3 || p[0] > 317) {
          v[0] *= -1;
          p[0] = Math.max(3, Math.min(317, p[0]));
          H.tone(220, 0.03);
        }
        if (p[1] < 15) {
          v[1] = Math.abs(v[1]);
          H.tone(220, 0.03);
        }
        if (p[1] > 180 && p[1] < 187 && v[1] > 0 && Math.abs(p[0] - this.x) < 23) {
          const a = ((p[0] - this.x) / 23) * 1.05;
          this.sp = Math.min(260, this.sp + 2);
          v[0] = Math.sin(a) * this.sp;
          v[1] = -Math.cos(a) * this.sp;
          H.tone(330, 0.04);
        }
        const i = this.b.findIndex(
          (b) => p[0] > b.x - 2 && p[0] < b.x + 22 && p[1] > b.y - 2 && p[1] < b.y + 10,
        );
        if (i >= 0) {
          const b = this.b[i],
            ox = Math.min(Math.abs(p[0] - b.x), Math.abs(p[0] - b.x - 20)),
            oy = Math.min(Math.abs(p[1] - b.y), Math.abs(p[1] - b.y - 7));
          v[ox < oy ? 0 : 1] *= -1;
          this.b.splice(i, 1);
          this.score += 10;
          H.tone(520 + b.k * 30, 0.04);
          if (!this.b.length) {
            this.lv++;
            this.wall();
            this.serve();
            H.music('t200 l16 o5 c e g > c8', false);
            return;
          }
        }
        if (p[1] > 200) {
          if (--this.li <= 0) return this.end_();
          H.tone(110, 0.25);
          return this.serve();
        }
      }
    },
    paint(g) {
      g.rect(0, 12, 320, 1, 7);
      for (const b of this.b) g.rect(b.x, b.y, 20, 7, b.k);
      g.rect(this.x - 20, 184, 40, 4, 15);
      g.rect(this.p[0] - 2, this.p[1] - 2, 4, 4, 15);
      for (let i = 1; i < this.li; i++) g.rect(130 + i * 14, 4, 10, 3, 11);
    },
  }),
  lander: game('lander', {
    info: 'UP BURNS, LEFT/RIGHT TURN',
    reset() {
      this.lv = (this.lv || 0) * (this.first ? 0 : 1);
      this.gen();
    },
    gen() {
      const h = [];
      let y = 160;
      for (let i = 0; i <= 40; i++) {
        y = Math.max(110, Math.min(186, y + (Math.random() - 0.5) * 34));
        h.push(y);
      }
      this.pd = (4 + Math.random() * 30) | 0;
      for (let i = 1; i < 4; i++) h[this.pd + i] = h[this.pd];
      this.h = h;
      this.p = [40 + Math.random() * 240, 24];
      this.v = [(Math.random() - 0.5) * 26, 0];
      this.a = 0;
      this.fu = 100;
      this.dn = 0;
    },
    step(dt) {
      const k = this.k;
      if (this.dn) {
        this.dn -= dt;
        if (this.dn <= 0) this.gen();
        return;
      }
      if (k.ArrowLeft) this.a -= 2.6 * dt;
      if (k.ArrowRight) this.a += 2.6 * dt;
      this.on = k.ArrowUp && this.fu > 0;
      if (this.on) {
        this.fu -= 15 * dt;
        this.v[0] += Math.sin(this.a) * 44 * dt;
        this.v[1] -= Math.cos(this.a) * 44 * dt;
        if (Math.random() < 0.5) this.c.h.tone(60 + Math.random() * 50, 0.03, 'noise');
      }
      this.v[1] += 15 * dt;
      this.p[0] = (this.p[0] + this.v[0] * dt + 320) % 320;
      this.p[1] = Math.max(14, this.p[1] + this.v[1] * dt);
      const i = this.p[0] / 8,
        j = i | 0,
        gy = this.h[j] + (this.h[j + 1] - this.h[j]) * (i - j);
      if (this.p[1] + 7 >= gy) {
        const ok =
          i >= this.pd &&
          i <= this.pd + 3 &&
          Math.abs(this.v[0]) < 9 &&
          this.v[1] < 17 &&
          Math.abs(this.a) < 0.3;
        if (ok) {
          this.score += 100 + Math.round(this.fu);
          this.dn = 1.6;
          this.c.h.music('t180 l16 o5 c e g > c4', false);
        } else {
          this.bm = this.p.slice();
          this.end_();
          this.c.h.tone(200, 0.6, 'noise');
        }
      }
    },
    paint(g, t) {
      for (let i = 0; i < 50; i++) g.rect((i * 97) % 320, 14 + ((i * 53) % 110), 1, 1, 8);
      for (let i = 0; i < 40; i++) g.line(i * 8, this.h[i], i * 8 + 8, this.h[i + 1], 7);
      g.rect(this.pd * 8, this.h[this.pd] + 1, 24, 2, 10);
      if (this.over && !this.first && this.bm) {
        for (let i = 0; i < 14; i++) {
          const a = i * 0.45;
          g.line(
            this.bm[0],
            this.bm[1],
            this.bm[0] + Math.cos(a) * 14 * (1 + (i % 3) * 0.4),
            this.bm[1] + Math.sin(a) * 12,
            i % 2 ? 14 : 12,
          );
        }
      } else {
        const [x, y] = this.p,
          s = Math.sin(this.a),
          c = Math.cos(this.a),
          P = (a, b) => [x + a * c - b * s, y + a * s + b * c],
          L = (a, b, d, e, k) => g.line(...P(a, b), ...P(d, e), k);
        L(-4, -5, 4, -5, 15);
        L(4, -5, 5, 1, 15);
        L(5, 1, -5, 1, 15);
        L(-5, 1, -4, -5, 15);
        L(-4, 1, -7, 7, 11);
        L(4, 1, 7, 7, 11);
        if (this.on && !this.over)
          (L(-2, 2, 0, 7 + Math.random() * 7, 14), L(2, 2, 0, 7 + Math.random() * 7, 12));
      }
      g.text(4, 14, `FUEL ${Math.max(0, this.fu) | 0}`, this.fu < 25 ? 12 : 11);
      g.text(
        316,
        14,
        `${Math.abs(this.v[0]) | 0} ACROSS ${this.v[1] | 0} DOWN`,
        this.v[1] > 16 ? 12 : 10,
        1,
        -1,
      );
      if (this.dn) g.text(160, 60, 'LANDED', 14, 2, 1);
    },
  }),
};
