import { DEF } from '#/config/settings.ts';
import type { Settings } from '#/config/settings.ts';
import { frame, put } from './cells.ts';
import { LINES } from './computer.ts';
import type { Computer } from './computer.ts';
import { DISPLAYS, DRIVE, MAKER } from './post.ts';
import { SYSTEM } from './disk.ts';
import type { CellProgram } from './types.ts';

/* ───────────────────────── The setup in the ROM ─────────────────────────
   DEL while the machine starts opens it, and nothing else does. It works without a system on the
   disk, which makes it the way back from one that no longer starts. Its screens are those of the
   AMI BIOS of 1992: pages of settings that count for nothing until they are written. */
interface Values {
  /* skip the memory test */
  fast: boolean;
  mode: Settings['mode'];
  baud: string;
  desk: boolean;
  bare: boolean;
  slow: boolean;
  line: number;
  /* which of the sets of colours */
  ink: number;
}
const MODES = Object.keys(DISPLAYS) as Settings['mode'][];
const BAUD = ['300', '1200', '2400', '9600', '38400'];
const step = <T>(L: readonly T[], now: T, d: number): T =>
  L[(Math.max(0, L.indexOf(now)) + d + L.length) % L.length];
const read = (c: Computer): Values => ({
  fast: !!c.h.get('fast'),
  mode: c.h.get('mode') as Settings['mode'],
  baud: String(c.h.get('baud')),
  desk: c.cmos.desk,
  bare: c.cmos.bare,
  slow: c.cmos.slow,
  line: c.cmos.line,
  ink: c.cmos.ink,
});
/* a function: this file and computer.ts need each other, and LINES may not be there yet */
const first = (): Omit<Values, 'ink'> => ({
  fast: DEF.fast,
  mode: DEF.mode,
  baud: String(DEF.baud),
  desk: false,
  bare: false,
  slow: false,
  line: LINES.at(-1)!,
});
function write(c: Computer, { fast, mode, baud, ...rest }: Values): void {
  Object.assign(c.cmos, rest);
  c.keep();
  for (const [id, v] of Object.entries({ fast, mode, baud }))
    if (String(c.h.get(id)) !== String(v)) c.h.set(id, v);
}

interface Field {
  label: string;
  value(v: Values): string;
  /* the keys that change it do nothing without */
  turn?(v: Values, d: number): void;
  hint: string;
}
const onOff = (b: boolean) => (b ? 'Enabled' : 'Disabled');
const two = (n: number) => String(n).padStart(2, '0');
const STANDARD: Field[] = [
  {
    label: 'Date (mn/date/year)',
    value: () => {
      const [d, m, n, y] = new Date().toDateString().split(' ');
      return `${d}, ${m} ${n} ${y}`;
    },
    hint: 'The clock chip is set by the computer that you are looking at.',
  },
  {
    label: 'Time (hour/min/sec)',
    value: () => {
      const d = new Date();
      return [d.getHours(), d.getMinutes(), d.getSeconds()].map(two).join(' : ');
    },
    hint: 'The clock chip is set by the computer that you are looking at.',
  },
  {
    label: 'Hard disk C: type',
    value: () => '47 = USER TYPE',
    hint: 'What it holds is kept by your browser, which has far less room than that.',
  },
  {
    label: 'Hard disk D: type',
    value: () => 'Not Installed',
    hint: 'There is only one hard disk.',
  },
  {
    label: 'Floppy drive A:',
    value: () => DRIVE.a,
    hint: 'There is no diskette in it.',
  },
  {
    label: 'Floppy drive B:',
    value: () => DRIVE.b,
    hint: 'There is no diskette in it.',
  },
  {
    label: 'Primary display',
    value: (v) => DISPLAYS[v.mode],
    turn: (v, d) => (v.mode = step(MODES, v.mode, d)),
    hint: 'Columns and rows of text, and how many lines the beam draws for them.',
  },
  { label: 'Keyboard', value: () => 'Installed', hint: 'You are using it.' },
];
const ADVANCED: Field[] = [
  {
    label: 'Memory Test at Power On',
    value: (v) => onOff(!v.fast),
    turn: (v) => (v.fast = !v.fast),
    hint: 'Disabled, the machine starts at once, but still leaves a second to press DEL.',
  },
  {
    label: 'System Boot Up CPU Speed',
    value: (v) => (v.slow ? 'Low, 6 MHz' : 'High, 12 MHz'),
    turn: (v) => (v.slow = !v.slow),
    hint: 'The TURBO button changes it at any time. This is where it begins.',
  },
  {
    label: 'System Boot Up Into',
    value: (v) => (v.desk ? 'Desktop' : 'Prompt'),
    turn: (v) => (v.desk = !v.desk),
    hint: 'What opens once the system has started: the desktop, or C:\\>.',
  },
  {
    /* the way out when what it launches never comes back */
    label: 'Run AUTOEXEC.BAT',
    value: (v) => onOff(!v.bare),
    turn: (v) => (v.bare = !v.bare),
    hint: 'Disable it when something it launches never comes back.',
  },
  {
    label: 'Text Speed',
    value: (v) => v.baud + ' baud',
    turn: (v, d) => (v.baud = step(BAUD, v.baud, d)),
    hint: 'How fast text appears at the prompt.',
  },
  {
    label: 'Modem Speed',
    value: (v) => (v.line > 9600 ? '56K' : v.line + ' baud'),
    turn: (v, d) => (v.line = step(LINES, v.line, d)),
    hint: 'What the line to the Web carries. 56K is ahead of its time.',
  },
];

