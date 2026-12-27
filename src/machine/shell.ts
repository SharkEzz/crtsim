import { COMMANDS, INTERNAL, begin, VERSION, base, date, known, runs, time } from './commands.ts';
import type { Computer } from './computer.ts';
import { FULL, away, win } from './disk.ts';
import { ALIAS, HELP } from './help.ts';
import type { App } from '#/os/app.ts';
import { appIn, catalogue, stem } from '#/os/installed.ts';
import { registryRev } from '#/os/registry.ts';

/* ───────────────────────── The shell ─────────────────────────
   What stands between a line typed at the prompt and a command: variables, redirection and
   filters, batch files, and the search for the file that holds the command. */

/* one printed character and its colour */
type Item = [char: string, fg?: number];
/* a batch file that is running: where it has got to, and what %0 to %9 stand for */
interface Frame {
  lines: string[];
  pc: number;
  args: string[];
  /* its lines are never shown: the commands a FOR makes */
  quiet?: boolean;
}
/* commands whose words may hold < > and |, so none of these means redirection there */
const PLAIN = new Set([
  'calc',
  'play',
  'music',
  'todo',
  'chat',
  'ask',
  'rem',
  'if',
  'for',
  'prompt',
]);
/* a line cut at its filters and at the file it is sent to */
function cut(l: string): { cmd: string; pipes: string[]; to: string; append: boolean } {
  const parts = [''];
  let to = '',
    append = false,
    q = false;
  for (let i = 0; i < l.length; i++) {
    const ch = l[i];
    if (ch === '"') q = !q;
    if (!q && ch === '|') {
      parts.push('');
      continue;
    }
    if (!q && ch === '>') {
      append = l[i + 1] === '>';
      to = l.slice(i + (append ? 2 : 1)).trim();
      break;
    }
    parts[parts.length - 1] += ch;
  }
  return { cmd: parts[0].trim(), pipes: parts.slice(1).map((s) => s.trim()), to, append };
}
const text = (l: Item[]) => l.map((o) => o[0]).join('');

