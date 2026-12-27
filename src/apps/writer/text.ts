/* ───────────────────────── The text of WRITER ─────────────────────────
   Paragraphs that never change: an edit makes new ones and a new list, so that undoing is going
   back to an older list, and the lines of a paragraph are only worked out once. */

export type Kind = 'text' | 'title' | 'head' | 'item';
export type Side = 'left' | 'centre' | 'right';
export interface Para {
  s: string;
  /* a digit for each letter: 1 is bold, 2 underlined, 3 both */
  f: string;
  kind: Kind;
  side: Side;
  /* starts a new page */
  page: boolean;
}
export type Doc = readonly Para[];
/* before letter x of paragraph p */
export interface Pos {
  p: number;
  x: number;
}
export const BOLD = 1,
  UNDER = 2;

export const para = (s = '', f = '0'.repeat(s.length), like?: Partial<Para>): Para => ({
  kind: 'text',
  side: 'left',
  page: false,
  ...like,
  s,
  f,
});
export const before = (a: Pos, b: Pos) => a.p < b.p || (a.p === b.p && a.x < b.x);
export const same = (a: Pos, b: Pos) => a.p === b.p && a.x === b.x;
export const end = (d: Doc): Pos => ({ p: d.length - 1, x: d[d.length - 1].s.length });

/* ── edits ── */
const part = (q: Para, a: number, b?: number): Para => ({
  ...q,
  s: q.s.slice(a, b),
  f: q.f.slice(a, b),
});
/* two in one; an empty one leaves its style to the other */
const join = (a: Para, b: Para): Para => ({
  ...(a.s || !b.s ? a : { ...b, page: a.page }),
  s: a.s + b.s,
  f: a.f + b.f,
});
export function slice(d: Doc, a: Pos, b: Pos): Para[] {
  if (a.p === b.p) return [part(d[a.p], a.x, b.x)];
  return [part(d[a.p], a.x), ...d.slice(a.p + 1, b.p), part(d[b.p], 0, b.x)];
}
export const remove = (d: Doc, a: Pos, b: Pos): Doc => [
  ...d.slice(0, a.p),
  join(part(d[a.p], 0, a.x), part(d[b.p], b.x)),
  ...d.slice(b.p + 1),
];
/* gives where it ends too */
export function insert(d: Doc, at: Pos, L: readonly Para[]): [Doc, Pos] {
  const q = d[at.p],
    a = part(q, 0, at.x),
    b = { ...part(q, at.x), page: false },
    head = d.slice(0, at.p),
    tail = d.slice(at.p + 1);
  /* a few words take the style of where they go */
  if (L.length === 1)
    return [
      [...head, { ...q, s: a.s + L[0].s + b.s, f: a.f + L[0].f + b.f }, ...tail],
      { p: at.p, x: at.x + L[0].s.length },
    ];
  const last = L[L.length - 1];
  return [
    [...head, join(a, L[0]), ...L.slice(1, -1), join(last, b), ...tail],
    { p: at.p + L.length - 1, x: last.s.length },
  ];
}
/* changes every paragraph from a to b, given with the part that is between the two */
export const change = (
  d: Doc,
  a: Pos,
  b: Pos,
  f: (q: Para, from: number, to: number) => Para,
): Doc =>
  d.map((q, i) =>
    i < a.p || i > b.p ? q : f(q, i === a.p ? a.x : 0, i === b.p ? b.x : q.s.length),
  );
/* bold or underlined, on or off */
export const ink = (d: Doc, a: Pos, b: Pos, bit: number, on: boolean): Doc =>
  change(d, a, b, (q, from, to) => ({
    ...q,
    f:
      q.f.slice(0, from) +
      q.f.slice(from, to).replace(/./g, (c) => String(on ? +c | bit : +c & ~bit)) +
      q.f.slice(to),
  }));
/* every letter between the two has it */
export const inked = (d: Doc, a: Pos, b: Pos, bit: number) =>
  slice(d, a, b).every((q) => [...q.f].every((c) => +c & bit));

/* ── lines ── */
export interface Row {
  /* its paragraph, or -1 for the gap between two pages */
  p: number;
  /* its letters: from a to b, where the next line starts */
  a: number;
  b: number;
  /* blanks before it */
  x: number;
  /* the page it is on, and which line of it, from 1 */
  page: number;
  n: number;
}
/* the mark of a list takes that much room */
export const INDENT = 2;
const lines = new WeakMap<Para, Map<number, number[]>>();
/* where each line of a paragraph starts */
function wrap(q: Para, w: number): number[] {
  w = Math.max(1, w);
  let byW = lines.get(q);
  const had = byW?.get(w);
  if (had) return had;
  const at = [0],
    { s } = q;
  for (let a = 0; s.length - a > w;) {
    /* blanks may hang over the edge */
    let k = s.lastIndexOf(' ', a + w) + 1;
    if (k <= a) k = a + w;
    while (s[k] === ' ') k++;
    if (k >= s.length) break;
    at.push(k);
    a = k;
  }
  if (!byW) lines.set(q, (byW = new Map()));
  byW.set(w, at);
  return at;
}
/* w letters across and h lines on a page */
export function flow(d: Doc, w: number, h: number): Row[] {
  const L: Row[] = [];
  let page = 1,
    n = 0;
  d.forEach((q, p) => {
    const dx = q.kind === 'item' ? INDENT : 0,
      at = wrap(q, w - dx);
    at.forEach((a, i) => {
      if (n === h || (q.page && !i && p)) {
        page++;
        n = 0;
        L.push({ p: -1, a: 0, b: 0, x: 0, page, n });
      }
      const b = at[i + 1] ?? q.s.length,
        /* what is being typed moves with its last blank */
        len = i < at.length - 1 ? q.s.slice(a, b).trimEnd().length : b - a,
        room = Math.max(0, w - dx - len);
      L.push({
        p,
        a,
        b,
        x: dx + (q.side === 'left' ? 0 : q.side === 'right' ? room : room >> 1),
        page,
        n: ++n,
      });
    });
  });
  return L;
}
/* the line a place is on */
export function rowOf(L: readonly Row[], at: Pos): number {
  let i = L.findIndex((r) => r.p === at.p);
  while (L[i + 1] && (L[i + 1].p === -1 || L[i + 1].p === at.p)) {
    const j = L[i + 1].p === -1 ? i + 2 : i + 1;
    if (!L[j] || L[j].p !== at.p || L[j].a > at.x) break;
    i = j;
  }
  return i;
}

