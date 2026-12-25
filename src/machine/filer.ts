import { askKey, askText, card, put, row } from './cells.ts';
import type { Ask } from './cells.ts';
import type { Computer } from './computer.ts';
import { FULL } from './disk.ts';
import type { Entry } from './disk.ts';
import { Editor } from './editor.ts';
import type { CellProgram } from './types.ts';

/* ───────────────────────── FILER ─────────────────────────
   Two directories side by side: what is picked on one side is copied or moved to the other. */
interface Pane {
  /* directory, line picked, first line in sight */
  d: string;
  i: number;
  o: number;
}
const RUNS = /\.(BAS|BAT|COM|EXE)$/;
const win = (p: string) => 'A:\\' + p.replace(/\//g, '\\');
const join = (d: string, n: string) => (d ? d + '/' + n : n);
export class Filer implements CellProgram {
  readonly cells = true;
  readonly fkeys = true;
  c!: Computer;
  P: [Pane, Pane] = [
    { d: '', i: 0, o: 0 },
    { d: '', i: 0, o: 0 },
  ];
  /* the side that has the keys */
  a = 0;
  msg = '';
  ask: Ask | null = null;
  /* a question that Y or Enter answers */
  sure: { label: string; ok(): void } | null = null;
  help = false;
  /* lines of a side, as last drawn */
  rows = 10;
  /* the screen to give back at the end: the editor, opened from here, takes its place meanwhile */
  home: Computer['back'] = null;
  ready = false;
  then?: () => void;
  init(c: Computer, again: boolean): void {
    this.c = c;
    c.dirty = true;
    if (again || this.ready) return;
    this.ready = true;
    this.home = c.back;
    this.P[0].d = this.P[1].d = c.disk.cwd;
    c.h.disk(3);
  }
  end(): void {
    this.c.back = this.home;
  }
  get pane(): Pane {
    return this.P[this.a];
  }
  list(p: Pane): Entry[] {
    const D = this.c.disk;
    /* a directory removed from under a side: back to one that exists */
    while (p.d && !D.d.has(p.d)) p.d = p.d.slice(0, Math.max(0, p.d.lastIndexOf('/')));
    const up: Entry = { n: '..', p: p.d.split('/').slice(0, -1).join('/'), dir: true };
    return [...(p.d ? [up] : []), ...D.list(p.d)];
  }
  cur(): Entry | undefined {
    return this.list(this.pane)[this.pane.i];
  }
  say(s: string): void {
    this.msg = s;
    this.c.h.beep(800, 0.05);
  }
  enter(): void {
    const p = this.pane,
      e = this.cur();
    if (!e) return;
    if (!e.dir) {
      if (RUNS.test(e.p)) this.run(e.p);
      else this.edit(e.p, false);
      return;
    }
    const from = p.d;
    p.d = e.p;
    p.o = 0;
    /* going up lands on the directory just left */
    p.i =
      e.n === '..'
        ? Math.max(
            0,
            this.list(p).findIndex((x) => x.p === from),
          )
        : 0;
    this.c.h.disk(1);
  }
  edit(p: string, ro: boolean): void {
    const c = this.c,
      e = new Editor(p, ro || c.disk.attr(p).includes('R'));
    e.then = () => c.start(this);
    c.prog = null;
    c.start(e);
  }
  /* leaves, and types the name of the program at the prompt */
  run(p: string): void {
    const c = this.c,
      cmd = '\\' + p.replace(/\//g, '\\');
    c.quit();
    c.line = '';
    c.do(() => {
      c.rd = null;
      c.say(cmd);
      c.exec(cmd);
      c.do(() => c.idle());
    });
  }
  copy(): void {
    const c = this.c,
      D = c.disk,
      e = this.cur();
    if (!e || e.dir) return this.say('Pick a file to copy');
    const to = join(this.P[1 - this.a].d, e.n);
    if (to === e.p) return this.say('Both sides show the same directory');
    const go = () => {
      c.h.disk(4);
      this.msg = D.put(to, D.get(e.p)!) ? 'Copied to ' + win(to) : FULL;
    };
    if (D.get(to) === null) go();
    else if (D.attr(to).includes('R')) this.say('Access denied: ' + e.n);
    else this.sure = { label: `Replace ${e.n} on the other side?`, ok: go };
  }
  move(): void {
    const c = this.c,
      D = c.disk,
      e = this.cur(),
      here = this.pane.d;
    if (!e || e.dir) return this.say('Pick a file to move or rename');
    if (D.attr(e.p).includes('R')) return this.say('Access denied: ' + e.n);
    this.ask = {
      label: 'Move or rename to: ',
      v: '\\' + join(this.P[1 - this.a].d, e.n).replace(/\//g, '\\'),
      ok: (v) => {
        /* a bare name stays on this side */
        let q = D.path(/^(a:)?\\/i.test(v) ? v : '\\' + join(here, v));
        if (!q) return this.say('Not a file name');
        if (D.d.has(q)) q = join(q, e.n);
        if (q === e.p) return this.say('Same name');
        if (D.get(q) !== null) return this.say('Duplicate file name');
        c.h.disk(3);
        this.msg = D.move(e.p, q) ? 'Now ' + win(q) : FULL;
      },
    };
  }
  mkdir(): void {
    const D = this.c.disk,
      here = this.pane.d;
    this.ask = {
      label: 'New directory: ',
      v: '',
      ok: (v) => {
        const p = v && D.path('\\' + join(here, v));
        if (!p || D.d.has(p) || D.get(p) !== null) return this.say('Unable to create directory');
        D.mk(p);
        D.keep();
        this.c.h.disk(2);
      },
    };
  }
  del(): void {
    const c = this.c,
      D = c.disk,
      e = this.cur();
    if (!e || e.n === '..') return this.say('Pick a file to delete');
    if (!e.dir) {
      if (D.attr(e.p).includes('R')) return this.say('Access denied: ' + e.n);
      this.sure = {
        label: `Delete ${e.n}?`,
        ok: () => {
          D.del(e.p);
          c.h.disk(2);
        },
      };
    } else if (D.list(e.p).length) this.say('Directory not empty');
    else
      this.sure = {
        label: `Remove the directory ${e.n}?`,
        ok: () => {
          if (D.cwd === e.p) D.cwd = '';
          D.d.delete(e.p);
          D.keep();
          c.h.disk(2);
        },
      };
  }
  text(s: string): void {
    const c = this.c;
    c.dirty = true;
    if (this.help) this.help = false;
    else if (this.sure) {
      const q = this.sure;
      if (!/^[yn\n]$/i.test(s)) return;
      this.sure = null;
      if (!/n/i.test(s)) q.ok();
    } else if (this.ask) askText(this.ask, s, () => (this.ask = null));
    else if (s.length === 1 && s > ' ') {
      /* the next name that starts with this letter */
      const p = this.pane,
        L = this.list(p),
        k = s.toUpperCase();
      for (let n = 1; n <= L.length; n++) {
        const i = (p.i + n) % L.length;
        if (L[i].n[0] !== k) continue;
        p.i = i;
        break;
      }
    }
  }
  key(k: string): void {
    const c = this.c,
      p = this.pane;
    c.dirty = true;
    if (this.help) {
      this.help = false;
      return;
    }
    if (k === 'Break') {
      c.quit();
      return;
    }
    if (this.sure) {
      const q = this.sure;
      if (k !== 'Enter' && k !== 'Escape') return;
      this.sure = null;
      if (k === 'Enter') q.ok();
      return;
    }
    if (this.ask) {
      askKey(this.ask, k, () => (this.ask = null));
      return;
    }
    this.msg = '';
    const e = this.cur();
    switch (k) {
      case 'Tab':
        this.a = 1 - this.a;
        break;
      case 'ArrowLeft':
        this.a = 0;
        break;
      case 'ArrowRight':
        this.a = 1;
        break;
      case 'ArrowUp':
        p.i--;
        break;
      case 'ArrowDown':
        p.i++;
        break;
      case 'PageUp':
        p.i -= this.rows - 1;
        break;
      case 'PageDown':
        p.i += this.rows - 1;
        break;
      case 'Home':
        p.i = 0;
        break;
      case 'End':
        p.i = 1e9;
        break;
      case 'Enter':
        this.enter();
        break;
      case 'Backspace':
        if (p.d) {
          p.i = 0;
          this.enter();
        }
        break;
      case 'F1':
        this.help = true;
        break;
      case 'F3':
      case 'F4':
        if (e && !e.dir) this.edit(e.p, k === 'F3');
        else this.say('Pick a file');
        break;
      case 'F5':
        this.copy();
        break;
      case 'F6':
        this.move();
        break;
      case 'F7':
        this.mkdir();
        break;
      case 'F8':
      case 'Delete':
        this.del();
        break;
      case 'F10':
      case 'Escape':
        c.quit();
        break;
    }
  }
  draw(c: Computer): void {
    const D = c.disk,
      w = c.c,
      r = c.r,
      pw = w >> 1,
      h = r - 5,
      wide = w > 50;
    this.rows = h;
    for (let y = 0; y < r; y++) row(c, y, '', 0x17);
    const free = `${D.room()} bytes free `;
    row(c, 0, ' ORISON Filer'.padEnd(w - free.length) + free, 0x30);
    this.P.forEach((p, k) => {
      const L = this.list(p),
        x0 = k * pw,
        on = k === this.a,
        inner = pw - 2;
      p.i = Math.max(0, Math.min(L.length - 1, p.i));
      p.o = Math.max(0, Math.min(p.o, p.i), p.i - h + 1);
      put(c, x0, 1, '┌' + '─'.repeat(inner) + '┐', 0x1b);
      const t = ` ${win(p.d).slice(-(inner - 4))} `;
      put(c, x0 + ((pw - t.length) >> 1), 1, t, on ? 0x30 : 0x1b);
      for (let j = 0; j < h; j++) {
        const e = L[p.o + j] as Entry | undefined,
          y = 2 + j;
        put(c, x0, y, '│', 0x1b);
        put(c, x0 + pw - 1, y, '│', 0x1b);
        if (!e) continue;
        const size = e.dir ? (e.n === '..' ? 'UP' : 'DIR') : String(e.s),
          s = (' ' + e.n).slice(0, inner - 7).padEnd(inner - 7) + size.padStart(6) + ' ',
          at =
            on && p.o + j === p.i
              ? 0x30
              : e.dir
                ? 0x1f
                : RUNS.test(e.n)
                  ? 0x1a
                  : /[HS]/.test(D.attr(e.p))
                    ? 0x13
                    : 0x1b;
        put(c, x0 + 1, y, s, at);
      }
      put(c, x0, r - 3, '└' + '─'.repeat(inner) + '┘', 0x1b);
      const n = L.filter((e) => !e.dir).length,
        f = ` ${n} file${n === 1 ? '' : 's'} `;
      put(c, x0 + pw - f.length - 2, r - 3, f, 0x1b);
    });
    const e = this.cur(),
      ask = this.ask,
      line = this.sure
        ? ` ${this.sure.label} (Y/N)`
        : ask
          ? ` ${ask.label}${ask.v}`
          : this.msg
            ? ' ' + this.msg
            : ' ' + (e && e.n !== '..' ? win(e.p) : win(this.pane.d));
    row(c, r - 2, line, this.sure || ask ? 0x0e : 0x07);
    row(c, r - 1, '', 0x30);
    let x = 0;
    for (const [n, long, short] of [
      ['1', 'Help', ''],
      ['3', 'View', 'View'],
      ['4', 'Edit', 'Edit'],
      ['5', 'Copy', 'Copy'],
      ['6', 'Move', 'Move'],
      ['7', 'MkDir', 'Dir'],
      ['8', 'Delete', 'Del'],
      ['10', 'Quit', 'Quit'],
    ]) {
      const s = wide ? long.padEnd(7) : short;
      if (!s) continue;
      put(c, x, r - 1, n, 0x07);
      put(c, x + n.length, r - 1, s, 0x30);
      x += n.length + s.length + (wide ? 0 : 1);
    }
    /* the cursor: at the end of what is typed, or out of the way */
    c.cx = ask ? Math.min(w - 1, line.length) : w - 1;
    c.cy = ask ? r - 2 : r - 1;
    if (this.help)
      card(
        c,
        [
          'Tab      the other side',
          'Enter    open, run or go in',
          'F3 F4    view, edit',
          'F5 F6    copy, move across',
          'F7 F8    new directory, delete',
          'A letter the next name in it',
          'Esc      leave',
          '',
          'Any key closes this.',
        ],
        0x70,
      );
  }
}
