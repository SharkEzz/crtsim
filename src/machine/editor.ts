import { Buf } from './buffer.ts';
import type { Computer } from './computer.ts';
import type { CellProgram } from './types.ts';

export class Editor implements CellProgram {
  readonly cells = true;
  p: string;
  c!: Computer;
  b!: Buf;
  m = '';
  /* the last save failed */
  full = false;
  then?: () => void;
  constructor(p: string) {
    this.p = p;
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
    c.h.disk(3);
  }
  save(): void {
    this.full = this.b.mod = !this.c.disk.put(this.p, this.b.t);
    this.m = this.full ? 'Disk full' : 'Saved';
    this.c.h.disk(3);
    this.c.dirty = true;
  }
  keep(): void {
    if (this.b.mod) this.save();
  }
  text(s: string): void {
    this.b.ins(s);
    if (this.b.x === this.b.w - 7) this.c.h.beep(1200, 0.03);
    this.m = '';
    this.c.dirty = true;
    this.c.blink = 0;
  }
  key(k: string): void {
    const c = this.c;
    if (k === 'Save') this.save();
    else if (k === 'Escape') {
      const warned = this.full;
      if (this.b.mod) this.save();
      if (this.full && !warned) this.m = 'Disk full. Esc again leaves';
      else c.quit();
    } else if (k === 'Break') {
      c.quit();
    } else {
      this.b.key(k, c.r - 2);
      this.m = '';
    }
    c.dirty = true;
    c.blink = 0;
  }
  draw(c: Computer): void {
    const b = this.b,
      w = c.c,
      h = c.r - 2,
      top = b.view(h),
      sx = Math.max(0, b.x - w + 1);
    c.cells.fill(32);
    const row = (y: number, s: string, at: number) => {
      for (let i = 0; i < w; i++) {
        c.cells[y * w + i] = i < s.length ? s.charCodeAt(i) : 32;
        c.at[y * w + i] = at;
      }
    };
    row(0, ` ${this.p.replace(/\//g, '\\')}${b.mod ? ' *' : ''}  ${this.m}`, 64 | 11);
    for (let i = 0; i < h; i++) row(i + 1, (b.l[top + i] ?? '').slice(sx), c.fg);
    const words = b.t.split(/\s+/).filter(Boolean).length;
    row(
      c.r - 1,
      ` Line ${b.y + 1}, column ${b.x + 1}   ${words} words`.padEnd(w - 28) +
        (w > 50 ? 'Esc save and leave  ^S save ' : 'Esc: save+leave'),
      64 | 7,
    );
    c.cx = b.x - sx;
    c.cy = b.y - top + 1;
  }
}
