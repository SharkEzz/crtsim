import { APPS } from './apps.ts';
import type { AppId, Spec, Win } from './apps.ts';
import { Gx, ICON, INK, PAPER, PTR, TITLE, WAIT } from './gfx.ts';
import { PIECE } from '#/machine/disk.ts';
import type { Computer } from '#/machine/computer.ts';
import type { PixelProgram, Rgb } from '#/machine/types.ts';
import { Running } from './running.ts';
import { runs } from '#/machine/commands.ts';
import { isApp, stem } from '#/os/installed.ts';
import { program } from '#/os/launch.ts';
import { titled } from '#/os/registry.ts';
import { PROGS } from '#/programs/effects.ts';

/* x, y in desktop units; down: the button was just pressed; right: with the other button */
type Click = (x: number, y: number, down: boolean, right: boolean) => void;
interface Zone {
  /* its window, the open menu, the alert, or the desktop itself */
  w: Win | 'menu' | 'alert' | null;
  x: number;
  y: number;
  W: number;
  H: number;
  f: Click;
  drag: boolean;
}
type Drag = { win: Win; x: number; y: number; size?: boolean } | { win?: undefined; f: Click };
/* a box in the middle of the screen that must be answered before anything else; Esc takes its
   first button, the one that changes nothing, and Enter its last */
interface Alert {
  icon: 'bomb' | 'note';
  lines: string[];
  btns: [label: string, f: () => void][];
}
/* a line of a menu: its action, or none when it cannot be chosen; '-' is a rule */
type Item = [label: string, f: (() => void) | null];
const WHITE: Rgb = [255, 255, 255],
  FAINT: Rgb = [102, 102, 107];
