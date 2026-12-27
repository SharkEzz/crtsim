import { META } from '#/config/settings.ts';
import type { Settings } from '#/config/settings.ts';
import { Desk } from '#/desktop/desk.ts';
import type { App } from '#/os/app.ts';
import '#/os/found.ts';
import { launch } from '#/os/launch.ts';
import { watch } from '#/os/registry.ts';
import { PROGS } from '#/programs/effects.ts';
import { Basic, BErr } from './basic.ts';
import { Chat } from './chat.ts';
import type { Computer } from './computer.ts';
import { CLUSTER, FULL, ROOM, SYSTEM, win } from './disk.ts';
import { Editor } from './editor.ts';
import { ALIAS, HELP } from './help.ts';
import { ROM } from './rom.ts';

/* ───────────────────────── Commands ─────────────────────────
   Every command but those of the shell itself is a file in C:\DOS. The shell runs what the
   file says it is, so a renamed file still works and a deleted one takes its command away.
   help.ts holds what HELP says of each. */
type Run = (c: Computer, a: string[], rest: string) => void;

/* what MODE takes: columns, or lines */
const BY_LINES: Record<string, Settings['mode'] | undefined> = {
  40: 'cga40',
  80: 'cga80',
  240: 'tv40',
  400: 'hi80',
  480: 'vga',
};
export const VERSION = 'ORISON DOS Version 3.00';
export const base = (p: string) => p.slice(p.lastIndexOf('/') + 1);
const z = (n: number) => String(n).padStart(2, '0');
export const date = (d: Date) =>
  `${d.toLocaleDateString('en-GB', { weekday: 'short' })} ${d.getMonth() + 1}-${z(d.getDate())}-${d.getFullYear()}`;
export const time = (d: Date) =>
  `${d.getHours()}:${z(d.getMinutes())}:${z(d.getSeconds())}.${z(Math.floor(d.getMilliseconds() / 10))}`;
/* a file named on the command line: the path, or null after saying why not */
function need(c: Computer, a: string[], rest: string, ext: string[] = []): string | null {
  if (!a[0]) {
    c.err('Which file? DIR lists them.');
    return null;
  }
  const p = c.disk.find(rest, ext) || c.disk.find(a[0], ext);
  if (!p) c.err('File not found: ' + a[0]);
  return p;
}
const flags = (a: string[]) => {
  const f = a.filter((s) => s[0] === '/').map((s) => s.slice(1).toUpperCase());
  return { f, rest: a.filter((s) => s[0] !== '/') };
};

