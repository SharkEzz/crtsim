import type { Rgb } from '#/machine/types.ts';
import { app } from '#/os/app.ts';

const N = 9,
  MINES = 10,
  INK: Rgb = [0, 0, 0];
/* the ink of a number of neighbours; 0 is never written */
const INKS: Rgb[] = [
  INK,
  [30, 60, 220],
  [20, 130, 40],
  [210, 30, 30],
  [20, 20, 120],
  [120, 30, 20],
  [20, 120, 130],
  INK,
  INK,
];
/* the squares around each */
const AROUND = [...Array(N * N)].map((_, i) => {
  const x = i % N,
    y = (i / N) | 0,
    r: number[] = [];
  for (let q = Math.max(0, y - 1); q <= Math.min(N - 1, y + 1); q++)
    for (let p = Math.max(0, x - 1); p <= Math.min(N - 1, x + 1); p++)
      if (p !== x || q !== y) r.push(q * N + p);
  return r;
});
/* mines at random, none on the squares in ok */
function lay(ok: number[]): Set<number> {
  const a = new Set<number>();
  while (a.size < MINES) {
    const j = (Math.random() * N * N) | 0;
    if (!ok.includes(j)) a.add(j);
  }
  return a;
}

export default app({
  kind: 'window',
  group: 'Play',
  help: 'Clear the field without stepping on a mine. The other button of the mouse, or Flag, marks a square.',
  size: [20, 15],
  icon: '.......s........|.....sssss......|....sssssss..r..|..sswwsssss.r...|...swwssssss....|.sssssssssssss..|...sssssssss....|..s.sssssss.s...|.....sssss......|.......s........|................|................',
  async main(os) {
    const w = os.win;
    /* laid at the first click, so that it is never on a mine */
    let mines = null as Set<number> | null,
      open = new Set<number>(),
      flags = new Set<number>(),
      state: 'playing' | 'lost' | 'won' = 'playing',
      /* the next click plants a flag */
      flag = false;

    const step = (i: number) => {
      mines ??= lay([i, ...AROUND[i]]);
      if (mines.has(i)) {
        for (const m of mines) open.add(m);
        state = 'lost';
        os.tone(160, 0.5, 'noise');
        return;
      }
      /* a square with nothing around opens its neighbours */
      const todo = [i];
      for (let j; (j = todo.pop()) !== undefined;) {
        if (open.has(j) || flags.has(j)) continue;
        open.add(j);
        if (!AROUND[j].some((z) => mines!.has(z))) todo.push(...AROUND[j]);
      }
      os.tone(700, 0.03);
      if (open.size === N * N - MINES) {
        state = 'won';
        os.music('t200 l16 o5 c e g > c e c8');
      }
    };

    while (await os.frame()) {
      w.clear();
      const said = { playing: `${MINES - flags.size} left`, lost: 'Bang.', won: 'Cleared!' };
      w.text(8, 4, said[state], INK);
      if (w.button(w.w - 88, 2, 'Flag', flag)) flag = !flag;
      if (w.button(w.w - 42, 2, 'New')) {
        mines = null;
        open = new Set();
        flags = new Set();
        state = 'playing';
        flag = false;
      }
      for (let i = 0; i < N * N; i++) {
        const x = 8 + (i % N) * 16,
          y = 16 + ((i / N) | 0) * 10,
          b = w.clicked(x, y, 16, 10);
        if (b && state === 'playing' && !open.has(i)) {
          if (b === 2 || flag) {
            if (!flags.delete(i)) flags.add(i);
          } else if (!flags.has(i)) step(i);
        }
        if (open.has(i)) {
          w.rect(x, y, 16, 10, [205, 205, 200]);
          w.box(x, y, 16, 10, [170, 170, 168]);
          const n = AROUND[i].filter((j) => mines?.has(j)).length;
          if (mines?.has(i)) w.text(x + 4, y + 1, '*', [200, 20, 20]);
          else if (n) w.text(x + 4, y + 1, String(n), INKS[n]);
        } else {
          w.rect(x, y, 16, 10, [150, 152, 160]);
          w.rect(x, y, 15, 1, [240, 240, 240]);
          w.rect(x, y, 1, 9, [240, 240, 240]);
          w.rect(x + 15, y, 1, 10, [70, 70, 75]);
          w.rect(x, y + 9, 16, 1, [70, 70, 75]);
          if (flags.has(i)) w.text(x + 4, y + 1, '!', [210, 20, 20]);
        }
      }
    }
  },
});
