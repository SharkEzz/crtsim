import type { Computer } from '#/machine/computer.ts';
import type { Job, Program } from '#/machine/types.ts';
import type { CommandApp, ScreenApp } from './app.ts';
import type { FullOs } from './os.ts';
import { CommandOs, PixelOs, TextOs } from './os.ts';
import { Task } from './task.ts';

/* what to say of an application that failed */
export const blame = (name: string, e: unknown) =>
  `${name.toUpperCase()}: ${(e instanceof Error && e.message) || 'internal error'}`;

/* at the prompt, an application is a job: the prompt comes back when it is done */
function command(c: Computer, name: string, a: CommandApp, args: string[], line: string): void {
  const task = new Task(),
    os = new CommandOs(c, task, name, line),
    job: Job = {
      step: (dt) => os.tick(dt),
      /* only heard while it waits for a key; otherwise what is typed waits for the next line,
         and Esc breaks */
      get text() {
        const { want } = os;
        return want
          ? (s: string) => {
              if (s) want(s[0] === '\n' ? 'Enter' : s[0]);
            }
          : undefined;
      },
      get key() {
        return os.want ?? undefined;
      },
      brk: () => task.kill(),
      end: () => task.kill(),
    };
  /* a filter or a file that waits for what it prints sets this once it is launched */
  let give: ((got: [char: string, fg?: number][]) => void) | null = null;
  c.sh.launched = (f) => {
    os.sink = [];
    give = f;
  };
  c.do(() => {
    c.job = job;
    task.run(
      () => a.main(os, args),
      (e) => {
        if (e) {
          console.error(e);
          os.sink = null;
          c.err(blame(name, e));
        }
        c.do(() => {
          c.job = null;
          if (os.sink) give?.(os.sink);
          c.do(() => c.idle());
        });
      },
    );
  });
}
/* what a line typed at the prompt would do, once the screen is free */
export function typed(c: Computer, line: string): void {
  c.line = '';
  c.do(() => {
    c.rd = null;
    c.say(line);
    c.exec(line);
    c.do(() => c.idle());
  });
}
/* with the screen, it is a program like the others */
export function program(
  c: Computer,
  name: string,
  a: ScreenApp,
  args: string[],
  line: string,
): Program {
  const task = new Task();
  let os: FullOs, main: () => Promise<void> | void;
  if (a.kind === 'text') {
    const o = (os = new TextOs(c, task, name, line));
    main = () => a.main(o, args);
  } else {
    const o = (os = new PixelOs(c, task, name, line));
    main = () => a.main(o, args);
  }
  let started = false,
    /* the screen to give back at the end: a program opened from here takes its place meanwhile */
    home: Computer['back'] = null;
  const over = (e: unknown) => {
      if (e) console.error(e);
      /* someone else has the screen already */
      if (c.prog !== p) return;
      c.quit();
      if (e) {
        const s = blame(name, e);
        if (c.prog) return c.prog.fault?.(s);
        c.do(() => {
          if (c.rd) c.wipe();
          c.rd = null;
          c.err(s);
          c.do(() => c.idle());
        });
      } else if (os.then !== null) {
        const [first = '', ...more] = os.then.trim().split(/\s+/),
          n = first.toLowerCase();
        if (c.prog?.start && c.sh.apps().get(n)?.kind === 'window') return c.prog.start(n, ...more);
        if (c.prog) c.quit();
        typed(c, os.then);
      }
    },
    p = {
      cells: a.kind === 'text',
      fkeys: !!a.fkeys,
      init(_: Computer, again: boolean) {
        c.dirty = true;
        if (again || !started) home = c.back;
        if (os instanceof PixelOs) os.screen.fit();
        if (again) os.push('Resize');
        if (started) return;
        started = true;
        task.run(main, over);
      },
      key(k: string) {
        if (k !== 'Break') return os.push(k);
        task.kill();
        c.quit();
      },
      text(s: string) {
        if (s.length > 1 && a.ctrl?.includes('v')) return os.push('^V' + s);
        for (const ch of s) os.push(ch === '\n' ? 'Enter' : ch);
      },
      tick(dt: number) {
        os.tick(dt);
      },
      /* it has drawn already, when it was its turn */
      draw() {},
      end() {
        if (a.kind === 'text') c.back = home;
        task.close();
      },
    } as Program;
  if (a.ctrl) p.ctrl = a.ctrl;
  if (a.wheel) p.wheel = (n) => void (os.turned += n);
  if (a.mouse)
    p.mouse = (x, y, b) =>
      a.kind === 'text'
        ? os.point(
            Math.max(0, Math.min(c.c - 1, (x / 8) | 0)),
            Math.max(0, Math.min(c.r - 1, (y / c.ch) | 0)),
            b,
          )
        : os.point(x, y / (c.ch / 8), b);
  return p;
}
export function launch(
  c: Computer,
  name: string,
  a: CommandApp | ScreenApp,
  args: string[],
  line: string,
): void {
  if (a.kind === 'command') command(c, name, a, args, line);
  else c.run(program(c, name, a, args, line));
}
