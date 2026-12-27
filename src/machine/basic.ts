import type { Computer } from './computer.ts';
import { FULL, away } from './disk.ts';
import { Editor } from './editor.ts';
import type { Job } from './types.ts';

/* ───────────────────────── BASIC ─────────────────────────
   Lines compile to a flat list of statements with jumps for IF; statements keep their tokens
   and are evaluated by a small precedence climber. Runs in slices so the picture never stalls. */
export class BErr {
  m: string;
  /* the line it happened on, when that is not the one running */
  ln: number | undefined;
  constructor(m: string) {
    this.m = m;
  }
}
type Value = number | string;
const int = (v: Value) => Number(v) | 0;
/* one of: number, string, word, operator, the raw text after DATA */
interface Token {
  n?: number;
  s?: string;
  i?: string;
  o?: string;
  d?: string;
}
/* s: a statement; z: jump to `to` when the condition t is false; j: jump. m: the other end of a WHILE */
interface Op {
  k: 's' | 'z' | 'j';
  t: Token[];
  ln: number;
  to: number;
  m?: number;
}
interface Loop {
  n: string;
  b: number;
  d: number;
  pc: number;
}
type Line = [ln: number, text: string];
/* Statements a second at 12 MHz. The real one did fewer still, with its numbers worked out by the
   processor alone. */
const SPEED = 10000;
/* statements that need the program, even typed at the prompt */
const LEAVES = ['GOTO', 'GOSUB', 'ON', 'RETURN', 'READ', 'RESTORE'];
const KEYF = new Set(
    'ABS INT SGN SQR SIN COS TAN ATN EXP LOG RND MIN MAX LEN VAL ASC CHR$ STR$ LEFT$ RIGHT$ MID$ INSTR UPPER$ LOWER$ TAB SPC TIMER TIME$ INKEY$ MOUSEX MOUSEY MOUSEB GET PI'.split(
      ' ',
    ),
  ),
  KEYS = new Set(
    'PRINT INPUT LET IF THEN ELSE FOR TO STEP NEXT WHILE WEND GOTO GOSUB RETURN ON DIM DATA READ RESTORE CLS COLOR LOCATE PLOT LINE BOX CIRCLE PAUSE SOUND PLAY SET PRESET DEGAUSS END STOP REM AND OR NOT MOD RANDOMIZE'.split(
      ' ',
    ),
  );