interface Entry {
  label: string;
  hint: string;
  go(s: Setup): void;
}
const MENU: Entry[] = [
  {
    label: 'STANDARD CMOS SETUP',
    hint: 'Standard CMOS Setup for Changing Time, Date, Hard Disk Type, etc.',
    go: (s) => s.open(STANDARD),
  },
  {
    label: 'ADVANCED CMOS SETUP',
    hint: 'Advanced CMOS Setup for Configuring System Options',
    go: (s) => s.open(ADVANCED),
  },
  {
    label: 'AUTO CONFIGURATION WITH BIOS DEFAULTS',
    hint: 'Load BIOS Setup Default Values',
    go: (s) =>
      s.ask('Load BIOS Setup Default Values from ROM Table', () => {
        Object.assign(s.v, first());
        s.said = 'Default values loaded. They count once written to CMOS.';
      }),
  },
  {
    label: 'HARD DISK UTILITY',
    hint: 'Put Back the System Files of Hard Disk C:',
    go: (s) => {
      const { c } = s,
        gone = SYSTEM.some((p) => c.disk.get(p) === null);
      s.ask(`${gone ? 'System Files are MISSING. ' : ''}Put Them Back on Hard Disk C:`, () => {
        c.disk.restore();
        c.h.disk(8);
        s.said = 'Every file the machine came with is back. Yours were not touched.';
      });
    },
  },
  {
    label: 'WRITE TO CMOS AND EXIT',
    hint: 'Write the Current Settings to CMOS and Exit',
    go: (s) => s.save(),
  },
  {
    label: 'DO NOT WRITE TO CMOS AND EXIT',
    hint: 'Exit Without Writing the Settings to CMOS',
    go: (s) => s.leave(),
  },
];
/* attributes: lines and paper of the frame, title, the line under it and the letters of the keys;
   the middle, what is chosen in it, a value; the foot */
interface Ink {
  frame: number;
  title: number;
  sub: number;
  body: number;
  pick: number;
  value: number;
  foot: number;
}
const INKS: Ink[] = [
  { frame: 0x1b, title: 0x1f, sub: 0x17, body: 0x1e, pick: 0x71, value: 0x1f, foot: 0x3f },
  /* that of the pictures taken of one, with the key pressed a few times */
  { frame: 0x20, title: 0x2f, sub: 0x20, body: 0x5f, pick: 0x75, value: 0x5e, foot: 0x6f },
  { frame: 0x30, title: 0x3f, sub: 0x30, body: 0x17, pick: 0x4f, value: 0x1f, foot: 0x1e },
  { frame: 0x07, title: 0x0f, sub: 0x07, body: 0x07, pick: 0x70, value: 0x0f, foot: 0x0f },
];

