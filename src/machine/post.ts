import type { Settings } from '#/config/settings.ts';
import { put } from './cells.ts';
import type { Computer } from './computer.ts';

/* ───────────────────────── The start ─────────────────────────
   What the ROM shows before it looks for a system, laid out as on the clones of the time. */
export const MAKER = 'Orison Data Machines';
export const DISPLAYS: Record<Settings['mode'], string> = {
  cga80: 'Color 80x25, 200 lines',
  cga40: 'Color 40x25, 200 lines',
  tv40: 'Color 40x30, 240 lines',
  hi80: 'VGA 80x25, 400 lines',
  vga: 'VGA 80x30, 480 lines',
};
export const DRIVE = { a: '1.2 MB, 5¼"', b: '1.44 MB, 3½"' };
const KB = 1024;

/* The video card has started: there is a picture from now on. A monitor that had none has to find
   its lock. */
export function light(c: Computer): void {
  c.dark = false;
  if (c.fresh) c.h.signal();
  c.fresh = false;
}
/* fast: nothing is tested. warm: Ctrl+Alt+Del, the memory is not counted again. DEL opens the setup
   as long as c.post is on, which is at least a second in every case. A cold start takes some
   fifteen seconds; ESC leaves out the memory. */
export function post(c: Computer, fast: boolean, warm: boolean): void {
  const name = c.c < 80 ? 'Orison' : MAKER,
    hit = () => c.say('Hit <DEL> If you want to run SETUP', 15);
  c.post = true;
  c.bypass = false;
  if (fast) {
    light(c);
    c.say(`ORISON BIOS (C)1984 ${name}`, 15);
    hit();
    c.h.disk(4);
    c.wait(1000);
    return c.do(() => c.load(true));
  }
  /* the power supply settles, then the processor finds the ROM of the video card */
  c.dark = true;
  c.wait(c.fresh ? 1800 : warm ? 400 : 700);
  c.do(() => light(c));
  if (!warm) {
    c.say('Orison Color Display BIOS Version 1.02', 13);
    c.say(`Copyright (C) 1984 ${MAKER}`, 13);
    c.say();
    c.wait(2000);
  }
  c.say(`ORISON BIOS (C)1984 ${name},`, 15);
  c.say('   286 AT SYSTEM BIOS', 15);
  c.say();
  /* the number of this ROM, at the foot of the screen */
  c.do(() => {
    put(c, 1, c.r - 2, `(C) ${MAKER},`, 15);
    put(c, 1, c.r - 1, 'S286-6181-031284-K8', 15);
    c.dirty = true;
  });
  const under = (s: string) => {
      put(c, 0, c.cy + 2, s.padEnd(39), 15);
      c.dirty = true;
    },
    done = () => {
      c.post = false;
      c.cls();
      table(c);
      c.wait(1200);
      c.do(() => c.load());
    },
    count = (k: number) => {
      if (c.bypass) k = KB;
      c.cx = 0;
      c.part(`${String(k).padStart(5, '0')} KB`, 15);
      /* the hard disk has reached its speed, and finds its first track */
      if (k === 320) c.h.disk(2);
      if (k < KB) {
        c.wait(190);
        return c.do(() => count(k + 64));
      }
      c.do(() => under(''));
      c.say(' OK', 15);
      c.say();
      c.say('WAIT......', 15);
      c.say();
      hit();
      c.wait(400);
      /* each drive moves its heads, and the hard disk has to be up to speed */
      c.do(() => c.h.disk(3, 'a'));
      c.wait(1300);
      c.do(() => c.h.disk(3, 'b'));
      c.wait(1100);
      c.do(() => c.h.disk(5));
      c.wait(1100);
      c.do(() => c.h.beep(1000, 0.12));
      c.wait(500);
      c.do(done);
    };
  if (warm) {
    hit();
    c.wait(1500);
    c.do(done);
  } else {
    c.wait(600);
    c.do(() => {
      under('Hit <ESC> to bypass MEMORY test');
      count(64);
    });
  }
}
/* what the machine is made of, in a frame that stays while the system starts */
function table(c: Computer): void {
  const title = `System Configuration (C) Copyright 1984 ${MAKER}`,
    mode = c.h.get('mode') as Settings['mode'],
    L = [
      ['Main Processor', `80286, ${c.turbo ? 12 : 6} MHz`],
      ['Numeric Processor', 'None'],
      ['Floppy Drive A:', DRIVE.a],
      ['Floppy Drive B:', DRIVE.b],
      ['Display Type', c.c < 80 ? DISPLAYS[mode].split(',')[0] : DISPLAYS[mode]],
      ['ROM-BIOS Date', '03/12/84'],
    ],
    R = [
      ['Base Memory Size', '640 KB'],
      ['Ext. Memory Size', `${KB - 640} KB`],
      ['Hard Disk C: Type', '47, 500 MB'],
      ['Hard Disk D: Type', 'None'],
      ['Serial Port(s)', '3F8'],
      ['Parallel Port(s)', '378'],
    ],
    line = ([k, v]: string[]) => ` ${k.padEnd(18)}: ${v}`;
  if (c.c < 80) for (const l of [...L, ...R]) c.say(line(l), 7);
  else {
    const mid = (s: string) => ' '.repeat((77 - s.length) >> 1) + s;
    c.say('┌' + '─'.repeat(77) + '┐', 15);
    c.say('│' + mid(title).padEnd(77) + '│', 15);
    c.say('├' + '─'.repeat(44) + '┬' + '─'.repeat(32) + '┤', 15);
    L.forEach((l, i) => c.say(`│${line(l).padEnd(44)}│${line(R[i]).padEnd(32)}│`, 15));
    c.say('└' + '─'.repeat(44) + '┴' + '─'.repeat(32) + '┘', 15);
  }
  c.say();
}