/* seconds without a key or the mouse before the screen saver comes on */
const REST = 150;
export const TRASH = 'TRASH';
/* what the desktop shows: its id, its name and its icon */
interface Shown {
  id: string;
  name: string;
  art: string;
}
const OWN: [AppId, string][] = [
  ['files', 'Files'],
  ['notes', 'Notes'],
  ['paint', 'Paint'],
  ['calc', 'Calc'],
  ['clock', 'Clock'],
  ['music', 'Music'],
  ['tube', 'Monitor'],
];
/* where a person's own icons are, one file for each, such as ICONS\\CALC.ICN */
export const ICONS = 'ICONS';
export class Desk implements PixelProgram {
  c!: Computer;
  g!: Gx;
  /* windows, the front one last */
  w: Win[] = [];
  t = 0;
  m = { x: 0, y: 0, b: 0 };
  /* click zones, listed again at every frame */
  z: Zone[] = [];
  /* the open menu, or -1 */
  menu = -1;
  drag: Drag | null = null;
  /* the pointer counts for what is being drawn */
  act = false;
  /* to run before the next frame */
  q: (() => void) | null = null;
  /* message in the menu bar, and seconds left */
  ms = '';
  mt = 0;
  /* seconds of loading left and how long it takes in all; seconds an application takes to open */
  boot = 0;
  load = 1;
  /* it has been read from the disk once */
  known = false;
  busy = 0;
  /* what comes once the disk has been read */
  after: (() => void) | null = null;
  /* the icon picked, and the last thing clicked with its time, to tell a double click */
  sel = '';
  hit = { k: '', t: -9 };
  alert: Alert | null = null;
  /* seconds since anyone did anything; the screen saver once it runs, and where the pointer
     was when it started */
  idle = 0;
  rest: PixelProgram | null = null;
  restT = 0;
  restM = { x: 0, y: 0 };
  /* shut down: nothing left but the last message */
  down = false;
  /* the icons, looked up again every second */
  icons: Shown[] = [];
  iconsT = 0;
  /* a window to open once the desktop is there: the application and its arguments */
  first: string[];
  constructor(first: string[] = []) {
    this.first = first;
  }
  init(c: Computer, re: boolean): void {
    this.c = c;
    this.g = new Gx(c);
    if (!re) {
      this.t = 0;
      this.m = { x: c.W / 2, y: c.H / 2 / this.g.u, b: 0 };
      this.z = [];
      this.menu = -1;
      this.alert = null;
      this.down = false;
      this.idle = 0;
      this.rest = null;
      /* a first start reads the desktop from the disk; coming back from a game is quicker */
      this.load = this.boot = this.known ? 0.8 : 3.2;
      this.busy = 0;
      this.after = null;
      for (const w of this.w) w.born = -1;
      this.hit = { k: '', t: -9 };
      c.h.disk(this.known ? 3 : 13);
      this.known = true;
      this.load = this.boot = Math.max(this.boot, c.reading);
    } else {
      for (const w of this.w) {
        w.w = Math.min(w.w, this.g.w);
        w.h = Math.min(w.h, this.g.h - 24);
        w.x = Math.max(0, Math.min(w.x, this.g.w - w.w));
        w.y = Math.max(21, Math.min(w.y, this.g.h - 24));
      }
      this.rest?.init?.(c, true);
    }
    this.drag = null;
  }
  get top(): Win | undefined {
    return this.w.at(-1);
  }
  spec(id: string, args: string[]): Spec | null {
    const a = this.c.sh.apps().get(id);
    if (a?.kind === 'window')
      return {
        t: titled(id, a),
        w: a.size[0],
        h: a.size[1],
        min: a.min,
        open: (D) => new Running(D, id, a, args),
      };
    return Object.hasOwn(APPS, id) ? APPS[id as AppId] : null;
  }
  open(id: string, ...args: string[]): void {
    const A = this.spec(id, args),
      arg = args[0] as string | undefined;
    if (!A) return;
    if (!arg) {
      const e = this.w.find((w) => w.id === id);
      if (e) {
        this.front(e);
        return;
      }
    }
    const W = A.w * 8,
      H = A.h * 8 + 8,
      n = this.w.length;
    const w: Win = {
      id,
      t: A.t,
      app: A.open(this, arg),
      w: W,
      h: H,
      x: 0,
      y: 0,
      born: 0,
      from: [this.m.x, this.m.y],
    };
    if (A.min) w.min = [A.min[0] * 8, A.min[1] * 8 + 8];
    w.x = Math.max(
      2,
      Math.min(this.g.w - W - 2, this.g.w > 400 ? 150 + ((n * 22) % 130) : 4 + n * 8),
    );
    w.y = Math.max(22, Math.min(this.g.h - H - 6, 24 + ((n * 9) % 50)));
    this.w.push(w);
    /* it shows once it has come from the disk */
    this.c.h.disk(2);
    this.busy = Math.max(0.6, this.c.reading);
    w.born = this.t + this.busy;
    this.c.h.tone(980, 0.02);
  }
  front(w: Win): void {
    this.w = this.w.filter((q) => q !== w).concat(w);
  }
  shut(w: Win): void {
    let keep = false;
    this.guard(w, () => {
      keep = w.app.close?.() === false;
    });
    if (keep) return;
    if (this.drag?.win === w) this.drag = null;
    this.w = this.w.filter((q) => q !== w);
    this.c.h.tone(520, 0.02);
  }
  end(): void {
    if (this.rest) this.wake();
    for (const w of this.w) this.guard(w, () => w.app.close?.());
  }
  later(f: () => void): void {
    this.q = f;
  }
  say(s: string): void {
    this.ms = s;
    this.mt = 3;
  }
  /* true the second time the same thing is clicked within a moment */
  twice(k: string): boolean {
    const yes = this.hit.k === k && this.t - this.hit.t < 0.45;
    this.hit = yes ? { k: '', t: -9 } : { k, t: this.t };
    return yes;
  }
  ask(icon: Alert['icon'], lines: string[], btns: Alert['btns']): void {
    this.alert = { icon, lines, btns };
    this.menu = -1;
    this.drag = null;
    this.c.h.beep(icon === 'bomb' ? 220 : 660, 0.12);
  }
  /* Runs a piece of an application. If it fails, its window goes and a bomb says so: the
     desktop itself carries on. */
  guard(w: Win, f: () => void): void {
    try {
      f();
    } catch (e) {
      this.crash(w, e);
    }
  }
  crash(w: Win, e: unknown): void {
    console.error(e);
    if (this.drag?.win === w) this.drag = null;
    this.w = this.w.filter((q) => q !== w);
    try {
      w.app.close?.();
    } catch {}
    this.ask(
      'bomb',
      ['Sorry, a system error occurred.', `in ${w.t.slice(0, 20)}        ID = 02`],
      [
        ['Resume', () => {}],
        ['Restart', () => this.later(() => this.restart())],
      ],
    );
  }
  /* what it had launched failed */
  fault(s: string): void {
    this.ask('bomb', ['Sorry, a program has failed.', s.slice(0, 40)], [['Resume', () => {}]]);
  }
  restart(): void {
    this.end();
    this.w = [];
    this.c.quit();
    this.c.boot(true);
  }
  /* closes everything, which saves what is open, and leaves the last screen */
  shutdown(): void {
    this.end();
    this.w = [];
    this.menu = -1;
    this.down = true;
    this.c.h.music(null);
    this.c.h.disk(5);
  }
  /* a file goes to the trash before it goes for good */
  bin(p: string): void {
    const D = this.c.disk,
      n = p.slice(p.lastIndexOf('/') + 1);
    if (D.attr(p).includes('R')) {
      this.ask('note', [n + ' is protected.'], [['OK', () => {}]]);
      return;
    }
    if (p.startsWith(TRASH + '/')) D.del(p);
    else if (!D.move(p, D.free(TRASH + '/' + n, D.get(p)!))) this.say('Disk full');
    this.c.h.disk(2);
  }
  empty(): void {
    const D = this.c.disk,
      L = D.glob(TRASH);
    if (!L.length) {
      this.say('The trash is empty');
      return;
    }
    this.ask(
      'note',
      [`Empty the trash? ${L.length} file${L.length > 1 ? 's' : ''}`, 'will be gone for good.'],
      [
        ['Cancel', () => {}],
        [
          'Empty',
          () => {
            for (const p of L) D.del(p);
            this.c.h.disk(4);
          },
        ],
      ],
    );
  }
  play(p: string): void {
    try {
      this.c.h.music(this.c.disk.get(p), true);
    } catch (e) {
      this.say((e as Error).message);
    }
  }
  file(p: string): void {
    const { sh, disk } = this.c,
      by = sh.opener(p),
      t = disk.get(p) ?? '',
      name = isApp(t) ? stem(p) : runs(t),
      kind = name && sh.apps().get(name)?.kind;
    if (by) this.start(by, '\\' + p.replace(/\//g, '\\'));
    else if (name && kind && kind !== 'command') this.start(name);
    else if (p.endsWith('.MUS')) {
      this.open('music');
      this.play(p);
    } else if (p.endsWith('.PIC')) this.open('paint', p);
    else if (/\.(BAS|BAT|COM|EXE)$/.test(p)) {
      const c = this.c;
      c.quit();
      c.brk();
      c.line = '';
      c.do(() => {
        c.rd = null;
        c.put('\n');
        c.exec('\\' + p.replace(/\//g, '\\'));
        c.do(() => c.idle());
      });
    } else if (p.endsWith('.SYS') && !p.startsWith('CONFIG'))
      this.ask('note', ['That is a part of the system.'], [['OK', () => {}]]);
    else this.open('notes', p);
  }
  /* an application, in a window or on the whole screen */
  start(id: string, ...args: string[]): void {
    const a = this.c.sh.apps().get(id);
    if (!a || a.kind === 'window') this.open(id, ...args);
    else this.launch(id, args);
  }
  /* another program takes the screen, and gives it back to this same desktop */
  launch(id: string, args: string[] = []): void {
    const { sh } = this.c;
    const sec = sh.loads(sh.where(id));
    this.c.h.disk(sec / PIECE);
    this.busy = Math.max(sec, this.c.reading);
    this.after = () => {
      const c = this.c,
        a = c.sh.apps().get(id),
        p =
          a && a.kind !== 'command' && a.kind !== 'window'
            ? program(c, id, a, args, args.join(' '))
            : Object.hasOwn(PROGS, id)
              ? PROGS[id]()
              : null;
      if (!p) return;
      /* this same desktop: its windows know no other */
      p.then = () => c.start(this);
      for (const w of this.w) this.guard(w, () => (w.app.keep ? w.app.keep() : w.app.close?.()));
      c.prog = null;
      c.start(p);
    };
  }
  over(x: number, y: number, w: number, h: number): boolean {
    const m = this.m;
    return this.act && m.x >= x && m.x < x + w && m.y >= y && m.y < y + h;
  }
  zone(w: Zone['w'], x: number, y: number, W: number, H: number, f: Click, drag = false): void {
    this.z.push({ w, x, y, W, H, f, drag });
  }
  btn(
    g: Gx,
    w: Zone['w'],
    x: number,
    y: number,
    s: string,
    f: Click,
    on = false,
    W = s.length * 8 + 8,
  ): void {
    g.knob(x, y, W, s, on || (!!this.m.b && this.over(x, y, W, 12)));
    this.zone(w, x, y, W, 12, f);
  }
  /* a bar to move through a list of n lines, per of them in sight, the first one at o */
  scroll(
    g: Gx,
    w: Win,
    x: number,
    y: number,
    h: number,
    n: number,
    per: number,
    o: number,
    to: (o: number) => void,
  ): void {
    const at = g.bar(x, y, h, n, per, o);
    for (const yy of [y, y + h - 10]) this.zone(w, x, yy, 10, 10, (_, my) => to(at(my)));
    if (n > per) this.zone(w, x, y + 10, 10, h - 20, (_, my) => to(at(my)), true);
  }
  mouse(x: number, y: number, b: number): void {
    const m = this.m,
      Y = y / this.g.u,
      moved = x !== m.x || Y !== m.y || b !== m.b;
    m.x = x;
    m.y = Y;
    const dn = b && !m.b;
    m.b = b;
    if (moved) this.idle = 0;
    if (this.rest) {
      if (dn || Math.abs(x - this.restM.x) + Math.abs(Y - this.restM.y) > 6) this.wake();
      return;
    }
    if (this.down) {
      if (dn) this.later(() => this.restart());
      return;
    }
    if (this.boot > 0 || this.busy > 0) return;
    if (this.drag) {
      if (!b) this.drag = null;
      else if (this.drag.win) {
        const w = this.drag.win;
        if (this.drag.size && w.min) {
          w.w = Math.max(
            w.min[0],
            Math.min(this.g.w, this.g.w - w.x, Math.round((m.x - w.x + 4) / 8) * 8),
          );
          w.h = Math.max(w.min[1], Math.min(this.g.h - w.y, Math.round((m.y - w.y + 4) / 8) * 8));
        } else {
          w.x = Math.max(-w.w + 30, Math.min(this.g.w - 20, m.x - this.drag.x));
          w.y = Math.max(21, Math.min(this.g.h - 20, m.y - this.drag.y));
        }
      } else this.drag.f(m.x, m.y, false, b === 2);
      return;
    }
    if (!dn) return;
    const inz = (z: Zone) => m.x >= z.x && m.x < z.x + z.W && m.y >= z.y && m.y < z.y + z.H;
    if (this.alert) {
      const z = this.z.filter((z) => z.w === 'alert').find(inz);
      if (z) z.f(m.x, m.y, true, false);
      else this.c.h.beep(800, 0.05);
      return;
    }
    if (this.menu >= 0) {
      const z = this.z.filter((z) => z.w === 'menu').find(inz);
      this.menu = -1;
      if (z) z.f(m.x, m.y, true, false);
      return;
    }
    for (let i = this.w.length; i--;) {
      const w = this.w[i];
      if (this.t < w.born || m.x < w.x || m.x >= w.x + w.w || m.y < w.y - 10 || m.y >= w.y + w.h)
        continue;
      this.front(w);
      if (m.y < w.y) {
        if (m.x < w.x + 14) this.shut(w);
        else this.drag = { win: w, x: m.x - w.x, y: m.y - w.y };
        return;
      }
      if (w.min && m.x >= w.x + w.w - 10 && m.y >= w.y + w.h - 10) {
        this.drag = { win: w, x: 0, y: 0, size: true };
        return;
      }
      const z = this.z.filter((z) => z.w === w && inz(z)).at(-1);
      if (z) {
        this.guard(w, () => z.f(m.x, m.y, true, b === 2));
        if (z.drag) this.drag = { f: (X, Y, d, r) => this.guard(w, () => z.f(X, Y, d, r)) };
      }
      return;
    }
    const z = this.z.filter((z) => !z.w).find(inz);
    if (z) z.f(m.x, m.y, true, false);
    else this.sel = '';
  }
  wake(): void {
    this.rest?.end?.();
    this.rest = null;
    this.idle = 0;
  }
  text(s: string): void {
    this.idle = 0;
    if (this.rest) {
      this.wake();
      return;
    }
    if (this.down || this.alert || this.boot > 0 || this.busy > 0) return;
    const w = this.top;
    if (w) this.guard(w, () => w.app.text?.(s));
  }
  key(k: string): void {
    const w = this.top;
    this.idle = 0;
    if (this.rest) {
      this.wake();
      return;
    }
    if (this.down) {
      this.later(() => this.restart());
      return;
    }
    if (k === 'Break') {
      this.c.quit();
      return;
    }
    if (this.boot > 0 || this.busy > 0) return;
    if (this.alert) {
      const a = this.alert;
      if (k === 'Enter' || k === 'Escape') {
        this.alert = null;
        (k === 'Enter' ? a.btns.at(-1)! : a.btns[0])[1]();
      }
      return;
    }
    if (k === 'Escape') {
      if (this.menu >= 0) this.menu = -1;
      else if (w) this.shut(w);
      else this.c.quit();
      return;
    }
    if (k === 'Save') {
      if (w) this.guard(w, () => w.app.save?.());
      return;
    }
    if (!w) {
      if (k === 'Enter' && this.sel) this.icon(this.sel);
      return;
    }
    this.guard(w, () => w.app.key?.(k));
  }
  icon(id: string): void {
    if (id === 'exit') this.c.quit();
    else if (id === 'trash') this.open('files', TRASH);
    else this.start(id);
  }
  /* every icon, with the one the person drew when there is one */
  look(): void {
    const { disk, sh } = this.c,
      L: [string, string, string][] = OWN.map(([id, n]) => [id, n, ICON[id as keyof typeof ICON]]),
      seen = new Set(L.map(([id]) => id));
    for (const [id, a] of sh.apps())
      if (!seen.has(id) && (a.kind === 'window' || (a.kind !== 'command' && a.icon))) {
        seen.add(id);
        L.push([id, titled(id, a).slice(0, 8), a.icon ?? ICON.app]);
      }
    L.push(['trash', 'Trash', ICON.trash], ['exit', 'Exit', ICON.exit]);
    this.icons = L.map(([id, name, art]) => ({
      id,
      name,
      art: disk.get(`${ICONS}/${id.toUpperCase()}.ICN`) ?? art,
    }));
    this.iconsT = 1;
  }
  menus(): [string, Item[]][] {
    const c = this.c,
      top = this.top;
    return [
      [
        'Orison',
        [
          ['About Orison Desk', () => this.open('about')],
          ['-', null],
          ['Bricks', () => this.launch('bricks')],
          ['Lander', () => this.launch('lander')],
          ['Demo', () => this.launch('demo')],
          ...[...c.sh.apps()]
            .filter(([, a]) => a.kind === 'text' || a.kind === 'pixels')
            .map(([n, a]): Item => [titled(n, a), () => this.launch(n)]),
        ],
      ],
      [
        'File',
        [
          ['Open disk C', () => this.open('files')],
          ['New note', () => this.open('notes', c.disk.free('NOTE.TXT', '\0'))],
          ['Close window', top ? () => this.shut(top) : null],
          ['-', null],
          ['Terminal', () => c.quit()],
        ],
      ],
      [
        'Window',
        this.w.length
          ? [
              ...this.w.map((w): Item => [w.t.slice(0, 18), () => this.front(w)]).reverse(),
              ['-', null],
              ['Close all', () => [...this.w].forEach((w) => this.shut(w))],
            ]
          : [['None is open', null]],
      ],
      [
        'Special',
        [
          ['Empty trash', () => this.empty()],
          ['Screen saver', () => (this.idle = REST)],
          ['-', null],
          ['Restart', () => this.later(() => this.restart())],
          ['Shut down', () => this.shutdown()],
        ],
      ],
    ];
  }
  tick(dt: number): void {
    this.iconsT -= dt;
    for (const w of [...this.w]) this.guard(w, () => w.app.tick?.(dt));
  }
  draw(c: Computer, t: number, dt: number): void {
    this.t = t;
    if (this.q) {
      const f = this.q;
      this.q = null;
      f();
    }
    if (c.prog !== this) return;
    const g = this.g,
      m = this.m,
      wide = g.w > 400;
    this.z = [];
    g.noclip();
    if (this.down) {
      g.rect(0, 0, g.w, g.h, 0);
      ['It is now safe to switch off', 'your Orison-16.', '', 'Any key starts it again.'].forEach(
        (s, i) =>
          g.text(
            (g.w - s.length * 8) / 2,
            g.h / 2 - 20 + i * 10,
            s,
            i < 2 ? [235, 158, 38] : FAINT,
          ),
      );
      return;
    }
    /* nobody there: the picture must not stay still on the phosphor */
    this.idle += dt;
    if (this.idle >= REST && !this.rest && !this.alert) {
      this.rest = PROGS.stars();
      this.rest.init?.(c, false);
      this.restT = t;
      this.restM = { x: m.x, y: m.y };
      this.menu = -1;
      this.drag = null;
    }
    if (this.rest) {
      this.rest.draw(c, t - this.restT, dt);
      return;
    }
    /* the classic way to a dark blue: every other dot */
    g.rect(0, 0, g.w, g.h, 0, 1);
    if (this.iconsT <= 0) this.look();
    const I = this.icons,
      per = wide ? Math.floor((g.h - 14) / 31) : 5,
      ix = wide ? 2 : 1,
      /* while the desktop loads, its icons come one after the other */
      shown =
        this.boot > 0 && this.load > 1
          ? Math.floor((1 - this.boot / this.load) * (I.length + 3))
          : I.length;
    I.slice(0, shown).forEach(({ id, name: n, art }, i) => {
      const cx = (wide ? 36 : 30) + ((i / per) | 0) * (wide ? 74 : 62),
        y = 16 + (i % per) * (wide ? 31 : 37);
      g.art(art, cx - 8 * ix, y, ix);
      const on = this.sel === id;
      g.text(cx - n.length * 4, y + 18, n, WHITE, on ? TITLE : undefined);
      if (on) g.box(cx - n.length * 4 - 2, y + 17, n.length * 8 + 4, 10, WHITE);
      this.zone(null, cx - 32, y - 1, 64, 28, () => {
        this.sel = id;
        if (this.twice('icon ' + id)) this.icon(id);
      });
    });
    const top = this.w.at(-1);
    for (const w of [...this.w]) {
      const T = w === top,
        age = (t - w.born) / 0.16;
      if (age < 0) continue;
      g.noclip();
      if (age < 1) {
        /* opening: outlines that grow from where the pointer was */
        for (const k of [age, Math.max(0, age - 0.3)]) {
          const at = (a: number, b: number) => Math.round(a + (b - a) * k);
          g.box(at(w.from[0], w.x), at(w.from[1], w.y - 10), at(8, w.w), at(6, w.h + 10), WHITE);
        }
        continue;
      }
      this.act = T && !this.alert;
      g.rect(w.x + 4, w.y - 7, w.w, w.h + 10, 0);
      g.rect(w.x, w.y - 10, w.w, 10, T ? TITLE : 8);
      if (T) for (let y = w.y - 8; y < w.y - 1; y += 2) g.rect(w.x + 16, y, w.w - 19, 1, 9);
      const title = ' ' + w.t.slice(0, ((w.w - 48) / 8) | 0) + ' ';
      g.text(w.x + ((w.w - title.length * 8) >> 1), w.y - 9, title, WHITE, T ? TITLE : 8);
      g.rect(w.x + 3, w.y - 8, 10, 6, 15);
      g.rect(w.x + 5, w.y - 5, 6, 1, INK);
      g.rect(w.x, w.y, w.w, w.h, PAPER);
      g.box(w.x, w.y - 10, w.w, w.h + 10, INK);
      g.clip(w.x + 1, w.y, w.w - 2, w.h - 1);
      this.guard(w, () => w.app.draw(g, w));
      /* the corner that sizes the window */
      if (w.min && this.w.includes(w))
        for (let k = 3; k < 10; k += 3)
          g.line(w.x + w.w - k - 1, w.y + w.h - 3, w.x + w.w - 3, w.y + w.h - k - 1, INK);
    }
    g.noclip();
    this.act = !this.alert;
    g.rect(0, 0, g.w, 10, 15);
    g.rect(0, 10, g.w, 1, INK);
    let x = 2;
    const menus: [string, Item[]][] =
      this.menu >= 0
        ? this.menus()
        : [
            ['Orison', []],
            ['File', []],
            ['Window', []],
            ['Special', []],
          ];
    menus.forEach(([n, items], i) => {
      const W = n.length * 8 + 12;
      /* with a menu down, the pointer on another title opens that one */
      if (this.menu >= 0 && this.menu !== i && this.over(x, 0, W, 10)) this.menu = i;
      const on = this.menu === i;
      if (on) g.rect(x, 0, W, 10, TITLE);
      g.text(x + 6, 1, n, on ? WHITE : INK);
      this.zone(this.menu >= 0 ? 'menu' : null, x, 0, W, 10, () => (this.menu = on ? -1 : i));
      if (on) {
        const mw = Math.max(...items.map(([s]) => s.length)) * 8 + 16,
          mx = Math.min(x, g.w - mw - 2);
        g.rect(mx + 3, 13, mw, items.length * 10 + 4, 0);
        g.rect(mx, 11, mw, items.length * 10 + 4, 15);
        g.box(mx, 10, mw, items.length * 10 + 5, INK);
        items.forEach(([s, f], k) => {
          const y = 13 + k * 10;
          if (s === '-') {
            g.rect(mx + 1, y + 4, mw - 2, 1, 8);
            return;
          }
          const hv = !!f && this.over(mx + 1, y, mw - 2, 10);
          if (hv) g.rect(mx + 1, y, mw - 2, 10, TITLE);
          g.text(mx + 8, y + 1, s, hv ? WHITE : f ? INK : [189, 189, 189]);
          if (f) this.zone('menu', mx + 1, y, mw - 2, 10, f);
        });
      }
      x += W;
    });
    g.text(g.w - 48, 1, new Date().toTimeString().slice(0, 5), INK);
    if (this.mt > 0) {
      this.mt -= dt;
      const s = this.ms.slice(0, wide ? 34 : 12);
      g.text(g.w - 64 - s.length * 8, 1, ' ' + s + ' ', WHITE, TITLE);
    } else if (c.h.playing() && wide)
      g.text(x + 16, 1, ('Playing: ' + c.h.player().on!.title).slice(0, 34), FAINT);
    if (this.boot > 0) {
      this.boot -= dt;
      const [id, ...args] = this.first;
      if (this.boot <= 0 && id) {
        this.first = [];
        this.later(() => this.open(id, ...args));
      }
      const s = 'Orison Desk 3.0',
        bw = 168,
        bx = (g.w - bw) >> 1,
        by = (g.h >> 1) - 20;
      g.rect(bx + 4, by + 4, bw, 40, 0);
      g.rect(bx, by, bw, 40, 15);
      g.box(bx, by, bw, 40, INK);
      g.box(bx + 2, by + 2, bw - 4, 36, INK);
      g.text(bx + ((bw - s.length * 8) >> 1), by + 9, s, INK);
      g.text(bx + ((bw - 80) >> 1), by + 23, 'Loading...', FAINT);
    }
    if (this.busy > 0) {
      this.busy -= dt;
      if (this.busy <= 0 && this.after) {
        this.later(this.after);
        this.after = null;
      }
    }
    const a = this.alert;
    if (a) {
      const tw = Math.max(...a.lines.map((s) => s.length)) * 8,
        bw = Math.min(g.w - 8, Math.max(tw + 64, 176)),
        bh = 26 + a.lines.length * 10 + 20,
        bx = (g.w - bw) >> 1,
        by = Math.max(14, (g.h - bh) >> 1);
      this.act = true;
      g.rect(bx + 4, by + 4, bw, bh, 0);
      g.rect(bx, by, bw, bh, 15);
      g.box(bx, by, bw, bh, INK);
      g.box(bx + 2, by + 2, bw - 4, bh - 4, INK);
      g.art(ICON[a.icon], bx + (wide ? 10 : 18), by + 10, wide ? 2 : 1);
      a.lines.forEach((s, i) => g.text(bx + 52, by + 10 + i * 10, s, INK));
      let ax = bx + bw - 8;
      for (const [s, f] of [...a.btns].reverse()) {
        const W = s.length * 8 + 16;
        ax -= W;
        const go = () => {
          this.alert = null;
          f();
        };
        this.btn(g, 'alert', ax, by + bh - 20, s, go, false, W);
        ax -= 8;
      }
    }
    (this.boot > 0 || this.busy > 0 ? WAIT : PTR).forEach((r, j) => {
      for (let q = 0; q < 8; q++)
        if (r[q] !== '.')
          g.rect(
            (m.x | 0) + q * (wide ? 1.5 : 1),
            (m.y | 0) + j,
            wide ? 2 : 1,
            1,
            r[q] === '#' ? INK : WHITE,
          );
    });
  }
}