/* what INKEY$ returns for keys that are not characters */
const CODES: Record<string, number | undefined> = {
  ArrowLeft: 28,
  ArrowRight: 29,
  ArrowUp: 30,
  ArrowDown: 31,
  Enter: 13,
  Backspace: 8,
};
export class Basic {
  c: Computer;
  src = new Map<number, string>();
  /* variables, arrays, FOR and GOSUB stacks, DATA pointer */
  v!: Record<string, Value>;
  ar!: Record<string, { d: number[]; v: Value[] }>;
  fs!: Loop[];
  gs!: number[];
  dp!: number;
  /* the compiled program: statements, where each line starts, DATA, first DATA of each line */
  code: Op[] = [];
  at = new Map<number, number>();
  data: Value[] = [];
  dl = new Map<number, number>();
  /* the statement being evaluated and the position in it */
  T: Token[] = [];
  p = 0;
  pc = 0;
  nx = 0;
  until = 0;
  /* statements that the time gone by allows */
  due = 0;
  job: Job | null = null;
  quiet = false;
  constructor(c: Computer) {
    this.c = c;
    this.reset();
  }
  reset(): void {
    this.v = Object.create(null);
    this.ar = Object.create(null);
    this.fs = [];
    this.gs = [];
    this.dp = 0;
  }
  tok(s: string): Token[] {
    const T: Token[] = [],
      R =
        /\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)|"([^"]*)"?|([A-Za-z][A-Za-z0-9_]*\$?)|(<=|>=|<>|[-+*\/^()=<>,;:?'\\]))/y;
    let i = 0;
    s = s.trimEnd();
    while (i < s.length) {
      R.lastIndex = i;
      const m = R.exec(s);
      if (!m) throw new BErr('Syntax error near "' + s.slice(i, i + 8).trim() + '"');
      i = R.lastIndex;
      if (m[1] !== undefined) T.push({ n: +m[1] });
      else if (m[2] !== undefined) T.push({ s: m[2] });
      else if (m[3]) {
        const w = m[3].toUpperCase();
        if (w === 'REM') {
          break;
        }
        T.push({ i: w });
        if (w === 'DATA') {
          const r = s.slice(i).match(/^(?:"[^"]*"|[^:"])*/)![0];
          T.push({ d: r });
          i += r.length;
        }
      } else if (m[4] === "'") break;
      else T.push(m[4] === '?' ? { i: 'PRINT' } : { o: m[4] });
    }
    return T;
  }
  load(t: string): void {
    this.src = new Map();
    for (const l of t.split(/\r?\n/)) {
      const m = l.match(/^\s*(\d+)\s?(.*)$/);
      if (m) this.src.set(+m[1], m[2]);
      else if (l.trim()) throw new BErr('No line number: ' + l.slice(0, 20));
    }
  }
  /* the program in line order */
  lines(): Line[] {
    return [...this.src].sort((a, b) => a[0] - b[0]);
  }
  text(): string {
    return this.lines()
      .map(([n, s]) => n + ' ' + s)
      .join('\n');
  }
  compile(T: Token[], ln: number, out: Op[]): void {
    /* one line of tokens */
    let i = 0;
    while (i < T.length) {
      if (T[i].o === ':') {
        i++;
        continue;
      }
      if (T[i].i === 'IF') {
        let j = i + 1;
        while (j < T.length && T[j].i !== 'THEN' && T[j].i !== 'GOTO') j++;
        if (j >= T.length) throw new BErr('IF without THEN');
        let e = j + 1,
          d = 0;
        for (; e < T.length; e++) {
          if (T[e].i === 'IF') d++;
          else if (T[e].i === 'ELSE') {
            if (!d) break;
            d--;
          }
        }
        const jz: Op = { k: 'z', t: T.slice(i + 1, j), ln, to: 0 };
        out.push(jz);
        const br = (a: Token[]) => {
          if (a[0]?.n !== undefined) out.push({ k: 's', t: [{ i: 'GOTO' }, ...a], ln, to: 0 });
          else this.compile(a, ln, out);
        };
        br(T.slice(T[j].i === 'GOTO' ? j : j + 1, e));
        if (e < T.length) {
          const jp: Op = { k: 'j', t: [], ln, to: 0 };
          out.push(jp);
          jz.to = out.length;
          br(T.slice(e + 1));
          jp.to = out.length;
        } else jz.to = out.length;
        return;
      }
      let j = i;
      while (j < T.length && T[j].o !== ':') {
        /* NEXT J,I is NEXT J:NEXT I */
        if (T[i].i === 'NEXT' && T[j].o === ',') {
          out.push({ k: 's', t: T.slice(i, j), ln, to: 0 });
          T = [...T.slice(0, i + 1), ...T.slice(j + 1)];
          j = i;
        }
        j++;
      }
      out.push({ k: 's', t: T.slice(i, j), ln, to: 0 });
      i = j;
    }
  }
  build(lines: Line[]): Op[] {
    const o: Op[] = [];
    this.at = new Map();
    this.data = [];
    this.dl = new Map();
    for (const [ln, s] of lines) {
      this.at.set(ln, o.length);
      try {
        this.compile(this.tok(s), ln, o);
      } catch (e) {
        if (e instanceof BErr) e.ln = ln;
        throw e;
      }
    }
    /* how many values come before each statement, then before each line */
    const before: number[] = [];
    for (const x of o) {
      before.push(this.data.length);
      if (x.t[0]?.i === 'DATA')
        for (const p of x.t[1].d!.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)) {
          const q = p.trim();
          this.data.push(q[0] === '"' ? q.replace(/"/g, '') : isNaN(+q) || q === '' ? q : +q);
        }
    }
    for (const [ln, i] of this.at) this.dl.set(ln, before[i] ?? this.data.length);
    const w: number[] = [];
    o.forEach((x, i) => {
      const k = x.t[0]?.i;
      if (k === 'WHILE') w.push(i);
      if (k === 'WEND') {
        const a = w.pop();
        if (a === undefined) throw new BErr('WEND without WHILE');
        o[a].m = i;
        x.m = a;
      }
    });
    return o;
  }
  /* expressions */
  eval(s: string): Value {
    this.T = this.tok(s);
    this.p = 0;
    const v = this.ex();
    if (this.p < this.T.length) throw new BErr('Syntax error');
    return v;
  }
  pk(o: string): boolean {
    const t = this.T[this.p];
    return !!t && (t.o === o || t.i === o);
  }
  ac(o: string): boolean {
    if (this.pk(o)) {
      this.p++;
      return true;
    }
    return false;
  }
  nd(o: string): void {
    if (!this.ac(o)) throw new BErr(`Expected ${o}`);
  }
  num(): number {
    const v = this.ex();
    if (typeof v !== 'number') throw new BErr('Type mismatch');
    return v;
  }
  ex(): Value {
    let a = this.e1();
    while (this.ac('OR')) {
      const b = this.e1();
      a = int(a) | int(b);
    }
    return a;
  }
  e1(): Value {
    let a = this.e2();
    while (this.ac('AND')) {
      const b = this.e2();
      a = int(a) & int(b);
    }
    return a;
  }
  e2(): Value {
    if (this.ac('NOT')) return this.e2() ? 0 : -1;
    let a = this.e3();
    for (;;) {
      const t = this.T[this.p],
        o = t && t.o;
      if (!o || !'= < > <= >= <>'.split(' ').includes(o)) return a;
      this.p++;
      const b = this.e3();
      if (typeof a !== typeof b) throw new BErr('Type mismatch');
      a = (
        o === '='
          ? a === b
          : o === '<'
            ? a < b
            : o === '>'
              ? a > b
              : o === '<='
                ? a <= b
                : o === '>='
                  ? a >= b
                  : a !== b
      )
        ? -1
        : 0;
    }
  }
  e3(): Value {
    let a = this.e4();
    for (;;) {
      if (this.ac('+')) {
        const b = this.e4();
        if (typeof a !== typeof b) throw new BErr('Type mismatch');
        /* two numbers, or two strings */
        if (typeof a === 'string') {
          if (a.length + (b as string).length > 65536) throw new BErr('String too long');
          a = a + (b as string);
        } else a = a + (b as number);
      } else if (this.ac('-')) a = this.nn(a) - this.nn(this.e4());
      else return a;
    }
  }
  nn(v: Value): number {
    if (typeof v !== 'number') throw new BErr('Type mismatch');
    return v;
  }
  e4(): Value {
    let a = this.e5();
    for (;;) {
      if (this.ac('*')) a = this.nn(a) * this.nn(this.e5());
      else if (this.pk('/') || this.pk('MOD') || this.pk('\\')) {
        const o = this.T[this.p++],
          b = this.nn(this.e5());
        if (b === 0) throw new BErr('Division by zero');
        a =
          o.o === '/' ? this.nn(a) / b : o.o === '\\' ? Math.trunc(this.nn(a) / b) : this.nn(a) % b;
      } else return a;
    }
  }
  e5(): Value {
    if (this.ac('-')) return -this.nn(this.e5());
    if (this.ac('+')) return this.e5();
    let a = this.at0();
    if (this.ac('^')) a = Math.pow(this.nn(a), this.nn(this.e5()));
    return a;
  }
  args(): Value[] {
    const a: Value[] = [];
    if (!this.ac('(')) return a;
    if (this.ac(')')) return a;
    do a.push(this.ex());
    while (this.ac(','));
    this.nd(')');
    return a;
  }
  at0(): Value {
    const t = this.T[this.p++];
    if (!t) throw new BErr('Something is missing');
    if (t.n !== undefined) return t.n;
    if (t.s !== undefined) return t.s;
    if (t.o === '(') {
      const v = this.ex();
      this.nd(')');
      return v;
    }
    if (!t.i || KEYS.has(t.i)) throw new BErr('Syntax error');
    if (KEYF.has(t.i)) return this.fn(t.i);
    if (this.pk('(')) return this.arr(t.i, this.args());
    return this.v[t.i] ?? (t.i.endsWith('$') ? '' : 0);
  }
  arr(n: string, ix: Value[], set?: Value, dim = false): Value {
    let a = this.ar[n];
    if (!a) {
      const d = dim ? ix.map((v) => Math.floor(this.nn(v)) + 1) : ix.map(() => 11);
      let s = 1;
      for (const q of d) {
        if (!(q >= 1 && Number.isFinite(q))) throw new BErr('Bad subscript');
        s *= q;
      }
      let total = s;
      for (const k in this.ar) total += this.ar[k].v.length;
      if (!(s > 0 && s < 2e6 && total < 4e6)) throw new BErr('Array too big');
      a = this.ar[n] = { d, v: new Array(s).fill(n.endsWith('$') ? '' : 0) };
      if (dim) return 0;
    } else if (dim) throw new BErr('Already dimensioned');
    let k = 0;
    if (ix.length !== a.d.length) throw new BErr('Wrong number of subscripts');
    for (let i = 0; i < ix.length; i++) {
      const q = Math.floor(Number(ix[i]));
      if (!(q >= 0 && q < a.d[i])) throw new BErr('Subscript out of range');
      k = k * a.d[i] + q;
    }
    if (set !== undefined) a.v[k] = set;
    return a.v[k];
  }
  fn(f: string): Value {
    const a = this.args(),
      x = a[0],
      N = (i: number) => this.nn(a[i]),
      S = (i: number) => {
        const v = a[i];
        if (typeof v !== 'string') throw new BErr('Type mismatch');
        return v;
      },
      c = this.c;
    switch (f) {
      case 'ABS':
        return Math.abs(N(0));
      case 'INT':
        return Math.floor(N(0));
      case 'SGN':
        return Math.sign(N(0));
      case 'SQR':
        if (N(0) < 0) throw new BErr('Square root of a negative');
        return Math.sqrt(N(0));
      case 'SIN':
        return Math.sin(N(0));
      case 'COS':
        return Math.cos(N(0));
      case 'TAN':
        return Math.tan(N(0));
      case 'ATN':
        return Math.atan(N(0));
      case 'EXP':
        return Math.exp(N(0));
      case 'LOG':
        if (N(0) <= 0) throw new BErr('Logarithm of zero or less');
        return Math.log(N(0));
      case 'RND':
        return Math.random();
      case 'PI':
        return Math.PI;
      case 'MIN':
        return Math.min(N(0), N(1));
      case 'MAX':
        return Math.max(N(0), N(1));
      case 'LEN':
        return S(0).length;
      case 'VAL':
        return parseFloat(S(0)) || 0;
      case 'ASC':
        return S(0).charCodeAt(0) || 0;
      case 'CHR$':
        return String.fromCharCode(N(0));
      case 'STR$':
        return this.fmt(N(0));
      case 'LEFT$':
        return S(0).slice(0, Math.max(0, N(1)));
      case 'RIGHT$':
        return N(1) > 0 ? S(0).slice(-N(1)) : '';
      case 'MID$':
        return S(0).substr(Math.max(0, N(1) - 1), a[2] === undefined ? undefined : N(2));
      case 'INSTR':
        return S(0).indexOf(S(1)) + 1;
      case 'UPPER$':
        return S(0).toUpperCase();
      case 'LOWER$':
        return S(0).toLowerCase();
      case 'TAB':
        return ' '.repeat(Math.max(0, Math.min(c.c, N(0) - c.cx)));
      case 'SPC':
        return ' '.repeat(Math.max(0, Math.min(255, N(0))));
      case 'TIMER':
        return Math.round(c.t * 1000) / 1000;
      case 'TIME$':
        return new Date().toTimeString().slice(0, 8);
      case 'INKEY$': {
        const k = c.keys[0] || '';
        c.keys = c.keys.slice(1);
        return k;
      }
      case 'MOUSEX':
        return Math.round((c.ms.x * 320) / c.W);
      case 'MOUSEY':
        return Math.round((c.ms.y * 200) / c.H);
      case 'MOUSEB':
        return c.ms.b ? -1 : 0;
      case 'GET': {
        const v = c.h.get(S(0));
        if (v === undefined) throw new BErr('No setting called ' + x);
        return typeof v === 'boolean' ? (v ? -1 : 0) : v;
      }
    }
    throw new BErr('Syntax error');
  }
  fmt(v: Value): string {
    return typeof v === 'string'
      ? v
      : Number.isInteger(v) && Math.abs(v) < 1e15
        ? String(v)
        : isFinite(v)
          ? String(+v.toPrecision(9))
          : v > 0
            ? 'Infinity'
            : v < 0
              ? '-Infinity'
              : 'Not a number';
  }
  /* running */
  /* from: where to start in what is already compiled, for a line typed at the prompt */
  go(from?: number): void {
    const c = this.c;
    try {
      if (from === undefined) {
        this.reset();
        if (!this.src.size) throw new BErr('No program');
        this.code = this.build(this.lines());
      }
    } catch (e) {
      return this.fail(e);
    }
    this.pc = from ?? 0;
    this.until = this.due = 0;
    c.keys = '';
    this.job = {
      step: (dt) => this.slice(dt),
      brk: () => {
        const x = this.code[this.pc];
        return x?.ln ? ' in ' + x.ln : '';
      },
      key: (k: string) => {
        if (k === 'Escape') c.brk();
        const m = CODES[k];
        if (m) c.keys = (c.keys + String.fromCharCode(m)).slice(-16);
      },
    };
    c.job = this.job;
  }
  fail(x: unknown): void {
    const c = this.c;
    c.job = null;
    c.rd = null;
    if (!(x instanceof BErr)) console.error(x);
    const e = x instanceof BErr ? x : new BErr('Internal error'),
      ln = e.ln ?? this.code[this.pc]?.ln;
    if (c.cx) c.put('\n');
    for (const q of e.m + (ln ? ` in ${ln}` : '')) c.put(q, 12);
    c.put('\n');
    c.h.beep(330, 0.1);
    c.do(() => c.idle());
  }
  stop(): void {
    const c = this.c;
    c.job = null;
    c.do(() => c.idle());
  }
  slice(dt: number): void {
    this.due = Math.min(this.due + dt * SPEED, SPEED / 10);
    if (this.c.t < this.until) return;
    const t0 = performance.now();
    try {
      for (let n = 0; this.due >= 1; n++, this.due--) {
        /* before anything else, so that no kind of loop can escape it */
        if (n && !(n & 31) && performance.now() - t0 > 6) return;
        if (this.pc >= this.code.length) return this.stop();
        const x = this.code[this.pc];
        if (x.k === 'j') {
          this.pc = x.to;
          continue;
        }
        this.T = x.t;
        this.p = 0;
        if (x.k === 'z') {
          const v = this.ex();
          if (this.p < this.T.length) throw new BErr('Syntax error');
          this.pc = v ? this.pc + 1 : x.to;
        } else {
          this.nx = this.pc + 1;
          const y = this.st(x);
          if (y === 'end') return this.stop();
          this.pc = this.nx;
          if (y) return;
        }
      }
    } catch (e) {
      this.fail(e);
    }
  }
  jump(n: number): number {
    const i = this.at.get(n);
    if (i === undefined) throw new BErr('No line ' + n);
    return i;
  }
  /* reads a variable or an array element, returns what assigns to it */
  asg(): (x: Value) => void {
    const n = this.T[this.p++]?.i;
    if (!n || KEYS.has(n) || KEYF.has(n)) throw new BErr('Syntax error');
    const ix = this.pk('(') ? this.args() : null;
    return (x) => {
      if ((typeof x === 'string') !== n.endsWith('$')) throw new BErr('Type mismatch');
      if (ix) this.arr(n, ix, x);
      else this.v[n] = x;
    };
  }
  done(): void {
    if (this.p < this.T.length) throw new BErr('Syntax error');
  }
  /* runs one statement; 'end' ends the program, 1 gives the picture its turn */
  st(x: Op): 'end' | 0 | 1 | void {
    const c = this.c,
      H = c.h,
      t = this.T[this.p];
    if (!t) return;
    if (!t.i) throw new BErr('Syntax error');
    const w = t.i;
    if (!KEYS.has(w)) {
      const s = this.asg();
      this.nd('=');
      s(this.ex());
      return this.done();
    }
    this.p++;
    const nums = () => {
      const a = [this.num()];
      while (this.ac(',')) a.push(this.num());
      this.done();
      return a;
    };
    switch (w) {
      case 'PRINT': {
        let nl = true;
        while (this.p < this.T.length) {
          if (this.ac(';')) {
            nl = false;
            continue;
          }
          if (this.ac(',')) {
            do c.put(' ');
            while (c.cx % 14);
            nl = false;
            continue;
          }
          nl = true;
          for (const q of this.fmt(this.ex())) c.put(q === '\r' ? '\n' : q);
        }
        if (nl) c.put('\n');
        return nl && c.cy === c.r - 1 ? 1 : 0;
      }
      case 'LET': {
        const s = this.asg();
        this.nd('=');
        s(this.ex());
        return this.done();
      }
      case 'INPUT': {
        let p = '? ';
        if (this.T[this.p]?.s !== undefined) {
          p = this.T[this.p++].s!;
          p += this.ac(',') ? '' : '? ';
          this.ac(';');
        }
        const V: [name: string, set: (x: Value) => void][] = [];
        do {
          const i = this.p;
          const set = this.asg();
          V.push([this.T[i].i!, set]);
        } while (this.ac(','));
        const again = () =>
          c.ask(p, (l) => {
            try {
              const f = V.length > 1 ? l.split(',') : [l];
              for (let i = 0; i < V.length; i++) {
                const s = (f[i] || '').trim();
                if (V[i][0].endsWith('$')) V[i][1](s);
                else {
                  const n = parseFloat(s.replace(',', '.'));
                  if (isNaN(n)) {
                    for (const q of 'A number, please\n') c.put(q, 12);
                    return again();
                  }
                  V[i][1](n);
                }
              }
            } catch (e) {
              this.fail(e);
            }
          });
        again();
        return 1;
      }
      case 'GOTO': {
        const n = this.num();
        this.nx = this.jump(n);
        return;
      }
      case 'GOSUB': {
        const n = this.num();
        if (this.gs.length > 500) throw new BErr('Too many GOSUBs');
        const to = this.jump(n);
        this.gs.push(this.nx);
        this.nx = to;
        return;
      }
      case 'RETURN':
        if (!this.gs.length) throw new BErr('RETURN without GOSUB');
        this.nx = this.gs.pop()!;
        return;
      case 'ON': {
        const n = this.num(),
          g = this.ac('GOSUB');
        if (!g) this.nd('GOTO');
        const a = nums();
        if (n >= 1 && n <= a.length) {
          if (g && this.gs.length > 500) throw new BErr('Too many GOSUBs');
          const to = this.jump(a[Math.floor(n) - 1]);
          if (g) this.gs.push(this.nx);
          this.nx = to;
        }
        return;
      }
      case 'FOR': {
        const n = this.T[this.p++]?.i ?? '';
        if (!n || n.endsWith('$') || KEYS.has(n) || KEYF.has(n) || this.pk('('))
          throw new BErr('Syntax error');
        this.nd('=');
        const a = this.num();
        this.nd('TO');
        const b = this.num(),
          d = this.ac('STEP') ? this.num() : 1;
        this.v[n] = a;
        this.fs = this.fs.filter((f) => f.n !== n);
        if (d > 0 ? a > b : a < b) {
          let z = 0;
          for (let i = this.nx; i < this.code.length; i++) {
            const k = this.code[i].t[0]?.i;
            if (k === 'FOR') z++;
            if (k === 'NEXT' && z-- === 0) {
              this.nx = i + 1;
              return;
            }
          }
          throw new BErr('FOR without NEXT');
        }
        this.fs.push({ n, b, d, pc: this.nx });
        return;
      }
      case 'NEXT': {
        const n = this.T[this.p]?.i;
        if (n) this.p++;
        while (n && this.fs.length && this.fs.at(-1)!.n !== n) this.fs.pop();
        const f = this.fs.at(-1);
        if (!f) throw new BErr('NEXT without FOR');
        const v = (this.v[f.n] = (this.v[f.n] as number) + f.d);
        if (f.d > 0 ? v <= f.b + 1e-9 : v >= f.b - 1e-9) this.nx = f.pc;
        else this.fs.pop();
        return;
      }
      case 'WHILE':
        if (x.m === undefined) throw new BErr('WHILE without WEND');
        if (!this.ex()) this.nx = x.m + 1;
        return;
      case 'WEND':
        if (x.m === undefined) throw new BErr('WEND without WHILE');
        this.nx = x.m;
        return;
      case 'DIM':
        do {
          const n = this.T[this.p++]?.i;
          if (!n) throw new BErr('Syntax error');
          this.arr(n, this.args(), undefined, true);
        } while (this.ac(','));
        return;
      case 'DATA':
        return;
      case 'READ':
        do {
          const s = this.asg();
          if (this.dp >= this.data.length) throw new BErr('Out of DATA');
          s(this.data[this.dp++]);
        } while (this.ac(','));
        return;
      case 'RESTORE':
        this.dp = this.p < this.T.length ? (this.dl.get(this.num()) ?? 0) : 0;
        return;
      case 'CLS':
        c.cls();
        return;
      case 'COLOR':
        c.fg = Math.max(1, Math.min(15, nums()[0] | 0));
        return;
      case 'LOCATE': {
        const a = nums(),
          cell = (v: number, n: number) => Math.floor(Math.max(0, Math.min(n - 1, v - 1))) || 0;
        c.cy = cell(a[0], c.r);
        c.cx = cell(a[1] || 1, c.c);
        return;
      }
      case 'PLOT': {
        const a = nums();
        c.gset(a[0], a[1], a[2] ?? c.fg);
        return;
      }
      case 'LINE':
      case 'BOX': {
        const [x0, y0, x1, y1, k = c.fg] = nums();
        if (y1 === undefined) throw new BErr(w + ' x1,y1,x2,y2,colour');
        if (w === 'BOX') {
          const ya = Math.max(0, Math.min(y0, y1)),
            yb = Math.min(199, Math.max(y0, y1)),
            xa = Math.max(0, Math.min(x0, x1)),
            xb = Math.min(319, Math.max(x0, x1));
          for (let y = ya; y <= yb; y++) for (let q = xa; q <= xb; q++) c.gset(q, y, k);
          if ((yb - ya + 1) * (xb - xa + 1) > 10000) return 1;
          return;
        }
        const n = Math.min(
          3000,
          Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)))),
        );
        for (let i = 0; i <= n; i++) c.gset(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, k);
        return;
      }
      case 'CIRCLE': {
        const [a, b, r, k = c.fg] = nums(),
          n = Math.min(2000, Math.ceil(Math.abs(r) * 7) + 8);
        for (let i = 0; i < n; i++)
          c.gset(a + r * Math.cos((i / n) * 6.2832), b + r * 0.83 * Math.sin((i / n) * 6.2832), k);
        return;
      }
      case 'PAUSE':
        this.until = c.t + Math.max(0, this.num()) / 1000;
        return 1;
      case 'SOUND': {
        const a = nums(),
          f = Number.isFinite(a[0]) ? Math.max(30, Math.min(9000, a[0])) : 440,
          d = Math.max(0, Math.min(5000, Number.isFinite(a[1]) ? a[1] : 100));
        if (d > 0) H.tone(f, d / 1000);
        return;
      }
      case 'PLAY':
        try {
          H.music(String(this.ex()), false);
        } catch (e) {
          throw new BErr((e as Error).message);
        }
        return;
      case 'SET': {
        const n = this.ex();
        this.nd(',');
        const v = this.ex();
        if (!H.set(String(n), v, true)) throw new BErr('No setting called ' + n);
        return;
      }
      case 'PRESET': {
        const q = String(this.ex()).toLowerCase(),
          k = Object.keys(H.presets()).find((n) => n.toLowerCase().includes(q));
        if (!k) throw new BErr('No such preset');
        H.preset(k);
        return 1;
      }
      case 'DEGAUSS':
        H.degauss();
        return;
      case 'RANDOMIZE':
        return;
      case 'END':
      case 'STOP':
        return 'end';
    }
    throw new BErr('Syntax error');
  }
  /* the Ok prompt */
  line(l: string): void {
    const c = this.c;
    this.quiet = false;
    l = l.trim();
    if (!l) {
      this.quiet = true;
      return;
    }
    const m = l.match(/^(\d+)\s?(.*)$/);
    if (m) {
      this.quiet = true;
      if (m[2].trim()) this.src.set(+m[1], m[2]);
      else this.src.delete(+m[1]);
      return;
    }
    const w = l.match(/^[A-Za-z]+/)?.[0].toUpperCase(),
      arg = l.slice(w?.length || 0).trim(),
      nm = arg.replace(/"/g, '');
    switch (w) {
      case 'LIST': {
        const [a, b] = arg.includes('-')
          ? arg.split('-').map((s, i) => (s.trim() ? +s : i ? 1e9 : 0))
          : arg
            ? [+arg, +arg]
            : [0, 1e9];
        for (const [n, s] of this.lines())
          if (n >= a && n <= b) {
            c.part(String(n) + ' ', 14);
            c.say(s, 10);
          }
        return;
      }
      case 'RUN':
        if (nm && isNaN(+nm) && !this.open(nm)) return;
        return c.do(() => this.go());
      case 'NEW':
        this.src.clear();
        this.reset();
        return;
      case 'LOAD':
        if (this.open(nm)) c.say(`${this.src.size} lines`, 7);
        return;
      case 'SAVE': {
        if (!nm) return c.err('SAVE "name"');
        if (away(nm)) return c.sh.elsewhere(nm);
        const p = c.disk.path(/\.\w+$/.test(nm) ? nm : nm + '.BAS');
        if (!p || c.disk.d.has(p)) return c.err('Not a file name');
        if (c.disk.attr(p).includes('R')) return c.err('Access denied');
        c.read(0.6);
        if (!c.disk.put(p, this.text())) return c.err(FULL);
        return c.say('Saved ' + p.replace(/\//g, '\\'), 7);
      }
      case 'FILES':
        for (const p of c.disk.all())
          if (p.endsWith('.BAS')) c.say(' ' + p.replace(/\//g, '\\'), 14);
        return;
      case 'RENUM': {
        const o = this.lines(),
          mp = new Map(o.map(([n], i) => [n, (i + 1) * 10]));
        this.src = new Map(
          o.map(([n, s]) => [
            mp.get(n)!,
            s.replace(
              /\b(GOTO|GOSUB|THEN|ELSE|RESTORE)(\s*)([\d\s,]+)/gi,
              (_, k: string, g: string, d: string) =>
                k + g + d.replace(/\d+/g, (z) => String(mp.get(+z) ?? z)),
            ),
          ]),
        );
        return;
      }
      case 'EDIT': {
        const p = 'BASIC/WORK.BAS';
        c.disk.put(p, this.text());
        const e = new Editor(p);
        e.then = () => {
          try {
            const t = c.disk.get(e.p);
            if (t !== null) this.load(t);
          } catch (x) {
            c.say((x as BErr).m, 12);
          }
        };
        c.read(0.5);
        return c.run(e);
      }
      case 'BYE':
      case 'SYSTEM':
      case 'EXIT':
      case 'QUIT':
        c.bas = null;
        return;
      case 'HELP':
        c.say('LIST RUN NEW LOAD "x" SAVE "x" FILES RENUM EDIT BYE', 11);
        return c.help('run');
    }
    try {
      this.code = [];
      this.at = new Map();
      const o: Op[] = [];
      this.compile(this.tok(l), 0, o);
      /* what may leave this line needs the program, which stops before it */
      const has = (k: string) => o.some((x) => x.t[0]?.i === k);
      if (LEAVES.some(has) || (has('NEXT') && !has('FOR')))
        this.code = [...this.build(this.lines()), { k: 's', t: [{ i: 'END' }], ln: 0, to: 0 }];
      const from = this.code.length;
      for (const x of o) if (x.k !== 's') x.to += from;
      this.code.push(...o);
      c.do(() => this.go(from));
    } catch (e) {
      const b = e instanceof BErr ? e : new BErr('Syntax error');
      c.err(b.m + (b.ln ? ` in ${b.ln}` : ''));
    }
  }
  open(n: string): boolean {
    const c = this.c,
      p = c.disk.find(n, ['.BAS']);
    if (!p) {
      c.err('File not found: ' + n);
      return false;
    }
    c.read(0.7);
    try {
      this.load(c.disk.get(p)!);
      return true;
    } catch (e) {
      c.err((e as BErr).m);
      return false;
    }
  }
}