export class Shell {
  c: Computer;
  env: Record<string, string> = {};
  echo = true;
  frames: Frame[] = [];
  /* what the last command left: 0 when it went well */
  code = 0;
  /* the command that just ran printed a long list: show it a screenful at a time */
  paged = false;
  /* The command that just ran is an application, which goes on by itself: called with f, it
     gives f what it prints, once it is done, in place of the screen. */
  launched: ((f: (got: Item[]) => void) => void) | null = null;
  private cacheKey = '';
  private whereCache = new Map<string, string>();
  private appsCache: Map<string, App> | null = null;
  constructor(c: Computer) {
    this.c = c;
    this.reset();
  }
  reset(): void {
    this.env = { COMSPEC: 'C:\\COMMAND.COM', PATH: 'C:\\DOS', PROMPT: '$P$G' };
    this.echo = true;
    this.frames = [];
    this.code = 0;
  }
  stop(): void {
    this.frames = [];
    this.echo = true;
  }
  prompt(): string {
    const d = new Date(),
      K: Record<string, string | undefined> = {
        p: win(this.c.disk.cwd),
        g: '>',
        l: '<',
        b: '|',
        q: '=',
        n: 'C',
        d: date(d),
        t: time(d),
        v: VERSION,
        _: '\n',
        e: '\x1b',
        $: '$',
      };
    return (this.env.PROMPT || '$P$G').replace(
      /\$(.)/g,
      (_, k: string) => K[k.toLowerCase()] ?? '',
    );
  }
  /* %1, %NAME% and %% */
  expand(l: string): string {
    const f = this.frames.at(-1);
    return l.replace(/%(%|\d|[A-Za-z_]\w*%)/g, (m, k: string) => {
      if (k === '%') return '%';
      if (/\d/.test(k)) return f ? (f.args[+k] ?? '') : m;
      return this.env[k.slice(0, -1).toUpperCase()] ?? (f ? '' : m);
    });
  }
  /* the next line of the batch file under way; false when there is none */
  step(): boolean {
    for (;;) {
      const f = this.frames.at(-1);
      if (!f) return false;
      if (f.pc >= f.lines.length) {
        this.frames.pop();
        if (!this.frames.length) this.echo = true;
        continue;
      }
      let l = f.lines[f.pc++].trim();
      if (!l || l[0] === ':') continue;
      const hush = l[0] === '@';
      if (hush) l = l.slice(1).trim();
      if (/^(rem\b|::)/i.test(l)) continue;
      if (this.echo && !hush && !f.quiet) {
        this.c.part(this.prompt(), 11);
        this.c.say(l, 15);
      }
      this.c.exec(l);
      return true;
    }
  }
  /* starts a batch file. Without CALL, the one that started it does not go on. */
  batch(p: string, args: string[], call = false): void {
    const t = this.c.disk.get(p);
    if (t === null) return this.c.err('File not found: ' + base(p));
    if (this.frames.length > 12) return this.c.err('Batch files nested too deep');
    if (!call) while (this.frames.length && !this.frames.at(-1)!.quiet) this.frames.pop();
    this.frames.push({ lines: t.split(/\r?\n/), pc: 0, args: [base(p), ...args] });
  }
  /* the directories of the PATH, from the root */
  path(): string[] {
    return (this.env.PATH || '')
      .split(';')
      .map((d) => d.trim().replace(/^c:/i, ''))
      .filter(Boolean)
      .map((d) => '/' + d);
  }
  private syncCache(): void {
    const D = this.c.disk,
      key = `${D.rev}|${D.cwd}|${this.env.PATH || ''}|${registryRev}`;
    if (key === this.cacheKey) return;
    this.cacheKey = key;
    this.whereCache.clear();
    const dirs = [D.cwd, ...this.path().map((d) => D.path(d))];
    for (const d of new Set(dirs))
      for (const e of D.list(d))
        if (!e.dir && /\.(COM|EXE)$/.test(e.n)) {
          const r = runs(D.get(e.p)!);
          if (r && !this.whereCache.has(r)) this.whereCache.set(r, e.p);
        }
    this.appsCache = null;
  }
  /* where the file of a command is, looking where the shell does; null when it is nowhere */
  where(name: string): string | null {
    this.syncCache();
    return this.whereCache.get(name) ?? null;
  }
  /* the applications there are, by name */
  apps(): Map<string, App> {
    this.syncCache();
    return (this.appsCache ??= catalogue(this.c.disk, this.c.h, (n) => this.whereCache.has(n)));
  }
  /* the one that opens a file, going by the end of its name */
  opener(p: string): string | null {
    for (const [n, a] of this.apps())
      if (a.kind !== 'command' && a.opens?.some((e) => p.endsWith(e))) return n;
    return null;
  }
  /* the file a typed name stands for: here first, then along the PATH */
  locate(n: string): string | null {
    const D = this.c.disk,
      ext = /\.[^.\\/]+$/.test(n) ? [''] : ['.COM', '.EXE', '.BAT', '.BAS', '.MUS'],
      dirs = /[\\/]/.test(n) ? [''] : ['', ...this.path().map((d) => d + '/')];
    for (const d of dirs)
      for (const e of ext) {
        const p = D.path(d + n + e);
        if (D.get(p) !== null) return p;
      }
    return D.find(n, ['.BAT', '.BAS', '.MUS']);
  }
  /* a line, with its variables, its filters and the file it writes to */
  exec(raw: string): void {
    const c = this.c,
      l = this.expand(raw.trim());
    if (!l) return;
    const first = l.split(/\s+/)[0].toLowerCase(),
      { cmd, pipes, to, append } =
        l[0] === '=' || PLAIN.has(first) ? { cmd: l, pipes: [], to: '', append: false } : cut(l),
      n = c.out.length;
    this.paged = false;
    this.code = 0;
    this.launched = null;
    this.one(cmd);
    if (!pipes.length && !to && !this.paged) return;
    const later = this.launched as Shell['launched'];
    if (later) return later((got) => this.filter(got, pipes, to, append));
    /* what it printed is taken back; pauses and deferred work stay where they were */
    const got = c.out.splice(n);
    for (const o of got) if (typeof o[0] !== 'string') c.out.push(o);
    this.filter(
      got.filter((o): o is Item => typeof o[0] === 'string'),
      pipes,
      to,
      append,
    );
  }
  /* what a command printed, through its filters, then to a file or to the screen */
  filter(got: Item[], pipes: string[], to: string, append: boolean): void {
    const c = this.c;
    let lines: Item[][] = [[]],
      more = this.paged;
    for (const o of got) {
      if (o[0] === '\n') lines.push([]);
      else lines.at(-1)!.push(o);
    }
    if (!lines.at(-1)!.length) lines.pop();
    for (const p of pipes) {
      const [f = '', ...a] = p.split(/\s+/),
        fl = f.toLowerCase(),
        k = Object.hasOwn(ALIAS, fl) ? ALIAS[fl] : fl;
      if (!['more', 'sort', 'find'].includes(k) || this.where(k) === null) {
        c.err('Bad command or file name: ' + f.toUpperCase());
        return;
      }
      if (k === 'more') more = true;
      else if (k === 'sort') {
        lines.sort((x, y) => (text(x) < text(y) ? -1 : text(x) > text(y) ? 1 : 0));
        if (a.some((s) => /^\/r$/i.test(s))) lines.reverse();
      } else {
        const w = (p.match(/"([^"]*)"/)?.[1] ?? a.find((s) => s[0] !== '/') ?? '').toLowerCase(),
          not = a.some((s) => /^\/v$/i.test(s));
        lines = lines.filter((x) => text(x).toLowerCase().includes(w) !== not);
      }
    }
    if (to) {
      if (/^nul$/i.test(to)) return;
      if (away(to)) return this.elsewhere(to);
      const p = c.disk.path(to),
        old = append ? (c.disk.get(p) ?? '') : '';
      if (!p || c.disk.d.has(p)) return c.err('File creation error');
      if (c.disk.attr(p).includes('R')) return c.err('Access denied: ' + base(p));
      const t = lines.map(text).join('\n');
      if (!c.disk.put(p, old && t ? old + '\n' + t : old || t)) c.err(FULL);
      return;
    }
    if (more) this.page(lines);
    else this.print(lines);
  }
  print(lines: Item[][]): void {
    for (const l of lines) {
      this.c.out.push(...l);
      this.c.out.push(['\n', 7]);
    }
  }
  /* a screenful, then a key for the next */
  page(lines: Item[][]): void {
    const c = this.c,
      n = c.r - 1;
    this.print(lines.slice(0, n));
    if (lines.length <= n) return;
    c.part('-- More --', 14);
    c.choose(
      '',
      (k) => {
        c.wipe();
        if (k !== '\x1b') this.page(lines.slice(n));
      },
      true,
    );
  }
  /* Something on another drive than C, given with its letter: the two for diskettes are empty,
     and there is nothing behind the others. */
  elsewhere(p: string): void {
    const d = p[0].toLowerCase();
    if (d === 'a' || d === 'b') this.notReady(d);
    else this.c.err('Invalid drive specification');
  }
  /* a drive with nothing in it */
  notReady(d: 'a' | 'b'): void {
    const c = this.c;
    c.h.disk(3, d);
    c.wait(1600);
    c.say();
    c.say(`Not ready reading drive ${d.toUpperCase()}`, 12);
    c.part('Abort, Retry, Fail? ', 7);
    c.choose('ARF', (k) => {
      if (k === 'R') this.notReady(d);
      else if (k === 'F') c.err('Invalid drive specification');
    });
  }
  /* one command, already cut from its filters */
  one(l: string): void {
    const c = this.c,
      D = c.disk;
    if (l[0] === '=') return COMMANDS.calc(c, [], l.slice(1));
    let [c0 = '', ...a] = l.split(/\s+/),
      rest = l.slice(c0.length).trim(),
      k = c0.toLowerCase();
    /* ECHO. and CD.. and CD\ are written without a space */
    const glued = /^(echo)(\..*)$|^(cd)(\.\.|[\\/].*)$/i.exec(c0);
    if (glued) {
      k = (glued[1] || glued[3]).toLowerCase();
      a = [glued[2] || glued[4], ...a];
      rest = (a[0] + ' ' + rest).trim();
    }
    if (k === 'c:') return;
    if (Object.hasOwn(ALIAS, k)) k = ALIAS[k];
    /* a colon after a letter means a drive, except in what is written for someone to read, and in
       the voices of a tune */
    const far = [c0, ...a].find(away);
    if (far && !['chat', 'echo', 'rem', 'play'].includes(k)) return this.elsewhere(far);
    switch (k) {
      case 'if': {
        const m = /^(not\s+)?(?:exist\s+(\S+)|errorlevel\s+(\d+)|(\S*?)==(\S*))\s+(.+)$/i.exec(
          rest,
        );
        if (!m) return c.err('IF EXIST name command');
        const yes = m[2]
          ? D.glob(m[2]).length > 0 || D.d.has(D.path(m[2]))
          : m[3]
            ? this.code >= +m[3]
            : m[4] === m[5];
        if (yes !== !!m[1]) this.exec(m[6]);
        return;
      }
      case 'goto': {
        let idx = this.frames.length - 1;
        while (idx >= 0 && this.frames[idx].quiet) idx--;
        const f = idx >= 0 ? this.frames[idx] : undefined,
          w = (a[0] || '').replace(/^:/, '').toLowerCase();
        if (!f) return;
        const i = f.lines.findIndex((s) => s.trim().toLowerCase().split(/\s+/)[0] === ':' + w);
        if (i < 0) {
          this.stop();
          return c.err('Label not found: ' + w.toUpperCase());
        }
        this.frames.length = idx + 1;
        f.pc = i + 1;
        return;
      }
      case 'call': {
        const p = a[0] && this.locate(a[0]);
        if (!p || !p.endsWith('.BAT')) return c.err('CALL and the name of a batch file');
        return this.batch(p, a.slice(1), true);
      }
      case 'shift':
        this.frames.at(-1)?.args.shift();
        return;
      case 'for': {
        const m = /^%(\w)\s+in\s*\(([^)]*)\)\s*do\s+(.+)$/i.exec(rest);
        if (!m) return c.err('FOR %F IN (*.TXT) DO TYPE %F');
        if (this.frames.length > 12) return c.err('Batch files nested too deep');
        const items = m[2]
          .split(/[\s,]+/)
          .filter(Boolean)
          .flatMap((s) =>
            /[*?]/.test(s) ? D.glob(s).map((p) => '\\' + p.replace(/\//g, '\\')) : [s],
          );
        this.frames.push({
          lines: items.map((s) => m[3].replace(new RegExp('%' + m[1], 'gi'), () => s)),
          pc: 0,
          args: this.frames.at(-1)?.args ?? [],
          quiet: true,
        });
        return;
      }
    }
    if (Object.hasOwn(INTERNAL, k)) return INTERNAL[k](c, a, rest);
    const p = this.locate(c0);
    if (p) {
      const by = this.opener(p),
        path = win('/' + p).slice(3),
        exe = /\.(COM|EXE)$/.test(p),
        own = exe ? appIn(D, p, c.h) : null;
      /* a program comes from the disk */
      if (by || own || exe) c.read(this.loads(p));
      if (by) return begin(c, by, this.apps().get(by)!, [path], path);
      if (own) return begin(c, stem(p), own, a, rest);
      if (exe) {
        const r = runs(D.get(p)!);
        return r && Object.hasOwn(COMMANDS, r)
          ? COMMANDS[r](c, a, rest)
          : c.err('Cannot execute ' + base(p));
      }
      if (p.endsWith('.BAT')) return this.batch(p, a);
      if (p.endsWith('.BAS')) return INTERNAL.run(c, ['/' + p], '/' + p);
      if (p.endsWith('.MUS')) return this.one('play /' + p);
      if (p.endsWith('.TXT')) return INTERNAL.type(c, ['/' + p], '/' + p);
    }
    /* a command that is known but whose file is gone runs wherever the file was copied to */
    const knownCmd = Object.hasOwn(COMMANDS, k),
      q = knownCmd ? this.where(k) : null;
    if (q) {
      c.read(this.loads(q));
      return COMMANDS[k](c, a, rest);
    }
    const g = known(c).find(
      (h) => h[0] === k[0] && (h.startsWith(k.slice(0, 3)) || k.startsWith(h.slice(0, 3))),
    );
    c.err(
      `Bad command or file name: ${c0.toUpperCase()}.` +
        (knownCmd
          ? ' Its file is gone from C:\\DOS.'
          : g
            ? ` Did you mean ${g.toUpperCase()}?`
            : ' Type HELP.'),
    );
  }
  /* how long a program takes to come from the disk: the heads find it, then read it */
  loads(p: string | null): number {
    return Math.min(3, 0.35 + ((p && this.c.disk.get(p)?.length) || 0) / 16000);
  }
  help(w?: string): void {
    const c = this.c,
      wl = w?.toLowerCase();
    w = wl && (Object.hasOwn(ALIAS, wl) ? ALIAS[wl] : wl);
    const apps = this.apps(),
      text = w && (apps.get(w)?.help ?? (Object.hasOwn(HELP, w) ? HELP[w][1] : undefined));
    if (w && text) {
      c.say(w.toUpperCase(), 15);
      return c.say(text, 7);
    }
    const g: Record<string, string[]> = Object.create(null);
    for (const k of known(c))
      (g[apps.get(k)?.group ?? (Object.hasOwn(HELP, k) ? HELP[k][0] : undefined) ?? 'Apps'] ??=
        []).push(k.toUpperCase());
    for (const k in g) {
      let x = 8;
      c.part(k.padEnd(8), 15);
      for (const n of g[k]) {
        if (x + n.length + 2 > c.c) {
          c.out.push(['\n', 7]);
          c.part(' '.repeat(8), 7);
          x = 8;
        }
        c.part(n + '  ', 11);
        x += n.length + 2;
      }
      c.out.push(['\n', 7]);
    }
    c.say('HELP and a word explains it, such as HELP DESK.', 14);
  }
}
