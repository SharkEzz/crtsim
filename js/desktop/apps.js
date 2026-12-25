import { META } from '../config/settings.js';
import { INK, TITLE } from './gfx.js';
import { Basic } from '../machine/basic.js';
import { Buf } from '../machine/buffer.js';

export const APPS = {
  files: {
    t: 'Disk A',
    w: 34,
    h: 15,
    init(s, D) {
      s.d = '';
      s.o = 0;
    },
    draw(g, s, w, D) {
      const L = s.d ? [{ n: '..', dir: true, up: true }] : [];
      L.push(...D.c.disk.list(s.d));
      const n = 12;
      s.o = Math.max(0, Math.min(s.o, L.length - n));
      g.text(w.x + 6, w.y + 2, ('A:\\' + s.d.replace(/\//g, '\\')).padEnd(20), [90, 90, 95]);
      L.slice(s.o, s.o + n).forEach((e, i) => {
        const y = w.y + 13 + i * 8,
          hv = D.over(w.x + 4, y, w.w - 24, 8);
        if (hv) g.rect(w.x + 4, y, w.w - 24, 8, TITLE);
        g.text(
          w.x + 8,
          y,
          (e.dir ? '[' + e.n + ']' : e.n).slice(0, 20),
          hv ? [255, 255, 255] : e.dir ? [20, 50, 170] : INK,
        );
        if (!e.dir)
          g.text(
            w.x + w.w - 24 - 7 * 8,
            y,
            String(e.s).padStart(6),
            hv ? [255, 255, 255] : [90, 90, 95],
          );
        D.zone(w, w.x + 4, y, w.w - 24, 8, () => {
          if (e.up) s.d = s.d.split('/').slice(0, -1).join('/');
          else if (e.dir) s.d = e.p;
          else D.file(e.p);
          s.o = e.dir ? 0 : s.o;
        });
      });
      if (L.length > n) {
        D.btn(g, w, w.x + w.w - 20, w.y + 13, '^', () => (s.o -= n - 2));
        D.btn(g, w, w.x + w.w - 20, w.y + 96, 'v', () => (s.o += n - 2));
      }
    },
  },
  notes: {
    t: 'Notes',
    w: 36,
    h: 16,
    init(s, D, p) {
      s.p = p || 'NOTES.TXT';
      s.b = new Buf(D.c.disk.get(s.p) ?? '', 34);
      s.title = s.p.split('/').pop();
    },
    draw(g, s, w, D) {
      const h = 13,
        b = s.b,
        t = b.view(h);
      w.t = (s.title || 'Notes') + (b.mod ? ' *' : '');
      for (let i = 0; i < h; i++)
        g.text(w.x + 8, w.y + 3 + i * 8, (b.l[t + i] ?? '').slice(0, 34), INK);
      if (D.top === w && D.t % 0.8 < 0.5)
        g.rect(w.x + 8 + b.x * 8, w.y + 3 + (b.y - t) * 8, 2, 8, [200, 40, 30]);
      D.btn(g, w, w.x + 8, w.y + w.h - 13, 'Save', () => {
        D.c.disk.put(s.p, b.t);
        b.mod = false;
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
        b.x = Math.min(b.l[b.y].length, Math.round((x - w.x - 8) / 8));
      });
    },
    text(s, q) {
      s.b.ins(q);
    },
    key(s, k) {
      return s.b.key(k, 13);
    },
    close(s, D) {
      if (s.b.mod) D.c.disk.put(s.p, s.b.t);
    },
  },
  paint: {
    t: 'Paint',
    w: 39,
    h: 17,
    init(s, D, p) {
      s.W = 128;
      s.H = 100;
      s.a = new Uint8Array(12800);
      s.k = 14;
      s.z = 2;
      s.p = p || 'PAINT.PIC';
      const t = D.c.disk.get(s.p);
      if (t) {
        let i = 0;
        for (const m of t.matchAll(/([0-9a-f])(\d*)[ \n]/g)) {
          const n = +m[2] || 1;
          s.a.fill(parseInt(m[1], 16), i, (i += n));
        }
      }
    },
    draw(g, s, w, D) {
      const x0 = w.x + 4,
        y0 = w.y + 4;
      for (let y = 0; y < s.H; y++) {
        for (let x = 0; x < s.W;) {
          let n = 1;
          const v = s.a[y * s.W + x];
          while (x + n < s.W && s.a[y * s.W + x + n] === v) n++;
          g.rect(x0 + x * 2, y0 + y, n * 2, 1, v);
          x += n;
        }
      }
      g.box(x0 - 1, y0 - 1, s.W * 2 + 2, s.H + 2, INK);
      for (let i = 0; i < 16; i++) {
        const x = x0 + i * 13,
          y = y0 + s.H + 4;
        g.rect(x, y, 12, 8, i);
        g.box(x - 1, y - 1, 14, 10, s.k === i ? [220, 40, 30] : INK);
        D.zone(w, x, y, 12, 8, () => (s.k = i));
      }
      [1, 2, 5].forEach((z, i) => {
        D.btn(g, w, x0 + s.W * 2 + 6, y0 + i * 14, String(z), () => (s.z = z), s.z === z);
      });
      D.btn(g, w, x0 + s.W * 2 + 4, y0 + 46, 'New ', () => s.a.fill(0));
      D.btn(g, w, x0 + s.W * 2 + 4, y0 + 62, 'Save', () => {
        let o = '',
          n = 1;
        for (let i = 1; i <= 12800; i++) {
          if (i < 12800 && s.a[i] === s.a[i - 1]) n++;
          else {
            o += s.a[i - 1].toString(16) + (n > 1 ? n : '') + (i % 40 ? ' ' : '\n');
            n = 1;
          }
        }
        D.c.disk.put(s.p, o + ' ');
        D.c.h.disk(3);
        D.say('Saved ' + s.p);
      });
      D.zone(
        w,
        x0,
        y0,
        s.W * 2,
        s.H,
        (x, y, dn) => {
          const X = ((x - x0) / 2) | 0,
            Y = (y - y0) | 0;
          const L = dn || !s.l ? [X, Y] : s.l,
            n = Math.max(1, Math.abs(X - L[0]), Math.abs(Y - L[1]));
          for (let i = 0; i <= n; i++) {
            const a = L[0] + ((X - L[0]) * i) / n,
              b = L[1] + ((Y - L[1]) * i) / n,
              r = s.z >> 1;
            for (let q = -r; q <= r; q++)
              for (let p = -r; p <= r; p++) {
                const u = Math.round(a + p),
                  v = Math.round(b + q);
                if (u >= 0 && v >= 0 && u < s.W && v < s.H) s.a[v * s.W + u] = s.k;
              }
          }
          s.l = [X, Y];
        },
        true,
      );
    },
  },
  calc: {
    t: 'Calculator',
    w: 20,
    h: 14,
    init(s) {
      s.e = '';
      s.r = '';
    },
    draw(g, s, w, D) {
      g.rect(w.x + 8, w.y + 4, w.w - 16, 20, [20, 34, 24]);
      g.text(w.x + 12, w.y + 5, s.e.slice(-17).padStart(17), [90, 190, 110]);
      g.text(w.x + 12, w.y + 15, s.r.slice(0, 17).padStart(17), [140, 255, 150]);
      ['7 8 9 /', '4 5 6 *', '1 2 3 -', '0 . ^ +', 'C ( ) ='].forEach((r, j) =>
        r
          .split(' ')
          .forEach((b, i) =>
            D.btn(
              g,
              w,
              w.x + 10 + i * 36,
              w.y + 30 + j * 15,
              b,
              () => this.hit(s, b, D),
              false,
              30,
            ),
          ),
      );
    },
    hit(s, b, D) {
      if (b === 'C') {
        s.e = '';
        s.r = '';
      } else if (b === '=') {
        try {
          const q = new Basic(D.c);
          s.r = q.fmt(q.eval(s.e || '0'));
        } catch (e) {
          s.r = 'Error';
        }
      } else {
        if (s.r && s.r !== 'Error' && '+-*/^'.includes(b)) s.e = s.r;
        else if (s.r) s.e = '';
        s.r = '';
        s.e += b;
      }
    },
    text(s, q, D) {
      for (const c of q) this.hit(s, c === ',' ? '.' : c.toLowerCase() === 'c' ? 'C' : c, D);
    },
    key(s, k, D) {
      if (k === 'Enter') this.hit(s, '=', D);
      else if (k === 'Backspace') s.e = s.e.slice(0, -1);
      else return false;
      return true;
    },
  },
  clock: {
    t: 'Clock',
    w: 18,
    h: 13,
    draw(g, s, w) {
      const d = new Date(),
        cx = w.x + w.w / 2,
        cy = w.y + 42,
        ax = (g.w / 320) * 1.2 * (g.h / 200 > 1.1 ? 1 : 1),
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
      const H = (a, l, k, t) =>
        g.line(cx, cy, cx + Math.sin(a) * l * ax, cy - Math.cos(a) * l, k, t);
      const m = d.getMinutes() + d.getSeconds() / 60;
      H(((d.getHours() % 12) + m / 60) * 0.5236, 19, INK, 3);
      H(m * 0.10472, 29, INK, 2);
      H(d.getSeconds() * 0.10472, 31, [215, 40, 30], 1);
      g.text(cx - 40, w.y + w.h - 10, d.toTimeString().slice(0, 8).padStart(9), INK);
    },
  },
  mines: {
    t: 'Mines',
    w: 20,
    h: 15,
    init(s) {
      s.a = null;
      s.o = new Uint8Array(81);
      s.f = new Uint8Array(81);
      s.st = 0;
      s.fl = false;
    },
    draw(g, s, w, D) {
      const x0 = w.x + 8,
        y0 = w.y + 16,
        N = (i) => {
          const r = [],
            x = i % 9,
            y = (i / 9) | 0;
          for (let q = -1; q < 2; q++)
            for (let p = -1; p < 2; p++)
              if ((p || q) && x + p >= 0 && x + p < 9 && y + q >= 0 && y + q < 9)
                r.push((y + q) * 9 + x + p);
          return r;
        };
      const left = 10 - s.f.reduce((a, b) => a + b, 0);
      g.text(
        w.x + 8,
        w.y + 4,
        s.st === 2 ? 'Cleared!' : s.st === 1 ? 'Bang.' : String(left) + ' left',
        INK,
      );
      D.btn(g, w, w.x + w.w - 88, w.y + 2, 'Flag', () => (s.fl = !s.fl), s.fl);
      D.btn(g, w, w.x + w.w - 42, w.y + 2, 'New', () => this.init(s));
      const C = [
        ,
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
        if (s.o[i]) {
          g.rect(x, y, 16, 10, [205, 205, 200]);
          g.box(x, y, 16, 10, [170, 170, 168]);
          if (s.a[i]) g.text(x + 4, y + 1, '*', [200, 20, 20]);
          else {
            const n = N(i).filter((j) => s.a[j]).length;
            if (n) g.text(x + 4, y + 1, String(n), C[n]);
          }
        } else {
          g.rect(x, y, 16, 10, [150, 152, 160]);
          g.rect(x, y, 15, 1, [240, 240, 240]);
          g.rect(x, y, 1, 9, [240, 240, 240]);
          g.rect(x + 15, y, 1, 10, [70, 70, 75]);
          g.rect(x, y + 9, 16, 1, [70, 70, 75]);
          if (s.f[i]) g.text(x + 4, y + 1, '!', [210, 20, 20]);
        }
        D.zone(w, x, y, 16, 10, (a, b, dn, rt) => {
          if (s.st || s.o[i]) return;
          if (rt || s.fl) {
            s.f[i] ^= 1;
            return;
          }
          if (s.f[i]) return;
          if (!s.a) {
            s.a = new Uint8Array(81);
            let n = 10;
            const ok = new Set([i, ...N(i)]);
            while (n) {
              const j = (Math.random() * 81) | 0;
              if (!s.a[j] && !ok.has(j)) {
                s.a[j] = 1;
                n--;
              }
            }
          }
          if (s.a[i]) {
            s.a.forEach((m, j) => {
              if (m) s.o[j] = 1;
            });
            s.st = 1;
            D.c.h.tone(160, 0.5, 'noise');
            return;
          }
          const q = [i];
          while (q.length) {
            const j = q.pop();
            if (s.o[j] || s.f[j]) continue;
            s.o[j] = 1;
            const nb = N(j);
            if (!nb.some((z) => s.a[z])) q.push(...nb);
          }
          D.c.h.tone(700, 0.03);
          if (s.o.reduce((p, b) => p + b, 0) === 71) {
            s.st = 2;
            D.c.h.music('t200 l16 o5 c e g > c e c8', false);
          }
        });
      }
    },
  },
  music: {
    t: 'Music',
    w: 30,
    h: 14,
    draw(g, s, w, D) {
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
        g.text(w.x + 10, y, p.split('/').pop(), hv ? [255, 255, 255] : INK);
        D.zone(w, w.x + 6, y, w.w - 12, 9, () => D.play(p));
      });
      D.btn(g, w, w.x + 8, w.y + w.h - 14, 'Stop', () => D.c.h.music(null));
      if (pl.on) g.text(w.x + 64, w.y + w.h - 12, pl.on.title.slice(0, 21), [90, 90, 95]);
    },
  },
  tube: {
    t: 'Monitor',
    w: 36,
    h: 17,
    draw(g, s, w, D) {
      const H = D.c.h,
        n = Object.keys(H.presets()),
        cur = H.stats().preset,
        i = n.indexOf(cur);
      D.btn(g, w, w.x + 6, w.y + 3, '<', () =>
        D.later(() => H.preset(n[(i - 1 + n.length) % n.length])),
      );
      D.btn(g, w, w.x + 28, w.y + 3, '>', () => D.later(() => H.preset(n[(i + 1) % n.length])));
      g.text(w.x + 54, w.y + 5, cur.slice(0, 28), INK);
      [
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
      ].forEach((id, j) => {
        const m = META[id],
          y = w.y + 19 + j * 9,
          x = w.x + 124,
          W = w.w - 134,
          f = (H.get(id) - m.min) / (m.max - m.min);
        g.text(w.x + 6, y, m.label.slice(0, 14), INK);
        g.rect(x, y + 3, W, 2, [90, 90, 95]);
        g.rect(x + f * (W - 6), y, 6, 8, TITLE);
        D.zone(
          w,
          x - 4,
          y,
          W + 8,
          9,
          (X) =>
            H.set(id, m.min + Math.max(0, Math.min(1, (X - x - 3) / (W - 6))) * (m.max - m.min)),
          true,
        );
      });
      D.btn(g, w, w.x + 6, w.y + w.h - 14, 'Degauss', () => H.degauss());
      D.btn(g, w, w.x + 80, w.y + w.h - 14, 'Reset', () => D.later(() => H.preset(cur)));
      g.text(w.x + 140, w.y + w.h - 12, H.stats().load.padStart(16), [90, 90, 95]);
    },
  },
  about: {
    t: 'About',
    w: 32,
    h: 9,
    draw(g, s, w, D) {
      [
        'Orison Desk 3.0',
        '',
        `${g.w} x ${D.c.H} dots`,
        `${D.c.disk.all().length} files on disk A`,
        '',
        'Everything you see here is',
        'drawn by one moving beam.',
      ].forEach((l, i) => g.text(w.x + 10, w.y + 5 + i * 9, l, i ? [70, 70, 75] : INK));
    },
  },
};
