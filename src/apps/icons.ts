import { ICC, INK } from '#/desktop/gfx.ts';
import { FULL } from '#/machine/disk.ts';
import { app } from '#/os/app.ts';

const W = 16,
  H = 12,
  /* a square of the sheet */
  SX = 14,
  SY = 8,
  X0 = 8,
  Y0 = 6;
/* the letters of an icon; a dot is clear */
const INKS = ['.', ...Object.keys(ICC)];
const DESK = [1, 0] as const;
/* always twelve rows of sixteen letters, whatever the file holds */
const read = (s: string): string[][] => {
  const L = s.split(/[|\n]/);
  return [...Array(H)].map((_, y) =>
    [...Array(W)].map((_, x) => (INKS.includes(L[y]?.[x]) ? L[y][x] : '.')),
  );
};
const write = (a: string[][]) => a.map((r) => r.join('')).join('\n');

export default app({
  kind: 'window',
  group: 'Work',
  title: 'Icons',
  help: 'Draws the icons of the desktop. What it saves goes to A:\\ICONS and takes the place of the icon at once; DEL ICONS\\CALC.ICN brings the first one back. ICONS NAME.ICN opens a file.',
  size: [38, 16],
  opens: ['.ICN'],
  icon: 'rrrrrrrr........|rwwwwwwr......yy|rwwbbwwr.....yy#|rwbwwbwr....yy#.|rwbwwbwr...yy#..|rwwbbwwr..yy#...|rwwwwwwr.ww#....|rrrrrrrr.##.....|................|bb.gg.yy.cc.ww..|bb.gg.yy.cc.ww..|................',
  async main(os, [file]) {
    const w = os.win;
    let path = file ?? '',
      name = path ? path.replace(/^.*\\/, '') : '',
      a = read(''),
      ink = 'w',
      fill = false,
      /* changed since it was opened or saved, and what Undo goes back to */
      edited = false,
      past: string[] = [],
      /* the square under the pointer at the last frame */
      last = [0, 0];

    const all = () => os.desk.icons,
      pick = (id: string) => {
        const e = all().find((e) => e.id === id) ?? all()[0];
        path = `\\ICONS\\${e.id.toUpperCase()}.ICN`;
        name = e.name;
        a = read(e.art);
        past = [];
        edited = false;
      },
      save = () => {
        edited = !os.save(path, write(a));
        os.say(edited ? FULL : 'Saved');
        os.desk.look();
      },
      /* before a change, so that Undo can take it back */
      mark = () => {
        past.push(write(a));
        if (past.length > 50) past.shift();
        edited = true;
      },
      pour = (x: number, y: number, k: string) => {
        const was = a[y][x],
          todo = [[x, y]];
        if (was === k) return;
        for (let p; (p = todo.pop());) {
          const [u, v] = p;
          if (a[v]?.[u] !== was) continue;
          a[v][u] = k;
          todo.push([u + 1, v], [u - 1, v], [u, v + 1], [u, v - 1]);
        }
      };
    if (path) a = read(os.load(path) ?? '');
    else pick('files');

    while (await os.frame()) {
      os.title = 'Icons: ' + name + (edited ? ' *' : '');
      if (os.keys().includes('Save')) save();
      w.clear();

      /* the sheet */
      const at = (n: number, from: number, size: number, max: number) =>
          Math.max(0, Math.min(max - 1, Math.floor((n - from) / size))),
        x = at(os.mouse.x, X0, SX, W),
        y = at(os.mouse.y, Y0, SY, H),
        down = w.clicked(X0, Y0, W * SX, H * SY),
        held = w.dragged(X0, Y0, W * SX, H * SY),
        k = held === 2 ? '.' : ink;
      if (down) mark();
      if (down && fill) pour(x, y, down === 2 ? '.' : ink);
      else if (held && !fill) {
        /* a quick hand skips squares: they are on the line from the last one */
        const [u, v] = down ? [x, y] : last,
          n = Math.max(1, Math.abs(x - u), Math.abs(y - v));
        for (let i = 0; i <= n; i++)
          a[Math.round(v + ((y - v) * i) / n)][Math.round(u + ((x - u) * i) / n)] = k;
      }
      last = [x, y];
      a.forEach((r, j) =>
        r.forEach((c, i) => {
          const px = X0 + i * SX,
            py = Y0 + j * SY,
            paint = ICC[c];
          if (paint) w.rect(px, py, SX, SY, paint);
          else w.rect(px, py, SX, SY, ...DESK);
          w.rect(px + SX - 1, py, 1, SY, 8);
          w.rect(px, py + SY - 1, SX, 1, 8);
        }),
      );
      w.box(X0 - 1, Y0 - 1, W * SX + 1, H * SY + 1, INK);

      /* as it is on the desktop, then the inks */
      w.rect(242, 5, 48, 25, ...DESK);
      w.box(241, 4, 50, 27, INK);
      w.art(write(a), 250, 9, 2);
      INKS.forEach((c, i) => {
        const px = 241 + (i % 3) * 18,
          py = 36 + ((i / 3) | 0) * 12,
          paint = ICC[c];
        if (paint) w.rect(px, py, 14, 9, paint);
        else w.rect(px, py, 14, 9, ...DESK);
        w.box(px - 1, py - 1, 16, 11, INK);
        if (ink === c) w.box(px - 2, py - 2, 18, 13, [220, 40, 30]);
        if (w.clicked(px, py, 14, 9)) ink = c;
      });
      if (w.button(240, 76, 'Fill', fill, 54)) fill = !fill;
      if (w.button(240, 90, 'Undo', false, 54) && past.length) {
        a = read(past.pop()!);
        edited = true;
      }

      /* which icon */
      const now = all().findIndex((e) => path === `\\ICONS\\${e.id.toUpperCase()}.ICN`),
        go = async (d: number) => {
          if (
            edited &&
            (await os.alert(`Leave ${name} without saving?`, 'Stay', 'Leave')) !== 'Leave'
          )
            return;
          pick(all()[(now + d + all().length) % all().length].id);
        };
      if (w.button(8, 112, '<')) await go(-1);
      if (w.button(28, 112, '>')) await go(1);
      w.text(50, 114, name.slice(0, 10), INK);
      if (w.button(136, 112, 'Flip')) {
        mark();
        for (const r of a) r.reverse();
      }
      if (w.button(182, 112, 'Clear')) {
        mark();
        a = read('');
      }
      if (w.button(240, 112, 'Save', false, 54)) save();
    }
    /* closing keeps what was drawn, as Notes and Paint do */
    if (edited) save();
  },
});
