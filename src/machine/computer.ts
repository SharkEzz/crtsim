import { META } from '#/config/settings.ts';
import type { Settings } from '#/config/settings.ts';
import { PROGS } from '#/programs/effects.ts';
import { Basic, BErr } from './basic.ts';
import { Chat } from './chat.ts';
import { Disk, FULL } from './disk.ts';
import { Editor } from './editor.ts';
import { GL16, GL8 } from './font.ts';
import { ALIAS, HELP } from './help.ts';
import type { Host, Job, Program, Rgb } from './types.ts';
import { MODES, PAL } from './video.ts';

/* what MODE takes: columns, or lines */
const BY_LINES: Record<string, Settings['mode'] | undefined> = {
  40: 'cga40',
  80: 'cga80',
  240: 'tv40',
  400: 'hi80',
  480: 'vga',
};
const base = (p: string) => p.slice(p.lastIndexOf('/') + 1);

/* ───────────────────────── The computer ─────────────────────────
   Character cells plus an optional bitmap program, drawn into a small RGBA buffer.
   Only this buffer reaches the tube; everything after it is the monitor's doing. */

/* what waits to be printed: a character and its colour, a pause in ms, or something to run */
type Out = [char: string, fg?: number] | [ms: number] | [run: () => void];
interface Screen {
  cells: Uint16Array;
  at: Uint8Array;
  cx: number;
  cy: number;
}
export class Computer {
  h: Host;
  disk = new Disk();
  /* columns, rows, character height; the picture and its size in dots */
  c!: number;
  r!: number;
  ch!: number;
  W!: number;
  H!: number;
  px!: Uint8Array;
  /* characters, their colours (bit 6: inverse) and the cursor */
  cells!: Uint16Array;
  at!: Uint8Array;
  cx = 0;
  cy = 0;
  fg = 10;
  /* BASIC's bitmap under the text, and whether anything is drawn on it */
  gfx: Uint8Array | null = null;
  gu = false;
  /* redraw needed; the picture changed size */
  dirty = true;
  size = true;
  blink = 0;
  cur = false;
  /* output queue, its character budget and the pause under way */
  out: Out[] = [];
  bud = 0;
  hold = 0;
  /* prompt: reader, text, where it starts, line, position, history */
  rd: ((line: string) => void) | null = null;
  pstr = '';
  px0 = 0;
  py0 = 0;
  line = '';
  lp = 0;
  hist: string[] = [];
  hi = 0;
  state: 'boot' | 'cmd' = 'boot';
  t = 0;
  /* what is running: a full-screen program, or something at the prompt */
  prog: Program | null = null;
  back: Screen | null = null;
  job: Job | null = null;
  bas: Basic | null = null;
  batch: string[] = [];
  timers: { at: number; n: string }[] = [];
  ms = { x: 0, y: 0, b: 0 };
  /* keys typed while nobody was reading */
  keys = '';
  /* lines pasted together, waiting for their prompt */
  paste = '';
  /* keys that are down now, as the page sees them; letters in lower case */
  held = new Set<string>();
  constructor(h: Host) {
    this.h = h;
    this.setMode('cga80');
  }
  setMode(m: Settings['mode']): void {
    const M = MODES[m] || MODES.cga80,
      old = this.cells as Uint16Array | undefined /* none the first time */,
      oc = this.c,
      or = this.r,
      A = this.at,
      sv = this.prog?.cells ? this.back : null;
    this.c = M.c;
    this.r = M.r;
    this.ch = M.ch;
    this.W = M.c * 8;
    this.H = M.r * M.ch;
    this.px = new Uint8Array(this.W * this.H * 4);
    this.gfx = null;
    this.gu = false;
    this.cells = new Uint16Array(this.c * this.r).fill(32);
    this.at = new Uint8Array(this.c * this.r).fill(7);
    this.cx = 0;
    this.cy = 0;
    if (old) {
      const src = sv ? sv.cells : old,
        sa = sv ? sv.at : A;
      const len = (y: number) => {
        let n = oc;
        while (n && src[y * oc + n - 1] === 32) n--;
        return n;
      };
      let last = or - 1;
      while (last > 0 && !len(last)) last--;
      const end = this.rd && !sv ? this.py0 : last + 1;
      for (let y = 0; y < Math.min(end, last + 1); y++) {
        const n = len(y);
        for (let x = 0; x < n; x++) {
          if (n > this.c && src[y * oc + x] !== 32 && (!x || src[y * oc + x - 1] === 32)) {
            let e = x;
            while (e < n && src[y * oc + e] !== 32) e++;
            if (this.cx && this.cx + e - x > this.c) this.put('\n');
          }
          this.put(String.fromCharCode(src[y * oc + x]), sa[y * oc + x]);
        }
        this.put('\n');
      }
      if (this.rd) {
        for (const c of this.pstr) this.put(c, 11);
        this.px0 = this.cx;
        this.py0 = this.cy;
        this.redraw();
      }
    }
    if (sv) {
      this.back = { cells: this.cells, at: this.at, cx: this.cx, cy: this.cy };
      this.cells = new Uint16Array(this.c * this.r).fill(32);
      this.at = new Uint8Array(this.c * this.r).fill(7);
    }
    this.dirty = true;
    this.size = true;
    if (this.prog) this.prog.init?.(this, true);
  }
  cls(): void {
    this.cells.fill(32);
    this.at.fill(7);
    this.cx = this.cy = 0;
    if (this.gfx) {
      this.gfx.fill(0);
      this.gu = false;
    }
    this.dirty = true;
  }
  put(ch: string, fg = this.fg): void {
    if (ch === '\n') {
      this.cx = 0;
      this.cy++;
    } else {
      if (this.cx >= this.c) {
        this.cx = 0;
        this.cy++;
      }
      this.scroll();
      const i = this.cy * this.c + this.cx;
      this.cells[i] = ch.codePointAt(0)!;
      this.at[i] = fg;
      this.cx++;
    }
    this.scroll();
    this.dirty = true;
  }
  scroll(): void {
    while (this.cy >= this.r) {
      const c = this.c;
      this.cells.copyWithin(0, c);
      this.at.copyWithin(0, c);
      this.cells.fill(32, c * (this.r - 1));
      this.cy--;
      if (this.rd) this.py0--;
      if (this.gfx && this.gu) {
        this.gfx.copyWithin(0, this.W * this.ch);
        this.gfx.fill(0, this.W * (this.H - this.ch));
      }
    }
  }
  say(s = '', fg = this.fg): void {
    if (s.includes('\n')) {
      for (const l of s.split('\n')) this.say(l, fg);
      return;
    }
    const w = this.c - 1;
    while (s.length > w) {
      let k = s.lastIndexOf(' ', w);
      if (k < w / 3) k = w;
      for (const c of s.slice(0, k)) this.out.push([c, fg]);
      this.out.push(['\n', fg]);
      s = s.slice(k).trimStart();
    }
    for (const c of s) this.out.push([c, fg]);
    this.out.push(['\n', fg]);
  }
  part(s: string, fg?: number): void {
    for (const c of s) this.out.push([c, fg]);
  }
  err(s: string): void {
    this.say(s, 12);
    this.h.beep(330, 0.1);
  }
  wait(ms: number): void {
    this.out.push([ms]);
  }
  do(f: () => void): void {
    this.out.push([f]);
  }
  boot(fast = false): void {
    this.prog?.end?.();
    this.state = 'boot';
    this.prog = this.job = this.rd = null;
    this.batch = [];
    this.paste = '';
    this.bas = null;
    this.disk.cwd = '';
    this.cls();
    this.out = [];
    this.line = '';
    this.lp = 0;
    if (!fast) {
      this.wait(350);
      this.do(() => this.h.beep(1000, 0.12));
      this.say('ORISON-16  System ROM 3.00', 15);
      this.say('Copyright 1984 Orison Data Machines', 7);
      this.say();
      for (let k = 64; k <= 640; k += 64) {
        this.do(() => {
          this.cx = 0;
        });
        this.part(`Memory test ${String(k).padStart(3)}K`, 7);
        this.wait(70);
      }
      this.say(' OK', 10);
      this.say('Keyboard ........ OK', 7);
      this.wait(120);
      this.say(`Video ........... ${this.c} columns, ${this.H} lines`, 7);
      this.wait(180);
      this.part('Drive A: ........ ', 7);
      this.do(() => this.h.disk(5));
      this.wait(750);
      this.say('READY', 10);
      this.say();
    } else this.say('ORISON-16', 15);
    this.say('DESK opens the desktop. HELP lists everything.', 14);
    this.say();
    this.do(() => {
      this.state = 'cmd';
      const a = this.disk.get('AUTOEXEC.BAT');
      if (a && !/^\s*$/.test(a)) this.bat(a);
      this.idle();
    });
  }
  bat(t: string): void {
    this.batch.push(
      ...t
        .split('\n')
        .map((s) => s.trim())
        .filter((s) => s && !/^(rem\b|::)/i.test(s)),
    );
  }
  idle(): void {
    if (this.prog || this.job || this.rd || this.state !== 'cmd') return;
    if (this.batch.length) {
      const l = this.batch.shift()!;
      this.exec(l);
      this.do(() => this.idle());
      return;
    }
    const { bas } = this;
    if (bas) {
      this.ask(bas.quiet ? '' : 'Ok\n', (l) => {
        this.log(l);
        bas.line(l);
        this.do(() => this.idle());
      });
      return;
    }
    if (this.cx) this.put('\n');
    this.ask('A:\\' + this.disk.cwd.replace(/\//g, '\\') + '>', (l) => {
      this.log(l);
      if (l.trim()) this.exec(l.trim());
      this.do(() => this.idle());
    });
  }
  log(l: string): void {
    if (l.trim() && this.hist.at(-1) !== l) this.hist.push(l);
    this.hi = this.hist.length;
  }
  ask(p: string, cb: (line: string) => void): void {
    this.pstr = p;
    for (const c of p) this.put(c, 11);
    this.px0 = this.cx;
    this.py0 = this.cy;
    this.line = '';
    this.lp = 0;
    this.rd = cb;
    this.dirty = true;
  }
  redraw(): void {
    const need = () => this.py0 + Math.floor((this.px0 + this.line.length) / this.c);
    while (need() >= this.r) {
      this.cy = this.r;
      this.scroll();
    }
    for (let i = 0; i <= this.line.length + 1; i++) {
      const q = this.py0 * this.c + this.px0 + i;
      if (q < this.cells.length) {
        this.cells[q] = i < this.line.length ? this.line.charCodeAt(i) : 32;
        this.at[q] = 15;
      }
    }
    const q = this.px0 + this.lp;
    this.cy = this.py0 + Math.floor(q / this.c);
    this.cx = q % this.c;
    this.dirty = true;
    this.blink = 0;
  }
  setLine(n: string): void {
    for (let i = n.length; i < this.line.length; i++) {
      const q = this.py0 * this.c + this.px0 + i;
      if (q < this.cells.length) this.cells[q] = 32;
    }
    this.line = n;
    this.lp = n.length;
    this.redraw();
  }
  text(s: string): void {
    s = s
      .replace(/\r/g, '')
      .replace(/[’‘]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/…/g, '...')
      .replace(/[–—]/g, '-');
    if (this.prog) {
      if (this.prog.text) this.prog.text(s);
      else this.quit();
      return;
    }
    if (!this.rd || this.out.length) {
      this.keys = (this.keys + s).slice(-16);
      return;
    }
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === '\n') {
        this.enter();
        if (!this.rd) {
          this.keys = '';
          this.paste = s.slice(i + 1);
          break;
        }
        continue;
      }
      if (c.codePointAt(0)! < 32 || this.line.length > 240) continue;
      this.line = this.line.slice(0, this.lp) + c + this.line.slice(this.lp);
      this.lp++;
    }
    if (this.rd !== null) this.redraw();
  }
  key(k: string): void {
    if (this.prog) {
      if (this.prog.key && this.prog.key(k) !== false) return;
      if (k === 'Escape' || k === 'Enter' || k === 'Break') this.quit();
      return;
    }
    if (k === 'Break') return this.brk();
    if (!this.rd || this.out.length) {
      if (this.job?.key) this.job.key(k);
      else if (k === 'Escape') this.brk();
      return;
    }
    const L = this.line;
    if (k === 'Enter') return this.enter();
    if (k === 'Tab') return this.complete();
    if (k === 'Backspace') {
      if (this.lp) {
        this.line = L.slice(0, this.lp - 1) + L.slice(this.lp);
        this.lp--;
      } else return this.h.beep(800, 0.05);
    } else if (k === 'Delete') this.line = L.slice(0, this.lp) + L.slice(this.lp + 1);
    else if (k === 'ArrowLeft') this.lp = Math.max(0, this.lp - 1);
    else if (k === 'ArrowRight') this.lp = Math.min(L.length, this.lp + 1);
    else if (k === 'Home') this.lp = 0;
    else if (k === 'End') this.lp = L.length;
    else if (k === 'ArrowUp' || k === 'ArrowDown') {
      this.hi = Math.max(0, Math.min(this.hist.length, this.hi + (k === 'ArrowUp' ? -1 : 1)));
      return this.setLine(this.hist[this.hi] || '');
    } else if (k === 'Escape') return this.setLine('');
    this.redraw();
  }
  brk(): void {
    if (this.state === 'boot') return;
    this.batch = [];
    this.paste = '';
    this.out = [];
    this.hold = 0;
    const j = this.job,
      r = this.rd;
    this.job = this.rd = null;
    const w = j?.brk?.() || '';
    if (this.cx || r) this.put('\n');
    for (const c of 'Break' + w + '\n') this.put(c, 12);
    this.idle();
  }
  enter(): void {
    const l = this.line,
      cb = this.rd;
    this.lp = l.length;
    this.redraw();
    this.rd = null;
    this.put('\n');
    this.line = '';
    this.lp = 0;
    cb?.(l);
  }
  complete(): void {
    const w = this.line.slice(0, this.lp),
      m = w.match(/\S*$/)![0],
      first = !w.trim().includes(' ') && !/\s$/.test(w);
    let c: string[];
    if (first && !this.bas)
      c = [...Object.keys(HELP), 'help']
        .filter((k) => k.startsWith(m.toLowerCase()))
        .map((k) => k.toUpperCase());
    else {
      const i = Math.max(m.lastIndexOf('\\'), m.lastIndexOf('/')) + 1,
        d = m.slice(0, i);
      c = this.disk
        .list(d ? this.disk.path(d) : this.disk.cwd)
        .filter((e) => e.n.startsWith(m.slice(i).toUpperCase()))
        .map((e) => d + e.n + (e.dir ? '\\' : ''));
    }
    if (!c.length) return this.h.beep(800, 0.05);
    let p = c[0];
    for (const q of c) while (!q.startsWith(p)) p = p.slice(0, -1);
    if (c.length === 1 && !p.endsWith('\\')) p += ' ';
    if (p.length <= m.length && c.length > 1) return this.h.beep(1200, 0.03);
    this.line = w.slice(0, w.length - m.length) + p + this.line.slice(this.lp);
    this.lp = w.length - m.length + p.length;
    this.redraw();
  }
  run(p: Program): void {
    this.do(() => this.start(p));
  }
  start(p: Program): void {
    this.prog?.end?.();
    this.prog = p;
    this.paste = '';
    p.t0 = this.t;
    if (p.cells) {
      this.back = { cells: this.cells.slice(), at: this.at.slice(), cx: this.cx, cy: this.cy };
      this.cells.fill(32);
    }
    p.init?.(this, false);
    this.h.pointer(!!p.mouse);
  }
  quit(): void {
    const p = this.prog;
    if (!p) return;
    this.prog = null;
    p.end?.();
    if (p.cells && this.back?.cells.length === this.cells.length) {
      this.cells = this.back.cells;
      this.at = this.back.at;
      this.cx = this.back.cx;
      this.cy = this.back.cy;
    }
    this.px.fill(0);
    this.dirty = true;
    this.h.pointer(false);
    if (p.then) p.then();
    this.idle();
  }
  /* mouse in picture coordinates */
  mouse(x: number, y: number, b: number): void {
    this.ms = { x: x * this.W, y: y * this.H, b };
    if (this.prog?.mouse) this.prog.mouse(x * this.W, y * this.H, b);
  }
  /* runs a command; whatever goes wrong, the prompt must come back */
  exec(l: string): void {
    try {
      this.command(l);
    } catch (e) {
      if (!(e instanceof BErr)) console.error(e);
      this.err(e instanceof BErr ? e.m : 'Internal error');
    }
  }
  command(l: string): void {
    let [c0 = '', ...a] = l.split(/\s+/),
      c = c0.toLowerCase();
    const rest = l.slice(c0.length).trim(),
      H = this.h,
      D = this.disk;
    if (l[0] === '=') {
      c = 'calc';
      return this.calc(l.slice(1));
    }
    if (ALIAS[c]) c = ALIAS[c];
    if (/^cd(\.\.|\\|\/)/.test(c)) {
      a = [c.slice(2)];
      c = 'cd';
    }
    const need = (e: string[] = []) => {
      if (!a[0]) {
        this.err('Which file? DIR lists them.');
        return null;
      }
      const p = D.find(rest, e) || D.find(a[0], e);
      if (!p) this.err('File not found: ' + a[0]);
      return p;
    };
    switch (c) {
      case 'help':
        return this.help(a[0]);
      case 'dir': {
        let d = D.cwd,
          m: RegExp | null = null;
        if (a[0]) {
          if (/[*?]/.test(a[0]))
            m = new RegExp(
              '^' +
                a[0]
                  .toUpperCase()
                  .replace(/[\\^$.+|()[\]{}]/g, '\\$&')
                  .replace(/\*/g, '.*')
                  .replace(/\?/g, '.') +
                '$',
            );
          else {
            d = D.path(a[0]);
            if (!D.d.has(d) && d) return this.err('No such directory');
          }
        }
        H.disk(4);
        this.wait(450);
        const L = D.list(d).filter((e) => !m || m.test(e.n));
        this.say(' Directory of A:\\' + d.replace(/\//g, '\\'), 7);
        let t = 0;
        for (const e of L) {
          t += e.s || 0;
          const dt = e.m ? new Date(e.m) : null;
          this.say(
            ` ${e.n.padEnd(20)}${e.dir ? '   <DIR>' : String(e.s).padStart(8)}${this.c > 50 ? '  ' + (dt ? dt.toLocaleDateString('en-CA') + '  ' + dt.toTimeString().slice(0, 5) : e.dir ? '' : '1984-03-12  12:00') : ''}`,
            e.dir ? 11 : /BAS$/.test(e.n) ? 14 : /MUS$/.test(e.n) ? 13 : 10,
          );
        }
        return this.say(` ${L.filter((e) => !e.dir).length} files, ${t} bytes`, 7);
      }
      case 'tree':
        this.say('A:\\', 11);
        {
          let last = '';
          for (const p of D.all()) {
            const i = p.lastIndexOf('/'),
              d = p.slice(0, Math.max(0, i));
            if (d !== last) {
              this.say('├─' + d.replace(/\//g, '\\'), 11);
              last = d;
            }
            this.say((d ? '│   ' : '├─') + p.slice(i + 1), 7);
          }
        }
        return;
      case 'cd': {
        if (!a[0]) return this.say('A:\\' + D.cwd.replace(/\//g, '\\'));
        const p = D.path(a[0]);
        if (p && !D.d.has(p)) return this.err('No such directory');
        D.cwd = p;
        return;
      }
      case 'md':
        if (!a[0]) return this.err('MD and a name');
        D.mk(D.path(a[0]));
        D.keep();
        return;
      case 'rd': {
        const p = D.path(a[0] || '');
        if (!p || !D.d.has(p)) return this.err('No such directory');
        if (D.list(p).length) return this.err('Directory not empty');
        if (D.cwd === p) D.cwd = '';
        D.d.delete(p);
        D.keep();
        return;
      }
      case 'type': {
        const p = need(['.TXT', '.BAS', '.BAT', '.MUS']);
        if (!p) return;
        H.disk(6);
        this.wait(400);
        return D.get(p)!
          .split(/\r?\n/)
          .forEach((s) => this.say(s, this.fg));
      }
      case 'copy':
      case 'ren': {
        if (!a[1]) return this.err(c.toUpperCase() + ' and two names');
        const p = D.find(a[0]);
        if (!p) return this.err('File not found: ' + a[0]);
        let q = D.path(a[1]);
        /* into a directory, the root included, under the same name */
        if (!q) q = base(p);
        else if (D.d.has(q)) q += '/' + base(p);
        if (p === q) return this.err('Same name');
        H.disk(3);
        const ok = c === 'ren' ? D.move(p, q) : D.put(q, D.get(p)!);
        return ok ? this.say('Done.', 7) : this.err(FULL);
      }
      case 'del': {
        const p = D.path(a[0] || '');
        if (D.del(p)) {
          H.disk(2);
          return this.say('Deleted ' + p.replace(/\//g, '\\'), 7);
        }
        return this.err('File not found: ' + (a[0] || ''));
      }
      case 'edit': {
        const p = D.path(a[0] || 'NOTES.TXT');
        if (!p) return this.err('EDIT and a name');
        return this.run(new Editor(p));
      }
      case 'import':
        return H.pick('text');
      case 'export': {
        const p = need(['.TXT', '.BAS', '.MUS']);
        if (p) void H.save(base(p), D.get(p)!);
        return;
      }
      case 'calc':
        return this.calc(rest);
      case 'todo':
        return this.todo(a, rest);
      case 'cal': {
        const n = new Date(),
          m = +a[0] >= 1 && +a[0] <= 12 ? +a[0] - 1 : n.getMonth(),
          y = +a[1] || n.getFullYear(),
          d = new Date(y, m, 1),
          k = (d.getDay() + 6) % 7,
          N = new Date(y, m + 1, 0).getDate();
        this.say(
          d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }).padStart(20),
          15,
        );
        this.say(' Mo Tu We Th Fr Sa Su', 7);
        this.part('   '.repeat(k), 7);
        for (let i = 1; i <= N; i++) {
          const td = i === n.getDate() && m === n.getMonth() && y === n.getFullYear();
          this.part(String(i).padStart(3), td ? 14 : (k + i - 1) % 7 > 4 ? 12 : 10);
          if ((k + i) % 7 === 0 || i === N) this.out.push(['\n', 7]);
        }
        return;
      }
      case 'timer': {
        const m = parseFloat((a[0] || '').replace(',', '.'));
        if (!(m > 0))
          return this.timers.length
            ? this.timers.forEach((t) =>
                this.say(`${t.n}: ${Math.ceil((t.at - Date.now()) / 1000)} s left`),
              )
            : this.err('TIMER 10 tea, for ten minutes');
        this.timers.push({ at: Date.now() + m * 6e4, n: a.slice(1).join(' ') || 'Timer' });
        /* a hidden page gets no frames, so tick() is not enough */
        setTimeout(() => this.ring(), m * 6e4 + 20);
        return this.say(`Rings at ${new Date(Date.now() + m * 6e4).toTimeString().slice(0, 5)}.`);
      }
      case 'chat':
        return this.do(() => new Chat(this, a[0]));
      case 'basic':
        this.bas = new Basic(this);
        this.say('ORISON BASIC 3.0   BYE leaves', 15);
        this.say('Try LOAD "FERN" then RUN', 7);
        if (a[0]) this.bas.line('LOAD "' + a[0] + '"');
        return;
      case 'run': {
        const p = need(['.BAS', '.BAT']);
        if (!p) return;
        if (p.endsWith('.BAT')) return this.bat(D.get(p)!);
        if (!p.endsWith('.BAS')) return this.err('That is not a program.');
        const b = new Basic(this);
        b.load(D.get(p)!);
        return this.do(() => b.go());
      }
      case 'view':
        return H.pick('media');
      case 'cam':
        return void H.cam();
      case 'play': {
        if (!rest) {
          D.list('MUSIC').forEach((e) => this.say(' ' + e.n, 13));
          return this.say('PLAY and a name', 7);
        }
        const p = D.find(a[0], ['.MUS']);
        try {
          H.music(p ? D.get(p) : rest, !!p);
          if (p) this.say('Playing ' + base(p) + '. STOP ends it, SCOPE shows it.', 7);
        } catch (e) {
          this.err((e as Error).message);
        }
        return;
      }
      case 'stop':
        return H.music(null);
      case 'color': {
        const n = +a[0];
        if (n >= 1 && n <= 15) {
          this.fg = n;
          return this.say('Text colour ' + n);
        }
        for (let i = 1; i < 16; i++) this.part(' ' + i, i);
        return this.say();
      }
      case 'mode': {
        const m = BY_LINES[a[0]];
        return m ? this.do(() => H.set('mode', m)) : this.err('MODE 40, 80, 240, 400 or 480');
      }
      case 'preset': {
        const n = Object.keys(H.presets()),
          k = n.find((x) => rest && x.toLowerCase().includes(rest.toLowerCase()));
        if (k) {
          this.say('Loading ' + k);
          return this.do(() => H.preset(k));
        }
        n.forEach((x) => this.say(' ' + x));
        return this.say('PRESET and part of a name', 7);
      }
      case 'set': {
        const q = (a[0] || '').toLowerCase();
        if (!q) {
          return this.say(
            Object.values(META)
              .map((m) => m.id)
              .join('  '),
            7,
          );
        }
        const M = Object.values(META),
          m =
            M.find((m) => m.id.toLowerCase() === q) ||
            M.find((m) => m.label.toLowerCase().startsWith(q)) ||
            M.find((m) => m.label.toLowerCase().includes(q));
        if (!m) return this.err('No such setting. SET alone lists them.');
        if (a[1] === undefined) return this.say(`${m.label} = ${H.get(m.id)}`);
        return H.set(m.id, a[1])
          ? this.say(`${m.label} = ${H.get(m.id)}`)
          : this.err('Bad value for ' + m.label);
      }
      case 'sysinfo':
        return this.info();
      case 'degauss':
        return this.do(() => H.degauss());
      case 'burn':
        H.burn();
        return this.say('This screen is now burned in.');
      case 'beep':
        return this.do(() => H.beep(+a[0] >= 40 && +a[0] < 8000 ? +a[0] : 880, 0.25));
      case 'date':
        return this.say(
          new Date().toLocaleString('en-GB', { dateStyle: 'full', timeStyle: 'medium' }),
        );
      case 'echo':
        return this.say(rest);
      case 'cls':
        return this.do(() => this.cls());
      case 'pause':
        return this.wait(Math.min(20000, (+a[0] || 1) * 1000));
      case 'reboot':
        return this.do(() => {
          H.relay();
          this.boot();
        });
      case 'off':
        return this.do(() => H.power(false));
    }
    if (PROGS[c]) return this.run(PROGS[c]());
    const p = D.find(c0, ['.BAT', '.BAS', '.MUS']);
    if (p) {
      if (p.endsWith('.BAT') || p.endsWith('.BAS')) return this.exec('run ' + p.replace(/^/, '/'));
      if (p.endsWith('.MUS')) return this.exec('play /' + p);
      if (p.endsWith('.TXT')) return this.exec('type /' + p);
    }
    const g = Object.keys(HELP).find(
      (k) => k[0] === c[0] && (k.startsWith(c.slice(0, 3)) || c.startsWith(k.slice(0, 3))),
    );
    this.err(`Unknown command: ${c0}.${g ? ` Did you mean ${g.toUpperCase()}?` : ' Type HELP.'}`);
  }
  help(w?: string): void {
    w = w && (ALIAS[w.toLowerCase()] || w.toLowerCase());
    if (w && HELP[w]) {
      this.say(w.toUpperCase(), 15);
      return this.say(HELP[w][1], 7);
    }
    const g: Record<string, string[]> = {};
    for (const k in HELP) (g[HELP[k][0]] ??= []).push(k.toUpperCase());
    for (const k in g) {
      let x = 8;
      this.part(k.padEnd(8), 15);
      for (const n of g[k]) {
        if (x + n.length + 2 > this.c) {
          this.out.push(['\n', 7]);
          this.part(' '.repeat(8), 7);
          x = 8;
        }
        this.part(n + '  ', 11);
        x += n.length + 2;
      }
      this.out.push(['\n', 7]);
    }
    this.say('HELP and a word explains it, such as HELP DESK.', 14);
  }
  calc(e: string): void {
    if (!e.trim()) return this.err('CALC 2^10/3');
    try {
      const b = new Basic(this);
      this.say('= ' + b.fmt(b.eval(e)), 15);
    } catch (x) {
      this.err((x instanceof BErr && x.m) || 'Cannot work that out');
    }
  }
  todo(a: string[], rest: string): void {
    const D = this.disk,
      p = 'TODO.TXT',
      L = (D.get(p) || '').split('\n').filter((s) => /^\[.\] /.test(s));
    const c = (a[0] || '').toLowerCase();
    const n = +a[1] - 1;
    if (c === 'done' && L[n]) L[n] = '[x]' + L[n].slice(3);
    else if (c === 'clear')
      for (let i = L.length; i--;) {
        if (L[i][1] === 'x') L.splice(i, 1);
      }
    else if (rest) L.push('[ ] ' + rest);
    if (rest && !D.put(p, L.join('\n'))) this.err(FULL);
    if (!L.length) return this.say('Nothing to do.', 7);
    L.forEach((s, i) => this.say(`${String(i + 1).padStart(2)} ${s}`, s[1] === 'x' ? 8 : 10));
  }
  info(): void {
    const i = this.h.stats(),
      L = [
        '  ┌───────────┐  ',
        '  │ ╔═══════╗ │  ',
        '  │ ║ >_    ║ │  ',
        '  │ ║       ║ │  ',
        '  │ ╚═══════╝ │  ',
        '  │ ══   ○ ○ ■│  ',
        '  └───┬───┬───┘  ',
        '   ═══╧═══╧═══   ',
      ].map((s) => s.replace(/[○■]/g, 'o'));
    const R = [
      ['Machine', 'Orison-16'],
      ['Preset', i.preset + (i.edited ? ' (edited)' : '')],
      ['Tube', i.tube],
      ['Scan', i.scan],
      ['Display', i.display],
      ['Render', i.render],
      ['Beam load', i.load],
      [
        'Disk',
        `${this.disk.all().length} files, ${this.disk.all().reduce((n, p) => n + this.disk.get(p)!.length, 0)} bytes`,
      ],
    ];
    const side = this.c > 50;
    L.forEach((s, k) => {
      if (side) {
        this.part(s, 11);
        if (R[k]) {
          this.part(R[k][0].padEnd(11), 15);
          this.part(R[k][1].slice(0, this.c - 30), 7);
        }
        this.out.push(['\n', 7]);
      } else if (R[k]) {
        this.part(R[k][0].padEnd(11), 15);
        this.say(R[k][1].slice(0, this.c - 12), 7);
      }
    });
    for (let n = 1; n < 16; n++) this.part('██', n);
    this.say();
  }
  /* the timers that are due */
  ring(): void {
    for (let i = this.timers.length; i--;) {
      const t = this.timers[i];
      if (Date.now() >= t.at) {
        this.timers.splice(i, 1);
        void this.h.ring(t.n + ': time is up.');
      }
    }
  }
  /* true when the picture changed */
  tick(dt: number, baud: number): boolean {
    this.t += dt;
    this.blink += dt;
    this.ring();
    if (this.hold > 0) this.hold -= dt * 1000;
    else if (!this.prog) {
      this.bud = Math.min(600, this.bud + (dt * baud) / 10);
      /* a batch file that calls itself prints nothing: it must not hold the page */
      let runs = 0;
      while (this.out.length && this.bud >= 1) {
        const [o, fg] = this.out.shift() as [Out[0], number?];
        if (typeof o === 'number') {
          this.hold = o;
          break;
        }
        if (typeof o === 'function') {
          o();
          if (this.prog || ++runs >= 100) break;
          continue;
        }
        this.put(o, fg);
        this.bud -= 1;
      }
      if (!this.out.length) this.bud = Math.min(this.bud, 2);
    }
    if (this.paste && this.rd && !this.prog && !this.out.length) {
      const s = this.paste;
      this.paste = '';
      this.text(s);
    }
    if (this.job && !this.prog && !this.rd && !this.out.length) this.job.step(dt);
    const p = this.prog,
      cur =
        (!p || !!p.cells) &&
        this.blink % 0.53 < 0.3 &&
        (!!this.rd || !!p || this.state === 'boot' || !this.job);
    if (cur !== this.cur) {
      this.cur = cur;
      this.dirty = true;
    }
    if (p && !p.cells) {
      p.draw(this, this.t - p.t0!, dt);
      return true;
    }
    if (this.dirty) {
      if (p?.cells) p.draw(this);
      this.draw();
      this.dirty = false;
      return true;
    }
    return false;
  }
  draw(): void {
    const { c, r, ch, W, px, cells, at, gfx } = this,
      G = ch === 8 ? GL8 : GL16,
      g0 = this.gu;
    for (let y = 0; y < r; y++)
      for (let x = 0; x < c; x++) {
        const i = y * c + x,
          inv = at[i] & 64,
          g = G.get(cells[i]) || G.get(63)!,
          k = PAL[at[i] & 15];
        const cu = this.cur && x === Math.min(this.cx, c - 1) && y === this.cy;
        for (let j = 0; j < ch; j++) {
          let b = g[j],
            q = (y * ch + j) * W + x * 8,
            o = q * 4;
          if (inv) b = ~b & 255;
          if (cu && j >= ch * 0.75) b = 255;
          for (let n = 0; n < 8; n++, o += 4, q++) {
            const v = (b >> (7 - n)) & 1,
              h = !v && g0 && gfx?.[q] ? PAL[gfx[q]] : v ? k : PAL[0];
            px[o] = h[0];
            px[o + 1] = h[1];
            px[o + 2] = h[2];
            px[o + 3] = 255;
          }
        }
      }
  }
  /* bitmap helpers */
  dot(x: number, y: number, k: Rgb, b = 1): void {
    x |= 0;
    y |= 0;
    if (x < 0 || y < 0 || x >= this.W || y >= this.H) return;
    const o = (y * this.W + x) * 4;
    this.px[o] = Math.max(this.px[o], k[0] * b);
    this.px[o + 1] = Math.max(this.px[o + 1], k[1] * b);
    this.px[o + 2] = Math.max(this.px[o + 2], k[2] * b);
  }
  seg(x0: number, y0: number, x1: number, y1: number, k: Rgb, b = 1): void {
    const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1));
    if (n > 4000) return;
    for (let i = 0; i <= n; i++) this.dot(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, k, b);
  }
  /* 320x200 colour layer under the text, for BASIC */
  gset(x: number, y: number, k: number): void {
    x = Math.round(x);
    y = Math.round(y);
    if (!(x >= 0 && y >= 0 && x < 320 && y < 200)) return;
    if (!this.gfx) this.gfx = new Uint8Array(this.W * this.H);
    this.gu = true;
    const s = this.W / 320,
      x0 = x * s,
      y0 = Math.floor((y * this.H) / 200),
      y1 = Math.max(y0 + 1, Math.floor(((y + 1) * this.H) / 200));
    for (let j = y0; j < y1; j++) this.gfx.fill(k & 15, j * this.W + x0, j * this.W + x0 + s);
    this.dirty = true;
  }
}
