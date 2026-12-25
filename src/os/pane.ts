import { Gx } from '#/desktop/gfx.ts';
import type { Surface } from '#/desktop/gfx.ts';
import type { Colour } from '#/machine/types.ts';
import type { WindowOs } from './os.ts';

/* ───────────────────────── The inside of a window ─────────────────────────
   A picture of its own, from 0, 0 to w, h. A button is drawn at every frame and says whether it
   has just been pressed:

     while (await os.frame()) {
       win.clear();
       if (win.button(8, 8, 'Count')) n++;
       win.text(8, 26, String(n));
     } */
export class Pane extends Gx {
  os: WindowOs;
  /* What the desktop shows: the last picture that was finished. An application that stops to
     wait in the middle of drawing does not leave half a window. */
  shown!: Surface;
  constructor(os: WindowOs, w: number, h: number) {
    super({ px: new Uint8Array(0), W: 0, H: 0, ch: 8 });
    this.os = os;
    this.size(w, h);
  }
  /* true when that changed something; what was drawn stays until it is drawn again */
  size(w: number, h: number): boolean {
    const { ch } = this.os.c,
      old: Surface = this.c,
      H = (h * ch) / 8;
    if (old.W === w && old.H === H && old.ch === ch) return false;
    this.c = { px: new Uint8Array(w * H * 4), W: w, H, ch };
    this.fit();
    this.clear();
    if (old.ch === ch) this.blit(old, 0, 0);
    this.shown = { ...this.c, px: this.c.px.slice() };
    return true;
  }
  show(): void {
    this.shown.px.set(this.c.px);
  }
  clear(k: Colour = 15): void {
    this.rect(0, 0, this.w, this.h, k);
  }
  /* the pointer is there, and the window is in front */
  hover(x: number, y: number, w: number, h: number): boolean {
    const { mouse: m, front } = this.os;
    return front && m.x >= x && m.x < x + w && m.y >= y && m.y < y + h;
  }
  /* the button that has just gone down there: 1, 2 for the other one, or 0 */
  clicked(x: number, y: number, w: number, h: number): number {
    const { from: f, press } = this.os;
    if (!press || f.x < x || f.x >= x + w || f.y < y || f.y >= y + h) return 0;
    return this.os.clicked();
  }
  /* the button that is still down after going down there, wherever the pointer is now */
  dragged(x: number, y: number, w: number, h: number): number {
    const { from: f, mouse: m } = this.os;
    return m.b && f.x >= x && f.x < x + w && f.y >= y && f.y < y + h ? m.b : 0;
  }
  /* on: it stays down, for a choice among several */
  button(x: number, y: number, s: string, on = false, W = s.length * 8 + 8): boolean {
    this.knob(x, y, W, s, on || (!!this.os.mouse.b && this.hover(x, y, W, 12)));
    return this.clicked(x, y, W, 12) > 0;
  }
  /* A bar h units high for a list of n lines, per of them in sight, the first one at o: gives
     where the first one should be now. */
  scroll(x: number, y: number, h: number, n: number, per: number, o: number): number {
    const to = this.bar(x, y, h, n, per, o);
    return this.clicked(x, y, 10, h) || this.dragged(x, y + 10, 10, h - 20)
      ? to(this.os.mouse.y)
      : Math.max(0, Math.min(o, n - per));
  }
}
