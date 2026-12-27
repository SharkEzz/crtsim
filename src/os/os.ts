import type { Computer } from '#/machine/computer.ts';
import { away } from '#/machine/disk.ts';
import type { Disk } from '#/machine/disk.ts';
import type { Loan, Program, Voice } from '#/machine/types.ts';
import { Gx } from '#/desktop/gfx.ts';
import { G2 } from '#/programs/draw.ts';
import type { Desk } from '#/desktop/desk.ts';
import { EXCHANGE, Reply, cut, dial } from './line.ts';
import { Pane } from './pane.ts';
import { TextScreen } from './screen.ts';
import type { Task } from './task.ts';
import { Stop } from './task.ts';

/* ───────────────────────── What the system lends an application ───────────────────────── */
class Tube {
  c: Computer;
  task: Task;
  loan: Loan;
  constructor(c: Computer, task: Task) {
    this.c = c;
    this.task = task;
    this.loan = c.h.lend();
    /* once the screen is back as it was: the size of the text may be among what changes */
    task.defer(() => queueMicrotask(() => this.loan.end()));
  }
  get(id: string) {
    return this.c.h.get(id);
  }
  private live(): void {
    if (this.task.state !== 'on') throw new Stop();
  }
  /* a setting by its name, those that MONITOR lists; false when it cannot be that */
  set(id: string, v: unknown): boolean {
    this.live();
    return this.loan.set(id, v);
  }
  presets(): string[] {
    return Object.keys(this.c.h.presets());
  }
  preset(name: string): void {
    this.live();
    this.loan.preset(name);
  }
  degauss(): void {
    this.c.h.degauss();
  }
  burn(): void {
    this.live();
    this.loan.burn();
  }
}
/* what every kind of application has */
export abstract class Os {
  c: Computer;
  task: Task;
  /* the command, and what was typed after it, as it was typed */
  name: string;
  line: string;
  monitor?: Tube;
  constructor(c: Computer, task: Task, name: string, line: string) {
    this.c = c;
    this.task = task;
    this.name = name;
    this.line = line;
  }
  /* characters across and down */
  get cols(): number {
    return this.c.c;
  }
  get rows(): number {
    return this.c.r;
  }
  /* aborted when the application ends: for fetch() and the like */
  get signal(): AbortSignal {
    return this.task.ctl.signal;
  }
  /* the whole disk, for what load() and save() do not cover */
  get disk(): Disk {
    return this.c.disk;
  }
  /* the text of a file, or null */
  load(name: string): string | null {
    if (away(name)) return null;
    const p = this.disk.find(name);
    return p === null ? null : this.disk.get(p);
  }
  /* false when the file is protected, on another drive, or when the browser could not keep it */
  save(name: string, text: string): boolean {
    const D = this.disk,
      p = D.path(name);
    if (!p || away(name) || D.d.has(p) || D.attr(p).includes('R')) return false;
    this.c.h.disk(3);
    return D.put(p, text);
  }
  /* hands a file to the person's own computer, as EXPORT does */
  send(name: string, text: string): void {
    void this.c.h.save(name, text);
  }
  /* to the clipboard of that computer; false when the browser refuses */
  copy(text: string): Promise<boolean> {
    return this.task.wait((ok) => void this.c.h.copy(text).then(ok, () => ok(false)));
  }
  beep(freq = 880, sec = 0.1): void {
    this.c.h.beep(freq, sec);
  }
  tone(freq: number, sec: number, voice?: Voice): void {
    this.c.h.tone(freq, sec, voice);
  }
  /* notes, as PLAY takes them; null stops them */
  music(tune: string | null, loop = false): void {
    this.c.h.music(tune, loop);
  }
  /* the monitor; what is changed here goes back when the application ends */
  get tube(): Tube {
    return (this.monitor ??= new Tube(this.c, this.task));
  }
  /* ── outside ── */
  /* What the modem says while it calls. An application that has the screen puts its own in place
     of this one to show it. */
  modem: (said: string) => void = () => {};
  /* it makes its own call when nobody holds the line, and hangs up when it ends */
  dials = false;
  /* Reads an address of the Web, over the line that Modem or DIAL holds. It fails when there is no
     answer at all; ok tells whether the answer is a good one. */
  async fetch(url: string): Promise<Reply> {
    const { c, signal } = this;
    if (!c.online && !this.dials) throw cut('NO CARRIER');
    const got = c.h.fetch(url, c.cmos.phone, signal).then(
      (g) => ({ g, e: null }),
      (e: unknown) => ({ g: null, e }),
    );
    if (!c.online) {
      this.task.defer(() => {
        if (c.online) c.h.relay();
        c.online = false;
      });
      await dial(
        this,
        c.cmos.phone || EXCHANGE,
        got.then((r) => (r.g ? ('down' in r.g ? r.g.down : '') : 'NO CARRIER')),
      );
    }
    const { g, e } = await this.task.wait<Awaited<typeof got>>((ok) => void got.then(ok));
    if (!g) throw e;
    if ('down' in g) {
      if (g.down === 'NO CARRIER') c.online = false;
      throw cut(g.down);
    }
    c.received(g.body.byteLength);
    return new Reply(g);
  }
  /* the same as sleep, but a key ends it: gives that key, or '' */
  abstract pause(ms: number): Promise<string>;
  /* machine time, in ms */
  abstract sleep(ms: number): Promise<void>;
  /* The next key: a character, or a name such as Enter, ArrowUp or Escape. Ctrl+C never gets
     here, it stops the application. */
  abstract key(): Promise<string>;
}

