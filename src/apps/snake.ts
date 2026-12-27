import type { Point } from '#/machine/types.ts';
import { app } from '#/os/app.ts';
import { HS, ready, steer } from '#/os/arcade.ts';

const TURNS: Record<string, Point | undefined> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
};
const same = (a: Point, b: Point) => a[0] === b[0] && a[1] === b[1];

export default app({
  kind: 'pixels',
  group: 'Play',
  help: 'Arrow keys.',
  mouse: true,
  async main(os) {
    const g = os.grid;
    let score = 0,
      best = HS.get('snake'),
      /* head first; the turns waiting for the next moves; the direction; the food */
      snake: Point[] = [],
      turns: Point[] = [],
      dir: Point = [1, 0],
      food: Point = [0, 0];
    const feed = (): boolean => {
        const free: Point[] = [];
        for (let y = 2; y < 23; y++)
          for (let x = 1; x < 39; x++)
            if (!snake.some((p) => p[0] === x && p[1] === y)) free.push([x, y]);
        if (!free.length) return false;
        food = free[(Math.random() * free.length) | 0];
        return true;
      },
      reset = () => {
        snake = [
          [12, 11],
          [11, 11],
          [10, 11],
        ];
        turns = [];
        dir = [1, 0];
        feed();
      },
      paint = () => {
        g.clr();
        g.rect(0, 12, 320, 1, 8);
        snake.forEach(([x, y], i) =>
          g.rect(x * 8 + 0.5, y * 8 + 0.5, 7, 7, i ? (i % 2 ? 10 : 2) : 15),
        );
        if (os.time % 0.4 < 0.3) g.disc(food[0] * 8 + 4, food[1] * 8 + 4, 3, 12);
        g.text(4, 2, 'SCORE ' + score, 15);
        g.text(316, 2, 'BEST ' + best, 7, 1, -1);
      },
      /* one square further; false when that is the end */
      move = (): boolean => {
        dir = turns.shift() ?? dir;
        const h: Point = [snake[0][0] + dir[0], snake[0][1] + dir[1]];
        if (h[0] < 0 || h[0] > 39 || h[1] < 1 || h[1] > 24) return false;
        if (snake.slice(0, -1).some((p) => same(p, h))) return false;
        snake.unshift(h);
        if (same(h, food)) {
          score += 10;
          os.tone(880, 0.05);
          if (!feed()) return false;
        } else snake.pop();
        return true;
      };
    reset();
    if (!(await ready(os, 'SNAKE', 'ARROWS STEER', paint))) return;
    for (;;) {
      let wait = 0,
        alive = true;
      while (alive) {
        if (!(await os.frame())) break;
        for (const k of os.keys()) {
          if (k === 'Escape') return HS.set('snake', score);
          const v = TURNS[steer(k)],
            last = turns.at(-1) ?? dir;
          if (
            v &&
            turns.length < 3 &&
            (last[0] !== v[0] || last[1] !== v[1]) &&
            (last[0] !== -v[0] || last[1] !== -v[1])
          )
            turns.push(v);
        }
        wait += os.dt;
        const pace = Math.max(0.055, 0.13 - snake.length * 0.0012);
        for (; alive && wait > pace; wait -= pace) alive = move();
        paint();
      }
      HS.set('snake', score);
      best = HS.get('snake');
      if (alive) return;
      os.music('t150 l16 o4 g f+ f e8 r c4');
      if (!(await ready(os, 'GAME OVER', 'ARROWS STEER', paint))) return;
      score = 0;
      reset();
    }
  },
});
