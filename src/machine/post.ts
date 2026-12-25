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

/* fast: nothing is tested. warm: Ctrl+Alt+Del, the memory is not counted again. DEL opens the setup
   as long as c.post is on, which is at least a second in every case. */
export function post(c: Computer, fast: boolean, warm: boolean): void {
  const hit = () => c.say('Hit <DEL> If you want to run SETUP', 15);
  c.post = true;
  if (fast) {
    c.say(`ORISON BIOS (C)1984 ${c.c < 80 ? 'Orison' : MAKER}`, 15);
    hit();
    c.wait(1000);
    return c.do(() => c.load(true));
  }
  if (!warm) {
    c.wait(350);
    c.say('Orison Color Display BIOS Version 1.02', 13);
    c.say(`Copyright (C) 1984 ${MAKER}`, 13);
    c.say();
  }
  c.say(`ORISON BIOS (C)1984 ${c.c < 80 ? 'Orison' : MAKER},`, 15);
  c.say('   286 AT SYSTEM BIOS', 15);
  c.say();
  /* the number of this ROM, at the foot of the screen */
  c.do(() => {
    put(c, 1, c.r - 2, `(C) ${MAKER},`, 15);
    put(c, 1, c.r - 1, 'S286-6181-031284-K8', 15);
    c.dirty = true;
  });
  if (warm) {
    hit();
    c.wait(1000);
  } else {
    for (let k = 64; k <= KB; k += 64) {
      c.do(() => (c.cx = 0));
      c.part(`${String(k).padStart(5, '0')} KB`, 15);
      c.wait(50);
    }
    c.say(' OK', 15);
    c.say();
    c.say('WAIT......', 15);
    c.say();
    hit();
    c.do(() => c.h.disk(3, 'a'));
    c.wait(600);
    c.do(() => c.h.disk(3, 'b'));
    c.wait(600);
    c.do(() => c.h.disk(4));
    c.wait(500);
    c.do(() => c.h.beep(1000, 0.12));
    c.wait(250);
  }
  c.do(() => {
    c.post = false;
    c.cls();
    table(c);
    c.wait(400);
    c.do(() => c.load());
  });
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
