import { FULL, away } from '#/machine/disk.ts';
import { app } from '#/os/app.ts';
import { plain } from '#/os/plain.ts';
import {
  BOLD,
  UNDER,
  bare,
  before,
  change,
  end,
  flow,
  ink,
  inked,
  insert,
  para,
  read,
  remove,
  rowOf,
  rtf,
  same,
  slice,
  styled,
  write,
} from './writer/text.ts';
import type { Doc, Kind, Para, Pos, Row, Side } from './writer/text.ts';

/* letters across a page and lines down it; a narrow screen has shorter lines, but the pages are
   those of the wide one */
const WIDE = 62,
  DEEP = 54,
  /* what has not been saved, in case the machine stops */
  KEPT = 'UNSAVED.DOC';
const BAR = 0x70,
  LIT = 0x0f,
  DESK = 0x08,
  PAPER = 0x10,
  PICK = 0x70,
  INKS: Record<Kind, number> = { text: 7, title: 14, head: 11, item: 7 };
const win = (p: string) => p.replace(/\//g, '\\');
const many = (n: number, s: string) => `${n} ${s}${n === 1 ? '' : 's'}`;
/* a line of a menu; null is a rule */
type Item =
  [label: string, key: string, run: () => void | Promise<void>, on?: () => boolean] | null;
interface Shot {
  doc: Doc;
  at: Pos;
  from: Pos | null;
}

export default app({
  kind: 'text',
  group: 'Work',
  title: 'Writer',
  fkeys: true,
  mouse: true,
  wheel: true,
  ctrl: 'abcefuvxyz',
  opens: ['.DOC'],
  help: 'A word processor: WRITER LETTER opens or starts LETTER.DOC. Lines wrap by themselves; bold, underlined, titles, lists, centred, pages. F10 has the menus and F1 the keys. Export gives a file that Word opens. The same words in a .TXT lose their style.',
  icon: '..wwwwwwwwwwww..|..wbwwwbbwwwbw..|..wbwwwbbwwwbw..|..wwbwbwwbwbww..|..wwwbwwwwbwww..|..wwwwwwwwwwyyy.|..w######wwyyyr.|..wwwwwwwwyyyw..|..w#####wyyyww..|..wwwwwww#ywww..|..w###wwwwwwww..|..wwwwwwwwwwww..',
  async main(os, args) {
    const { screen: s, disk: D, c } = os,
      past: Shot[] = [],
      ahead: Shot[] = [];
    let doc: Doc = [para()],
      at: Pos = { p: 0, x: 0 },
      /* the other end of what is selected */
      from: Pos | null = null,
      /* the column that the up and down arrows try to keep */
      goal = -1,
      /* bold or underlined for the next letter; null does as the one before */
      pen: number | null = null,
      path = '',
      saved = doc,
      /* what kind of edit came last: letters typed one after the other are undone together */
      last = '',
      word = '',
      what = '',
      clip: Para[] | null = null,
      top = 0,
      follow = true,
      dirty = true,
      menu = -1,
      mi = 0,
      help = false,
      out = false,
      /* seconds since the last change that is not in KEPT */
      idle = -1,
      /* where a drag began, and when */
      grip: Pos | null = null,
      hit0 = { t: -1, x: 0, y: 0 },
      mx = -1,
      my = -1,
      seen = false;

    /* ── lines, kept until the text or the screen changes ── */
    let L: Row[] = [],
      Ld: Doc | null = null,
      Lw = 0,
      /* the same on wide pages */
      P: Row[] = [],
      Wd: Doc | null = null,
      Wn = 0;
    const wordsOf = (d: Doc): number => {
        if (Wd !== d) {
          Wd = d;
          Wn = d.reduce((a, p) => a + (p.s.match(/\S+/g)?.length ?? 0), 0);
        }
        return Wn;
      },
      wide = () => os.cols >= WIDE + 8,
      W = () => (wide() ? WIDE : os.cols - 4),
      /* where the letters start */
      x0 = () => (wide() ? (os.cols - WIDE) >> 1 : 2),
      high = () => os.rows - 3,
      lines = (): Row[] => {
        if (Ld !== doc || Lw !== W()) {
          Ld = doc;
          Lw = W();
          P = flow(doc, WIDE, DEEP);
          L = wide() ? P : flow(doc, Lw, Infinity);
        }
        return L;
      },
      /* the place under a column of a line */
      spot = (i: number, col: number): Pos => {
        const r = L[i],
          more = L[i + 1]?.p === r.p || (L[i + 1]?.p === -1 && L[i + 2]?.p === r.p);
        return { p: r.p, x: r.a + Math.max(0, Math.min(col - r.x, r.b - r.a - (more ? 1 : 0))) };
      },
      under = (x: number, y: number): Pos => {
        lines();
        let i = Math.max(0, Math.min(L.length - 1, top + y - 2));
        if (L[i].p < 0) i++;
        return top + y - 2 >= L.length ? end(doc) : spot(i, x - x0());
      };
    const span = (): [Pos, Pos] | null =>
        from && !same(from, at) ? (before(from, at) ? [from, at] : [at, from]) : null,
      changed = () => doc !== saved,
      tell = (t: string) => {
        word = t;
      };

    /* ── edits ── */
    const shot = (): Shot => ({ doc, at, from }),
      edit = (next: Doc, to: Pos, sort = '') => {
        if (!sort || sort !== last) past.push(shot());
        if (past.length > 500) past.shift();
        ahead.length = 0;
        last = sort;
        doc = next;
        at = to;
        from = null;
        pen = null;
        goal = -1;
        idle = 0;
      },
      put = (l: readonly Para[], sort = '') => {
        const q = span(),
          [next, to] = insert(q ? remove(doc, ...q) : doc, q ? q[0] : at, l);
        edit(next, to, q ? '' : sort);
      },
      back = (a: Shot[], b: Shot[], none: string) => {
        const q = a.pop();
        if (!q) return tell(none);
        b.push(shot());
        ({ doc, at, from } = q);
        last = '';
        idle = 0;
      },
      flags = () => pen ?? Number((at.x ? doc[at.p].f[at.x - 1] : doc[at.p].f[0]) || 0),
      type = (t: string) => {
        const v = flags();
        put([para(t, String(v).repeat(t.length))], 'type');
        if (t === ' ') last = '';
      },
      enter = (page: boolean) => {
        const q = doc[at.p],
          big = q.kind === 'title' || q.kind === 'head',
          v = flags();
        if (page && !at.x && at.p && !span()) return look((r) => ({ ...r, page: !r.page }));
        /* an empty line ends a list */
        if (!q.s && q.kind === 'item' && !page) return look((r) => ({ ...r, kind: 'text' }));
        const next: Partial<Para> = big ? {} : { kind: q.kind, side: q.side };
        put([para(), para('', '', { ...next, page })]);
        if (!big) pen = v;
      },
      /* the next edge of a word */
      hop = (d: number): Pos => {
        const t = doc[at.p].s;
        let x = at.x;
        if (d < 0) {
          if (!x) return at.p ? { p: at.p - 1, x: doc[at.p - 1].s.length } : at;
          while (x && /\s/.test(t[x - 1])) x--;
          while (x && !/\s/.test(t[x - 1])) x--;
        } else {
          if (x === t.length) return at.p < doc.length - 1 ? { p: at.p + 1, x: 0 } : at;
          while (x < t.length && !/\s/.test(t[x])) x++;
          while (x < t.length && /\s/.test(t[x])) x++;
        }
        return { p: at.p, x };
      },
      /* one letter further, or a whole word */
      near = (d: number, far: boolean): Pos =>
        far || (d < 0 ? !at.x : at.x === doc[at.p].s.length) ? hop(d) : { p: at.p, x: at.x + d },
      erase = (d: number, far: boolean) => {
        const q = span(),
          r = doc[at.p];
        if (q) return edit(remove(doc, ...q), q[0]);
        /* back from the first letter, the style goes first */
        if (d < 0 && !at.x && (r.page || r.kind !== 'text'))
          return look((o) => (o.page ? { ...o, page: false } : { ...o, kind: 'text' }));
        const to = near(d, far);
        if (same(to, at)) return;
        if (d < 0) edit(remove(doc, to, at), to, 'erase');
        else edit(remove(doc, at, to), at, 'erase');
      },
      /* changes the paragraphs of the selection, which stays */
      look = (f: (q: Para) => Para) => {
        const [a, b] = span() ?? [at, at],
          keep = [at, from] as const,
          /* one that is only touched by its edge is not part of it */
          z = b.p > a.p && !b.x ? { p: b.p - 1, x: 0 } : b;
        edit(
          change(doc, a, z, (q) => f(q)),
          at,
        );
        [at, from] = keep;
      },
      all = (f: (q: Para) => boolean) => {
        const [a, b] = span() ?? [at, at];
        return doc.slice(a.p, b.p + (b.p > a.p && !b.x ? 0 : 1)).every(f);
      },
      kind = (k: Kind) => {
        const on = all((q) => q.kind === k);
        look((q) => ({ ...q, kind: on ? 'text' : k }));
      },
      side = (v: Side) => {
        const on = all((q) => q.side === v);
        look((q) => ({ ...q, side: on ? 'left' : v }));
      },
      has = (bit: number) => {
        const q = span();
        return q ? inked(doc, ...q, bit) : !!(flags() & bit);
      },
      mark = (bit: number) => {
        const q = span(),
          keep = [at, from] as const;
        if (!q) {
          pen = flags() ^ bit;
          return;
        }
        edit(ink(doc, ...q, bit, !inked(doc, ...q, bit)), at);
        [at, from] = keep;
      };

    /* ── moves ── */
    const move = (to: Pos, more = os.held('Shift')) => {
        from = more ? (from ?? at) : null;
        at = to;
        last = '';
        pen = null;
        goal = -1;
      },
      climb = (d: number) => {
        lines();
        const i = rowOf(L, at),
          col = goal < 0 ? L[i].x + at.x - L[i].a : goal;
        let j = Math.max(0, Math.min(L.length - 1, i + d));
        if (L[j].p < 0) j += d < 0 && j ? -1 : 1;
        if (j === i) move(d < 0 ? { p: 0, x: 0 } : end(doc));
        else move(spot(j, col));
        goal = col;
      },
      edge = (d: number) => {
        lines();
        move(spot(rowOf(L, at), d < 0 ? 0 : Infinity));
      };

    /* ── questions, on the last line ── */
    const ask = async (label: string, v = ''): Promise<string | null> => {
        draw();
        return os.input(os.rows - 1, label, v, LIT);
      },
      /* one of the letters, the first one for Enter; nothing for Esc */
      choice = async (label: string, keys: string): Promise<string> => {
        for (;;) {
          draw();
          s.row(os.rows - 1, ' ' + label, LIT);
          s.cursor(Math.min(os.cols - 1, label.length + 2), os.rows - 1);
          const k = await os.key();
          if (!k || k === 'Escape') return '';
          if (k === 'Enter') return keys[0];
          if (k.length === 1 && keys.includes(k.toLowerCase())) return k.toLowerCase();
        }
      };

    /* ── files ── */
    const forget = () => {
        idle = -1;
        if (D.get(KEPT) !== null) D.del(KEPT);
      },
      show = (d: Doc, p: string, clean = true) => {
        doc = d;
        path = p;
        saved = clean ? d : [];
        at = { p: 0, x: 0 };
        from = null;
        past.length = ahead.length = 0;
        top = 0;
        last = '';
        pen = null;
      },
      load = async (p: string) => {
        const t = D.get(p);
        c.h.disk(3);
        await os.sleep(c.reading * 1000);
        show(t === null ? [para()] : read(t, p.endsWith('.DOC')), p);
        if (t === null) tell('A new text');
      },
      named = (v: string) => D.path(/\.[^.\\/]+$/.test(v) ? v : v + '.DOC'),
      store = async (target = path): Promise<boolean> => {
        if (!target) return storeAs();
        const doted = target.endsWith('.DOC');
        if (D.attr(target).includes('R')) {
          tell('Access denied: ' + win(target));
          return false;
        }
        if (!D.canPut(target)) {
          tell('Not a file name');
          return false;
        }
        const ok = os.save('/' + target, doted ? write(doc) : bare(doc) + '\n');
        /* Disk.put keeps the file in memory even if localStorage is full: track the chosen target */
        path = target;
        if (!ok) {
          tell(FULL);
          return false;
        }
        saved = doc;
        last = '';
        forget();
        tell(!doted && styled(doc) ? 'Saved, but only a .DOC keeps the styles' : 'Saved');
        return true;
      },
      storeAs = async (): Promise<boolean> => {
        const v = await ask('Save as: ', win(path));
        if (!v) return false;
        if (away(v)) {
          tell('Only drive C: is available');
          return false;
        }
        const p = named(v);
        if (!p || D.d.has(p)) {
          tell('Not a file name');
          return false;
        }
        if (
          p !== path &&
          D.get(p) !== null &&
          (await choice(`${win(p)} exists. Replace it? (Y/N)`, 'yn')) !== 'y'
        )
          return false;
        return store(p);
      },
      /* true when the text on the screen may go */
      settled = async (): Promise<boolean> => {
        if (!changed() || (!path && !bare(doc))) return true;
        const k = await choice('Save the changes? (Y/N, Esc goes back)', 'yn');
        return k === 'n' || (k === 'y' && (await store()));
      },
      open = async () => {
        if (!(await settled())) return;
        const F = D.all()
          .filter((p) => /\.(DOC|TXT)$/.test(p) && !p.startsWith('TRASH/') && p !== KEPT)
          .sort((a, b) => +b.endsWith('.DOC') - +a.endsWith('.DOC') || (a < b ? -1 : 1));
        let i = 0;
        for (;;) {
          draw();
          const h = Math.min(F.length, os.rows - 6),
            o = Math.max(0, Math.min(i - (h >> 1), F.length - h)),
            seenF = F.slice(o, o + h).map((p) => win(p)),
            w = Math.max(18, ...F.map((p) => p.length)) + 4,
            x = (os.cols - w) >> 1,
            y = (os.rows - h - 2) >> 1;
          s.frame(x, y, w, h + 2, BAR);
          s.put(x + 2, y, ' Open ', BAR);
          seenF.forEach((p, n) =>
            s.put(x + 1, y + 1 + n, (' ' + p).padEnd(w - 2), n + o === i ? LIT : BAR),
          );
          s.cursor();
          const k = await os.key();
          if (!k || k === 'Escape') return;
          if (k === 'ArrowDown') i = Math.min(F.length - 1, i + 1);
          else if (k === 'ArrowUp') i = Math.max(0, i - 1);
          else if (k === 'PageDown') i = Math.min(F.length - 1, i + h);
          else if (k === 'PageUp') i = Math.max(0, i - h);
          else if (k === 'Enter' && F[i]) {
            forget();
            await load(F[i]);
            return;
          } else if (k.length === 1) {
            /* the next one that starts with that letter */
            const n = F.map((_, j) => (i + 1 + j) % F.length).find((j) =>
              F[j].split('/').pop()!.startsWith(k.toUpperCase()),
            );
            if (n !== undefined) i = n;
          }
        }
      },
      fresh = async () => {
        if (!(await settled())) return;
        forget();
        show([para()], '');
      },
      leave = async () => {
        if (!(await settled())) return;
        forget();
        out = true;
      },
      send = () => {
        const n = (path.split('/').pop() || 'TEXT').replace(/\.[^.]*$/, '') + '.RTF';
        os.send(n, rtf(doc));
        tell(n + ' is for Word, on your computer');
      };

    /* ── the clipboard: F9 has the styles, Ctrl+V too when it is the same text ── */
    const copy = (away: boolean) => {
        const q = span();
        if (!q) return tell('Select something first, with Shift and the arrows');
        clip = slice(doc, ...q);
        os.copy(bare(clip)).then(
          (ok) => {
            if (ok) return;
            tell('Copied. Paste it with F9');
            dirty = true;
          },
          () => {},
        );
        if (away) erase(-1, false);
        else tell('Copied');
      },
      paste = (t: string | null) => {
        if (t !== null) {
          t = plain(t.replace(/\r/g, ''));
          put(clip && t === bare(clip) ? clip : read(t, false));
        } else if (clip) put(clip);
        else tell('Nothing was cut or copied');
      };

    /* ── search ── */
    const seek = () => {
        const q = what.toLowerCase(),
          a = span()?.[1] ?? at,
          n = doc.length;
        if (!q) return;
        for (let i = 0; i <= n; i++) {
          const p = (a.p + i) % n,
            x = doc[p].s.toLowerCase().indexOf(q, i ? 0 : a.x);
          if (x < 0) continue;
          if (a.p + i >= n) tell('From the top again');
          move({ p, x }, false);
          from = { p, x };
          at = { p, x: x + q.length };
          return;
        }
        tell('Not found: ' + what);
      },
      find = async () => {
        /* Enter alone looks for the same again */
        const v = await ask(what ? `Find (${what}): ` : 'Find: ');
        if (v) what = v;
        if (v !== null) seek();
      },
      swap = async () => {
        const a = await ask('Replace: '),
          b = a ? await ask(`Replace ${a} with: `) : null;
        if (!a || b === null) return;
        what = a;
        let n = 0;
        const low = a.toLowerCase(),
          next = doc.map((q) => {
            let t = '',
              f = '',
              i = 0;
            for (let x; (x = q.s.toLowerCase().indexOf(low, i)) >= 0; i = x + a.length) {
              t += q.s.slice(i, x) + b;
              f += q.f.slice(i, x) + q.f[x].repeat(b.length);
              n++;
            }
            return i ? { ...q, s: t + q.s.slice(i), f: f + q.f.slice(i) } : q;
          });
        if (n) edit(next, { p: at.p, x: Math.min(at.x, next[at.p].s.length) });
        tell(many(n, 'change'));
      };

    const MENUS: [string, Item[]][] = [
        [
          'File',
          [
            ['New', '', fresh],
            ['Open...', '', open],
            ['Save', '^S', async () => void (await store())],
            ['Save as...', '', async () => void (await storeAs())],
            null,
            ['Export for Word', '', send],
            null,
            ['Leave', 'Esc', leave],
          ],
        ],
        [
          'Edit',
          [
            ['Undo', '^Z', () => back(past, ahead, 'Nothing to undo')],
            ['Redo', '^Y', () => back(ahead, past, 'Nothing to do again')],
            null,
            ['Cut', '^X', () => copy(true)],
            ['Copy', '^C', () => copy(false)],
            ['Paste', 'F9', () => paste(null)],
            [
              'Select all',
              '^A',
              () => {
                move(end(doc), false);
                from = { p: 0, x: 0 };
              },
            ],
          ],
        ],
        [
          'Style',
          [
            ['Bold', '^B', () => mark(BOLD), () => has(BOLD)],
            ['Underlined', '^U', () => mark(UNDER), () => has(UNDER)],
            null,
            ['Title', 'F5', () => kind('title'), () => all((q) => q.kind === 'title')],
            ['Heading', 'F6', () => kind('head'), () => all((q) => q.kind === 'head')],
            ['List', 'F8', () => kind('item'), () => all((q) => q.kind === 'item')],
            null,
            ['Centred', '^E', () => side('centre'), () => all((q) => q.side === 'centre')],
            ['To the right', '', () => side('right'), () => all((q) => q.side === 'right')],
            null,
            ['New page', '^Enter', () => enter(true)],
          ],
        ],
        [
          'Search',
          [
            ['Find...', '^F', find],
            ['Find next', 'F3', () => (what ? seek() : find())],
            ['Replace all...', '', swap],
          ],
        ],
        [
          'Help',
          [
            [
              'Keys',
              'F1',
              () => {
                help = true;
              },
            ],
          ],
        ],
      ],
      KEYS = new Map(
        MENUS.flatMap(([, l]) => l.flatMap((i) => (i && /^(F\d|\^.$)/.test(i[1]) ? [i] : []))).map(
          (i) => [i[1], i[2]],
        ),
      );
    /* where each name of the bar starts */
    const bar = (() => {
        let x = 1;
        return MENUS.map(([n]) => (x += n.length + 2) - n.length - 2);
      })(),
      /* the box of the open menu */
      box = () => {
        const l = MENUS[menu][1],
          w = Math.max(...l.map((i) => (i ? i[0].length + i[1].length : 0))) + 6;
        return { l, w, x: Math.min(bar[menu], os.cols - w), y: 1 };
      },
      pick = (d: number) => {
        const { l } = box();
        do mi = (mi + d + l.length) % l.length;
        while (!l[mi]);
      },
      run = (i: Item): void | Promise<void> => {
        menu = -1;
        return i?.[2]();
      };

    /* ── drawing ── */
    function draw(): void {
      lines();
      dirty = false;
      const w = os.cols,
        r = os.rows,
        h = high(),
        X = x0(),
        now = rowOf(L, at),
        q = span();
      if (follow) {
        if (now < top) top = now;
        if (now >= top + h) top = now - h + 1;
      }
      top = Math.max(0, Math.min(top, L.length - h));

      s.row(0, '', BAR);
      MENUS.forEach(([n], i) => s.put(bar[i], 0, ` ${n} `, menu === i ? LIT : BAR));
      const name = `${path ? win(path) : 'No name'}${changed() ? ' *' : ''} `;
      /* a narrow screen has it at the foot */
      if (wide()) s.put(w - name.length, 0, name, BAR);
      s.row(1, '', DESK);
      s.put(X, 1, '─────────┴'.repeat(9).slice(0, W()), DESK);
      s.put(X + Math.min(W() - 1, L[now].x + at.x - L[now].a), 1, '▄', 0x0e);

      const edgeX = wide() ? X - 4 : 0,
        blank = ' '.repeat(wide() ? WIDE + 8 : w);
      for (let i = 0; i < h; i++) {
        const y = i + 2,
          t = L[top + i] as Row | undefined;
        s.row(y, '', DESK);
        if (t?.p === -1) {
          s.put(X, y, `Page ${t.page}`, DESK);
          continue;
        }
        s.put(edgeX, y, blank, PAPER);
        if (!t) continue;
        const o = doc[t.p];
        if (o.kind === 'item' && !t.a) s.put(X + t.x - 2, y, '·', PAPER | 14);
        for (let x = t.a; x < t.b; x++) {
          const v = +o.f[x],
            on = q && !before({ p: t.p, x }, q[0]) && before({ p: t.p, x }, q[1]),
            k = v & BOLD && INKS[o.kind] === 7 ? 15 : INKS[o.kind];
          if (t.x + x - t.a < W() + 1)
            s.put(
              X + t.x + x - t.a,
              y,
              o.s[x],
              (on ? PICK | (v & BOLD ? 1 : 0) : PAPER | k) | (v & UNDER ? 0x100 : 0),
            );
        }
        /* the end of a paragraph is selected too */
        if (q && t.b === o.s.length && t.p >= q[0].p && t.p < q[1].p)
          s.put(X + t.x + t.b - t.a, y, ' ', PICK);
      }

      const pr = P[rowOf(P, at)],
        pages = P[P.length - 1].page,
        o = doc[at.p],
        how = [
          o.kind === 'text' ? '' : { title: 'Title', head: 'Heading', item: 'List' }[o.kind],
          has(BOLD) ? 'Bold' : '',
          has(UNDER) ? 'Under' : '',
        ].filter(Boolean),
        n = wordsOf(doc),
        left =
          word ||
          (w > 60
            ? `Page ${pr.page} of ${pages}   Line ${pr.n}   ${many(n, 'word')}   ${how.join(' ')}`
            : `${name} ${pr.page}/${pages} ${how.map((v) => v[0]).join('')}`),
        right = w > 60 ? 'F1 keys  F10 menus  Esc leaves ' : 'F10 menus ';
      s.row(r - 1, (' ' + left).slice(0, w - right.length).padEnd(w - right.length) + right, BAR);

      if (now >= top && now < top + h && menu < 0 && !help)
        s.cursor(Math.min(w - 1, X + L[now].x + at.x - L[now].a), now - top + 2);
      else s.cursor();
      if (menu >= 0) {
        const { l, w: bw, x, y } = box();
        s.frame(x, y, bw, l.length + 2, BAR);
        l.forEach((i, j) => {
          if (!i) return s.put(x, y + 1 + j, '├' + '─'.repeat(bw - 2) + '┤', BAR);
          const t = (i[3]?.() ? '» ' : '  ') + i[0];
          s.put(
            x + 1,
            y + 1 + j,
            t.padEnd(bw - 3 - i[1].length) + i[1] + ' ',
            j === mi ? LIT : BAR,
          );
        });
      }
      if (help)
        s.card(
          [
            'Shift+arrows   select',
            'Ctrl+arrows    word by word',
            '^B  ^U         bold, underlined',
            'F5  F6         title, heading',
            'F8  ^E         list, centred',
            'Ctrl+Enter     new page',
            '^X  ^C         cut, copy',
            '^V  F9         paste',
            '^Z  ^Y         undo, redo',
            '^F  F3         find, find next',
            '^S  Esc        save, leave',
          ],
          BAR,
        );
      if (seen) s.pointer(mx, my);
    }
    os.paint = draw;

    /* ── what a key does ── */
    const press = (k: string): void | Promise<void> => {
      if (k === 'Resize') return;
      follow = true;
      if (help) {
        help = false;
        return;
      }
      if (menu >= 0) {
        const { l } = box();
        if (k === 'Escape' || k === 'F10') menu = -1;
        else if (k === 'ArrowLeft' || k === 'ArrowRight') {
          menu = (menu + (k === 'ArrowLeft' ? MENUS.length - 1 : 1)) % MENUS.length;
          mi = 0;
        } else if (k === 'ArrowDown') pick(1);
        else if (k === 'ArrowUp') pick(-1);
        else if (k === 'Enter') return run(l[mi]);
        else if (k.length === 1)
          return run(l.find((i) => i?.[0][0].toLowerCase() === k.toLowerCase()) ?? null);
        return;
      }
      word = '';
      const far = os.held('Control'),
        q = span(),
        more = os.held('Shift');
      if (k.startsWith('^V')) return paste(k.slice(2));
      const f = KEYS.get(k);
      if (f) return f();
      if (k === 'F10') {
        menu = mi = 0;
      } else if (k === 'Save') return store().then(() => {});
      else if (k === 'Escape') {
        if (!q) return leave();
        from = null;
      } else if (k === 'Enter') enter(far);
      else if (k === 'Tab') type('    ');
      else if (k === 'Backspace') erase(-1, far);
      else if (k === 'Delete') erase(1, far);
      else if (k === 'ArrowLeft') move(q && !more ? q[0] : near(-1, far));
      else if (k === 'ArrowRight') move(q && !more ? q[1] : near(1, far));
      else if (k === 'ArrowUp') climb(-1);
      else if (k === 'ArrowDown') climb(1);
      else if (k === 'PageUp') climb(1 - high());
      else if (k === 'PageDown') climb(high() - 1);
      else if (k === 'Home') far ? move({ p: 0, x: 0 }) : edge(-1);
      else if (k === 'End') far ? move(end(doc)) : edge(1);
      else if (k.length === 1) type(plain(k));
    };
    /* ── and the mouse ── */
    const click = (x: number, y: number): void | Promise<void> => {
      if (help) {
        help = false;
        return;
      }
      if (menu >= 0) {
        const b = box(),
          i = b.l[y - b.y - 1] as Item | undefined;
        if (x > b.x && x < b.x + b.w - 1 && i) return run(i);
        menu = -1;
        if (y) return;
      }
      if (!y) {
        menu = bar.findLastIndex((b, i) => x >= b && x < b + MENUS[i][0].length + 2);
        mi = 0;
        return;
      }
      if (y < 2 || y > os.rows - 2) return;
      word = '';
      const to = under(x, y),
        twice = os.time - hit0.t < 0.4 && hit0.x === x && hit0.y === y;
      hit0 = { t: twice ? -1 : os.time, x, y };
      if (twice) {
        /* a word */
        const t = doc[to.p].s;
        let a = to.x,
          b = to.x;
        while (a && !/\s/.test(t[a - 1])) a--;
        while (b < t.length && !/\s/.test(t[b])) b++;
        move({ p: to.p, x: b }, false);
        from = { p: to.p, x: a };
        return;
      }
      move(to);
      grip = from ?? to;
    };

    /* ── start ── */
    const kept = D.get(KEPT);
    if (kept !== null) {
      const k = await choice('A text was not saved last time. Open it? (Y, N deletes it)', 'yn');
      if (!k) return;
      if (k === 'y') {
        show(read(kept, true), /^\.\. (.+)/.exec(kept)?.[1] ?? '', false);
        idle = 0;
      } else forget();
      if (k === 'y' && args[0]) tell('Not saved yet: ' + (win(path) || 'no name'));
    }
    if (args[0] && doc === saved) await load(named(args[0]));

    let roll = 0;
    while (await os.frame()) {
      for (const k of os.keys()) {
        seen = false;
        await press(k);
        dirty = true;
        if (out) return;
      }
      const { x, y, b } = os.mouse,
        n = os.wheeled();
      if (n) {
        lines();
        top = Math.max(0, Math.min(L.length - high(), top + n));
        follow = false;
        dirty = true;
      }
      if (os.clicked() === 1) {
        follow = true;
        await click(os.from.x, os.from.y);
        dirty = true;
        if (out) return;
      }
      if (!b) grip = null;
      roll -= os.dt;
      if (x !== mx || y !== my) {
        [mx, my] = [x, y];
        seen = dirty = true;
        if (menu >= 0 && box().l[y - 2]) mi = y - 2;
        if (grip) {
          at = under(x, Math.max(2, Math.min(os.rows - 2, y)));
          from = grip;
        }
      }
      /* held at an edge, the text goes by */
      if (grip && roll <= 0 && (y < 2 || y > os.rows - 2)) {
        roll = 0.05;
        const s0 = goal,
          dir = y < 2 ? -1 : 1;
        lines();
        let j = Math.max(0, Math.min(L.length - 1, rowOf(L, at) + dir));
        if (L[j].p < 0) j = Math.max(0, Math.min(L.length - 1, j + dir));
        if (L[j].p >= 0) at = spot(j, x - x0());
        goal = s0;
        from = grip;
        dirty = true;
      }
      if (idle >= 0 && (idle += os.dt) > 3) {
        idle = -1;
        if (changed()) D.put(KEPT, `.. ${path}\n` + write(doc));
        else forget();
      }
      if (dirty) draw();
    }
    /* the machine stops, or another program takes the screen */
    if (changed() && bare(doc)) D.put(KEPT, `.. ${path}\n` + write(doc));
  },
});
