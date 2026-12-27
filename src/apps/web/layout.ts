import { plain } from '#/os/plain.ts';

/* ───────────────────────── A page of the Web, in characters ─────────────────────────
   The browser that shows the machine reads the HTML; here its elements become boxes on a grid of
   characters. No style sheet, no script: what a page says, in the order it says it. */
export interface Box {
  /* in characters and rows */
  x: number;
  y: number;
  w: number;
  h: number;
  ink: number;
  s?: string;
  /* twice as large both ways */
  big?: boolean;
  /* a line across */
  rule?: boolean;
  /* what it leads to, shows or asks: places in the lists of the layout */
  link?: number;
  img?: number;
  field?: number;
}
export interface Picture {
  src: string;
  alt: string;
  /* in dots of a page 640 wide; 0 when the page does not say */
  w: number;
  h: number;
}
/* a line to fill in, and where it goes */
export interface Field {
  action: string;
  name: string;
  more: [string, string][];
  label: string;
}
export interface Layout {
  boxes: Box[];
  rows: number;
  links: string[];
  pictures: Picture[];
  fields: Field[];
  /* the row of each part that has a name */
  names: Map<string, number>;
}
/* what is known of the screen: columns of text, dots across and down, dots in a row of text */
export interface View {
  cols: number;
  W: number;
  H: number;
  ch: number;
}
/* the size of a picture once it has come */
export type Sizes = (src: string) => { w: number; h: number } | undefined;

interface Style {
  ink: number;
  big: boolean;
  pre: boolean;
  center: boolean;
  link?: number;
}
const SKIP = new Set(
  'SCRIPT STYLE TEMPLATE HEAD SVG IFRAME OBJECT EMBED VIDEO AUDIO CANVAS SELECT TEXTAREA BUTTON DIALOG MATH'.split(
    ' ',
  ),
);
/* blank rows around */
const BLOCK: Record<string, number | undefined> = {
  P: 1,
  UL: 1,
  OL: 1,
  DL: 1,
  PRE: 1,
  BLOCKQUOTE: 1,
  FIGURE: 1,
  TABLE: 1,
  H1: 1,
  H2: 1,
  H3: 1,
  H4: 1,
  H5: 1,
  H6: 1,
};
for (const t of 'DIV SECTION ARTICLE HEADER FOOTER MAIN NAV ASIDE LI DT DD FORM FIELDSET CENTER ADDRESS FIGCAPTION DETAILS SUMMARY TR CAPTION LEGEND'.split(
  ' ',
))
  BLOCK[t] = 0;
const INK: Record<string, number | undefined> = {
  B: 15,
  STRONG: 15,
  EM: 15,
  I: 15,
  TH: 15,
  DT: 15,
  CODE: 10,
  TT: 10,
  KBD: 10,
  SAMP: 10,
  PRE: 10,
  BLOCKQUOTE: 3,
  FIGCAPTION: 3,
  CAPTION: 3,
  H1: 14,
  H2: 14,
  H3: 14,
  H4: 15,
  H5: 15,
  H6: 15,
};
const LINK = 11;

