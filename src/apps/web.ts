import { PTR, INK } from '#/desktop/gfx.ts';
import type { Surface } from '#/desktop/gfx.ts';
import { GL16, GL8 } from '#/machine/font.ts';
import { FULL, win } from '#/machine/disk.ts';
import { app } from '#/os/app.ts';
import { cut } from '#/os/line.ts';
import type { Reply } from '#/os/line.ts';
import type { PixelOs } from '#/os/os.ts';
import { plain } from '#/os/plain.ts';
import { lay, tidy } from './web/layout.ts';
import type { Field, Layout, View } from './web/layout.ts';
import { decode, dither, drawn } from './web/picture.ts';

const HOME = 'file:///WEB/INDEX.HTM',
  HELP = 'file:///WEB/HELP.HTM',
  MARKS = 'WEB/MARKS.HTM',
  /* the pages of the exchange that need no line */
  KEPT = ['WEB/HELP.HTM', MARKS],
  /* a link that opens the Modem */
  MODEM = 'modem:',
  /* the bar and the line at the foot, in units */
  TOP = 15,
  FOOT = 9,
  X0 = 8;
const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const html = (s: string) => new DOMParser().parseFromString(s, 'text/html');
const safeDecode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};
const safeUrl = (s: string): URL | null => {
  try {
    return new URL(s);
  } catch {
    return null;
  }
};
/* a file of the disk, from its address */
const file = (url: string) => {
  if (!/^file:/i.test(url)) return null;
  const u = safeUrl(url);
  return u ? safeDecode(u.pathname).replace(/^\/+/, '') : null;
};
const show = (url: string) => {
  const f = file(url);
  return f === null ? url.replace(/^search:/, '').replace(/^modem:/, 'The Modem') : win(f);
};
/* what was typed: a file, an address, or words to look for */
function address(os: PixelOs, s: string): string {
  s = s.trim();
  if (/^(https?|file):\/\//i.test(s)) return s;
  if (/^(c:|\\)/i.test(s) || os.load(s) !== null) return 'file:///' + os.disk.path(s);
  if (/^[\w-]+(\.[\w-]+)+([/:?#]|$)/.test(s) && !/\s/.test(s)) return 'https://' + s;
  return 'search:' + s;
}

interface Visit {
  url: string;
  doc: Document;
  title: string;
  top: number;
}
/* a page made here, to say something */
const said = (url: string, title: string, body: string): Visit => ({
  url,
  title,
  top: 0,
  doc: html(`<h1>${esc(title)}</h1>${body}`),
});

/* ── reading an address ── */
async function read(os: PixelOs, url: string): Promise<Visit> {
  const { c } = os,
    f = file(url);
  if (f !== null) {
    const p = c.disk.path('/' + f);
    /* those of the exchange are at the other end of the line */
    if (p.startsWith('WEB/') && !KEPT.includes(p) && !c.online) throw cut('NO CARRIER');
    const t = c.disk.get(p);
    if (t !== null && p.startsWith('WEB/') && c.online) c.received(t.length);
    if (t !== null) return /\.HTML?$/.test(p) ? page(url, t) : text(url, t);
    if (p && !c.disk.d.has(p))
      return said(url, 'No such page', `<p>There is no ${esc(show(url))} on this disk.`);
    const rows = c.disk
      .list(p)
      .map((e) => `<li><a href="file:///${esc(e.p)}">${esc(e.n)}${e.dir ? '\\' : ''}</a>`);
    return said(url, show(url), `<ul>${rows.join('')}</ul>`);
  }
  if (url.startsWith('search:')) return search(os, url.slice(7));
  /* the encyclopedia has a door for programs, open to all */
  const wiki = /^https?:\/\/(\w+)\.(?:m\.)?wikipedia\.org\/wiki\/([^?#]+)/.exec(url);
  if (wiki && !/^Special:/i.test(wiki[2])) {
    const name = encodeURIComponent(safeDecode(wiki[2])),
      r = await os.fetch(`https://${wiki[1]}.wikipedia.org/api/rest_v1/page/html/${name}`);
    if (r.ok) {
      const v = page(url, r.text()),
        h = v.doc.createElement('h1');
      h.textContent = v.doc.title;
      v.doc.body.prepend(h);
      return v;
    }
  }
  let r: Reply;
  try {
    r = await os.fetch(url);
  } catch (e) {
    const msg = (e as Error)?.message ?? '',
      saidErr = (e as { said?: string })?.said;
    /* old sites do not all have a lock on the door; never downgrade on TLS, timeout, or size errors */
    if (
      os.signal.aborted ||
      saidErr ||
      /certificate|too long|does not answer/i.test(msg) ||
      !url.startsWith('https:') ||
      !c.cmos.phone ||
      !c.online
    )
      throw e;
    r = await os.fetch(url.replace('https:', 'http:'));
  }
  const at = r.url + (r.url.includes('#') ? '' : (safeUrl(url)?.hash ?? ''));
  if (/html/.test(r.type) || (!r.type && /^\s*</.test(r.text()))) return page(at, r.text());
  if (/^text\/|json|xml|javascript/.test(r.type)) return text(at, r.text());
  if (r.type.startsWith('image/'))
    return { ...said(at, '', ''), doc: html(`<img src="${esc(at)}">`), title: at };
  return said(
    at,
    'Not for this machine',
    `<p>${esc(r.type || 'Something')}, ${Math.ceil(r.body.byteLength / 1000)} KB. The machine has nothing to open it with.`,
  );
}
function page(url: string, t: string): Visit {
  const doc = html(t);
  tidy(doc);
  /* a page that a program was to build */
  const { body } = doc,
    clean = body.cloneNode(true) as HTMLElement;
  for (const e of clean.querySelectorAll('script,style,template')) e.remove();
  if ((clean.textContent ?? '').trim().length < 80 && doc.scripts.length && !doc.images.length)
    body.prepend(
      ...html(
        '<p><b>This page is made by a program that the machine cannot run. This is all there is without it:</b><hr>',
      ).body.childNodes,
    );
  return { url, doc, title: plain(doc.title.replace(/\s+/g, ' ').trim()) || show(url), top: 0 };
}
function text(url: string, t: string): Visit {
  const doc = html('<pre></pre>');
  doc.querySelector('pre')!.textContent = t.replace(/^\ufeff/, '');
  return { url, doc, title: show(url), top: 0 };
}
async function search(os: PixelOs, words: string): Promise<Visit> {
  const url = 'search:' + words;
  if (os.c.cmos.phone) {
    const r = await os.fetch(
      'https://html.duckduckgo.com/html/?' + new URLSearchParams({ q: words }),
    );
    if (r.ok) {
      const doc = html(r.text()),
        L = [...doc.querySelectorAll('.result:not(.result--ad)')].flatMap((e) => {
          const a = e.querySelector('a.result__a');
          return a
            ? `<p><a href="${esc(a.getAttribute('href') ?? '')}">${esc(a.textContent ?? '')}</a><br>${esc(e.querySelector('.result__snippet')?.textContent ?? '')}`
            : [];
        });
      if (L.length) {
        const v = said('https://duckduckgo.com/', words, L.join(''));
        tidy(v.doc);
        return { ...v, url };
      }
    }
  }
  const r = await os.fetch(
    'https://en.wikipedia.org/w/api.php?' +
      new URLSearchParams({
        action: 'query',
        list: 'search',
        srsearch: words,
        srlimit: '20',
        format: 'json',
        origin: '*',
      }),
  );
  let query: { search: { title: string; snippet: string }[] } | undefined;
  if (r.ok)
    try {
      query = (r.json() as { query?: { search: { title: string; snippet: string }[] } }).query;
    } catch {}
  const L = (query?.search ?? []).map(
    (e) =>
      `<p><a href="https://en.wikipedia.org/wiki/${encodeURIComponent(e.title.replace(/ /g, '_'))}">${esc(e.title)}</a><br>${esc(html(e.snippet).body.textContent ?? '')}`,
  );
  return said(
    url,
    words,
    (L.join('') || '<p>Nothing by that name.') +
      '<hr><p>From Wikipedia, which answers without a modem.',
  );
}

/* text twice as large both ways */
function large(os: PixelOs, x: number, y: number, s: string, k: number): void {
  const g = os.screen,
    fine = g.u === 2;
  for (let i = 0; i < s.length; i++) {
    const cc = s.charCodeAt(i);
    (fine ? GL16 : GL8).get(cc)?.forEach((r, j) => {
      for (let n = 0; n < 8; n++)
        if ((r >> (7 - n)) & 1)
          g.rect(x + i * 16 + n * 2, y + (fine ? j : j * 2), 2, fine ? 1 : 2, k);
    });
  }
}

export default app({
  kind: 'pixels',
  group: 'Work',
  title: 'Web',
  mouse: true,
  wheel: true,
  fkeys: true,
  opens: ['.HTM', '.HTML'],
  help: 'Reads the Web in 80 columns, while MODEM is open or after DIAL: WEB opens the Orison exchange, WEB WIKIPEDIA.ORG or WEB PAGE.HTM an address or a file, WEB PHOSPHOR searches. F1 tells the keys, and how to reach more than a few sites.',
  icon: '.....cccccc.....|...ccbbcbbcc....|..cbbbccccbbbc..|..cbbcbcbbcbbc..|.cccccccccccccc.|.cbbcbbcbbbcbbc.|.cbbcbbcbbbcbbc.|.cccccccccccccc.|..cbbcbcbbcbbc..|..cbbbccccbbbc..|...ccbbcbbcc....|.....cccccc.....',
  async main(os, args) {
    const g = os.screen,
      { c } = os;
    const past: Visit[] = [],
      seen = new Set<string>(),
      /* by address and size: a picture, true while it comes, false when it cannot be had */
      pics = new Map<string, Surface | boolean>(),
      born = new Map<string, number>(),
      sizes = new Map<string, { w: number; h: number }>();
    let here = -1,
      now = null as Layout | null,
      view!: View,
      /* rows in sight, the first of them, and how many have come down the line */
      per = 1,
      top = 0,
      come = 0,
      /* place of the link that Enter follows, among the boxes */
      on = -1,
      /* what is being typed: an address, or the answer to a field */
      typed: string | null = null,
      asked: Field | null = null,
      /* a page is on its way; an older one that arrives late is not shown */
      trip = 0,
      busy: string | null = null,
      word = '',
      wordT = 0,
      drag: ((my: number) => number) | null = null,
      loading = false,
      /* it leaves its place to the Modem */
      gone = false;
    const tell = (s: string) => {
      word = s;
      wordT = 4;
    };

    const measure = () => {
        g.fit();
        view = { cols: Math.floor((g.w - X0 - 14) / 8), W: c.W, H: c.H, ch: c.ch };
        per = Math.floor((g.h - TOP - FOOT) / 8);
      },
      most = () => (now ? Math.max(0, Math.min(now.rows, Math.ceil(come)) - per) : 0),
      go = (n: number) => (top = Math.max(0, Math.min(most(), Math.round(n)))),
      /* lays the page out again, and stays at the same place */
      settle = () => {
        const v = past[here];
        if (!v) return;
        const all = come >= (now?.rows ?? Infinity),
          old = now,
          mark = old?.boxes.findIndex((b) => b.y >= top) ?? -1,
          by = mark < 0 ? 0 : old!.boxes[mark].y - top;
        now = lay(v.doc, v.url.startsWith('search:') ? HOME : v.url, view, (s) => sizes.get(s));
        if (all) come = now.rows;
        if (old && mark >= 0)
          go(
            old.boxes.length === now.boxes.length
              ? now.boxes[mark].y - by
              : (top * now.rows) / Math.max(1, old.rows),
          );
        on = -1;
      },
      open = (v: Visit, fresh: boolean) => {
        now = null;
        on = -1;
        top = 0;
        come = fresh ? 0 : Infinity;
        settle();
        come = fresh ? 0 : now!.rows;
        go(v.top);
        const hash = /^(https?|file):/i.test(v.url) ? (safeUrl(v.url)?.hash ?? '') : '',
          at = hash && now!.names.get(safeDecode(hash.slice(1)));
        if (at !== '' && at !== undefined && fresh) {
          come = Math.min(now!.rows, at + per);
          go(at);
        }
      },
      /* again: in place of the page on the screen, which keeps its place in the list */
      visit = async (url: string, again = false): Promise<void> => {
        const me = ++trip,
          from = past[here];
        if (from) from.top = top;
        if (!/^(https?:|file:|search:)/i.test(url))
          return tell('The machine does not follow that kind of link');
        /* another part of the same page */
        const [bare, part] = url.split('#');
        if (!again && part !== undefined && from && now && bare === from.url.split('#')[0]) {
          const y = now.names.get(safeDecode(part));
          if (y !== undefined) go(y);
          return;
        }
        busy = url;
        let v: Visit;
        try {
          v = await read(os, url);
        } catch (e) {
          const { message, said: why } = e as { message?: string; said?: string };
          if (os.task.state !== 'on') return;
          if (me === trip && !why) console.warn(e);
          v =
            why === 'NO CARRIER'
              ? said(
                  url,
                  'The line is down',
                  '<p>Pages come by telephone. <a href="modem:">Open the Modem</a> on the desktop and leave its window open: the line lasts as long as it does.<p>Without the desktop, leave with Esc and type <b>DIAL</b>.',
                )
              : said(
                  url,
                  why ?? (message || 'The page did not come'),
                  why
                    ? `<p>${esc(show(url))} does not let this page read it.<p>Most sites need the modem of this computer: <a href="${HELP}">how to reach them</a>.`
                    : `<p>${esc(show(url))}`,
                );
        }
        if (me !== trip) return;
        busy = null;
        seen.add(url);
        if (again && from) past[here] = { ...v, top: from.top };
        else {
          past.splice(here + 1);
          past.push(v);
          if (past.length > 30) past.shift();
          here = past.length - 1;
        }
        open(past[here], true);
        /* Enter is enough to go and open it */
        if (now?.links[0] === MODEM) {
          come = now.rows;
          hop(1);
        }
      },
      follow = (url: string, fromLink = false) => {
        typed = asked = null;
        const cur = past[here]?.url ?? '',
          remote = /^https?:/i.test(cur);
        if (url === MODEM) {
          if (fromLink && remote) return tell('The machine does not follow that kind of link');
          os.exec('MODEM');
          gone = true;
          return;
        }
        if (fromLink && remote && !/^https?:/i.test(url))
          return tell('The machine does not follow that kind of link');
        visit(url).catch(() => {});
      },
      step = (d: number) => {
        const v = past[here + d];
        if (!v) return tell(d < 0 ? 'This is the first page' : 'This is the last page');
        trip++;
        busy = null;
        if (past[here]) past[here].top = top;
        here += d;
        open(v, false);
      },
      mark = () => {
        const v = past[here],
          old = c.disk.get(MARKS) ?? '<TITLE>Bookmarks</TITLE>\n<H1>Bookmarks</H1>\n<UL>\n</UL>';
        if (!v) return;
        const line = `<LI><A HREF="${esc(v.url)}">${esc(v.title)}</A>\n`,
          i = old.toUpperCase().lastIndexOf('</UL>');
        if (old.includes(line)) return tell('Already among your bookmarks');
        tell(
          os.save(
            '\\WEB\\MARKS.HTM',
            i < 0 ? old + '\n' + line : old.slice(0, i) + line + old.slice(i),
          )
            ? 'Added to your bookmarks: F3 shows them'
            : FULL,
        );
      },
      /* the pictures near what is on the screen, one after the other: there is one line */
      fill = async () => {
        const L = now,
          b = L?.boxes.find((b) => {
            if (b.img === undefined || b.y + b.h < top - 4 || b.y > Math.min(top + per * 2, come))
              return false;
            return !pics.has(key(L.pictures[b.img].src, b.w, b.h));
          });
        if (!L || !b || loading) return;
        const { src } = L.pictures[b.img!],
          ch = c.ch,
          k = key(src, b.w, b.h),
          cur = past[here]?.url ?? '',
          remote = /^https?:/i.test(cur);
        loading = true;
        if (pics.size > 40) {
          const keep = new Set<string>();
          for (const q of L.boxes)
            if (q.img !== undefined && q.y + q.h >= top - 4 && q.y <= Math.min(top + per * 2, come))
              keep.add(key(L.pictures[q.img].src, q.w, q.h));
          for (const old of pics.keys()) {
            if (pics.size <= 40) break;
            if (!keep.has(old)) {
              pics.delete(old);
              born.delete(old);
            }
          }
        }
        pics.set(k, true);
        try {
          const f = file(src);
          let img: HTMLImageElement | HTMLCanvasElement;
          if (f !== null) {
            if (remote) throw Error('not a picture');
            const t = c.disk.get(c.disk.path('/' + f));
            if (t === null || !f.toUpperCase().endsWith('.ICN')) throw Error('not a picture');
            img = drawn(t);
            /* an icon says nothing of its size: eight times larger, as wide as it looks */
            sizes.set(src, { w: 128, h: 72 });
          } else {
            if (!/^https?:/i.test(src)) throw Error('not a picture');
            const r = await os.fetch(src),
              got = await os.task.wait<HTMLImageElement | null>((ok) => {
                decode(r.body, r.type).then(ok, () => ok(null));
              });
            if (!got) throw Error('not a picture');
            img = got;
            sizes.set(src, { w: img.naturalWidth || 300, h: img.naturalHeight || 200 });
          }
          if (ch !== c.ch) {
            pics.delete(k);
            return;
          }
          pics.set(k, dither(img, b.w * 8, b.h * ch, ch));
          born.set(k, os.time);
          if (now === L && !(L.pictures[b.img!].w && L.pictures[b.img!].h)) {
            settle();
            /* it may have another size now */
            const q = now.boxes.find(
              (q) => q.img !== undefined && now!.pictures[q.img].src === src,
            );
            if (q && key(src, q.w, q.h) !== k) {
              const n = key(src, q.w, q.h);
              pics.set(n, dither(img, q.w * 8, q.h * c.ch, c.ch));
              born.set(n, os.time);
            }
          }
        } catch (e) {
          if (os.task.state !== 'on') return;
          pics.set(k, false);
        } finally {
          loading = false;
        }
      },
      key = (src: string, w: number, h: number) => `${w} ${h} ${c.ch} ${src}`;

    /* ── drawing ── */
    const W = () => g.w,
      buttons = (): [string, () => void, boolean][] => [
        ['<', () => step(-1), here > 0],
        ['>', () => step(1), here < past.length - 1],
        [W() > 400 ? 'Home' : 'H', () => follow(HOME), true],
        [W() > 400 ? 'Marks' : 'M', () => follow('file:///' + MARKS), true],
      ],
      inside = (x: number, y: number, w: number, h: number, m: { x: number; y: number }) =>
        m.x >= x && m.x < x + w && m.y >= y && m.y < y + h,
      under = () => {
        const { x, y } = os.mouse;
        if (!now || y < TOP || y >= TOP + per * 8) return null;
        return (
          now.boxes.find(
            (b) =>
              (b.link ?? b.field) !== undefined &&
              inside(X0 + b.x * 8, TOP + (b.y - top) * 8, b.w * 8, b.h * 8, { x, y }),
          ) ?? null
        );
      },
      draw = () => {
        const w = W(),
          h = g.h,
          foot = h - FOOT,
          b = os.clicked();
        g.noclip();
        g.rect(0, 0, w, h, 0);
        /* the bar */
        g.rect(0, 0, w, TOP - 1, 1);
        let x = 2;
        for (const [s, f, can] of buttons()) {
          const bw = s.length * 8 + 8,
            hit = inside(x, 1, bw, 12, os.from);
          g.knob(x, 1, bw, s, !!os.mouse.b && hit);
          if (!can) g.text(x + 4, 3, s, 8);
          if (b && hit) f();
          x += bw + 2;
        }
        const aw = w - x - 3,
          chars = Math.floor((aw - 6) / 8);
        g.rect(x, 1, aw, 12, 15);
        g.box(x, 1, aw, 12, 0);
        if (typed === null) {
          g.text(x + 4, 3, show(busy ?? past[here]?.url ?? '').slice(0, chars), busy ? 8 : 0);
          if (b && inside(x, 1, aw, 12, os.from)) typed = '';
        } else {
          const s = (asked ? asked.label + ': ' : '') + typed;
          g.text(x + 4, 3, s.slice(-(chars - 1)), asked ? 1 : 0);
          if (os.time % 0.6 < 0.35) g.rect(x + 4 + Math.min(s.length, chars - 1) * 8, 10, 8, 2, 0);
        }
        /* the page */
        const over = under(),
          seenTop = top;
        g.clip(0, TOP, w, per * 8);
        now?.boxes.forEach((q, i) => {
          if (q.y + q.h <= seenTop || q.y >= seenTop + per || q.y >= come) return;
          const bx = X0 + q.x * 8,
            by = TOP + (q.y - seenTop) * 8,
            bw = q.w * 8,
            lit = i === on;
          if (q.img !== undefined) {
            const { src } = now!.pictures[q.img],
              k = key(src, q.w, q.h),
              s = pics.get(k);
            if (typeof s === 'object') {
              /* it comes a few rows at a time, like the rest */
              const rows =
                Math.min(s.H, ((os.time - born.get(k)!) * c.cmos.line * 0.75) / s.W) / g.u;
              g.clip(0, TOP, w, Math.min(per * 8, by + rows - TOP));
              g.blit(s, bx, by);
              g.clip(0, TOP, w, per * 8);
            } else {
              g.box(bx, by, bw, q.h * 8, 8);
              const alt = s === false && !q.s ? 'No picture' : (q.s ?? '');
              if (q.h > 1) g.text(bx + 4, by + 4, alt.slice(0, q.w - 1), 8);
            }
            if (q.link !== undefined && (lit || q === over)) g.box(bx, by, bw, q.h * 8, 14);
            return;
          }
          if (q.rule) return g.rect(bx, by + 3, bw, 1, q.ink);
          if (q.field !== undefined) {
            g.rect(bx, by, bw, 8, lit || q === over ? 15 : 7);
            return g.text(bx + 8, by, q.s ?? '', 8);
          }
          let ink = q.ink;
          if (q.link !== undefined && seen.has(now!.links[q.link])) ink = 13;
          if (q.link !== undefined && (lit || q === over)) {
            g.rect(bx, by, bw, q.h * 8, ink);
            ink = 0;
          }
          if (q.big) large(os, bx, by, q.s ?? '', ink);
          else g.text(bx, by, q.s ?? '', ink);
        });
        g.noclip();
        if (now) {
          const to = g.bar(w - 10, TOP - 1, foot - TOP + 1, now.rows, per, top);
          if (b && inside(w - 10, TOP - 1, 10, foot - TOP + 1, os.from)) {
            go(to(os.mouse.y));
            drag = os.from.y > TOP + 9 && os.from.y < foot - 10 ? to : null;
          }
          if (!os.mouse.b) drag = null;
          else if (drag) go(to(os.mouse.y));
        }
        /* the foot */
        g.rect(0, foot, w, FOOT, 1);
        const link = over ?? now?.boxes[on],
          s =
            wordT > 0
              ? word
              : busy !== null
                ? 'Waiting for the page' + (w > 400 ? ' - Esc stops' : '')
                : link?.link !== undefined
                  ? show(now!.links[link.link])
                  : typed !== null
                    ? 'An address, or words to look for. Enter goes, Esc forgets it'
                    : (past[here]?.title ?? '');
        g.text(4, foot + 1, plain(s).slice(0, Math.floor(w / 8) - 14), 15);
        g.text(w - 13 * 8, foot + 1, 'F1 Help'.padStart(12), 11);
        if (b && os.from.y >= foot && os.from.x > w - 60) follow(HELP);
        if (b && over && b === 1) press(over);
        /* the pointer, once the mouse has moved */
        if (!os.mouse.x && !os.mouse.y) return;
        PTR.forEach((r, j) => {
          const wide = w > 400;
          for (let q = 0; q < 8; q++)
            if (r[q] !== '.')
              g.rect(
                (os.mouse.x | 0) + q * (wide ? 1.5 : 1),
                (os.mouse.y | 0) + j,
                wide ? 2 : 1,
                1,
                r[q] === '#' ? INK : 15,
              );
        });
      },
      press = (b: { link?: number; field?: number }) => {
        if (b.link !== undefined) follow(now!.links[b.link]);
        else if (b.field !== undefined) {
          asked = now!.fields[b.field];
          typed = '';
        }
      },
      /* to the next link, or the one before, starting with those on the screen */
      hop = (d: number) => {
        if (!now) return;
        const { boxes } = now,
          is = (i: number) =>
            (boxes[i].link ?? boxes[i].field) !== undefined &&
            boxes[i].y < come &&
            /* a link cut in two lines is one link */
            !(
              boxes[i].link !== undefined &&
              boxes[i].link === boxes[i - 1]?.link &&
              boxes[i].img === undefined
            );
        let i = on,
          far = !boxes[on] || boxes[on].y + boxes[on].h <= top || boxes[on].y >= top + per;
        if (far)
          i =
            d > 0
              ? boxes.findIndex((b) => b.y >= top) - 1
              : boxes.findLastIndex((b) => b.y < top + per) + 1;
        do i += d;
        while (boxes[i] && !is(i));
        if (!boxes[i]) return;
        on = i;
        if (boxes[i].y < top) go(boxes[i].y - 2);
        else if (boxes[i].y + boxes[i].h > top + per) go(boxes[i].y + boxes[i].h - per + 2);
      };

    /* ── what a key does; false to leave ── */
    const hit = (k: string): boolean => {
      if (k === 'Resize') {
        measure();
        settle();
      } else if (typed !== null) {
        if (k === 'Escape') typed = asked = null;
        else if (k === 'Backspace') typed = typed.slice(0, -1);
        else if (k === 'Enter') {
          const s = typed.trim(),
            f = asked;
          typed = asked = null;
          if (!s) return true;
          if (f) {
            const u = safeUrl(f.action);
            if (!u) return true;
            u.search = new URLSearchParams([...f.more, [f.name, s]]).toString();
            follow(u.href, true);
          } else follow(address(os, s));
        } else if (k.length === 1 && typed.length < 400) typed += k;
        else if (/^(Page|Arrow(Up|Down))/.test(k)) {
          typed = asked = null;
          return hit(k);
        }
      } else if (k === 'Escape') {
        if (busy === null) return false;
        trip++;
        busy = null;
        if (!now) return false;
        tell('Stopped');
      } else if (k === 'ArrowDown') go(top + 1);
      else if (k === 'ArrowUp') go(top - 1);
      else if (k === 'PageDown' || k === ' ') go(top + per - 2);
      else if (k === 'PageUp') go(top - per + 2);
      else if (k === 'Home') go(0);
      else if (k === 'End') {
        /* does not wait for the rest */
        if (now) come = now.rows;
        go(Infinity);
      } else if (k === 'Tab' || k === 'ArrowRight') hop(1);
      else if (k === 'ArrowLeft') hop(-1);
      else if (k === 'Enter') {
        const b = now?.boxes[on];
        if (b) press(b);
      } else if (k === 'Backspace') step(-1);
      else if (k === 'F1') follow(HELP);
      else if (k === 'F3') follow('file:///' + MARKS);
      else if (k === 'F4') mark();
      else if (k === 'F5' && past[here]) {
        pics.clear();
        visit(past[here].url, true).catch(() => {});
      } else if (k.length === 1 && k > ' ') typed = k;
      return true;
    };

    measure();
    follow(args.length ? address(os, args.join(' ')) : HOME);
    while (await os.frame()) {
      for (const k of os.keys()) if (!hit(k) || gone) return;
      const turn = os.wheeled();
      if (turn) go(top + turn);
      wordT -= os.dt;
      /* a line of text costs its letters: ten bits each */
      if (now && come < now.rows) {
        let left = (c.cmos.line / 10) * os.dt;
        while (left > 0 && come < now.rows) {
          const y = Math.floor(come),
            cost = now.boxes.reduce((a, b) => a + (b.y === y && b.s ? b.s.length : 0), 6),
            part = Math.min(1 - (come - y), left / cost);
          come += part;
          left -= part * cost;
          if (y + 1 - come < 1e-6) come = y + 1;
        }
      }
      fill().catch(() => {});
      draw();
      if (gone) return;
    }
  },
});