type Printed = [char: string, fg?: number];
/* at the prompt */
export class CommandOs extends Os {
  /* what it printed, when a filter or a file is waiting for it */
  sink: Printed[] | null = null;
  /* the key it waits for */
  want: ((k: string) => void) | null = null;
  /* what say() and its like add to the queue goes to the filter, if there is one */
  out(f: () => void): void {
    this.task.check();
    const { out } = this.c,
      n = out.length;
    f();
    if (this.sink) this.sink.push(...(out.splice(n) as Printed[]));
  }
  /* a line, wrapped to the screen; ink is one of the sixteen colours */
  print(s: string | number = '', ink?: number): void {
    this.out(() => this.c.say(String(s), ink));
  }
  /* the same without a new line after it */
  put(s: string | number, ink?: number): void {
    this.out(() => this.c.part(String(s), ink));
  }
  /* a line in red, and what IF ERRORLEVEL 1 sees */
  error(s: string): void {
    this.out(() => this.c.err(s));
  }
  cls(): void {
    this.task.check();
    this.c.do(() => this.c.cls());
  }
  /* the line typed after a question */
  ask(question = ''): Promise<string> {
    return this.task.wait((ok) => this.c.do(() => this.c.ask(question, ok)));
  }
  override sleep(ms: number): Promise<void> {
    return this.task.wait((ok) => {
      this.c.wait(ms);
      this.c.do(ok);
    });
  }
  /* what is left of a pause, in seconds, and what follows */
  timer: { left: number; ok: () => void } | null = null;
  override dials = true;
  override modem = (said: string): void => {
    this.task.check();
    this.c.say(said, 8);
  };
  override pause(ms: number): Promise<string> {
    return this.task.wait<string>((ok) =>
      this.c.do(() => {
        const end = (k: string) => {
          this.want = this.timer = null;
          ok(k);
        };
        this.want = end;
        this.timer = { left: ms / 1000, ok: () => end('') };
      }),
    );
  }
  /* called by the system */
  tick(dt: number): void {
    const { timer: t } = this;
    if (t && (t.left -= dt) <= 0) t.ok();
  }
  override key(): Promise<string> {
    return this.task.wait<string>((ok) =>
      this.c.do(() => {
        this.want = (k) => {
          this.want = null;
          ok(k);
        };
      }),
    );
  }
}

