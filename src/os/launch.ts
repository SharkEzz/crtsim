import type { Computer } from '#/machine/computer.ts';
import type { Job } from '#/machine/types.ts';
import type { App, CommandApp } from './app.ts';
import { CommandOs } from './os.ts';
import { Task } from './task.ts';

/* what to say of an application that failed */
export const blame = (name: string, e: unknown) =>
  `${name.toUpperCase()}: ${(e instanceof Error && e.message) || 'internal error'}`;

/* at the prompt, an application is a job: the prompt comes back when it is done */
function command(c: Computer, name: string, a: CommandApp, args: string[], line: string): void {
  const task = new Task(),
    os = new CommandOs(c, task, name, line),
    job: Job = {
      step() {},
      /* only heard while it waits for a key; otherwise what is typed waits for the next line,
         and Esc breaks */
      get text() {
        const { want } = os;
        return want ? (s: string) => want(s[0] === '\n' ? 'Enter' : s[0]) : undefined;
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
export function launch(c: Computer, name: string, a: App, args: string[], line: string): void {
  command(c, name, a, args, line);
}
