import { Buf } from './buffer.js';

export class Editor {
  constructor(p) {
    this.p = p;
    this.cells = true;
  }
  init(c, again) {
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
  save() {
    this.m = this.c.disk.put(this.p, this.b.t) ? 'Saved' : 'Disk full';
    this.b.mod = false;
    this.c.h.disk(3);
    this.c.dirty = true;
  }
  text(s) {
    this.b.ins(s);
    if (this.b.x === this.b.w - 7) this.c.h.beep(1200, 0.03);
    this.m = '';
    this.c.dirty = true;
    this.c.blink = 0;
  }
  key(k) {
    const c = this.c;
    if (k === 'Save') this.save();
    else if (k === 'Escape') {
      if (this.b.mod) this.save();
      c.quit();
    } else if (k === 'Break') {
      c.quit();
    } else {
      this.b.key(k, c.r - 2);
      this.m = '';
    }
    c.dirty = true;
    c.blink = 0;
  }
  draw(c) {
    const b = this.b,
      w = c.c,
      h = c.r - 2,
      top = b.view(h),
      sx = Math.max(0, b.x - w + 1);
    c.cells.fill(32);
    const row = (y, s, at) => {
      for (let i = 0; i < w; i++) {
        c.cells[y * w + i] = i < s.length ? s.charCodeAt(i) : 32;
        c.at[y * w + i] = at;
      }
    };
    row(0, ` ${this.p.replace(/\//g, '\\')}${b.mod ? ' *' : ''}  ${this.m || ''}`, 64 | 11);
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