class Flow {
  out: Layout;
  view: View;
  sizes: Sizes;
  base: string;
  /* where to go on: columns from the left edge, row; and a space that waits for its word */
  x = 0;
  y = 0;
  space = false;
  left = 0;
  width: number;
  /* blank rows before what comes next; none under the line of a heading */
  gap = 0;
  glued = false;
  line: Box[] = [];
  tall = 1;
  centered = false;
  /* tables inside tables, and what a table was measured to need */
  depth = 0;
  widest = 0;
  constructor(view: View, base: string, sizes: Sizes, width = view.cols, out?: Layout) {
    this.view = view;
    this.base = base;
    this.sizes = sizes;
    this.width = width;
    this.out = out ?? {
      boxes: [],
      rows: 0,
      links: [],
      pictures: [],
      fields: [],
      names: new Map(),
    };
  }
  get room(): number {
    return Math.max(4, this.width - this.left);
  }
  /* before the first thing on a line */
  begin(): void {
    if (this.line.length) return;
    if (this.y) this.y += this.gap;
    this.gap = 0;
    this.glued = false;
  }
  end(): void {
    this.space = false;
    if (!this.line.length) return;
    this.widest = Math.max(this.widest, this.left + this.x);
    const by = this.centered ? Math.max(0, (this.room - this.x) >> 1) : 0;
    for (const b of this.line) {
      b.x += by;
      /* small text sits at the foot of a line that has large text */
      if (!b.big) b.y += this.tall - 1;
      this.out.boxes.push(b);
    }
    this.y += this.tall;
    this.line = [];
    this.x = 0;
    this.tall = 1;
  }
  block(gap: number): void {
    this.end();
    this.gap = this.glued ? 0 : Math.max(this.gap, gap);
  }
  add(b: Omit<Box, 'x' | 'y'>): Box {
    this.begin();
    const r = { ...b, x: this.left + this.x, y: this.y };
    this.line.push(r);
    this.x += b.w;
    if (b.big) this.tall = 2;
    return r;
  }
  /* What touches the word that comes, with no space between, goes down to the next line with it:
     a bracket, a word before its comma. */
  carry(): void {
    const L = this.line,
      down: Box[] = [];
    for (let b; (b = L.at(-1));) {
      if (b.s === undefined || b.field !== undefined) break;
      const k = b.big ? 2 : 1,
        i = b.s.lastIndexOf(' ');
      if (i > 0) {
        const s = b.s.slice(i + 1);
        if (s) down.unshift({ ...b, s, w: s.length * k });
        b.s = b.s.slice(0, i);
        b.w = i * k;
        break;
      }
      down.unshift(b);
      L.pop();
      const before = L.at(-1);
      if (before && before.x + before.w < b.x) break;
    }
    if (L.length) this.x = L.at(-1)!.x + L.at(-1)!.w - this.left;
    else {
      /* it all touches: nothing to gain */
      L.push(...down.splice(0));
    }
    this.end();
    for (const { x: _, y: __, ...b } of down) this.add(b);
  }
  word(s: string, st: Style): void {
    const k = st.big ? 2 : 1,
      before = this.line.at(-1)?.link;
    /* links side by side, that a style sheet would have kept apart */
    if (st.link !== undefined && before !== undefined && before !== st.link) this.space = true;
    let sp = this.space && this.x ? k : 0;
    if (this.x && this.x + sp + s.length * k > this.room) {
      if (sp) this.end();
      else this.carry();
      sp = 0;
    }
    this.space = false;
    this.centered = st.center;
    const last = this.line.at(-1);
    if (
      last?.s !== undefined &&
      last.ink === st.ink &&
      last.link === st.link &&
      !!last.big === st.big &&
      last.field === undefined
    ) {
      const more = (sp ? ' ' : '') + s;
      if (this.x + more.length * k <= this.room) {
        last.s += more;
        last.w += more.length * k;
        this.x += more.length * k;
        return;
      }
    }
    this.x += sp;
    while (s) {
      const n = Math.max(1, Math.floor((this.room - this.x) / k)),
        part = s.slice(0, n);
      this.add({ w: part.length * k, h: k, ink: st.ink, s: part, big: st.big, link: st.link });
      s = s.slice(part.length);
      if (s) this.end();
    }
  }
  text(t: string, st: Style): void {
    if (st.pre) {
      t.replace(/\t/g, '        ')
        .split(/\r?\n/)
        .forEach((l, i) => {
          if (i) {
            if (this.line.length) this.end();
            else if (this.y || i > 1) this.y++;
          }
          for (let s = plain(l); s;) {
            const n = Math.max(1, this.room - this.x),
              part = s.slice(0, n);
            this.add({
              w: part.length,
              h: 1,
              ink: st.ink,
              s: part,
              link: st.link,
            });
            s = s.slice(part.length);
            if (s) this.end();
          }
        });
      return;
    }
    for (const w of plain(t.replace(/[ \t\r\n\f]+/g, ' ')).split(/( )/))
      if (w === ' ') this.space = true;
      else if (w) this.word(w, st);
  }
  href(s: string | null): string | null {
    try {
      return s === null ? null : new URL(s.trim(), this.base).href;
    } catch {
      return null;
    }
  }
  kids(n: Node, st: Style, nest = 0): void {
    if (nest > 128) return;
    for (const k of n.childNodes)
      if (k.nodeType === 3) this.text(k.nodeValue ?? '', st);
      else if (k.nodeType === 1) this.element(k as HTMLElement, st, nest + 1);
  }
  element(e: HTMLElement, st: Style, nest = 0): void {
    if (nest > 128) return;
    const tag = e.tagName.toUpperCase();
    if (SKIP.has(tag) || e.hidden || /display:\s*none/i.test(e.getAttribute('style') ?? '')) return;
    const name = e.id || (tag === 'A' && e.getAttribute('name'));
    if (name) this.out.names.set(name, this.y + (this.line.length ? 0 : this.gap));
    if (tag === 'BR') {
      if (this.line.length) this.end();
      else this.gap = Math.min(2, this.gap + 1);
      return;
    }
    if (tag === 'IMG') return this.image(e, st);
    if (tag === 'INPUT') return this.input(e as HTMLInputElement, st);
    if (tag === 'HR') {
      this.block(this.line.length ? 1 : 0);
      this.add({ w: this.room, h: 1, ink: 8, rule: true });
      return this.block(0);
    }
    if (tag === 'TABLE') return this.table(e as HTMLTableElement, st);
    const gap = BLOCK[tag],
      s: Style = { ...st, ink: INK[tag] ?? st.ink };
    if (tag === 'A') {
      const to = this.href(e.getAttribute('href'));
      if (to) {
        s.link = this.out.links.push(to) - 1;
        s.ink = LINK;
      }
    } else if (st.link !== undefined) s.ink = LINK;
    if (tag === 'PRE') s.pre = true;
    if (tag === 'CENTER' || /^(center|middle)$/i.test(e.getAttribute('align') ?? ''))
      s.center = true;
    if (gap === undefined) return this.kids(e, s);
    this.block(gap);
    const { left } = this;
    if (tag === 'H1') s.big = true;
    if (tag === 'BLOCKQUOTE' || tag === 'DD') this.left += 4;
    if (tag === 'UL' || tag === 'OL') {
      /* a list in a list needs no blank row */
      if (e.parentElement?.closest('ul,ol')) this.gap = 0;
      this.left += tag === 'OL' ? 4 : 2;
      if (this.room < 12) this.left = left;
    }
    if (tag === 'LI') this.bullet(e, st);
    this.kids(e, s);
    this.end();
    if (tag === 'H2') {
      this.add({ w: this.room, h: 1, ink: 8, rule: true });
      this.end();
      this.glued = true;
    }
    this.left = left;
    this.block(gap);
  }
  bullet(e: HTMLElement, st: Style): void {
    const { parentElement: p } = e,
      n =
        p?.tagName === 'OL' ? [...p.children].indexOf(e) + ((p as HTMLOListElement).start || 1) : 0,
      s = n ? `${n}. ` : '\u00b7 ';
    if (this.left < s.length) return;
    this.begin();
    /* outside of the line, so that it does not count in what is centred or wrapped */
    this.out.boxes.push({ x: this.left - s.length, y: this.y, w: s.length, h: 1, ink: 7, s });
    this.space = false;
    /* what follows starts on the same row, even when it is a paragraph */
    this.glued = true;
  }
  image(e: HTMLElement, st: Style): void {
    const a = (n: string) => e.getAttribute(n) ?? '',
      set = (a('srcset') || a('data-srcset')).trim().split(/\s+/)[0]?.replace(/,$/, ''),
      real =
        a('src').startsWith('data:') || !a('src') ? a('data-src') || set || a('src') : a('src'),
      src = this.href(real || null),
      alt = plain(a('alt').replace(/\s+/g, ' ').trim());
    if (!src) return;
    const got = this.sizes(src);
    let w = parseInt(a('width')) || 0,
      h = parseInt(a('height')) || 0;
    if (got) {
      /* the page may only give one of the two */
      if (!w && !h) ({ w, h } = got);
      else if (!w) w = (h * got.w) / got.h;
      else h = (w * got.h) / got.w;
    }
    /* spacers, counters and ornaments */
    if ((w && w < 32) || (h && h < 16)) {
      if (st.link !== undefined && alt) this.text(alt, st);
      return;
    }
    const { W, H, ch } = this.view,
      /* how much taller than wide a dot is, and rows in a picture that takes most of the screen */
      tall = (W * 3) / (H * 4),
      most = Math.floor((H / ch) * 0.7),
      ww = w || 200,
      hh = h || (ww * 2) / 3;
    let cols = Math.min(this.room, Math.max(3, Math.round((ww * W) / 640 / 8))),
      rows = Math.max(1, Math.round((cols * 8 * hh) / ww / tall / ch));
    if (rows > most) {
      cols = Math.max(3, Math.round((cols * most) / rows));
      rows = most;
    }
    this.block(0);
    this.centered = st.center;
    this.begin();
    this.out.boxes.push({
      x: this.left + (st.center ? (this.room - cols) >> 1 : 0),
      y: this.y,
      w: cols,
      h: rows,
      ink: 8,
      s: alt,
      link: st.link,
      img: this.out.pictures.push({ src, alt, w, h }) - 1,
    });
    this.widest = Math.max(this.widest, this.left + cols);
    this.y += rows;
    this.gap = 1;
  }
  /* The only forms that work are those that ask for words and send them in the address. */
  input(e: HTMLInputElement, st: Style): void {
    const f = e.form,
      ok = (i: Element) => /^(text|search|)$/i.test(i.getAttribute('type') ?? ''),
      all = f ? [...f.querySelectorAll('input')] : [];
    if (!f || !ok(e) || !e.name || /post/i.test(f.getAttribute('method') ?? '')) return;
    if (all.some((i) => i.type === 'password') || all.find(ok) !== e) return;
    const label = plain(e.placeholder || e.getAttribute('aria-label') || 'Search'),
      w = Math.min(30, this.room);
    if (this.x + w > this.room) this.end();
    this.add({
      w,
      h: 1,
      ink: st.ink,
      s: label.slice(0, w - 2),
      field:
        this.out.fields.push({
          action: this.href(f.getAttribute('action') || this.base) ?? this.base,
          name: e.name,
          more: all.filter((i) => i.type === 'hidden' && i.name).map((i) => [i.name, i.value]),
          label,
        }) - 1,
    });
    this.space = true;
  }
  table(e: HTMLTableElement, st: Style): void {
    this.block(this.depth ? 0 : 1);
    const rows = [...e.rows].filter((r) => !r.hidden && r.cells.length),
      spanOf = (c: HTMLTableCellElement) => Math.max(1, c.colSpan || 1),
      n = Math.max(0, ...rows.map((r) => [...r.cells].reduce((a, c) => a + spanOf(c), 0)));
    if (e.caption) this.element(e.caption, st);
    const S = { ...st, center: false },
      SEP = 2,
      measure = n > 1 && n <= 12 && this.depth < 3 && rows.length < 400,
      /* what each column would take if it could */
      want = measure ? Array<number>(n).fill(0) : [];
    if (measure)
      for (const r of rows) {
        let i = 0;
        for (const c of r.cells) {
          const sp = spanOf(c);
          if (sp === 1) {
            const f = new Flow({ ...this.view, cols: 240 }, this.base, this.sizes);
            f.depth = this.depth + 1;
            f.kids(c, S);
            f.end();
            want[i] = Math.max(want[i], f.widest);
          }
          i += sp;
        }
      }
    const used = want.filter((w) => w).length,
      room = this.room - SEP * Math.max(0, used - 1);
    /* the narrow ones take what they want, the others share what is left */
    const width = want.slice();
    let left = room,
      open = want.map((_, i) => i).filter((i) => want[i]);
    for (let again = true; again && open.length;) {
      const fair = Math.floor(left / open.length);
      again = false;
      open = open.filter((i) => {
        if (want[i] > fair) return true;
        left -= want[i];
        again = true;
        return false;
      });
      if (!again) for (const i of open) width[i] = fair;
    }
    const flat = used < 2 || (open.length > 0 && Math.floor(left / open.length) < 9);
    for (const r of rows) {
      if (flat) {
        for (const c of r.cells) {
          this.block(0);
          this.kids(c, { ...S, ink: c.tagName === 'TH' ? 15 : S.ink });
        }
        this.end();
        continue;
      }
      this.end();
      this.begin();
      let x = 0,
        i = 0,
        h = 0;
      for (const c of r.cells) {
        const own = width.slice(i, i + c.colSpan),
          sum = own.reduce((a, b) => a + (b ? b + SEP : 0), 0) - SEP,
          /* one that spans several columns to the end may go past them */
          w = c.colSpan > 1 && c === r.cells[r.cells.length - 1] ? this.room - x : sum;
        i += c.colSpan;
        if (w <= 0) continue;
        const f = new Flow(this.view, this.base, this.sizes, w, { ...this.out, boxes: [] });
        f.depth = this.depth + 1;
        const names = this.out.names;
        f.out.names = new Map();
        f.kids(c, { ...S, ink: c.tagName === 'TH' ? 15 : S.ink });
        f.end();
        for (const b of f.out.boxes) {
          b.x += this.left + x;
          b.y += this.y;
          this.out.boxes.push(b);
        }
        for (const [k, y] of f.out.names) names.set(k, y + this.y);
        h = Math.max(h, f.y);
        x += w + SEP;
        this.widest = Math.max(this.widest, this.left + x - SEP);
      }
      this.y += h;
    }
    this.block(this.depth ? 0 : 1);
  }
}

