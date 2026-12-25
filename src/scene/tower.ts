import type { Settings } from '#/config/settings.ts';
import { caseOf } from './shapes.ts';
import type { Shape } from './shapes.ts';
import TOWER from './tower.json' with { type: 'json' };

/* The computer itself, beside the monitor. tower.json holds what its model (blender/decors.py),
   its print, its lights and the mouse must agree on: from the middle of its foot, with its front
   at z = 0. */
export type Button = keyof typeof TOWER.buttons;
/* what shows on its front, and does not change from one picture to the next: whether it is on,
   at full speed, and the button that is held down */
export interface Front {
  on: boolean;
  turbo: boolean;
  held: Button | null;
}

/* What stands to one side of the case is placed for the monitor, 1.66 to each side of its middle,
   and follows the edge of another one. */
export const beside = (x: number, { box }: Shape): number =>
  x < -1.5 ? x + box[0] - box[2] + 1.66 : x > 1.5 ? x + box[0] + box[2] - 1.66 : x + box[0];

/* The case and what goes with it, for the widest view: the tower on one side, the modem on the
   other. Null in an empty room. */
export function around(P: Settings): { x: [number, number]; top: number } | null {
  if (!+P.decor) return null;
  const now = caseOf(P),
    { box, floor, above = 0 } = now;
  return {
    x: [beside(TOWER.place.x, now) - TOWER.size[0] - 0.15, beside(3.1, now)],
    top: Math.max(box[1] + box[3] + above, floor + TOWER.size[1]),
  };
}