/* What holds the screen, or a window. It either waits for keys one by one, or for frames; then
   keys() gives those typed since the last one. */
export abstract class ScreenOs extends Os {
  /* seconds since it started, and since the last frame */
  time = 0;
  dt = 0;
  /* where the mouse is, and the button that is down: 1, or 2 for the other one */
  mouse = { x: 0, y: 0, b: 0 };
  /* the button that went down and that nobody has asked about yet, and where; late is one that
     came since the last frame, for the next */
  press = 0;
  from = { x: 0, y: 0 };
  late = 0;
  queue: string[] = [];
  turned = 0;
  /* it has read the keys at least once */
  reads = false;
  want: ((k: string) => void) | null = null;
  next: ((go: boolean) => void) | null = null;
  timers: { at: number; ok: () => void }[] = [];
  /* a command line to run once it is over */
  then: string | null = null;
  /* false when it is time to leave: save what has to be, and return */
  frame(): Promise<boolean> {
    if (!this.reads && this.queue.includes('Escape')) this.task.close();
    return this.task.wait<boolean>((ok) => (this.next = ok), false);
  }
  /* '' when it is time to leave, and Resize when the screen has changed size: draw it again */
  override key(): Promise<string> {
    this.reads = true;
    return this.task.wait<string>((ok) => {
      const k = this.queue.shift();
      if (k === undefined) this.want = ok;
      else ok(k);
    }, '');
  }
  /* the keys typed since the last call */
  keys(): string[] {
    this.reads = true;
    return this.queue.splice(0);
  }
  /* the button that went down since the last call, or 0 */
  clicked(): number {
    const b = this.press;
    this.press = 0;
    this.late = 0;
    return b;
  }
  /* lines the wheel turned by since the last call, down when more than zero */
  wheeled(): number {
    const n = Math.trunc(this.turned);
    this.turned -= n;
    return n;
  }
  /* a key is down now: a small letter, or a name such as ArrowLeft */
  held(k: string): boolean {
    return this.c.held.has(k);
  }
  override sleep(ms: number): Promise<void> {
    return this.task.wait((ok) => this.timers.push({ at: this.time + ms / 1000, ok }));
  }
  override pause(ms: number): Promise<string> {
    return this.task.wait<string>((ok) => {
      const key = (k: string) => {
        this.want = null;
        this.timers = this.timers.filter((t) => t !== timer);
        ok(k);
      };
      const timer = {
        at: this.time + ms / 1000,
        ok: () => {
          if (this.want === key) this.want = null;
          ok('');
        },
      };
      this.want = key;
      this.timers.push(timer);
    });
  }
  /* a tune that repeats stops with the application */
  override music(tune: string | null, loop = false): void {
    super.music(tune, loop);
    const { h } = this.c,
      mine = h.player().on;
    if (loop && mine)
      this.task.defer(() => {
        if (h.player().on === mine) h.music(null);
      });
  }
  /* leaves the screen to a command once the application is over */
  exec(line: string): void {
    this.then = line;
  }
  /* ── what the system calls ── */
  push(k: string): void {
    const { want } = this;
    if (want) {
      this.want = null;
      want(k);
    } else if (this.queue.length < 64) this.queue.push(k);
  }
  tick(dt: number): void {
    this.time += dt;
    const due = this.timers.filter((t) => t.at <= this.time);
    if (due.length) {
      this.timers = this.timers.filter((t) => t.at > this.time);
      for (const t of due) t.ok();
    }
    const { next } = this;
    if (!next) return;
    this.next = null;
    this.press = this.late;
    this.late = 0;
    this.dt = Math.min(0.1, dt);
    next(true);
  }
  point(x: number, y: number, b: number): void {
    const m = this.mouse;
    if (b && !m.b) {
      this.late = b;
      this.from = { x, y };
    }
    m.x = x;
    m.y = y;
    m.b = b;
  }
}
/* the whole screen */
export abstract class FullOs extends ScreenOs {
  /* another program takes the screen, then gives it back */
  run(p: Program): Promise<void> {
    const { c, task } = this,
      own = c.prog;
    return task.wait<void>((ok) => {
      let back = false;
      const end = p.end?.bind(p);
      p.then = () => {
        back = true;
        if (own) {
          c.start(own);
          if (own.cells) this.push('Resize');
        }
        ok();
      };
      /* a machine that restarts ends the program and never comes back here */
      p.end = () => {
        end?.();
        queueMicrotask(() => back || task.kill());
      };
      c.prog = null;
      c.start(p);
    });
  }
}
export class TextOs extends FullOs {
  screen: TextScreen;
  /* draws everything; needed under a question, when the screen changes size */
  paint: (() => void) | null = null;
  constructor(c: Computer, task: Task, name: string, line: string) {
    super(c, task, name, line);
    this.screen = new TextScreen(c, task);
  }
  /* A line typed on row y after a question, starting with v; null when Esc is pressed. */
  async input(y: number, label: string, v = '', at = 0x0e): Promise<string | null> {
    for (;;) {
      const s = ` ${label}${v}`;
      this.screen.row(y, s.length < this.cols ? s : ' ' + s.slice(2 - this.cols), at);
      this.screen.cursor(Math.min(this.cols - 1, s.length), y);
      const k = await this.key();
      if (!k || k === 'Escape') return null;
      if (k === 'Enter') return v.trim();
      if (k === 'Resize') this.paint?.();
      else if (k === 'Backspace') v = v.slice(0, -1);
      else if (k.length === 1 && v.length < 200) v += k;
    }
  }
  /* a question on row y that Y or Enter answers */
  async sure(y: number, label: string, at = 0x0e): Promise<boolean> {
    for (;;) {
      this.screen.row(y, ` ${label} (Y/N)`, at);
      const k = await this.key();
      if (k === 'Resize') this.paint?.();
      if (k === 'Enter' || k === 'y' || k === 'Y') return true;
      if (!k || k === 'Escape' || k === 'n' || k === 'N') return false;
    }
  }
}
export class PixelOs extends FullOs {
  /* every dot across, 200 or 240 units down, in sixteen colours; colours in between are mixed */
  screen: Gx;
  /* 320 by 200 whatever the display, in any colour: for games */
  grid: G2;
  constructor(c: Computer, task: Task, name: string, line: string) {
    super(c, task, name, line);
    this.screen = new Gx(c);
    this.grid = new G2(c);
  }
}