/* ── files ──
   A .DOC is a text that TYPE can show and EDIT can change. A line is a paragraph; what starts
   with a dot says how it looks, *bold* and _underlined_ go around words, and \ before one of
   these signs makes it a plain letter. */
const DOTS: [string, Partial<Para>][] = [
  ['.H1', { kind: 'title' }],
  ['.H2', { kind: 'head' }],
  ['.LI', { kind: 'item' }],
  ['.CE', { side: 'centre' }],
  ['.RI', { side: 'right' }],
];
export function read(t: string, marks: boolean): Doc {
  const d: Para[] = [];
  let page = false;
  for (let l of t.replace(/\r/g, '').replace(/\n$/, '').split('\n')) {
    if (!marks) {
      d.push(para(l.replace(/\t/g, '    ')));
      continue;
    }
    /* two dots: a remark */
    if (l.startsWith('..')) continue;
    if (l.trimEnd() === '.PA') {
      page = true;
      continue;
    }
    let like: Partial<Para> = { page };
    for (;;) {
      const dot = DOTS.find(([n]) => l === n || l.startsWith(n + ' '));
      if (!dot) break;
      like = { ...like, ...dot[1] };
      l = l.slice(4);
    }
    let s = '',
      f = '',
      v = 0;
    for (let i = 0; i < l.length; i++) {
      if (l[i] === '*') v ^= BOLD;
      else if (l[i] === '_') v ^= UNDER;
      else {
        if (l[i] === '\\' && i < l.length - 1) i++;
        s += l[i];
        f += v;
      }
    }
    d.push(para(s, f, like));
    page = false;
  }
  if (page || !d.length) d.push(para('', '', { page }));
  return d;
}
export function write(d: Doc): string {
  return (
    d
      .map((q) => {
        let l = '',
          v = 0;
        const turn = (to: number) => {
          if ((v ^ to) & BOLD) l += '*';
          if ((v ^ to) & UNDER) l += '_';
          v = to;
        };
        for (let i = 0; i < q.s.length; i++) {
          turn(+q.f[i]);
          l += (/[*_\\]/.test(q.s[i]) || (!i && q.s[0] === '.') ? '\\' : '') + q.s[i];
        }
        turn(0);
        const dots = DOTS.filter(([, a]) => a.kind === q.kind || a.side === q.side);
        return (q.page ? '.PA\n' : '') + dots.map(([n]) => n + ' ').join('') + l;
      })
      .join('\n') + '\n'
  );
}
/* only the letters */
export const bare = (d: Doc) => d.map((q) => q.s).join('\n');
export const styled = (d: Doc) =>
  d.some((q) => q.kind !== 'text' || q.side !== 'left' || q.page || /[^0]/.test(q.f));

/* what Word and the others open: Rich Text Format, seven bits only */
export function rtf(d: Doc): string {
  const esc = (s: string) =>
    s.replace(/[\\{}]/g, '\\$&').replace(/[^\x20-\x7e]/g, (c) => {
      const n = c.charCodeAt(0);
      return `\\u${n > 32767 ? n - 65536 : n}?`;
    });
  const LOOK: Record<Kind, string> = {
    text: '\\s0\\sa120\\fs24',
    title: '\\s1\\outlinelevel0\\keepn\\sb240\\sa120\\b\\fs36',
    head: '\\s2\\outlinelevel1\\keepn\\sb200\\sa80\\b\\fs28',
    item: '\\s0\\fi-284\\li568\\tx568\\sa60\\fs24',
  };
  const body = d.map((q) => {
    let l = '';
    for (const m of q.f.matchAll(/(.)\1*/g)) {
      const v = +m[0][0],
        s = esc(q.s.slice(m.index, m.index + m[0].length));
      l += v ? `{${v & BOLD ? '\\b' : ''}${v & UNDER ? '\\ul' : ''} ${s}}` : s;
    }
    const side = { left: '\\ql', centre: '\\qc', right: '\\qr' }[q.side];
    return `\\pard\\plain${LOOK[q.kind]}${side}${q.page ? '\\pagebb' : ''} ${q.kind === 'item' ? '\\bullet\\tab ' : ''}${l}\\par`;
  });
  return [
    '{\\rtf1\\ansi\\ansicpg1252\\deff0\\uc1',
    '{\\fonttbl{\\f0\\froman\\fcharset0 Times New Roman;}}',
    '{\\stylesheet{\\s0\\fs24 Normal;}{\\s1\\b\\fs36 heading 1;}{\\s2\\b\\fs28 heading 2;}}',
    '\\paperw11906\\paperh16838\\margl1418\\margr1418\\margt1418\\margb1418',
    ...body,
    '}',
  ].join('\n');
}