export class Setup implements CellProgram {
  cells = true as const;
  fkeys = true;
  c!: Computer;
  /* the settings as they will be written, and as they were */
  v!: Values;
  old!: Values;
  /* the page that is open, and the line chosen in the menu and in the page */
  page: Field[] | null = null;
  i = 0;
  j = 0;
  /* a question, and what is done on yes; or what was just done */
  q: { s: string; yes(): void } | null = null;
  said = '';
  sec = 0;
  then?: () => void;
  init(c: Computer, again: boolean): void {
    this.c = c;
    if (!again) {
      this.v = read(c);
      this.old = { ...this.v };
    }
    /* its screens are 80 columns wide whatever the mode; load() goes back to it */
    if (c.c < 80) c.setMode('cga80');
    c.dirty = true;
  }
  /* the clock */
  tick(): void {
    const s = new Date().getSeconds();
    if (s !== this.sec && this.page === STANDARD) this.c.dirty = true;
    this.sec = s;
  }
  open(p: Field[]): void {
    this.page = p;
    this.j = 0;
  }
  ask(s: string, yes: () => void): void {
    this.q = { s, yes };
  }
  save(): void {
    this.ask('Write to CMOS and Exit', () => {
      write(this.c, this.v);
      this.c.quit();
    });
  }
  leave(): void {
    this.ask('Quit Without Saving', () => this.c.quit());
  }
  turn(d: number): void {
    const f = this.page?.[this.j];
    if (f?.turn) f.turn(this.v, d);
    else this.c.h.beep(800, 0.05);
  }
  key(k: string): void {
    const { c, page, q } = this;
    c.dirty = true;
    this.said = '';
    if (q) {
      /* the answer is no unless told otherwise */
      if (k === 'Escape' || k === 'Enter' || k === 'Break') this.q = null;
      return;
    }
    const n = (page ?? MENU).length,
      at = page ? 'j' : 'i';
    if (k === 'Escape' || k === 'Break') {
      if (page) this.page = null;
      else this.leave();
    } else if (k === 'ArrowUp') this[at] = (this[at] + n - 1) % n;
    else if (k === 'ArrowDown' || k === 'Tab') this[at] = (this[at] + 1) % n;
    else if (k === 'Home') this[at] = 0;
    else if (k === 'End') this[at] = n - 1;
    else if (k === 'F3') this.v.ink = (this.v.ink + 1) % INKS.length;
    else if (k === 'F10') this.save();
    else if (!page) {
      if (k === 'Enter') MENU[this.i].go(this);
      else c.h.beep(800, 0.05);
    } else if (k === 'F5' || k === 'F6')
      Object.assign(this.v, k === 'F5' ? this.old : first(), { ink: this.v.ink });
    else if (k === 'PageUp' || k === 'ArrowRight' || k === 'Enter') this.turn(1);
    else if (k === 'PageDown' || k === 'ArrowLeft') this.turn(-1);
    else c.h.beep(800, 0.05);
  }
  text(s: string): void {
    const { q } = this;
    if (q && /^y/i.test(s)) {
      this.q = null;
      q.yes();
      this.c.dirty = true;
    } else if (q && /^n/i.test(s)) this.key('Escape');
    else if (s === ' ' || s === '\n') this.key('Enter');
    else if (s === '+' || s === '-') this.key(s === '+' ? 'PageUp' : 'PageDown');
  }
  draw(c: Computer): void {
    const k = INKS[this.v.ink] ?? INKS[0],
      { page } = this,
      W = c.c,
      /* the line above the foot, and the last one */
      low = c.r - 7,
      end = c.r - 1,
      mid = (y: number, s: string, at: number) => put(c, (W - s.length) >> 1, y, s, at),
      fill = (y0: number, y1: number, at: number) => {
        for (let y = y0; y < y1; y++) put(c, 1, y, ' '.repeat(W - 2), at);
      },
      bar = '═'.repeat(W - 2);
    put(c, 0, 0, `╔${bar}╗`, k.frame);
    fill(1, 3, k.frame);
    put(c, 0, 3, `╠${bar}╣`, k.frame);
    fill(4, low, k.body);
    put(c, 1, low, '─'.repeat(W - 2), k.body);
    fill(low + 1, end, k.foot);
    for (let y = 1; y < end; y++)
      if (y !== 3) {
        put(c, 0, y, '║', k.frame);
        put(c, W - 1, y, '║', k.frame);
      }
    put(c, 0, end, `╚${bar}╝`, k.frame);
    mid(
      1,
      'ORISON BIOS SETUP PROGRAM - ' +
        (page === STANDARD
          ? 'STANDARD CMOS SETUP'
          : page
            ? 'ADVANCED CMOS SETUP'
            : 'BIOS SETUP UTILITIES'),
      k.title,
    );
    mid(2, `(C)1984 ${MAKER}, All Rights Reserved`, k.sub);
    /* the keys, in the bottom edge of the frame */
    const keys = [
        ['ESC', 'Exit'],
        ['↓→↑←', 'Sel'],
        ...(page ? [['PgUp/PgDn', 'Modify']] : []),
        /* there is not room for all of them */
        ...(page === ADVANCED
          ? [
              ['F5', 'Old Values'],
              ['F6', 'Defaults'],
            ]
          : [['F3', 'Color']]),
        ['F10', page === ADVANCED ? 'Save' : 'Save & Exit'],
      ],
      wide = keys.reduce((n, [a, b]) => n + a.length + b.length + 3, 0);
    let x = (W - wide) >> 1;
    put(c, x - 1, end, '╡' + ' '.repeat(wide) + '╞', k.frame);
    for (const [a, b] of keys) {
      put(c, x + 1, end, a, k.title);
      put(c, x + 1 + a.length, end, ':' + b, k.sub);
      x += a.length + b.length + 3;
    }
    if (page) this.fields(c, page, k, low);
    else {
      MENU.forEach((m, i) => mid(6 + i, ` ${m.label} `, i === this.i ? k.pick : k.body));
    }
    const foot = this.q
      ? `${this.q.s} (Y/N) ? N`
      : this.said || (page ? page[this.j].hint : MENU[this.i].hint);
    mid(low + 3, foot, k.foot);
    /* the cursor is on the answer, or out of the way */
    c.cx = this.q ? ((W + foot.length) >> 1) - 1 : W - 1;
    c.cy = this.q ? low + 3 : end;
  }
  fields(c: Computer, page: Field[], k: Ink, low: number): void {
    const w = page === STANDARD ? 20 : 26;
    page.forEach((f, i) => {
      const y = 5 + i + (page === STANDARD && i > 1 ? 1 : 0);
      put(c, 2, y, f.label.padEnd(w) + ':', k.body);
      put(c, 4 + w, y, f.value(this.v), i === this.j ? k.pick : k.value);
    });
    if (page !== STANDARD) return;
    const x = 48;
    put(c, x, 5, 'Base memory  : 640 KB', k.body);
    put(c, x, 6, 'Ext. memory  : 384 KB', k.body);
    put(c, 40, 7, 'Cyln  Head  WPcom  LZone  Sect  Size', k.body);
    put(c, 40, 8, ' 968    16      0    968    63  500 MB', k.value);
    /* this month, today marked */
    const now = new Date(),
      first = new Date(now.getFullYear(), now.getMonth(), 1),
      cy = low - 8;
    frame(c, x - 1, cy - 1, 30, 9, k.body);
    put(c, x, cy, 'Sun Mon Tue Wed Thu Fri Sat', k.body);
    for (let n = 0; n < 42; n++) {
      const d = new Date(first.getFullYear(), first.getMonth(), 1 - first.getDay() + n),
        here = d.getMonth() === now.getMonth();
      put(
        c,
        x + (n % 7) * 4,
        cy + 1 + ((n / 7) | 0),
        String(d.getDate()).padStart(3),
        !here ? k.body : d.getDate() === now.getDate() ? k.pick : k.value,
      );
    }
  }
}