/* the shell's own commands: no file, they cannot be lost */
export const INTERNAL: Record<string, Run> = {
  dir(c, a0) {
    const D = c.disk,
      { f, rest: a } = flags(a0),
      wide = f.includes('W'),
      all = f.some((s) => s[0] === 'A');
    let d = D.cwd,
      only: Set<string> | null = null;
    if (a[0]) {
      if (/[*?]/.test(a[0])) {
        const i = Math.max(a[0].lastIndexOf('\\'), a[0].lastIndexOf('/'));
        d = D.path(a[0].slice(0, i + 1) || '.');
        only = new Set(D.glob(a[0]));
      } else {
        d = D.path(a[0]);
        if (D.get(d) !== null) {
          only = new Set([d]);
          d = d.slice(0, Math.max(0, d.lastIndexOf('/')));
        } else if (!D.d.has(d) && d) return c.err('File not found: ' + a[0]);
      }
    }
    c.read(0.6);
    const L = D.list(d).filter(
      (e) => (only ? only.has(e.p) : true) && (all || e.dir || !D.attr(e.p).includes('H')),
    );
    c.say(` Volume in drive C is ${D.label || 'unnamed'}`, 7);
    c.say(' Directory of ' + win(d), 7);
    c.say();
    if (!L.length) c.say('File not found', 7);
    const col = (e: (typeof L)[number]) =>
      e.dir
        ? 11
        : /BAS$/.test(e.n)
          ? 14
          : /MUS$/.test(e.n)
            ? 13
            : /(COM|EXE|SYS)$/.test(e.n)
              ? 9
              : 10;
    if (wide) {
      const w = 22,
        n = Math.max(1, Math.floor((c.c - 1) / w));
      L.forEach((e, i) => {
        c.part((e.dir ? '[' + e.n + ']' : e.n).padEnd(w).slice(0, w), col(e));
        if (i % n === n - 1 || i === L.length - 1) c.out.push(['\n', 7]);
      });
    } else
      for (const e of L) {
        const dt = e.m ? new Date(e.m) : null;
        c.say(
          ` ${e.n.padEnd(20)}${e.dir ? '   <DIR>' : String(e.s).padStart(8)}${c.c > 50 ? '  ' + (dt ? dt.toLocaleDateString('en-CA') + '  ' + dt.toTimeString().slice(0, 5) : e.dir ? '' : '1984-03-12  12:00') : ''}`,
          col(e),
        );
      }
    const n = L.filter((e) => !e.dir).length;
    c.say(
      `${String(n).padStart(9)} file${n === 1 ? '' : 's'}${String(D.room()).padStart(12)} bytes free`,
      7,
    );
    if (f.includes('P')) c.sh.paged = true;
  },
  cd(c, a) {
    const D = c.disk;
    if (!a[0]) return c.say(win(D.cwd));
    const p = D.path(a[0]);
    if (p && !D.d.has(p)) return c.err('Invalid directory');
    D.cwd = p;
  },
  md(c, a) {
    if (!a[0]) return c.err('MD and a name');
    const p = c.disk.path(a[0]);
    if (c.disk.d.has(p) || c.disk.get(p) !== null) return c.err('Unable to create directory');
    c.disk.mk(p);
    c.disk.keep();
  },
  rd(c, a) {
    const D = c.disk,
      p = D.path(a[0] || '');
    if (!p || !D.d.has(p)) return c.err('Invalid directory');
    if (D.list(p).length) return c.err('Directory not empty');
    if (D.cwd === p) D.cwd = '';
    D.d.delete(p);
    D.keep();
  },
  type(c, a, rest) {
    const p = need(c, a, rest, ['.TXT', '.BAS', '.BAT', '.MUS']);
    if (!p) return;
    c.read(0.6);
    c.disk
      .get(p)!
      .split(/\r?\n/)
      .forEach((s) => c.say(s, c.fg));
  },
  copy(c, a) {
    const D = c.disk;
    if (!a[0]) return c.err('COPY and two names');
    const from = /[*?]/.test(a[0]) ? D.glob(a[0]) : [D.find(a[0])].filter((p) => p !== null);
    if (!from.length) return c.err('File not found: ' + a[0]);
    const to = D.path(a[1] || '.'),
      into = !to || D.d.has(to);
    if (from.length > 1 && !into) return c.err('Several files can only go into a directory');
    c.read(0.4 + 0.3 * from.length);
    let n = 0;
    for (const p of from) {
      /* into a directory, the root included, under the same name */
      const q = into ? (to ? to + '/' : '') + base(p) : to;
      if (p === q) {
        c.err('File cannot be copied onto itself');
        continue;
      }
      if (D.attr(q).includes('R')) {
        c.err('Access denied: ' + base(q));
        continue;
      }
      if (!D.canPut(q)) {
        c.err('File creation error: ' + base(q));
        continue;
      }
      if (from.length > 1) c.say(base(p), 7);
      if (!D.put(q, D.get(p)!)) c.err(FULL);
      n++;
    }
    c.say(`${String(n).padStart(9)} file${n === 1 ? '' : 's'} copied`, 7);
  },
  ren(c, a) {
    const D = c.disk;
    if (!a[1]) return c.err('REN and two names');
    const p = D.find(a[0]);
    if (!p) return c.err('File not found: ' + a[0]);
    if (D.attr(p).includes('R')) return c.err('Access denied: ' + base(p));
    let q = D.path(a[1]);
    if (!q) q = base(p);
    else if (D.d.has(q)) q += '/' + base(p);
    if (p === q) return c.err('Same name');
    if (D.get(q) !== null || D.d.has(q)) return c.err('Duplicate file name');
    if (!D.canPut(q)) return c.err('File creation error: ' + base(q));
    c.read(0.4);
    if (!D.move(p, q)) c.err(FULL);
  },
  del(c, a) {
    const D = c.disk;
    if (!a[0]) return c.err('DEL and a name');
    const L = D.glob(a[0]);
    if (!L.length) return c.err('File not found: ' + a[0]);
    const go = () => {
      c.read(0.4);
      for (const p of L) {
        if (D.attr(p).includes('R')) c.err('Access denied: ' + base(p));
        else D.del(p);
      }
    };
    /* everything at once is worth a question */
    if (L.length > 1 && /^(\*\.\*|\*)$/.test(base(a[0].replace(/\\/g, '/')))) {
      c.part('Are you sure (Y/N)? ', 7);
      return c.choose('YN', (k) => k === 'Y' && go());
    }
    const dp = D.path(a[0]);
    if ((dp === '' || D.d.has(dp)) && L.length) {
      c.part(`All files in ${win(dp)} will be deleted. Are you sure (Y/N)? `, 7);
      return c.choose('YN', (k) => k === 'Y' && go());
    }
    go();
  },
  cls(c) {
    c.do(() => c.cls());
  },
  date(c) {
    c.say('Current date is ' + date(new Date()));
  },
  time(c) {
    c.say('Current time is ' + time(new Date()));
  },
  ver(c) {
    c.say();
    c.say(VERSION);
    c.say();
  },
  vol(c) {
    c.say(
      c.disk.label ? ` Volume in drive C is ${c.disk.label}` : ' Volume in drive C has no label',
    );
  },
  echo(c, a, rest) {
    const w = rest.toLowerCase();
    if (w === 'on' || w === 'off') c.sh.echo = w === 'on';
    else if (!rest) c.say('ECHO is ' + (c.sh.echo ? 'on' : 'off'));
    else c.say(rest === '.' ? '' : rest);
  },
  pause(c, a) {
    if (+a[0] > 0) return c.wait(Math.min(20000, +a[0] * 1000));
    c.part('Strike a key when ready . . . ', 7);
    c.choose('', () => {});
  },
  set(c, a, rest) {
    const E = c.sh.env,
      i = rest.indexOf('=');
    if (!rest) {
      for (const k in E) c.say(`${k}=${E[k]}`);
      return c.say('MONITOR lists the settings of the monitor.', 7);
    }
    if (i < 0) return COMMANDS.monitor(c, a, rest);
    const k = rest.slice(0, i).trim().toUpperCase(),
      v = rest.slice(i + 1).trim();
    if (!k) return c.err('SET NAME=text');
    if (v) E[k] = v;
    else delete E[k];
  },
  path(c, a, rest) {
    if (!rest) return c.say(c.sh.env.PATH ? 'PATH=' + c.sh.env.PATH : 'No path');
    if (rest === ';') delete c.sh.env.PATH;
    else c.sh.env.PATH = rest.replace(/^=/, '').toUpperCase();
  },
  prompt(c, a, rest) {
    c.sh.env.PROMPT = rest || '$P$G';
  },
  rem() {},
  run(c, a, rest) {
    const p = need(c, a, rest, ['.BAS', '.BAT']);
    if (!p) return;
    if (p.endsWith('.BAT')) return c.sh.batch(p, a.slice(1));
    if (!p.endsWith('.BAS')) return c.err('That is not a program.');
    const b = new Basic(c);
    b.load(c.disk.get(p)!);
    c.do(() => b.go());
  },
  help(c, a) {
    c.sh.help(a[0]);
  },
  reboot(c) {
    c.do(() => {
      c.h.relay();
      c.boot();
    });
  },
  off(c) {
    c.do(() => c.h.power(false));
  },
};

