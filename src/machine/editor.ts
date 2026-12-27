import { Buf } from './buffer.ts';
import { askKey, askText, card, frame, put, row } from './cells.ts';
import type { Ask } from './cells.ts';
import { away } from './disk.ts';
import type { Computer } from './computer.ts';
import type { CellProgram } from './types.ts';

type Act = (e: Editor) => void;
/* the menu bar: for each line its name, its key and what it does */
const MENUS: [string, [label: string, key: string, f: Act][]][] = [
  [
    'File',
    [
      ['Save', '^S', (e) => e.save()],
      [
        'Save as...',
        '',
        (e) => e.prompt('Save as: ', e.p.replace(/\//g, '\\'), (v) => e.saveAs(v)),
      ],
      ['Revert', '', (e) => e.revert()],
      ['Exit', 'Esc', (e) => e.leave()],
    ],
  ],
  [
    'Edit',
    [
      ['Cut line', 'F8', (e) => e.cut(true)],
      ['Copy line', 'F6', (e) => e.cut(false)],
      ['Paste line', 'F9', (e) => e.paste()],
    ],
  ],
  [
    'Search',
    [
      ['Find...', 'F7', (e) => e.prompt('Find: ', e.what, (v) => e.find(v))],
      ['Find next', 'F3', (e) => e.find(e.what)],
      ['Go to line...', '', (e) => e.prompt('Line: ', '', (v) => e.goto(+v))],
    ],
  ],
  ['Help', [['Keys', 'F1', (e) => (e.help = true)]]],
];
const KEYS: Record<string, Act | undefined> = Object.fromEntries(
  MENUS.flatMap(([, items]) => items.filter(([, k]) => k[0] === 'F').map(([, k, f]) => [k, f])),
);
const CHANGES = ['Enter', 'Tab', 'Backspace', 'Delete'];
export class Editor implements CellProgram {
  readonly cells = true;
  readonly fkeys = true;
  p: string;
  /* only to read: nothing typed changes the file */
  ro: boolean;
  c!: Computer;
  b!: Buf;
  m = '';
  /* the last save failed */
  full = false;
  /* the open menu or -1, and the line picked in it */
  menu = -1;
  mi = 0;
  ask: Ask | null = null;
  help = false;
  /* the text last searched for, and the line last cut or copied */
  what = '';
  clip: string | null = null;
  then?: () => void;
  constructor(p: string, ro = false) {
    this.p = p;
    this.ro = ro;
  }
  init(c: Computer, again: boolean): void {
    this.c = c;
    c.dirty = true;
    if (again) {
      this.b.w = c.c - 1;
      return;
    }
    const t = c.disk.get(this.p);
    this.b = new Buf(t ?? '', c.c - 1);
    if (t === null) this.m = 'New file';
  }
  save(): void {
    if (this.ro) {
      this.m = 'Opened to read only';
      return;
    }
    this.full = this.b.mod = !this.c.disk.put(this.p, this.b.t);
    this.m = this.full ? 'Disk full' : 'Saved';
    this.c.h.disk(3);
    this.c.dirty = true;
  }
  saveAs(v: string): void {
    const D = this.c.disk;
    if (away(v)) {
      this.m = 'Only drive C: is available';
      return;
    }
    const p = D.path(v);
    if (!p || D.d.has(p)) this.m = 'Not a file name';
    else if (D.attr(p).includes('R')) this.m = 'Access denied';
    else {
      this.p = p;
      this.ro = false;
      this.save();
    }
  }
  revert(): void {
    this.b = new Buf(this.c.disk.get(this.p) ?? '', this.c.c - 1);
    this.m = 'As it is on the disk';
    this.c.h.disk(3);
  }
  keep(): void {
    if (this.b.mod) this.save();
  }
  /* saves, then leaves; a full disk gets one warning */
  leave(): void {
    const warned = this.full;
    if (this.b.mod) this.save();
    if (this.full && !warned) this.m = 'Disk full. Esc again leaves';
    else this.c.quit();
  }
  prompt(label: string, v: string, ok: (v: string) => void): void {
    this.ask = { label, v, ok };
  }
  cut(away: boolean): void {
    const b = this.b;
    if (away && this.ro) {
      this.c.h.beep(800, 0.05);
      return;
    }
    this.clip = b.l[b.y];
    this.m = away ? 'Line cut' : 'Line copied';
    if (!away) return;
    if (b.l.length > 1) b.l.splice(b.y, 1);
    else b.l[0] = '';
    b.y = Math.min(b.y, b.l.length - 1);
    b.x = 0;
    b.mod = true;
    b.rev++;
  }
  paste(): void {
    const b = this.b;
    if (this.clip === null || this.ro) {
      this.m = this.ro ? 'Opened to read only' : 'Nothing was cut or copied';
      return;
    }
    b.l.splice(b.y, 0, this.clip);
    b.x = 0;
    b.mod = true;
    b.rev++;
  }
  /* the next place the text is found after the cursor, going round at the end */
  find(v: string): void {
    const b = this.b,
      q = v.toLowerCase();
    if (!q) {
      this.m = 'Find what?';
      return;
    }
    this.what = v;
    for (let n = 0; n <= b.l.length; n++) {
      const y = (b.y + n) % b.l.length,
        i = b.l[y].toLowerCase().indexOf(q, n ? 0 : b.x + 1);
      if (i < 0) continue;
      b.y = y;
      b.x = i;
      return;
    }
    this.m = 'Not found: ' + v;
  }
  goto(n: number): void {
    const b = this.b;
    if (!(n >= 1)) {
      this.m = 'Which line?';
      return;
    }
    b.y = Math.min(b.l.length, Math.floor(n)) - 1;
    b.x = 0;
  }
  text(s: string): void {
    const c = this.c;
    c.dirty = true;
    c.blink = 0;
    if (this.help) this.help = false;
    else if (this.ask) askText(this.ask, s, () => (this.ask = null));
    else if (this.menu >= 0) {
      /* the first letter of a line picks it */
      const items = MENUS[this.menu][1],
        i = items.findIndex(([l]) => l[0].toLowerCase() === s.toLowerCase());
      if (i < 0) return;
      this.menu = -1;
      items[i][2](this);
    } else if (this.ro) c.h.beep(800, 0.05);
    else {
      this.b.ins(s);
      if (this.b.x === this.b.w - 7) c.h.beep(1200, 0.03);
      this.m = '';
    }
  }
  key(k: string): void {
    const c = this.c;
    c.dirty = true;
    c.blink = 0;
    if (this.help) {
      this.help = false;
      return;
    }
    if (k === 'Break') {
      c.quit();
      return;
    }
    if (this.ask) {
      askKey(this.ask, k, () => (this.ask = null));
      return;
    }
    if (this.menu >= 0) {
      const items = MENUS[this.menu][1],
        n = MENUS.length;
      if (k === 'Escape' || k === 'F10') this.menu = -1;
      else if (k === 'ArrowLeft' || k === 'ArrowRight') {
        this.menu = (this.menu + (k === 'ArrowLeft' ? n - 1 : 1)) % n;
        this.mi = 0;
      } else if (k === 'ArrowUp') this.mi = (this.mi + items.length - 1) % items.length;
      else if (k === 'ArrowDown') this.mi = (this.mi + 1) % items.length;
      else if (k === 'Enter') {
        this.menu = -1;
        items[this.mi][2](this);
      }
      return;
    }
    this.m = '';
    const f = KEYS[k];
    if (k === 'F10') {
      this.menu = 0;
      this.mi = 0;
    } else if (f) f(this);
    else if (k === 'Save') this.save();
    else if (k === 'Escape') this.leave();
    else if (this.ro && CHANGES.includes(k)) c.h.beep(800, 0.05);
    else this.b.key(k, c.r - 2);
  }
  draw(c: Computer): void {
    const b = this.b,
      w = c.c,
      h = c.r - 2,
      top = b.view(h),
      sx = Math.max(0, b.x - w + 1),
      ask = this.ask;
    c.cells.fill(32);
    row(c, 0, '', 0x70);
    const xs: number[] = [];
    let x = 1;
    MENUS.forEach(([n], i) => {
      xs.push(x);
      put(c, x, 0, ` ${n} `, this.menu === i ? 0x0f : 0x70);
      x += n.length + 2;
    });
    const name = `${this.p.replace(/\//g, '\\')}${b.mod ? ' *' : ''}${this.ro ? ' (read only)' : ''} `;
    put(c, Math.max(x + 1, w - name.length), 0, name, 0x70);
    for (let i = 0; i < h; i++) row(c, i + 1, (b.l[top + i] ?? '').slice(sx), c.fg);
    const words = b.words,
      left = ask
        ? ` ${ask.label}${ask.v}`
        : this.m
          ? ' ' + this.m
          : ` Line ${b.y + 1}, column ${b.x + 1}   ${words} words`,
      right = ask
        ? w > 50
          ? 'Enter does it  Esc cancels '
          : 'Enter, Esc '
        : w > 50
          ? 'F10 menu  Esc save and leave '
          : 'F10 menu ';
    row(c, c.r - 1, left.slice(0, w - right.length - 1).padEnd(w - right.length) + right, 0x70);
    c.cx = b.x - sx;
    c.cy = b.y - top + 1;
    if (ask) {
      c.cx = Math.min(w - right.length - 1, 1 + ask.label.length + ask.v.length);
      c.cy = c.r - 1;
    }
    if (this.menu >= 0) {
      const items = MENUS[this.menu][1],
        iw = Math.max(...items.map(([l, k]) => l.length + (k ? k.length + 2 : 0))) + 2,
        x0 = Math.min(xs[this.menu], w - iw - 2);
      frame(c, x0, 1, iw + 2, items.length + 2, 0x70);
      items.forEach(([l, k], i) =>
        put(
          c,
          x0 + 1,
          2 + i,
          (' ' + l).padEnd(iw - k.length - 1) + k + ' ',
          i === this.mi ? 0x0f : 0x70,
        ),
      );
      c.cx = x0 + 2;
      c.cy = 2 + this.mi;
    }
    if (this.help)
      card(
        c,
        [
          'F10      the menu bar',
          'Ctrl+S   save',
          'Esc      save and leave',
          'Ctrl+C   leave, nothing saved',
          'F7 F3    find, find the next',
          'F8 F6    cut, copy this line',
          'F9       paste it above',
          '',
          'Any key closes this.',
        ],
        0x70,
      );
  }
}
