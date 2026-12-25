import { APPS } from './apps.js';
import { Gx, ICC, ICON, INK, PAPER, PTR, TITLE } from './gfx.js';
import { PROGS } from '../programs/effects.js';

export class Desk {
  init(c, re) {
    this.c = c;
    this.g = new Gx(c);
    if (!re) {
      this.w = [];
      this.t = 0;
      this.m = { x: c.W / 2, y: c.H / 2 / this.g.u, b: 0 };
      this.z = [];
      this.menu = false;
    }
    for (const w of this.w) {
      w.x = Math.max(0, Math.min(w.x, this.g.w - w.w));
      w.y = Math.max(21, Math.min(w.y, this.g.h - 24));
    }
    this.drag = null;
  }
  get top() {
    return this.w.at(-1);
  }
  open(id, arg) {
    const A = APPS[id];
    if (!arg) {
      const e = this.w.find((w) => w.id === id);
      if (e) {
        this.front(e);
        return;
      }
    }
    const W = A.w * 8,
      H = A.h * 8 + 8,
      n = this.w.length;
    const w = { id, A, t: A.t, s: {}, w: W, h: H, x: 0, y: 0 };
    w.x = Math.max(
      2,
      Math.min(this.g.w - W - 2, this.g.w > 400 ? 150 + ((n * 22) % 130) : 4 + n * 8),
    );
    w.y = Math.max(22, Math.min(this.g.h - H - 6, 24 + ((n * 9) % 50)));
    A.init?.(w.s, this, arg);
    this.w.push(w);
    this.c.h.tone(980, 0.02);
  }
  front(w) {
    this.w = this.w.filter((q) => q !== w).concat(w);
  }
  shut(w) {
    w.A.close?.(w.s, this);
    this.w = this.w.filter((q) => q !== w);
    this.c.h.tone(520, 0.02);
  }
  end() {
    for (const w of this.w) w.A.close?.(w.s, this);
  }
  later(f) {
    this.q = f;
  }
  say(s) {
    this.ms = s;
    this.mt = 3;
  }
  play(p) {
    try {
      this.c.h.music(this.c.disk.get(p), true);
    } catch (e) {
      this.say(e.message);
    }
  }
  file(p) {
    if (p.endsWith('.MUS')) {
      this.open('music');
      this.play(p);
    } else if (p.endsWith('.PIC')) this.open('paint', p);
    else if (p.endsWith('.BAS') || p.endsWith('.BAT')) {
      const c = this.c;
      c.quit();
      c.brk();
      c.line = '';
      c.do(() => {
        c.rd = null;
        c.put('\n');
        c.exec('run /' + p);
        c.do(() => c.idle());
      });
    } else this.open('notes', p);
  }
  over(x, y, w, h) {
    const m = this.m;
    return this.act && m.x >= x && m.x < x + w && m.y >= y && m.y < y + h;
  }
  zone(w, x, y, W, H, f, drag) {
    this.z.push({ w, x, y, W, H, f, drag });
  }
  btn(g, w, x, y, s, f, on, W) {
    W = W || s.length * 8 + 8;
    const p = on || (this.m.b && this.over(x, y, W, 12));
    g.rect(x, y, W, 12, p ? [120, 122, 130] : [205, 205, 202]);
    g.rect(x, y, W, 1, p ? [50, 50, 55] : [250, 250, 250]);
    g.rect(x, y + 11, W, 1, p ? [250, 250, 250] : [60, 60, 65]);
    g.rect(x, y, 1, 12, p ? [50, 50, 55] : [250, 250, 250]);
    g.rect(x + W - 1, y, 1, 12, p ? [250, 250, 250] : [60, 60, 65]);
    g.text(x + (W - s.length * 8) / 2, y + 2, s, INK);
    this.zone(w, x, y, W, 12, f);
  }
  mouse(x, y, b) {
    const m = this.m;
    m.x = x;
    m.y = y / this.g.u;
    const dn = b && !m.b;
    m.b = b;
    if (this.drag) {
      if (!b) this.drag = null;
      else if (this.drag.win) {
        const w = this.drag.win;
        w.x = Math.max(-w.w + 30, Math.min(this.g.w - 20, m.x - this.drag.x));
        w.y = Math.max(21, Math.min(this.g.h - 20, m.y - this.drag.y));
      } else this.drag.f(m.x, m.y, false, b === 2);
      return;
    }
    if (!dn) return;
    const inz = (z) => m.x >= z.x && m.x < z.x + z.W && m.y >= z.y && m.y < z.y + z.H;
    if (this.menu) {
      const z = this.z.filter((z) => z.w === 'menu').find(inz);
      this.menu = false;
      if (z) z.f();
      return;
    }
    for (let i = this.w.length; i--;) {
      const w = this.w[i];
      if (m.x < w.x || m.x >= w.x + w.w || m.y < w.y - 10 || m.y >= w.y + w.h) continue;
      const was = this.top === w;
      this.front(w);
      if (m.y < w.y) {
        if (m.x < w.x + 14) this.shut(w);
        else this.drag = { win: w, x: m.x - w.x, y: m.y - w.y };
        return;
      }
      const zs = this.z.filter((z) => z.w === w && inz(z)),
        z = zs.at(-1);
      if (z) {
        z.f(m.x, m.y, true, b === 2);
        if (z.drag) this.drag = { f: z.f };
      }
      return;
    }
    const z = this.z.filter((z) => !z.w).find(inz);
    if (z) z.f(m.x, m.y, true);
  }
  text(s) {
    const w = this.top;
    if (w?.A.text) w.A.text(w.s, s, this);
  }
  key(k) {
    const w = this.top;
    if (k === 'Break') {
      this.c.quit();
      return;
    }
    if (k === 'Escape') {
      if (this.menu) this.menu = false;
      else if (w) this.shut(w);
      else this.c.quit();
      return;
    }
    if (k === 'Save') {
      if (w?.s.b) {
        this.c.disk.put(w.s.p, w.s.b.t);
        w.s.b.mod = false;
      }
      return;
    }
    if (w?.A.key) w.A.key(w.s, k, this);
  }
  draw(c, t, dt) {
    this.t = t;
    if (this.q) {
      const f = this.q;
      this.q = null;
      f();
    }
    if (c.prog !== this) return;
    const g = this.g,
      m = this.m;
    this.z = [];
    g.noclip();
    g.rect(0, 0, g.w, g.h, [14, 58, 92], [10, 42, 74]);
    const wide = g.w > 400,
      I = [
        ['files', 'Files'],
        ['notes', 'Notes'],
        ['paint', 'Paint'],
        ['calc', 'Calc'],
        ['clock', 'Clock'],
        ['music', 'Music'],
        ['mines', 'Mines'],
        ['tube', 'Monitor'],
        ['exit', 'Exit'],
      ],
      per = wide ? Math.floor((g.h - 14) / 31) : 5,
      ix = wide ? 2 : 1;
    I.forEach(([id, n], i) => {
      const cx = (wide ? 36 : 30) + ((i / per) | 0) * (wide ? 74 : 62),
        y = 16 + (i % per) * (wide ? 31 : 37);
      const a = ICON[id].split('|');
      for (let j = 0; j < 12; j++)
        for (let q = 0; q < a[j].length; q++) {
          const k = ICC[a[j][q]];
          if (k) g.rect(cx - 8 * ix + q * ix, (y + j * 1.4) | 0, ix, 2, k);
        }
      this.act = !this.w.some(
        (w) => m.x >= w.x && m.x < w.x + w.w && m.y >= w.y - 10 && m.y < w.y + w.h,
      );
      const hv = this.over(cx - 32, y - 1, 64, 28);
      g.text(cx - n.length * 4, y + 18, n, [255, 255, 255], hv ? TITLE : undefined);
      this.zone(null, cx - 32, y - 1, 64, 28, () => (id === 'exit' ? c.quit() : this.open(id)));
    });
    this.w.forEach((w, i) => {
      const T = i === this.w.length - 1;
      this.act = T;
      g.noclip();
      g.rect(w.x + 4, w.y - 7, w.w, w.h + 10, [4, 14, 26], [10, 42, 74]);
      g.rect(w.x, w.y - 10, w.w, 10, T ? TITLE : [110, 114, 126]);
      g.text(w.x + 20, w.y - 9, w.t.slice(0, ((w.w - 40) / 8) | 0), [255, 255, 255]);
      g.rect(w.x + 3, w.y - 8, 10, 6, [240, 240, 240]);
      g.rect(w.x + 5, w.y - 5, 6, 1, INK);
      g.rect(w.x, w.y, w.w, w.h, PAPER);
      g.box(w.x, w.y - 10, w.w, w.h + 10, INK);
      g.clip(w.x + 1, w.y, w.w - 2, w.h - 1);
      w.A.draw(g, w.s, w, this);
    });
    g.noclip();
    this.act = true;
    g.rect(0, 0, g.w, 10, PAPER);
    g.rect(0, 10, g.w, 1, INK);
    g.text(8, 1, 'Orison', this.menu ? [255, 255, 255] : INK, this.menu ? TITLE : undefined);
    this.zone(null, 0, 0, 64, 10, () => (this.menu = true));
    const d = new Date();
    g.text(g.w - 48, 1, d.toTimeString().slice(0, 5), INK);
    if (this.mt > 0) {
      this.mt -= dt;
      g.text(80, 1, this.ms.slice(0, 28), [60, 60, 65]);
    } else if (c.h.playing() && wide)
      g.text(80, 1, 'Playing: ' + c.h.player().on.title.slice(0, 40), [60, 60, 65]);
    if (this.menu) {
      const M = [
        ['About', 'about'],
        ['Terminal', 'exit'],
        ['Snake', 'snake'],
        ['Bricks', 'bricks'],
        ['Lander', 'lander'],
        ['Demo', 'demo'],
        ['Restart', 'boot'],
      ];
      g.rect(4, 11, 100, M.length * 10 + 4, PAPER);
      g.box(4, 11, 100, M.length * 10 + 4, INK);
      M.forEach(([n, id], i) => {
        const y = 14 + i * 10,
          hv = this.over(5, y, 98, 10);
        if (hv) g.rect(5, y, 98, 10, TITLE);
        g.text(12, y + 1, n, hv ? [255, 255, 255] : INK);
        this.zone('menu', 5, y, 98, 10, () => {
          if (id === 'about') this.open('about');
          else if (id === 'exit') c.quit();
          else if (id === 'boot')
            this.later(() => {
              c.quit();
              c.boot(true);
            });
          else
            this.later(() => {
              const p = PROGS[id]();
              p.then = () => {
                c.start(this.again());
              };
              this.end();
              c.prog = null;
              c.start(p);
            });
        });
      });
    }
    PTR.forEach((r, j) => {
      for (let q = 0; q < 8; q++)
        if (r[q] !== '.')
          g.rect(
            (m.x | 0) + q * (wide ? 1.5 : 1),
            (m.y | 0) + j,
            wide ? 2 : 1,
            1,
            r[q] === '#' ? INK : [255, 255, 255],
          );
    });
  }
  again() {
    const d = new Desk(),
      o = d.init;
    const keep = this.w;
    d.init = function (c, re) {
      o.call(this, c, re);
      if (!re) this.w = keep;
    };
    return d;
  }
}
