import type { Settings } from '#/config/settings.ts';
import { LINES } from './computer.ts';
import type { Computer } from './computer.ts';
import { SYSTEM } from './disk.ts';
import type { CellProgram } from './types.ts';

/* ───────────────────────── SETUP ─────────────────────────
   The configuration screen in the ROM: DEL while the machine starts, or SETUP at the prompt.
   It works without a disk, which makes it the way back from a disk that no longer starts. */
const MODES: [Settings['mode'], string][] = [
  ['cga80', '80 columns, 200 lines'],
  ['cga40', '40 columns, 200 lines'],
  ['tv40', '40 columns, 240 lines'],
  ['hi80', '80 columns, 400 lines'],
  ['vga', '80 columns, 480 lines'],
];
const BAUD = ['300', '1200', '2400', '9600', '38400'];
const step = <T>(L: readonly T[], now: T, d: number): T =>
  L[(Math.max(0, L.indexOf(now)) + d + L.length) % L.length];
interface Item {
  label: string;
  value(c: Computer): string;
  /* left and right change it; Enter does it */
  turn?(c: Computer, d: number): void;
  enter?(c: Computer, s: Setup): void;
}
const ITEMS: Item[] = [
  {
    label: 'Memory test at start',
    value: (c) => (c.h.get('fast') ? 'Off' : 'On'),
    turn: (c) => void c.h.set('fast', !c.h.get('fast')),
  },
  {
    label: 'After starting, open',
    value: (c) => (c.cmos.desk ? 'the desktop' : 'the prompt'),
    turn: (c) => {
      c.cmos.desk = !c.cmos.desk;
      c.keep();
    },
  },
  {
    /* the way out when what it launches never comes back */
    label: 'Run AUTOEXEC.BAT',
    value: (c) => (c.cmos.bare ? 'No' : 'Yes'),
    turn: (c) => {
      c.cmos.bare = !c.cmos.bare;
      c.keep();
    },
  },
  {
    label: 'Display',
    value: (c) => MODES.find(([m]) => m === c.h.get('mode'))?.[1] ?? '',
    turn: (c, d) =>
      void c.h.set(
        'mode',
        step(
          MODES.map(([m]) => m),
          c.h.get('mode') as Settings['mode'],
          d,
        ),
      ),
  },
  {
    label: 'Text speed',
    value: (c) => c.h.get('baud') + ' baud',
    turn: (c, d) => void c.h.set('baud', step(BAUD, String(c.h.get('baud')), d)),
  },
  {
    label: 'Modem',
    value: (c) => (c.cmos.line > 9600 ? '56K' : c.cmos.line + ' baud'),
    turn: (c, d) => {
      c.cmos.line = step(LINES, c.cmos.line, d);
      c.keep();
    },
  },
  {
    label: 'Clock',
    value: () =>
      new Date().toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) +
      ', kept by the clock chip',
  },
  {
    label: 'System files on disk A:',
    value: (c) => (SYSTEM.every((p) => c.disk.get(p) !== null) ? 'present' : 'MISSING'),
    enter: (c, s) => {
      c.disk.restore();
      c.h.disk(8);
      s.said = 'Every file the machine came with is back. Yours were not touched.';
    },
  },
  {
    label: 'Restart',
    value: () => '',
    enter: (c, s) => {
      s.again = true;
      c.quit();
    },
  },
];
export class Setup implements CellProgram {
  cells = true as const;
  c!: Computer;
  i = 0;
  said = '';
  /* leave by restarting the machine */
  again = false;
  then?: () => void;
  init(c: Computer): void {
    this.c = c;
    c.dirty = true;
  }
  key(k: string): void {
    const c = this.c,
      it = ITEMS[this.i];
    this.said = '';
    if (k === 'Escape' || k === 'Break') return c.quit();
    if (k === 'ArrowUp') this.i = (this.i + ITEMS.length - 1) % ITEMS.length;
    else if (k === 'ArrowDown' || k === 'Tab') this.i = (this.i + 1) % ITEMS.length;
    else if (k === 'ArrowLeft' || k === 'ArrowRight') {
      if (it.turn) it.turn(c, k === 'ArrowLeft' ? -1 : 1);
      else c.h.beep(800, 0.05);
    } else if (k === 'Enter') {
      if (it.enter) it.enter(c, this);
      else if (it.turn) it.turn(c, 1);
      else c.h.beep(800, 0.05);
    }
    c.dirty = true;
  }
  text(s: string): void {
    if (s === ' ') this.key('Enter');
  }
  draw(c: Computer): void {
    const w = c.c,
      wide = w > 50,
      row = (y: number, s: string, at: number) => {
        for (let i = 0; i < w; i++) {
          c.cells[y * w + i] = i < s.length ? s.charCodeAt(i) : 32;
          c.at[y * w + i] = at;
        }
      };
    for (let y = 0; y < c.r; y++) row(y, '', 0x17);
    row(0, ' ORISON-16 SETUP' + (wide ? '   System ROM 3.00' : ''), 0x30);
    ITEMS.forEach((it, k) => {
      const v = it.value(c),
        y = 2 + k * 2,
        on = k === this.i;
      if (wide) row(y, `  ${it.label.padEnd(26)}${v}`, on ? 0x70 : 0x17);
      else {
        row(y, ' ' + it.label, on ? 0x70 : 0x1f);
        row(y + 1, '   ' + v, 0x17);
      }
    });
    const it = ITEMS[this.i];
    row(
      c.r - 3,
      ' ' +
        (this.said ||
          (it.enter
            ? 'Enter does it.'
            : it.turn
              ? 'Left and right change it.'
              : 'Nothing to change here.')),
      0x1e,
    );
    row(c.r - 1, wide ? ' Up and down choose   Esc leaves' : ' Up, down, Esc', 0x30);
    /* the cursor is out of the way */
    c.cx = w - 1;
    c.cy = c.r - 1;
  }
}
