import type { Computer } from '#/machine/computer.ts';
import type { Disk } from '#/machine/disk.ts';
import type { Voice } from '#/machine/types.ts';
import type { Task } from './task.ts';

/* ───────────────────────── What the system lends an application ───────────────────────── */
/* what every kind of application has */
export abstract class Os {
  c: Computer;
  task: Task;
  /* the command, and what was typed after it, as it was typed */
  name: string;
  line: string;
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
    const p = this.disk.find(name);
    return p === null ? null : this.disk.get(p);
  }
  /* false when the file is protected, or when the browser could not keep it */
  save(name: string, text: string): boolean {
    const D = this.disk,
      p = D.path(name);
    if (!p || D.d.has(p) || D.attr(p).includes('R')) return false;
    this.c.h.disk(3);
    return D.put(p, text);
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