/* what a page has around its text, and that only matters with a style sheet */
export function tidy(doc: Document): void {
  for (const e of doc.querySelectorAll(
    '.navbox,.mw-editsection,.noprint,.metadata,.mw-empty-elt,.result--ad,[aria-hidden=true]',
  ))
    e.remove();
  /* the summary of an encyclopedia comes before its table of facts */
  for (const e of doc.querySelectorAll('.infobox,.sidebar'))
    e.parentElement?.closest('section')?.append(e);
  /* what a search gives goes through a page that counts */
  for (const a of doc.querySelectorAll('a[href*="duckduckgo.com/l/?"]')) {
    const to = new URLSearchParams(a.getAttribute('href')!.replace(/^[^?]*/, '')).get('uddg');
    if (to && /^https?:/i.test(to)) a.setAttribute('href', to);
  }
}
export function lay(doc: Document, url: string, view: View, sizes: Sizes): Layout {
  const own = doc.querySelector('base[href]')?.getAttribute('href');
  let base = url;
  try {
    if (own) {
      const u = new URL(own, url);
      if (!/^https?:/i.test(url) || u.protocol === 'http:' || u.protocol === 'https:')
        base = u.href;
    }
  } catch {}
  const f = new Flow(view, base, sizes),
    st: Style = { ink: 7, big: false, pre: false, center: false },
    /* what the page is about first, its menus after */
    main = doc.querySelector<HTMLElement>('main,[role=main]');
  if (main && main !== doc.body && (main.textContent ?? '').trim().length > 400) {
    f.element(main, st);
    f.block(1);
    f.add({ w: view.cols, h: 1, ink: 8, rule: true });
    f.block(1);
    const mark = doc.createComment('');
    main.replaceWith(mark);
    try {
      f.kids(doc.body, st);
    } finally {
      mark.replaceWith(main);
    }
  } else f.kids(doc.body, st);
  f.end();
  f.out.rows = f.y;
  f.out.boxes.sort((a, b) => a.y - b.y || a.x - b.x);
  return f.out;
}
