import type { App, Win } from './apps.ts';
import type { Desk } from './desk.ts';
import type { Gx } from './gfx.ts';
import type { WindowApp } from '#/os/app.ts';
import { WindowOs } from '#/os/os.ts';
import { titled } from '#/os/registry.ts';
import { Task } from '#/os/task.ts';

/* ───────────────────────── An application in a window ─────────────────────────
   It draws in a picture of its own whenever it runs; the desktop shows that picture. */
export class Running implements App {
  D: Desk;
  os: WindowOs;
  task = new Task();
  /* the button went down inside, and is still down */
  hold = false;
  constructor(D: Desk, name: string, a: WindowApp, args: string[]) {
    this.D = D;
    const [w, h] = a.size;
    this.os = new WindowOs(
      D.c,
      this.task,
      name,
      args.join(' '),
      D,
      titled(name, a),
      w * 8,
      h * 8 + 8,
    );
    this.task.run(
      () => a.main(this.os, args),
      (e) => {
        const win = D.w.find((w) => w.app === this);
        if (!win) {
          if (e) console.error(e);
        } else if (e) D.crash(win, e);
        else D.shut(win);
      },
    );
  }
  tick(dt: number): void {
    const { D, os } = this,
      w = D.w.find((w) => w.app === this);
    if (w) {
      if (!D.m.b) this.hold = false;
      os.front = D.top === w && !D.alert && D.menu < 0;
      os.point(D.m.x - w.x, D.m.y - w.y, this.hold ? D.m.b : 0);
    }
    os.tick(dt);
  }
  draw(g: Gx, w: Win): void {
    const { D, os } = this;
    w.t = os.title;
    if (os.win.size(w.w, w.h)) os.push('Resize');
    g.blit(os.win.shown, w.x, w.y);
    D.zone(w, w.x, w.y, w.w, w.h, (x, y, _, right) => {
      this.hold = true;
      os.point(x - w.x, y - w.y, right ? 2 : 1);
    });
  }
  text(s: string): void {
    for (const ch of s) this.os.push(ch === '\n' ? 'Enter' : ch);
  }
  key(k: string): boolean {
    this.os.push(k);
    return true;
  }
  save(): void {
    this.os.push('Save');
  }
  /* another program has the screen for a while: nothing is lost, it waits */
  keep(): void {}
  close(): void {
    this.task.close();
  }
}