/* the commands that live in C:\DOS */
export const COMMANDS: Record<string, Run> = {
  tree(c) {
    const D = c.disk;
    c.say(win(''), 11);
    let last = '';
    for (const p of D.all()) {
      const i = p.lastIndexOf('/'),
        d = p.slice(0, Math.max(0, i));
      if (D.attr(p).includes('H')) continue;
      if (d !== last) {
        c.say('├─' + d.replace(/\//g, '\\'), 11);
        last = d;
      }
      c.say((d ? '│   ' : '├─') + p.slice(i + 1), 7);
    }
  },
  attrib(c, a) {
    const D = c.disk,
      on = a.filter((s) => /^[+-][RHS]$/i.test(s)).map((s) => s.toUpperCase()),
      name = a.find((s) => !/^[+-]/.test(s)),
      L = D.glob(name || '*.*');
    if (!L.length) return c.err('File not found: ' + (name || ''));
    for (const p of L) {
      let t = D.attr(p);
      for (const s of on)
        t = s[0] === '+' ? (t.includes(s[1]) ? t : t + s[1]) : t.replace(s[1], '');
      if (on.length) D.setAttr(p, t);
      else c.say(`  ${[...'RHS'].map((k) => (t.includes(k) ? k : ' ')).join('')}   ${win(p)}`);
    }
  },
  chkdsk(c) {
    const D = c.disk,
      A = D.all(),
      size = (L: string[]) =>
        L.reduce((n, p) => n + Math.ceil(D.get(p)!.length / CLUSTER) * CLUSTER, 0),
      hid = A.filter((p) => D.attr(p).includes('H')),
      row = (n: number, s: string) => c.say(String(n).padStart(10) + ' ' + s);
    c.read(2.5);
    c.say(`Volume ${D.label || 'unnamed'}`);
    c.say();
    row(ROOM, 'bytes total disk space');
    if (hid.length) row(size(hid), `bytes in ${hid.length} hidden files`);
    if (D.d.size) row(D.d.size * CLUSTER, `bytes in ${D.d.size} directories`);
    row(size(A) - size(hid), `bytes in ${A.length - hid.length} user files`);
    row(D.room(), 'bytes available on disk');
    c.say();
    row(655360, 'bytes total memory');
    row(free(c), 'bytes free');
  },
  mem(c) {
    const row = (n: number, s: string) => c.say(String(n).padStart(10) + ' ' + s);
    row(655360, 'bytes total memory');
    row(655360 - free(c), 'bytes in use by the system');
    row(free(c), 'bytes free');
  },
  format(c, a0) {
    const { f, rest: a } = flags(a0),
      d = (a[0] || 'C:').toUpperCase();
    if (d !== 'C:') return c.sh.elsewhere(d);
    c.say('WARNING, ALL DATA ON NON-REMOVABLE DISK', 12);
    c.say('DRIVE C: WILL BE LOST!', 12);
    c.part('Proceed with Format (Y/N)? ', 7);
    c.choose('YN', (k) => {
      if (k !== 'Y') return;
      const sys = f.includes('S');
      for (let t = 0; t <= 100; t += 10) {
        c.do(() => {
          c.cx = 0;
          c.h.disk(3);
        });
        c.part(`${String(t).padStart(3)} percent completed`, 7);
        c.wait(700);
      }
      c.do(() => {
        c.cx = 0;
        c.disk.format(sys);
      });
      c.say('Format complete            ');
      if (sys) c.say('System transferred');
      c.say();
      const size = (p: string) => Math.ceil(ROM[p].length / CLUSTER) * CLUSTER,
        left = ROOM - (sys ? SYSTEM.reduce((n, p) => n + size(p), 0) : 0);
      c.say(`${String(ROOM).padStart(10)} bytes total disk space`);
      c.say(`${String(left).padStart(10)} bytes available on disk`);
    });
  },
  label(c, a, rest) {
    c.disk.label = rest.toUpperCase().slice(0, 11);
    c.disk.keep();
    INTERNAL.vol(c, a, rest);
  },
  /* the filters do their work in the shell, on what another command printed */
  more(c) {
    c.err('MORE filters what another command prints: DIR | MORE');
  },
  sort(c) {
    c.err('SORT filters what another command prints: DIR | SORT');
  },
  find(c) {
    c.err('FIND filters what another command prints: DIR | FIND "BAS"');
  },
  edit(c, a) {
    const p = c.disk.path(a[0] || 'NOTES.TXT');
    if (!p || c.disk.d.has(p)) return c.err('EDIT and a name');
    if (c.disk.attr(p).includes('R')) return c.err('Access denied: ' + base(p));
    c.read(0.5);
    c.run(new Editor(p));
  },
  import(c) {
    c.h.pick('text');
  },
  export(c, a, rest) {
    const p = need(c, a, rest, ['.TXT', '.BAS', '.MUS']);
    if (p) void c.h.save(base(p), c.disk.get(p)!);
  },
  calc(c, a, rest) {
    if (!rest.trim()) return c.err('CALC 2^10/3');
    try {
      const b = new Basic(c);
      c.say('= ' + b.fmt(b.eval(rest)), 15);
    } catch (x) {
      c.err((x instanceof BErr && x.m) || 'Cannot work that out');
    }
  },
  todo(c, a, rest) {
    const D = c.disk,
      p = 'TODO.TXT',
      L = (D.get(p) || '').split('\n').filter((s) => /^\[.\] /.test(s));
    const w = (a[0] || '').toLowerCase();
    const n = +a[1] - 1;
    if (w === 'done') {
      if (!L[n]) return c.err('No such item');
      L[n] = '[x]' + L[n].slice(3);
    } else if (w === 'clear')
      for (let i = L.length; i--;) {
        if (L[i][1] === 'x') L.splice(i, 1);
      }
    else if (rest) L.push('[ ] ' + rest);
    if (rest && !D.put(p, L.join('\n'))) c.err(FULL);
    if (!L.length) return c.say('Nothing to do.', 7);
    L.forEach((s, i) => c.say(`${String(i + 1).padStart(2)} ${s}`, s[1] === 'x' ? 8 : 10));
  },
  timer(c, a) {
    const m = parseFloat((a[0] || '').replace(',', '.'));
    if (!(m > 0 && m <= 1440))
      return !a[0] && c.timers.length
        ? c.timers.forEach((t) => c.say(`${t.n}: ${Math.ceil((t.at - Date.now()) / 1000)} s left`))
        : c.err('TIMER 10 tea, for ten minutes');
    c.timers.push({ at: Date.now() + m * 6e4, n: a.slice(1).join(' ') || 'Timer' });
    /* a hidden page gets no frames, so tick() is not enough */
    setTimeout(() => c.ring(), m * 6e4 + 20);
    c.say(`Rings at ${new Date(Date.now() + m * 6e4).toTimeString().slice(0, 5)}.`);
  },
  chat(c, a) {
    c.do(() => new Chat(c, a[0]));
  },
  basic(c, a) {
    c.bas = new Basic(c);
    c.say('ORISON BASIC 3.0   BYE leaves', 15);
    c.say('Try LOAD "FERN" then RUN', 7);
    if (a[0]) c.bas.line('LOAD "' + a[0] + '"');
  },
  view(c) {
    c.h.pick('media');
  },
  cam(c) {
    void c.h.cam();
  },
  play(c, a, rest) {
    const D = c.disk;
    if (!rest) {
      D.list('MUSIC').forEach((e) => c.say(' ' + e.n, 13));
      return c.say('PLAY and a name', 7);
    }
    const p = D.find(a[0], ['.MUS']);
    try {
      c.h.music(p ? D.get(p) : rest, !!p);
      if (p) c.say('Playing ' + base(p) + '. STOP ends it, SCOPE shows it.', 7);
    } catch (e) {
      c.err((e as Error).message);
    }
  },
  stop(c) {
    c.h.music(null);
  },
  color(c, a) {
    const n = +a[0];
    if (n >= 1 && n <= 15) {
      c.fg = n;
      return c.say('Text colour ' + n);
    }
    for (let i = 1; i < 16; i++) c.part(' ' + i, i);
    c.say();
  },
  mode(c, a) {
    const m = a[0] && Object.hasOwn(BY_LINES, a[0]) ? BY_LINES[a[0]] : undefined;
    if (m) c.do(() => c.h.set('mode', m));
    else c.err('MODE 40, 80, 240, 400 or 480');
  },
  preset(c, a, rest) {
    const n = Object.keys(c.h.presets()),
      k = n.find((x) => rest && x.toLowerCase().includes(rest.toLowerCase()));
    if (k) {
      c.say('Loading ' + k);
      return c.do(() => c.h.preset(k));
    }
    n.forEach((x) => c.say(' ' + x));
    c.say('PRESET and part of a name', 7);
    c.sh.paged = true;
  },
  monitor(c, a) {
    const q = (a[0] || '').toLowerCase();
    if (!q) {
      c.say(
        Object.values(META)
          .map((m) => m.id)
          .join('  '),
        7,
      );
      return c.say('MONITOR and a name shows a setting, MONITOR name value changes it.', 7);
    }
    const M = Object.values(META),
      m =
        M.find((m) => m.id.toLowerCase() === q) ||
        M.find((m) => m.label.toLowerCase().startsWith(q)) ||
        M.find((m) => m.label.toLowerCase().includes(q));
    if (!m) return c.err('No such setting. MONITOR alone lists them.');
    if (a[1] === undefined) return c.say(`${m.label} = ${c.h.get(m.id)}`);
    if (c.h.set(m.id, a[1])) c.say(`${m.label} = ${c.h.get(m.id)}`);
    else c.err('Bad value for ' + m.label);
  },
  sysinfo(c) {
    c.info();
  },
  degauss(c) {
    c.do(() => c.h.degauss());
  },
  burn(c) {
    c.h.burn();
    c.say('This screen is now burned in.');
  },
  beep(c, a) {
    c.do(() => c.h.beep(+a[0] >= 40 && +a[0] < 8000 ? +a[0] : 880, 0.25));
  },
  command(c, a, rest) {
    INTERNAL.ver(c, a, rest);
  },
};
for (const k of Object.keys(PROGS)) COMMANDS[k] = (c) => c.run(PROGS[k]());
/* memory left: the system, the shell and what BASIC holds take their share */
const free = (c: Computer) => 655360 - 61440 - (c.bas ? 24576 : 0) - c.hist.length * 16;

/* what CONFIG.SYS can load, and what each says as it does */
export const DRIVERS: Record<string, string | undefined> = {
  'drv-ansi': 'ANSI console driver 1.00',
  'drv-mouse': 'Orison mouse driver 1.20',
  'drv-sound': 'Three-voice sound driver 1.00',
};
/* ── the files ──
   A program file begins with a line that says what it is; the rest stands for its code. */
const MAGIC = 'OX:';
const BIG = new Set(['desk', 'basic', 'chat', 'edit', 'demo', 'bricks', 'lander', 'mem']);
function image(name: string, bytes: number): string {
  let h = 2166136261;
  for (const ch of name) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const rnd = () => (h = (Math.imul(h, 1664525) + 1013904223) >>> 0) / 4294967296;
  const head = MAGIC + name + '\n';
  let s = '';
  for (let i = head.length; i < bytes; i++) {
    const r = rnd();
    /* mostly what code looks like on a screen, with a word here and there */
    s += String.fromCharCode(
      r < 0.3
        ? 160 + ((rnd() * 96) | 0)
        : r < 0.55
          ? 9472 + ((rnd() * 160) | 0)
          : r < 0.62
            ? 32
            : 33 + ((rnd() * 94) | 0),
    );
  }
  return head + s;
}
/* what a program file runs: the name on its first line */
export const runs = (t: string): string | null => {
  if (!t.startsWith(MAGIC)) return null;
  const i = t.indexOf('\n');
  return i < 0 ? t.slice(MAGIC.length) : t.slice(MAGIC.length, i);
};
export const fileOf = (name: string) =>
  'DOS/' + name.toUpperCase() + (BIG.has(name) ? '.EXE' : '.COM');
/* a size of its own for each, which another command coming or going does not change */
function burn(name: string): void {
  let h = 7;
  for (const ch of name) h = (Math.imul(h, 31) + ch.charCodeAt(0) * 131) >>> 0;
  ROM[fileOf(name)] = image(
    name,
    (BIG.has(name) ? 9000 : 700) + (h % (BIG.has(name) ? 14000 : 5200)),
  );
}
for (const k of Object.keys(COMMANDS)) if (k !== 'command') burn(k);
for (const k of Object.keys(DRIVERS))
  ROM['DOS/' + k.slice(4).toUpperCase() + '.SYS'] = image(k, 900 + k.length * 211);
ROM['COMMAND.COM'] = image('command', 17792);
ROM['ORISON.SYS'] = image('sys', 27904);
/* an application, wherever it comes from */
export function begin(c: Computer, name: string, a: App, args: string[], rest: string): void {
  if (a.kind === 'window') c.run(new Desk([name, ...args]));
  else launch(c, name, a, args, rest);
}
/* the applications of src/apps/ are commands like the others */
watch((name, a) => {
  delete ROM[fileOf(name)];
  delete COMMANDS[name];
  delete HELP[name];
  for (const k of Object.keys(ALIAS)) if (ALIAS[k] === name) delete ALIAS[k];
  BIG.delete(name);
  if (!a) return;
  if (a.kind !== 'command') BIG.add(name);
  COMMANDS[name] = (c, args, rest) => begin(c, name, a, args, rest);
  HELP[name] = [a.group ?? 'Apps', a.help];
  for (const k of a.alias ?? []) ALIAS[k] = name;
  burn(name);
});
/* what the shell does itself with a batch file */
const CONTROL = ['if', 'goto', 'call', 'shift', 'for'];
/* every command there is, for HELP and for what Tab completes */
export const known = (c: Computer): string[] => {
  const L = Object.keys(HELP).filter(
    (k) =>
      Object.hasOwn(INTERNAL, k) ||
      CONTROL.includes(k) ||
      (Object.hasOwn(COMMANDS, k) && c.sh.where(k) !== null),
  );
  return [...new Set([...L, ...c.sh.apps().keys()])];
};
export { SYSTEM };