/* a window of the desktop */
export class WindowOs extends ScreenOs {
  win: Pane;
  desk: Desk;
  /* what the bar of the window says */
  title: string;
  /* the window is the one that has the keys */
  front = false;
  constructor(
    c: Computer,
    task: Task,
    name: string,
    line: string,
    desk: Desk,
    title: string,
    w: number,
    h: number,
  ) {
    super(c, task, name, line);
    this.desk = desk;
    this.modem = (said) => desk.say(said);
    this.title = title;
    this.win = new Pane(this, w, h);
  }
  override frame(): Promise<boolean> {
    this.win.show();
    return super.frame();
  }
  override key(): Promise<string> {
    this.win.show();
    return super.key();
  }
  /* a few words in the menu bar, for a moment */
  say(s: string): void {
    this.desk.say(s);
  }
  /* A box that must be answered: gives the label of the button. The first one should change
     nothing, for Esc presses it; Enter presses the last. */
  alert(lines: string | string[], ...buttons: string[]): Promise<string> {
    return this.task.wait<string>((ok) => {
      this.desk.ask(
        'note',
        [lines].flat(),
        (buttons.length ? buttons : ['OK']).map((s) => [s, () => ok(s)]),
      );
      const mine = this.desk.alert;
      this.task.defer(() => {
        if (this.desk.alert === mine) this.desk.alert = null;
      });
    }, '');
  }
}
