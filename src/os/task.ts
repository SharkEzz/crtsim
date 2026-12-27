/* ───────────────────────── The life of an application ─────────────────────────
   An application is an async function that waits for the system and for nothing else: a line, a
   key, the next frame. That is where it can be stopped. */

/* thrown into an application that must end; it passes through its finally blocks */
export class Stop extends Error {}

interface Wait {
  close(): void;
  kill(): void;
}
export class Task {
  /* closing: the next thing it waits for says so, which leaves it time to save; the one after
     that stops it */
  state: 'on' | 'closing' | 'over' = 'on';
  told = false;
  waits = new Set<Wait>();
  ctl = new AbortController();
  /* what to put back when it ends, however it ends */
  after: (() => void)[] = [];
  /* A promise that arm() keeps. closed is what it gives when the application is being closed;
     without it, the application stops there. */
  wait<T>(arm: (ok: (v: T) => void) => void, closed?: T): Promise<T> {
    return new Promise<T>((ok, no) => {
      const kill = () => no(new Stop()),
        close = () => {
          if (closed === undefined || this.told) return kill();
          this.told = true;
          ok(closed);
        };
      if (this.state === 'over') return kill();
      if (this.state === 'closing') return close();
      const w: Wait = { close, kill };
      this.waits.add(w);
      arm((v) => {
        if (this.waits.delete(w)) ok(v);
      });
    });
  }
  /* before anything that shows: an application that is over has no say any more */
  check(): void {
    if (this.state === 'over') throw new Stop();
  }
  /* registers a cleanup hook, or runs it immediately if the task is already ending */
  defer(f: () => void): void {
    if (this.state !== 'on') {
      try {
        f();
      } catch (e) {
        console.error(e);
      }
      return;
    }
    this.after.push(f);
  }
  clean(): void {
    for (const f of this.after.splice(0))
      try {
        f();
      } catch (e) {
        console.error(e);
      }
  }
  /* asks it to end */
  close(): void {
    if (this.state !== 'on') return;
    this.state = 'closing';
    this.halt((w) => w.close());
  }
  /* ends it, wherever it is */
  kill(): void {
    if (this.state === 'over') return;
    this.state = 'over';
    this.halt((w) => w.kill());
  }
  halt(f: (w: Wait) => void): void {
    this.clean();
    this.ctl.abort();
    const L = [...this.waits];
    this.waits.clear();
    L.forEach(f);
  }
  /* done gets what went wrong, or null; it is not called for an application that was killed */
  run(main: () => Promise<void> | void, done: (e: unknown) => void): void {
    const end = (e: unknown) => {
      if (this.state === 'over') {
        if (e && !(e instanceof Stop)) console.error(e);
        return;
      }
      this.state = 'over';
      this.clean();
      done(e instanceof Stop ? null : e);
    };
    (async () => main())().then(() => end(null), end);
  }
}
