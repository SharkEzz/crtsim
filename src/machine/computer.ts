import { DRIVERS, date, known, runs } from './commands.ts';
import type { Basic } from './basic.ts';
import { BErr } from './basic.ts';
import { Disk, PIECE } from './disk.ts';
import { GL16, GL8 } from './font.ts';
import { light, post } from './post.ts';
import { Setup } from './setup.ts';
import { Shell } from './shell.ts';
import type { Host, Job, Program, Rgb, Stage } from './types.ts';
import type { Settings } from '#/config/settings.ts';
import { LINES, MODES, PAL } from './video.ts';

export { LINES };

/* ───────────────────────── The computer ─────────────────────────
   Character cells plus an optional bitmap program, drawn into a small RGBA buffer.
   Only this buffer reaches the tube; everything after it is the monitor's doing. */

/* what waits to be printed: a character and its colour, a pause in ms, or something to run */
type Out = [char: string, fg?: number] | [ms: number] | [run: () => void];
interface Screen {
  cells: Uint16Array;
  at: Uint16Array;
  cx: number;
  cy: number;
}
/* what a modem can do, in bits per second; one of them is ahead of its time */
export class Computer {
  h: Host;
  disk = new Disk();
  sh: Shell;
  /* columns, rows, character height; the picture and its size in dots */
  c!: number;
  r!: number;
  ch!: number;
  W!: number;
  H!: number;
  px!: Uint8Array;
  /* characters, their attributes (bits 0-3 the ink, 4-6 the paper, 7 blinking) and the cursor */
  cells!: Uint16Array;
  /* ink, paper, blinking as the PC has them; 0x100 more underlines */
  at!: Uint16Array;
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
  timers: { at: number; n: string }[] = [];
  ms = { x: 0, y: 0, b: 0 };
  /* keys typed while nobody was reading */
  keys = '';
  /* lines pasted together, waiting for their prompt */
  paste = '';
  /* what the clock chip remembers when the machine is off */
  cmos = { desk: false, bare: false, slow: false, line: 56000, phone: '', ink: 0 };
  /* the telephone line is up, since when, and what came through it */
  online = false;
  since = 0;
  bytes = 0;
  /* what is heard of the call under way, and until when the last page keeps coming */
  call: Stage | null = null;
  rx = 0;
  /* there is current, and whether the button that halves the speed is out */
  on = true;
  turbo = true;
  /* without it, one picture out of two goes by with nothing done */
  skip = false;
  /* until when each drive is at work, in machine time */
  busy = { a: 0, b: 0, c: 0 };
  /* the current has just come; and nothing is on the screen yet, for the video card has not
     started */
  fresh = true;
  dark = false;
  /* ESC: the memory is not counted to the end */
  bypass = false;
  /* the ROM is testing the machine: DEL opens its setup */
  post = false;
  /* the console driver is loaded: escape sequences move the cursor and set colours */
  ansi = false;
  esc = '';
  pen = { fg: 7, bg: 0, bold: false, blink: false, rev: false };
  sgr: number | null = null;
  saved: [x: number, y: number] = [0, 0];
  /* some cell blinks, and which half of the blink is showing */
  blinks = false;
  lit = true;
  /* keys that are down now, as the page sees them; letters in lower case */
  held = new Set<string>();
  constructor(h: Host) {
    this.h = h;
    this.sh = new Shell(this);
    try {
      const o = JSON.parse(localStorage.getItem('crt.cmos') ?? 'null') ?? {};
      this.cmos = {
        desk: !!o.desk,
        bare: !!o.bare,
        slow: !!o.slow,
        line: LINES.includes(o.line) ? o.line : 56000,
        phone: /^\d{10}$/.test(o.phone) ? o.phone : '',
        ink: Number.isInteger(o.ink) ? o.ink & 3 : 0,
      };
    } catch {}
    this.setMode('cga80');
    this.turbo = !this.cmos.slow;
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
    this.at = new Uint16Array(this.c * this.r).fill(7);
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
      const end = this.rd && !sv ? this.py0 : last + 1,
        wasAnsi = this.ansi;
      this.ansi = false;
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
      this.ansi = wasAnsi;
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
      this.at = new Uint16Array(this.c * this.r).fill(7);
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
  keep(): void {
    try {
      localStorage.setItem('crt.cmos', JSON.stringify(this.cmos));
    } catch {}
  }
  /* an escape sequence of the console driver: colours, cursor, erasing */
  csi(args: string, cmd: string): void {
    const n = args.split(';').map((s) => parseInt(s, 10)),
      n0 = Math.max(1, n[0] || 1),
      n1 = Math.max(1, n[1] || 1),
      g = this.pen,
      INK = [0, 4, 2, 6, 1, 5, 3, 7];
    switch (cmd) {
      case 'm':
        for (const v of args ? n : [0]) {
          if (!v) Object.assign(g, { fg: 7, bg: 0, bold: false, blink: false, rev: false });
          else if (v === 1) g.bold = true;
          else if (v === 5) g.blink = true;
          else if (v === 7) g.rev = true;
          else if (v >= 30 && v <= 37) g.fg = INK[v - 30];
          else if (v >= 40 && v <= 47) g.bg = INK[v - 40];
        }
        this.sgr =
          g.fg === 7 && !g.bg && !g.bold && !g.blink && !g.rev
            ? null
            : (g.blink ? 128 : 0) |
              ((g.rev ? g.fg : g.bg) << 4) |
              (g.rev ? g.bg : g.fg) |
              (g.bold ? 8 : 0);
        break;
      case 'H':
      case 'f':
        this.cy = Math.max(0, Math.min(this.r - 1, n0 - 1));
        this.cx = Math.max(0, Math.min(this.c - 1, n1 - 1));
        break;
      case 'A':
        this.cy = Math.max(0, this.cy - n0);
        break;
      case 'B':
        this.cy = Math.min(this.r - 1, this.cy + n0);
        break;
      case 'C':
        this.cx = Math.min(this.c - 1, this.cx + n0);
        break;
      case 'D':
        this.cx = Math.max(0, this.cx - n0);
        break;
      case 'J':
        if (n[0] === 2) this.cls();
        break;
      case 'K': {
        const a = this.cy * this.c + this.cx,
          b = (this.cy + 1) * this.c;
        this.cells.fill(32, a, b);
        this.at.fill(7, a, b);
        break;
      }
      case 's':
        this.saved = [this.cx, this.cy];
        break;
      case 'u':
        this.cx = Math.max(0, Math.min(this.c - 1, this.saved[0]));
        this.cy = Math.max(0, Math.min(this.r - 1, this.saved[1]));
    }
    this.dirty = true;
  }
  put(ch: string, fg = this.fg): void {
    if (this.ansi) {
      if (this.esc) {
        this.esc += ch;
        if (this.esc.length === 2 ? ch !== '[' : this.esc.length > 24) this.esc = '';
        else if (this.esc.length > 2 && /[A-Za-z]/.test(ch)) {
          this.csi(this.esc.slice(2, -1), ch);
          this.esc = '';
        }
        return;
      }
      if (ch === '\x1b') {
        this.esc = ch;
        return;
      }
      if (this.sgr !== null) fg = this.sgr;
    }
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
      this.at.fill(7, c * (this.r - 1));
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
    this.sh.code = 1;
    this.say(s, 12);
    this.h.beep(330, 0.1);
  }
  wait(ms: number): void {
    this.out.push([ms]);
  }
  do(f: () => void): void {
    this.out.push([f]);
  }
  /* the hard disk works for so many seconds, and what comes next waits for it */
  read(sec: number): void {
    this.do(() => {
      this.h.disk(sec / PIECE);
      this.out.unshift([Math.max(sec, this.reading) * 1000]);
    });
  }
  /* what comes next waits until the hard disk is quiet, whoever asked for it */
  settle(): void {
    this.do(() => {
      if (this.reading > 0) this.out.unshift([this.reading * 1000]);
    });
  }
  /* seconds of the machine until then */
  get reading(): number {
    return Math.max(0, this.busy.c - this.t);
  }
  /* everything that was running is gone, and the screen is empty */
  halt(): void {
    this.prog?.end?.();
    this.job?.end?.();
    this.h.phone(null);
    this.h.music(null);
    this.h.pointer(false);
    this.online = false;
    this.call = null;
    this.rx = 0;
    this.state = 'boot';
    this.prog = this.job = this.rd = null;
    this.sh.reset();
    this.paste = '';
    this.bas = null;
    this.disk.cwd = '';
    this.ansi = false;
    this.esc = '';
    this.sgr = null;
    this.pen = { fg: 7, bg: 0, bold: false, blink: false, rev: false };
    this.saved = [0, 0];
    this.hold = 0;
    this.keys = '';
    this.back = null;
    this.fg = 10;
    this.cls();
    this.out = [];
    this.line = '';
    this.lp = 0;
  }
  /* fast: nothing is tested. warm: Ctrl+Alt+Del, the memory is not counted again. */
  boot(fast = false, warm = false): void {
    this.halt();
    post(this, fast, warm);
  }
  /* reads the system from disk C, then CONFIG.SYS and AUTOEXEC.BAT */
  load(fast = false): void {
    const D = this.disk;
    this.post = false;
    /* the key may have been held down since before the start */
    if (this.held.has('Delete')) return this.setup();
    if (!fast) this.h.disk(9);
    const stuck = (a: string) => {
      this.say();
      this.say(a, 12);
      this.say('Replace and strike any key when ready', 7);
      this.say('(DEL runs SETUP, which can put the system files back.)', 8);
      this.choose('', (k) => (k === '\x7f' ? this.setup() : this.do(() => this.load(fast))), true);
    };
    if (D.get('ORISON.SYS') === null) return stuck('Non-system disk or disk error');
    if (D.get('COMMAND.COM') === null) return stuck('Bad or missing command interpreter');
    if (!fast) {
      this.wait(900);
      this.say('Starting ORISON DOS...', 7);
      this.say();
      this.wait(700);
    }
    for (const raw of (D.get('CONFIG.SYS') ?? '').split(/\r?\n/)) {
      const m = /^\s*(\w+)\s*=\s*(.+?)\s*$/.exec(raw);
      if (!m) {
        if (raw.trim()) this.say('Unrecognized command in CONFIG.SYS', 12);
        continue;
      }
      if (m[1].toUpperCase() !== 'DEVICE') continue;
      const t = D.get(D.path(m[2])),
        d = t === null ? null : runs(t);
      if (!d || !Object.hasOwn(DRIVERS, d)) {
        this.say('Bad or missing ' + m[2].toUpperCase(), 12);
        continue;
      }
      if (d === 'drv-ansi') this.ansi = true;
      if (!fast) {
        this.do(() => this.h.disk(2));
        this.wait(500);
        this.say(DRIVERS[d], 7);
      }
    }
    if (this.cmos.bare) this.say('AUTOEXEC.BAT skipped, as SETUP says', 8);
    if (!fast) {
      this.say();
      this.do(() => this.h.disk(2));
      this.wait(500);
    }
    this.settle();
    this.do(() => {
      this.state = 'cmd';
      if (this.cmos.desk) this.sh.frames.push({ lines: ['@DESK'], pc: 0, args: [] });
      if (!this.cmos.bare && D.get('AUTOEXEC.BAT') !== null)
        this.sh.batch('AUTOEXEC.BAT', [], true);
      this.idle();
    });
  }
  /* The setup of the ROM. Leaving it starts the machine again, in its own video mode. */
  setup(): void {
    const p = new Setup();
    p.then = () => {
      this.setMode(this.h.get('mode') as Settings['mode']);
      this.boot(false, true);
    };
    this.start(p);
  }
  idle(): void {
    if (this.prog || this.job || this.rd || this.state !== 'cmd') return;
    if (this.sh.step()) {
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
    this.ask(this.sh.prompt(), (l) => {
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
    if (!this.on) return;
    s = s
      .replace(/\r/g, '')
      .replace(/[’‘]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/…/g, '...')
      .replace(/[–—]/g, '-');
    if (!s) return;
    if (this.prog) {
      if (this.prog.text) this.prog.text(s);
      else this.quit();
      return;
    }
    if (!this.rd || this.out.length) {
      if (!this.rd && !this.out.length && this.job?.text) this.job.text(s);
      else this.keys = (this.keys + s).slice(-16);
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
    if (!this.on) return;
    /* Ctrl+Alt+Del */
    if (k === 'Reset') {
      this.h.relay();
      return this.boot(false, true);
    }
    if (this.prog) {
      if (this.prog.key && this.prog.key(k) !== false) return;
      if (k === 'Escape' || k === 'Enter' || k === 'Break') this.quit();
      return;
    }
    if (k === 'Break') return this.brk();
    if (!this.rd || this.out.length) {
      if (this.job?.key) this.job.key(k);
      else if (k === 'Escape' && this.post) this.bypass = true;
      else if (k === 'Escape') this.brk();
      else if (k === 'Delete' && this.post) {
        /* the rest of the tests can wait, but not the video card */
        this.post = false;
        this.out = [];
        if (!this.dark) this.hold = 0;
        this.do(() => light(this));
        this.say(this.cx ? '\n' : '');
        this.say('WAIT......', 15);
        this.wait(1200);
        this.do(() => this.setup());
      }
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
    this.sh.stop();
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
      c = known(this)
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
    const next = w.slice(0, w.length - m.length) + p + this.line.slice(this.lp);
    if (next.length > 240) return this.h.beep(800, 0.05);
    this.line = next;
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
      this.back ??= { cells: this.cells.slice(), at: this.at.slice(), cx: this.cx, cy: this.cy };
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
    if (p.cells) this.back = null;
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
  /* The switch of the computer; the monitor has its own. What was running is lost, but for what
     programs put aside when something takes their place. */
  turn(on: boolean): void {
    if (on === this.on) return;
    this.on = on;
    if (on) {
      this.fresh = true;
      return this.reset();
    }
    this.prog?.keep?.();
    this.halt();
    this.post = false;
    this.busy = { a: 0, b: 0, c: 0 };
  }
  /* the button of that name: as when the current comes back */
  reset(): void {
    if (!this.on) return;
    this.turbo = !this.cmos.slow;
    this.boot(!!this.h.get('fast'));
  }
  /* seconds of the machine in one of the clock on the wall */
  get pace(): number {
    return this.turbo ? 1 : 0.5;
  }
  /* a drive works for so long, in real seconds */
  work(d: 'a' | 'b' | 'c', sec: number): void {
    this.busy[d] = Math.max(this.busy[d], this.t + sec * this.pace);
  }
  /* The lights on the front of the computer: current, turbo, hard disk, drives A and B. */
  get leds(): boolean[] {
    const { on, turbo, t, busy } = this,
      n = Math.sin(Math.floor(t * 24) * 91.345) * 47453.5453;
    return [on, on && turbo, t < busy.c && n - Math.floor(n) < 0.7, t < busy.a, t < busy.b];
  }
  /* so many bytes came by telephone: they take the time that the line needs */
  received(n: number): void {
    this.bytes += n;
    this.rx = this.t + Math.min(8, Math.max(0.5, (n * 10) / this.cmos.line)) * this.pace;
  }
  /* The lights of the modem, for its window and for the box beside the monitor: ready, off the
     hook, carrier, data coming in, high speed. */
  get lamps(): boolean[] {
    const { online, call, t } = this,
      data = online ? t < this.rx : !!call && !/^(dial|ring|busy)$/.test(call),
      /* data has no rhythm */
      n = Math.sin(Math.floor(t * 12) * 78.233) * 43758.5453;
    return [
      true,
      online || !!call,
      online,
      data && n - Math.floor(n) < 0.6,
      online && this.cmos.line > 9600,
    ];
  }
  /* runs a command; whatever goes wrong, the prompt must come back */
  exec(l: string): void {
    try {
      this.sh.exec(l);
    } catch (e) {
      if (!(e instanceof BErr)) console.error(e);
      this.err(e instanceof BErr ? e.m : 'Internal error');
    }
  }
  help(w?: string): void {
    this.sh.help(w);
  }
  /* Waits for one key among these, in capitals; any key when none is given. Enter is a new
     line, Esc is \x1b, Del is \x7f. */
  choose(keys: string, cb: (k: string) => void, quiet = false): void {
    this.do(() => {
      this.keys = '';
      const take = (k: string) => {
        if (keys && (!k || !keys.includes(k))) return this.h.beep(800, 0.05);
        this.job = null;
        if (!quiet) {
          if (k > ' ' && k !== '\x1b') this.put(k, 15);
          this.put('\n');
        }
        cb(k);
        this.do(() => this.idle());
      };
      this.job = {
        step() {},
        text: (s) => {
          if (s) take(s[0] === '\n' ? '\n' : s[0].toUpperCase());
        },
        key: (k) =>
          take(
            k === 'Enter'
              ? '\n'
              : k === 'Escape'
                ? '\x1b'
                : k === 'Delete'
                  ? '\x7f'
                  : keys
                    ? ''
                    : ' ',
          ),
      };
    });
  }
  /* empties the line the cursor is on */
  wipe(): void {
    const a = this.cy * this.c,
      b = (this.cy + 1) * this.c;
    this.cells.fill(32, a, b);
    this.at.fill(7, a, b);
    this.cx = 0;
    this.dirty = true;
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
    if (!this.on) {
      if (!this.dirty) return false;
      this.px.fill(0);
      this.dirty = false;
      return true;
    }
    /* half the speed, for all it does and however it does it; the cursor belongs to the video
       card, and timers to the clock chip */
    if (!this.turbo && (this.skip = !this.skip)) {
      this.blink += dt;
      this.ring();
      return false;
    }
    this.t += dt;
    this.blink += dt;
    this.ring();
    if (this.hold > 0) this.hold -= dt * 1000;
    else if (!this.prog) {
      this.bud = Math.min(600, this.bud + (dt * baud) / 10);
      /* a batch file that calls itself prints nothing: it must not hold the page */
      let runs = 0,
        i = 0;
      while (i < this.out.length && this.bud >= 1) {
        const [o, fg] = this.out[i++] as [Out[0], number?];
        if (typeof o === 'number') {
          this.hold = o;
          break;
        }
        if (typeof o === 'function') {
          this.out.splice(0, i);
          i = 0;
          o();
          if (this.prog || ++runs >= 100) break;
          continue;
        }
        this.put(o, fg);
        this.bud -= 1;
      }
      if (i) this.out.splice(0, i);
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
        !this.dark &&
        (!p || !!p.cells) &&
        this.blink % 0.53 < 0.3 &&
        (!!this.rd || !!p || this.state === 'boot' || !this.job || !!this.job.text);
    if (cur !== this.cur) {
      this.cur = cur;
      this.dirty = true;
    }
    const lit = this.blink % 0.64 < 0.32;
    if (this.blinks && lit !== this.lit) this.dirty = true;
    this.lit = lit;
    p?.tick?.(dt);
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
      g0 = !this.prog && this.gu,
      under = ch === 8 ? 7 : 14;
    let blinks = false;
    for (let y = 0; y < r; y++)
      for (let x = 0; x < c; x++) {
        const i = y * c + x,
          hid = at[i] & 128 && !this.lit,
          g = G.get(cells[i]) || G.get(63)!,
          k = PAL[at[i] & 15],
          bg = PAL[(at[i] >> 4) & 7];
        if (at[i] & 128) blinks = true;
        const cu = this.cur && x === Math.min(this.cx, c - 1) && y === this.cy;
        for (let j = 0; j < ch; j++) {
          let b = g[j],
            q = (y * ch + j) * W + x * 8,
            o = q * 4;
          if (hid) b = 0;
          if (at[i] & 256 && j === under) b = 255;
          if (cu && j >= ch * 0.75) b = 255;
          for (let n = 0; n < 8; n++, o += 4, q++) {
            const v = (b >> (7 - n)) & 1,
              h = !v && g0 && gfx?.[q] ? PAL[gfx[q]] : v ? k : bg;
            px[o] = h[0];
            px[o + 1] = h[1];
            px[o + 2] = h[2];
            px[o + 3] = 255;
          }
        }
      }
    this.blinks = blinks;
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
