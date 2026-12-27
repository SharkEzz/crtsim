import { FULL, away, win } from '#/machine/disk.ts';
import type { Entry } from '#/machine/disk.ts';
import { Editor } from '#/machine/editor.ts';
import { app } from '#/os/app.ts';

/* one side: the directory, the line picked, the first line in sight */
interface Pane {
  d: string;
  i: number;
  o: number;
}
const RUNS = /\.(BAS|BAT|COM|EXE)$/;
const join = (d: string, n: string) => (d ? d + '/' + n : n);
const KEYS = [
  ['1', 'Help', ''],
  ['3', 'View', 'View'],
  ['4', 'Edit', 'Edit'],
  ['5', 'Copy', 'Copy'],
  ['6', 'Move', 'Move'],
  ['7', 'MkDir', 'Dir'],
  ['8', 'Delete', 'Del'],
  ['10', 'Quit', 'Quit'],
];

/* Two directories side by side: what is picked on one side is copied or moved to the other. */
export default app({
  kind: 'text',
  group: 'Work',
  help: 'Two directories side by side. Tab changes side, Enter opens a file, runs a program or goes into a directory. F5 copies to the other side, F6 moves or renames, F7 makes a directory, F8 deletes, F3 views, F4 edits, Esc leaves.',
  fkeys: true,
  async main(os) {
    const { screen: s, disk: D } = os,
      noise = (n: number) => os.c.h.disk(n),
      P: [Pane, Pane] = [
        { d: D.cwd, i: 0, o: 0 },
        { d: D.cwd, i: 0, o: 0 },
      ];
    /* the side that has the keys, and what the last action said */
    let a = 0,
      msg = '';
    const say = (t: string) => {
        msg = t;
        os.beep(800, 0.05);
      },
      list = (p: Pane): Entry[] => {
        /* a directory removed from under a side: back to one that exists */
        while (p.d && !D.d.has(p.d)) p.d = p.d.slice(0, Math.max(0, p.d.lastIndexOf('/')));
        const up: Entry = { n: '..', p: p.d.split('/').slice(0, -1).join('/'), dir: true };
        return [...(p.d ? [up] : []), ...D.list(p.d)];
      },
      cur = (): Entry | undefined => list(P[a])[P[a].i],
      locked = (e: Entry) => D.attr(e.p).includes('R'),
      denied = (e: Entry) => say('Access denied: ' + e.n);

    const draw = () => {
      const w = os.cols,
        r = os.rows,
        pw = w >> 1,
        h = r - 5,
        wide = w > 50,
        free = `${D.room()} bytes free `;
      s.clear(0x17);
      s.row(0, ' ORISON Filer'.padEnd(w - free.length) + free, 0x30);
      P.forEach((p, k) => {
        const L = list(p),
          x0 = k * pw,
          on = k === a,
          inner = pw - 2;
        p.i = Math.max(0, Math.min(L.length - 1, p.i));
        p.o = Math.max(0, Math.min(p.o, p.i), p.i - h + 1);
        s.frame(x0, 1, pw, h + 2, 0x1b);
        const t = ` ${win(p.d).slice(-(inner - 4))} `;
        s.put(x0 + ((pw - t.length) >> 1), 1, t, on ? 0x30 : 0x1b);
        L.slice(p.o, p.o + h).forEach((e, j) => {
          const size = e.dir ? (e.n === '..' ? 'UP' : 'DIR') : String(e.s),
            at =
              on && p.o + j === p.i
                ? 0x30
                : e.dir
                  ? 0x1f
                  : RUNS.test(e.n)
                    ? 0x1a
                    : /[HS]/.test(D.attr(e.p))
                      ? 0x13
                      : 0x1b;
          s.put(
            x0 + 1,
            2 + j,
            (' ' + e.n).slice(0, inner - 7).padEnd(inner - 7) + size.padStart(6) + ' ',
            at,
          );
        });
        const n = L.filter((e) => !e.dir).length,
          f = ` ${n} file${n === 1 ? '' : 's'} `;
        s.put(x0 + pw - f.length - 2, r - 3, f, 0x1b);
      });
      const e = cur();
      s.row(r - 2, ' ' + (msg || (e && e.n !== '..' ? win(e.p) : win(P[a].d))), 0x07);
      s.row(r - 1, '', 0x30);
      let x = 0;
      for (const [n, long, short] of KEYS) {
        const t = wide ? long.padEnd(7) : short;
        if (!t) continue;
        s.put(x, r - 1, n, 0x07);
        s.put(x + n.length, r - 1, t, 0x30);
        x += n.length + t.length + (wide ? 0 : 1);
      }
      /* out of the way */
      s.cursor(w - 1, r - 1);
    };
    os.paint = draw;
    const ask = (label: string, v = '') => os.input(os.rows - 2, label, v),
      sure = (label: string) => os.sure(os.rows - 2, label);

    const edit = async (e: Entry, view: boolean) => {
        noise(2);
        await os.sleep(os.c.reading * 1000);
        return os.run(new Editor(e.p, view || locked(e)));
      },
      copy = async (e: Entry) => {
        const to = join(P[1 - a].d, e.n);
        if (to === e.p) return say('Both sides show the same directory');
        if (D.d.has(to)) return say('Duplicate file name');
        if (D.get(to) !== null) {
          if (D.attr(to).includes('R')) return denied(e);
          if (!(await sure(`Replace ${e.n} on the other side?`))) return;
        }
        noise(4);
        msg = D.put(to, D.get(e.p)!) ? 'Copied to ' + win(to) : FULL;
      },
      move = async (e: Entry) => {
        if (locked(e)) return denied(e);
        const v = await ask('Move or rename to: ', win(join(P[1 - a].d, e.n)).slice(2));
        if (v === null) return;
        if (away(v)) return say('Only drive C: is available');
        /* a bare name stays on this side */
        const atRoot = /^(c:)?[\\/]+$/i.test(v.trim()),
          raw = /^(c:)?[\\/]/i.test(v) ? v : '\\' + join(P[a].d, v);
        let q = atRoot ? e.n : D.path(raw);
        if (!q) return say('Not a file name');
        if (!atRoot && D.d.has(q)) q = join(q, e.n);
        if (q === e.p) return say('Same name');
        if (D.get(q) !== null || D.d.has(q)) return say('Duplicate file name');
        noise(3);
        msg = D.move(e.p, q) ? 'Now ' + win(q) : FULL;
      },
      mkdir = async () => {
        const v = await ask('New directory: ');
        if (v === null) return;
        if (away(v)) return say('Only drive C: is available');
        const p = v && D.path('\\' + join(P[a].d, v));
        if (!p || D.d.has(p) || D.get(p) !== null || !D.mk(p))
          return say('Unable to create directory');
        if (!D.keep()) msg = FULL;
        noise(2);
      },
      remove = async (e: Entry) => {
        if (!e.dir) {
          if (locked(e)) return denied(e);
          if (!(await sure(`Delete ${e.n}?`))) return;
          D.del(e.p);
        } else {
          if (D.list(e.p).length) return say('Directory not empty');
          if (!(await sure(`Remove the directory ${e.n}?`))) return;
          if (D.cwd === e.p) D.cwd = '';
          D.d.delete(e.p);
          D.keep();
        }
        noise(2);
      },
      /* into a directory; going up lands on the one just left */
      go = (e: Entry) => {
        const p = P[a],
          from = p.d;
        p.d = e.p;
        p.o = 0;
        p.i =
          e.n === '..'
            ? Math.max(
                0,
                list(p).findIndex((x) => x.p === from),
              )
            : 0;
        noise(1);
      };

    for (;;) {
      draw();
      const k = await os.key(),
        p = P[a],
        e = cur(),
        file = e && !e.dir ? e : null;
      if (k.length === 1) {
        /* the next name that starts with this letter */
        const L = list(p),
          at = (n: number) => (p.i + n) % L.length;
        for (let n = 1; k > ' ' && n <= L.length; n++)
          if (L[at(n)].n[0] === k.toUpperCase()) {
            p.i = at(n);
            break;
          }
        continue;
      }
      msg = '';
      switch (k) {
        case '':
        case 'Escape':
        case 'F10':
          return;
        case 'Tab':
          a = 1 - a;
          break;
        case 'ArrowLeft':
          a = 0;
          break;
        case 'ArrowRight':
          a = 1;
          break;
        case 'ArrowUp':
          p.i--;
          break;
        case 'ArrowDown':
          p.i++;
          break;
        case 'PageUp':
          p.i -= os.rows - 6;
          break;
        case 'PageDown':
          p.i += os.rows - 6;
          break;
        case 'Home':
          p.i = 0;
          break;
        case 'End':
          p.i = 1e9;
          break;
        case 'Enter':
          if (!e) break;
          if (e.dir) go(e);
          else if (RUNS.test(e.p) || os.c.sh.opener(e.p))
            return os.exec('\\' + e.p.replace(/\//g, '\\'));
          else await edit(e, false);
          break;
        case 'Backspace':
          if (p.d) go(list(p)[0]);
          break;
        case 'F1':
          draw();
          s.card([
            'Tab      the other side',
            'Enter    open, run or go in',
            'F3 F4    view, edit',
            'F5 F6    copy, move across',
            'F7 F8    new directory, delete',
            'A letter the next name in it',
            'Esc      leave',
            '',
            'Any key closes this.',
          ]);
          await os.key();
          break;
        case 'F3':
        case 'F4':
          if (file) await edit(file, k === 'F3');
          else say('Pick a file');
          break;
        case 'F5':
          if (file) await copy(file);
          else say('Pick a file to copy');
          break;
        case 'F6':
          if (file) await move(file);
          else say('Pick a file to move or rename');
          break;
        case 'F7':
          await mkdir();
          break;
        case 'F8':
        case 'Delete':
          if (e && e.n !== '..') await remove(e);
          else say('Pick a file to delete');
          break;
      }
    }
  },
});
