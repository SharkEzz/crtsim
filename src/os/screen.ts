import type { Computer } from '#/machine/computer.ts';
import { card, frame, put, row } from '#/machine/cells.ts';
import type { Task } from './task.ts';

/* ───────────────────────── A screen of characters ─────────────────────────
   at is the attribute of the PC: the ink in the low digit, the paper in the high one, so that
   0x1f is white on blue; 0x80 more makes it blink, 0x100 more underlines it. */
export class TextScreen {
  c: Computer;
  task: Task;
  constructor(c: Computer, task: Task) {
    this.c = c;
    this.task = task;
  }
  /* the screen has gone back to someone else once the application is being closed */
  get ok(): boolean {
    this.c.dirty = true;
    return this.task.state === 'on';
  }
  put(x: number, y: number, s: string, at = 7): void {
    if (this.ok) put(this.c, x, y, s, at);
  }
  /* a whole line, up to the right edge */
  row(y: number, s = '', at = 7): void {
    if (this.ok) row(this.c, y, s, at);
  }
  clear(at = 7): void {
    for (let y = 0; y < this.c.r; y++) this.row(y, '', at);
  }
  frame(x: number, y: number, w: number, h: number, at = 7): void {
    if (this.ok) frame(this.c, x, y, w, h, at);
  }
  /* lines in a box in the middle */
  card(lines: string[], at = 0x70): void {
    if (this.ok) card(this.c, lines, at);
  }
  /* the mouse, over what is already drawn: that letter with its two colours exchanged */
  pointer(x: number, y: number): void {
    const { c } = this,
      i = y * c.c + x;
    if (!this.ok || x < 0 || y < 0 || x >= c.c || y >= c.r) return;
    c.at[i] = (c.at[i] & 0x100) | ((c.at[i] & 7) << 4) | ((c.at[i] >> 4) & 7);
  }
  /* where the cursor blinks; nowhere without a place */
  cursor(x = 0, y = -1): void {
    if (!this.ok) return;
    this.c.cx = x;
    this.c.cy = y;
  }
}
