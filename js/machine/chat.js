/* ───────────────────────── Chat ───────────────────────── */
export class Chat {
  constructor(c, url) {
    this.c = c;
    this.m = [];
    const w = c.h.llm(url);
    c.say(`Connected to ${w}. BYE leaves, Esc interrupts.`, 7);
    if (url) c.say('Requests go straight from this browser to that address.', 8);
    c.say();
    this.turn();
  }
  turn() {
    const c = this.c;
    c.job = {
      step: () => {
        c.job = this.j;
        c.ask('YOU> ', (l) => this.send(l.trim()));
      },
      brk: () => {},
    };
    this.j = {
      step: () => this.pump(),
      key: (k) => {
        if (k === 'Escape') this.ab?.abort();
      },
      brk: () => this.ab?.abort(),
    };
  }
  send(l) {
    const c = this.c;
    if (!l) {
      c.job = null;
      this.turn();
      return;
    }
    if (/^(bye|exit|quit)$/i.test(l)) {
      c.job = null;
      c.say('Line closed.', 7);
      c.do(() => c.idle());
      return;
    }
    this.m.push({ role: 'user', content: l });
    this.buf = '';
    this.full = '';
    this.seen = 0;
    this.end = false;
    this.col = 0;
    this.st = 0;
    this.ab = new AbortController();
    c.job = this.j;
    const m = this.m.slice(-16);
    c.h
      .ask(
        m,
        (t) => {
          this.full = t;
        },
        this.ab.signal,
      )
      .then(
        (t) => {
          if (typeof t === 'string') this.full = t;
          this.end = true;
        },
        (e) => {
          this.er = this.ab.signal.aborted ? 'Interrupted.' : e.message || String(e);
          this.end = true;
        },
      );
  }
  pump() {
    const c = this.c;
    const s = this.full.slice(this.seen);
    if (!s && !this.end) {
      this.st += 1;
      if (this.st % 30 === 1 && !this.seen) {
        c.put(this.st % 60 === 1 ? '.' : ' ');
        c.cx = 0;
      }
      return;
    }
    if (s && !this.seen) {
      c.put(' ');
      c.cx = 0;
    }
    this.seen = this.full.length;
    this.buf += s
      .replace(/[“”]/g, '"')
      .replace(/[‘’]/g, "'")
      .replace(/[–—]/g, '-')
      .replace(/…/g, '...')
      .replace(/\*\*|`/g, '')
      .replace(/[^\n\x20-\x7e\u00a0-\u00ff\u2500-\u259f]/g, '');
    const w = c.c - 2;
    let m;
    while (
      (m = this.buf.match(/^(\n|[ ]+|[^\s]+(?=\s))/)) ||
      (this.end && (m = this.buf.match(/^\S+/)))
    ) {
      let x = m[0];
      this.buf = this.buf.slice(x.length);
      if (x === '\n') {
        c.part('\n');
        this.col = 0;
        continue;
      }
      if (this.col + x.length > w) {
        if (x[0] === ' ') {
          continue;
        }
        c.part('\n');
        this.col = 0;
      }
      for (const q of x) {
        if (this.col >= w) {
          c.part('\n');
          this.col = 0;
        }
        c.out.push([q, 13]);
        this.col++;
      }
    }
    if (this.end && !this.buf.trim()) {
      if (this.full) this.m.push({ role: 'assistant', content: this.full });
      else this.m.pop();
      c.out.push(['\n', 13]);
      if (this.er) {
        c.say(this.er, 12);
        this.er = null;
      }
      c.out.push(['\n', 13]);
      c.job = null;
      c.do(() => this.turn());
    }
  }
}
